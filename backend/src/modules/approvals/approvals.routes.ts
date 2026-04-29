import { Router } from "express";
import type { Pool, RowDataPacket } from "mysql2/promise";

import type { BackendEnv } from "../../config/env";
import { getActorFromRequest } from "../../common/guards/demo-auth";
import type { DeploymentQueue } from "../../queues/deployment.queue";

export function createApprovalsRouter(pool: Pool, env: BackendEnv, queue: DeploymentQueue) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>("SELECT * FROM approvals ORDER BY created_at DESC");
      res.json(rows);
    } catch (error) {
      next(error);
    }
  });

  router.post("/:id/approve", async (req, res, next) => {
    try {
      const actor = getActorFromRequest(req, env);
      const [rows] = await pool.query<RowDataPacket[]>("SELECT * FROM approvals WHERE id = ? LIMIT 1", [req.params.id]);
      const approval = rows[0];
      if (!approval) {
        res.status(404).json({ error: "Approval not found." });
        return;
      }
      await pool.execute(
        "UPDATE approvals SET status = 'approved', approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ?",
        [actor.id, req.params.id]
      );
      await pool.execute("UPDATE deployments SET status = 'queued' WHERE id = ?", [approval.deployment_id]);
      const [deploymentRows] = await pool.query<RowDataPacket[]>("SELECT * FROM deployments WHERE id = ? LIMIT 1", [approval.deployment_id]);
      const deployment = deploymentRows[0];
      await queue.enqueue({
        deploymentId: approval.deployment_id,
        projectId: deployment.project_id,
        requestedBy: deployment.triggered_by
      });
      res.json({ approved: true });
    } catch (error) {
      next(error);
    }
  });

  router.post("/:id/reject", async (_req, res, next) => {
    try {
      await pool.execute("UPDATE approvals SET status = 'rejected' WHERE id = ?", [_req.params.id]);
      res.json({ rejected: true });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
