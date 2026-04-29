import { Router } from "express";

export function createWebhooksRouter() {
  const router = Router();

  router.post("/github", (_req, res) => {
    res.status(202).json({ accepted: true, provider: "github" });
  });

  router.post("/gitlab", (_req, res) => {
    res.status(202).json({ accepted: true, provider: "gitlab" });
  });

  return router;
}
