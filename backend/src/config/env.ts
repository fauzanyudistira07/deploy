import "dotenv/config";

import type { QueueDriver } from "@deploy/shared";

export interface BackendEnv {
  apiPort: number;
  apiHost: string;
  mysqlHost: string;
  mysqlPort: number;
  mysqlUser: string;
  mysqlPassword: string;
  mysqlDatabase: string;
  queueDriver: QueueDriver;
  redisUrl: string;
  secretKey: string;
  defaultUserId: string;
  defaultServerId: string;
}

export function loadEnv(): BackendEnv {
  return {
    apiPort: Number(process.env.API_PORT ?? 5050),
    apiHost: process.env.API_HOST ?? "0.0.0.0",
    mysqlHost: process.env.MYSQL_HOST ?? "127.0.0.1",
    mysqlPort: Number(process.env.MYSQL_PORT ?? 3306),
    mysqlUser: process.env.MYSQL_USER ?? "root",
    mysqlPassword: process.env.MYSQL_PASSWORD ?? "",
    mysqlDatabase: process.env.MYSQL_DATABASE ?? "deploy",
    queueDriver: (process.env.QUEUE_DRIVER as QueueDriver | undefined) ?? "inline",
    redisUrl: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    secretKey: process.env.SECRET_KEY ?? "change-me",
    defaultUserId: process.env.DEFAULT_USER_ID ?? "00000000-0000-0000-0000-000000000001",
    defaultServerId: process.env.DEFAULT_SERVER_ID ?? "00000000-0000-0000-0000-000000000010"
  };
}
