import { Router } from "express";
import type { Pool, RowDataPacket } from "mysql2/promise";

import type { ServerRecord } from "@deploy/shared";

export function createServersRouter(pool: Pool) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>("SELECT * FROM servers ORDER BY created_at ASC");
      const servers: ServerRecord[] = rows.map((row) => ({
        id: row.id,
        name: row.name,
        host: row.host,
        ipAddress: row.ip_address,
        sshUser: row.ssh_user,
        status: row.status,
        dockerEnabled: Boolean(row.docker_enabled),
        proxyEnabled: Boolean(row.proxy_enabled)
      }));
      res.json(servers);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
