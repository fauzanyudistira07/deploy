import { Router } from "express";

import type { BackendEnv } from "../../config/env";
import { getActorFromRequest } from "../../common/guards/demo-auth";

export function createAuthRouter(env: BackendEnv) {
  const router = Router();

  router.post("/login", (req, res) => {
    const actor = getActorFromRequest(req, env);
    res.json({
      token: "local-dev-token",
      user: actor
    });
  });

  router.post("/logout", (_req, res) => {
    res.status(204).send();
  });

  router.get("/me", (req, res) => {
    res.json(getActorFromRequest(req, env));
  });

  return router;
}
