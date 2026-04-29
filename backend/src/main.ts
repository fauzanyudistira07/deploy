import cors from "cors";
import express from "express";
import type { RowDataPacket } from "mysql2/promise";

import type { DashboardSummary, HealthResponse } from "@deploy/shared";

import { SecretManager } from "./common/encryption/secret-manager";
import { createAuditLogsRouter } from "./modules/audit-logs/audit-logs.routes";
import { createApprovalsRouter } from "./modules/approvals/approvals.routes";
import { createAuthRouter } from "./modules/auth/auth.routes";
import { createDeploymentLogsRouter } from "./modules/deployment-logs/deployment-logs.routes";
import { createDeploymentsRouter } from "./modules/deployments/deployments.routes";
import { createDomainsRouter } from "./modules/domains/domains.routes";
import { createEnvironmentsRouter } from "./modules/environments/environments.routes";
import { createProjectsRouter } from "./modules/projects/projects.routes";
import { createServersRouter } from "./modules/servers/servers.routes";
import { createWebhooksRouter } from "./modules/webhooks/webhooks.routes";
import { createDatabasePool, checkMysqlHealth } from "./config/db";
import { loadEnv } from "./config/env";
import { DeploymentQueue } from "./queues/deployment.queue";

async function bootstrap() {
  const env = loadEnv();
  const pool = await createDatabasePool(env);
  const secretManager = new SecretManager(env.secretKey);
  const queue = new DeploymentQueue(env, pool);
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  app.get("/health", async (_req, res) => {
    const response: HealthResponse = {
      ok: true,
      status: "ready",
      mysql: await checkMysqlHealth(pool),
      queue: await queue.checkHealth(),
      workerMode: queue.mode
    };
    res.json(response);
  });

  app.get("/api/dashboard/summary", async (_req, res, next) => {
    try {
      const [projectCountRows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM projects");
      const [runningRows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM projects WHERE status = 'running'");
      const [failedRows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM deployments WHERE status = 'failed'");
      const [approvalRows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM approvals WHERE status = 'pending'");
      const [recentRows] = await pool.query<RowDataPacket[]>(
        `SELECT
          d.id,
          d.project_id,
          d.branch,
          d.status,
          d.commit_hash,
          d.created_at,
          p.name AS project_name,
          s.name AS server_name
         FROM deployments d
         INNER JOIN projects p ON p.id = d.project_id
         LEFT JOIN servers s ON s.id = d.server_id
         ORDER BY d.created_at DESC
         LIMIT 10`
      );

      const summary: DashboardSummary = {
        totalProjects: Number(projectCountRows[0].total),
        runningApps: Number(runningRows[0].total),
        failedDeployments: Number(failedRows[0].total),
        pendingApprovals: Number(approvalRows[0].total),
        cpuUsage: 45,
        ramUsage: 63,
        diskUsage: 71,
        recentDeployments: recentRows.map((row) => ({
          id: row.id,
          projectId: row.project_id,
          projectName: row.project_name,
          branch: row.branch,
          status: row.status,
          timeLabel: new Date(row.created_at).toLocaleString(),
          commitHash: row.commit_hash,
          serverName: row.server_name
        }))
      };

      res.json(summary);
    } catch (error) {
      next(error);
    }
  });

  app.use("/api/auth", createAuthRouter(env));
  app.use("/api/projects", createProjectsRouter(pool, env, secretManager));
  app.use("/api", createDeploymentsRouter(pool, env, queue));
  app.use("/api", createDeploymentLogsRouter(pool, queue.logBroker));
  app.use("/api", createEnvironmentsRouter(pool, env, secretManager));
  app.use("/api/approvals", createApprovalsRouter(pool, env, queue));
  app.use("/api/servers", createServersRouter(pool));
  app.use("/api/domains", createDomainsRouter(pool));
  app.use("/api/audit-logs", createAuditLogsRouter(pool));
  app.use("/api/webhooks", createWebhooksRouter());

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = error instanceof Error ? error.message : "Unknown backend error.";
    res.status(500).json({ error: message });
  });

  app.listen(env.apiPort, env.apiHost, () => {
    console.log(`Backend API listening on http://${env.apiHost}:${env.apiPort}`);
    console.log(`Queue driver: ${env.queueDriver}`);
  });
}

void bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
