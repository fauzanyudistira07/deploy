import { Router, type NextFunction, type Request, type Response } from "express";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { v4 as uuid } from "uuid";

import type { DeploymentRecord } from "@deploy/shared";

import { getActorFromRequest } from "../../common/guards/demo-auth";
import { assertSafeBranch } from "../../common/shell/safe-input";
import { deploymentActionSchema } from "../../common/validators/project.validator";
import type { BackendEnv } from "../../config/env";
import { createAuditLog } from "../audit-logs/store";
import type { DeploymentQueue } from "../../queues/deployment.queue";
import { appendDeploymentLog, loadDeploymentLogs } from "../deployment-logs/store";

export function createDeploymentsRouter(pool: Pool, env: BackendEnv, queue: DeploymentQueue) {
  const router = Router();

  router.post("/projects/:id/deploy", async (req, res, next) => {
    await createDeployment(req.params.id, "manual", req, res, next, pool, env, queue);
  });

  router.post("/projects/:id/redeploy", async (req, res, next) => {
    await createDeployment(req.params.id, "redeploy", req, res, next, pool, env, queue);
  });

  router.post("/projects/:id/rollback", async (req, res, next) => {
    try {
      const actor = getActorFromRequest(req, env);
      const deploymentId = uuid();
      const [projectRows] = await pool.query<RowDataPacket[]>("SELECT * FROM projects WHERE id = ? LIMIT 1", [req.params.id]);
      const project = projectRows[0];
      if (!project) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      const [countRows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM deployments WHERE project_id = ?", [req.params.id]);
      await pool.execute(
        `INSERT INTO deployments
          (id, project_id, server_id, deployment_number, branch, status, trigger_type, triggered_by, rollback_enabled)
         VALUES (?, ?, ?, ?, ?, 'rollbacking', 'rollback', ?, TRUE)`,
        [deploymentId, req.params.id, project.server_id, Number(countRows[0].total) + 1, project.default_branch, actor.id]
      );
      await appendDeploymentLog(pool, queue.logBroker, {
        deploymentId,
        level: "warning",
        step: "rollbacking",
        message: "Rollback requested from dashboard."
      });
      res.status(202).json(await loadDeployment(pool, deploymentId));
    } catch (error) {
      next(error);
    }
  });

  router.post("/projects/:id/restart", async (_req, res) => {
    res.status(202).json({ accepted: true, action: "restart" });
  });

  router.post("/projects/:id/stop", async (_req, res) => {
    res.status(202).json({ accepted: true, action: "stop" });
  });

  router.get("/projects/:id/deployments", async (req, res, next) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT d.*, p.name AS project_name
         FROM deployments d
         INNER JOIN projects p ON p.id = d.project_id
         WHERE d.project_id = ?
         ORDER BY d.created_at DESC`,
        [req.params.id]
      );
      res.json(rows.map(mapDeploymentRow));
    } catch (error) {
      next(error);
    }
  });

  router.get("/deployments/:id", async (req, res, next) => {
    try {
      const deployment = await loadDeployment(pool, req.params.id);
      if (!deployment) {
        res.status(404).json({ error: "Deployment not found." });
        return;
      }
      res.json(deployment);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

async function createDeployment(
  projectId: string,
  triggerType: string,
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction,
  pool: Pool,
  env: BackendEnv,
  queue: DeploymentQueue
) {
  try {
    const actor = getActorFromRequest(req, env);
    const payload = deploymentActionSchema.parse(req.body);
    const [projectRows] = await pool.query<RowDataPacket[]>("SELECT * FROM projects WHERE id = ? LIMIT 1", [projectId]);
    const project = projectRows[0];

    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    const branch = payload.branch ?? project.default_branch;
    assertSafeBranch(branch);

    const [countRows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM deployments WHERE project_id = ?", [projectId]);
    const deploymentId = uuid();
    const nextNumber = Number(countRows[0].total) + 1;
    const requiresApproval = Boolean(project.require_approval) && project.environment === "production";
    const status = requiresApproval ? "waiting_approval" : "queued";

    await pool.execute(
      `INSERT INTO deployments
        (id, project_id, server_id, deployment_number, branch, status, trigger_type, triggered_by, rollback_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [deploymentId, projectId, project.server_id, nextNumber, branch, status, triggerType, actor.id, Boolean(project.rollback_on_failure)]
    );

    if (requiresApproval) {
      await pool.execute(
        `INSERT INTO approvals (id, deployment_id, requested_by, status, reason)
         VALUES (?, ?, ?, 'pending', ?)`,
        [uuid(), deploymentId, actor.id, "Production deployment requires approval."]
      );
    }

    await appendDeploymentLog(pool, queue.logBroker, {
      deploymentId,
      level: "info",
      step: status,
      message: requiresApproval ? "Deployment is waiting for approval." : "Deployment queued."
    });

    const connection = await pool.getConnection();
    try {
      await createAuditLog(connection, {
        userId: actor.id,
        action: "deployment.created",
        resourceType: "deployment",
        resourceId: deploymentId,
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
        metadata: {
          projectId,
          branch,
          triggerType
        }
      });
    } finally {
      connection.release();
    }

    if (!requiresApproval) {
      await queue.enqueue({ deploymentId, projectId, requestedBy: actor.id });
    }

    res.status(202).json(await loadDeployment(pool, deploymentId));
  } catch (error) {
    next(error);
  }
}

export async function loadDeployment(pool: Pool, deploymentId: string): Promise<(DeploymentRecord & { logs: Awaited<ReturnType<typeof loadDeploymentLogs>> }) | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT d.*, p.name AS project_name
     FROM deployments d
     INNER JOIN projects p ON p.id = d.project_id
     WHERE d.id = ?
     LIMIT 1`,
    [deploymentId]
  );
  const row = rows[0];
  if (!row) {
    return null;
  }

  return {
    ...mapDeploymentRow(row),
    logs: await loadDeploymentLogs(pool, deploymentId)
  };
}

function mapDeploymentRow(row: RowDataPacket): DeploymentRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    projectName: row.project_name,
    serverId: row.server_id,
    branch: row.branch,
    commitHash: row.commit_hash,
    imageTag: row.image_tag,
    status: row.status,
    triggerType: row.trigger_type,
    triggeredBy: row.triggered_by,
    startedAt: row.started_at ? new Date(row.started_at).toISOString() : null,
    finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : null,
    durationSeconds: row.duration_seconds,
    errorMessage: row.error_message,
    rollbackEnabled: Boolean(row.rollback_enabled),
    previousDeploymentId: row.previous_deployment_id,
    deploymentNumber: row.deployment_number
  };
}
