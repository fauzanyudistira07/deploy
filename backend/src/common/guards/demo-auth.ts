import type { Request } from "express";

import type { AuthUser } from "@deploy/shared";

import type { BackendEnv } from "../../config/env";

export function getActorFromRequest(req: Request, env: BackendEnv): AuthUser {
  return {
    id: req.header("x-user-id") ?? env.defaultUserId,
    name: req.header("x-user-name") ?? "Platform Admin",
    email: req.header("x-user-email") ?? "admin@local.test",
    role: req.header("x-user-role") ?? "platform-admin"
  };
}
