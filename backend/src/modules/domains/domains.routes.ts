import { Router } from "express";
import type { Pool, RowDataPacket } from "mysql2/promise";

export function createDomainsRouter(pool: Pool) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>("SELECT * FROM project_domains ORDER BY created_at DESC");
      res.json(rows);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
