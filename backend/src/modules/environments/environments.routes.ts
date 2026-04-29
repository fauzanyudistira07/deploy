import crypto from "node:crypto";

import { Router } from "express";
import type { Pool } from "mysql2/promise";

import { SecretManager } from "../../common/encryption/secret-manager";
import { getActorFromRequest } from "../../common/guards/demo-auth";
import type { BackendEnv } from "../../config/env";
import { envVarSchema } from "../../common/validators/project.validator";

export function createEnvironmentsRouter(pool: Pool, env: BackendEnv, secretManager: SecretManager) {
  const router = Router();

  router.get("/projects/:id/env", async (req, res, next) => {
    try {
      const [rows] = await pool.query<any[]>(
        "SELECT * FROM project_env_vars WHERE project_id = ? ORDER BY `key` ASC",
        [req.params.id]
      );
      res.json(
        rows.map((row) => ({
          id: row.id,
          key: row.key,
          value: row.is_secret ? "********" : secretManager.decrypt(row.encrypted_value),
          isSecret: Boolean(row.is_secret),
          isRequired: Boolean(row.is_required)
        }))
      );
    } catch (error) {
      next(error);
    }
  });

  router.post("/projects/:id/env", async (req, res, next) => {
    try {
      const actor = getActorFromRequest(req, env);
      const payload = envVarSchema.parse(req.body);
      const id = crypto.randomUUID();
      await pool.execute(
        `INSERT INTO project_env_vars
          (id, project_id, \`key\`, encrypted_value, is_secret, is_required, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.id,
          payload.key,
          secretManager.encrypt(payload.value ?? ""),
          payload.isSecret,
          payload.isRequired,
          actor.id
        ]
      );
      res.status(201).json({ id });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/projects/:id/env/:envId", async (req, res, next) => {
    try {
      const payload = envVarSchema.parse(req.body);
      await pool.execute(
        `UPDATE project_env_vars
         SET \`key\` = ?, encrypted_value = ?, is_secret = ?, is_required = ?
         WHERE id = ? AND project_id = ?`,
        [
          payload.key,
          secretManager.encrypt(payload.value ?? ""),
          payload.isSecret,
          payload.isRequired,
          req.params.envId,
          req.params.id
        ]
      );
      res.json({ updated: true });
    } catch (error) {
      next(error);
    }
  });

  router.delete("/projects/:id/env/:envId", async (req, res, next) => {
    try {
      await pool.execute("DELETE FROM project_env_vars WHERE id = ? AND project_id = ?", [req.params.envId, req.params.id]);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
