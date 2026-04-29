import { Router } from "express";
import type { Pool } from "mysql2/promise";

import type { RealtimeLogBroker } from "../../common/logger/realtime-log-broker";
import { loadDeploymentLogs } from "./store";

export function createDeploymentLogsRouter(pool: Pool, broker: RealtimeLogBroker) {
  const router = Router();

  router.get("/deployments/:id/logs", async (req, res, next) => {
    try {
      res.json(await loadDeploymentLogs(pool, req.params.id));
    } catch (error) {
      next(error);
    }
  });

  router.get("/deployments/:id/logs/stream", async (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const existing = await loadDeploymentLogs(pool, req.params.id);
    for (const log of existing) {
      res.write(`data: ${JSON.stringify(log)}\n\n`);
    }

    const unsubscribe = broker.subscribe(req.params.id, (log) => {
      res.write(`data: ${JSON.stringify(log)}\n\n`);
    });

    req.on("close", () => {
      unsubscribe();
      res.end();
    });
  });

  return router;
}
