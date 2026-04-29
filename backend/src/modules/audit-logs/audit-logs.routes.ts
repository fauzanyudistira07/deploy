import { Router } from "express";
import type { Pool, RowDataPacket } from "mysql2/promise";

export function createAuditLogsRouter(pool: Pool) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100"
      );
      res.json(rows);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
