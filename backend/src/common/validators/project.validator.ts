import { z } from "zod";

export const envVarSchema = z.object({
  key: z.string().min(1).max(255),
  value: z.string().optional().default(""),
  isSecret: z.boolean().default(true),
  isRequired: z.boolean().default(false)
});

export const createProjectSchema = z.object({
  name: z.string().min(2).max(150),
  description: z.string().optional(),
  teamId: z.string().uuid().nullable().optional(),
  serverId: z.string().uuid().nullable().optional(),
  environment: z.enum(["development", "staging", "production"]),
  repoProvider: z.string().min(1),
  repoUrl: z.string().min(1),
  defaultBranch: z.string().min(1).max(150),
  rootDirectory: z.string().optional().default("/"),
  autoDeployOnPush: z.boolean().optional().default(false),
  deployType: z.enum(["dockerfile", "docker-compose", "prebuilt-image"]),
  dockerfilePath: z.string().optional(),
  composeFilePath: z.string().optional(),
  internalPort: z.number().int().min(1).max(65535),
  healthCheckPath: z.string().optional().default("/"),
  restartPolicy: z.string().optional().default("always"),
  envVars: z.array(envVarSchema).default([]),
  network: z
    .object({
      mode: z.enum(["auto", "existing", "shared_proxy"]),
      name: z.string().min(1),
      useExistingNetwork: z.boolean().optional()
    })
    .nullable()
    .optional(),
  volumes: z
    .array(
      z.object({
        name: z.string().min(1),
        mountPath: z.string().min(1),
        type: z.enum(["named", "bind"]),
        readOnly: z.boolean().optional().default(false)
      })
    )
    .default([]),
  database: z
    .object({
      enabled: z.boolean(),
      type: z.enum(["postgres", "mysql", "redis"]).optional(),
      version: z.string().optional(),
      name: z.string().optional(),
      user: z.string().optional(),
      password: z.string().optional(),
      volumeName: z.string().optional()
    })
    .nullable()
    .optional(),
  domain: z.string().optional(),
  sslEnabled: z.boolean().optional().default(true),
  forceHttps: z.boolean().optional().default(true),
  proxyProvider: z.string().optional().default("traefik"),
  requireApproval: z.boolean().optional().default(false),
  approvalScope: z.string().optional().default("production"),
  rollbackOnFailure: z.boolean().optional().default(true),
  keepPreviousReleases: z.number().int().min(1).max(20).optional().default(5),
  deployTimeoutMinutes: z.number().int().min(1).max(60).optional().default(10)
});

export const deploymentActionSchema = z.object({
  branch: z.string().min(1).max(150).optional(),
  triggerType: z.string().optional().default("manual")
});
