import type { Pool } from "mysql2/promise";
import { v4 as uuid } from "uuid";

import type { LogLevel } from "@deploy/shared";

export class LogService {
  constructor(private readonly pool: Pool) {}

  async write(deploymentId: string, level: LogLevel, step: string, message: string) {
    await this.pool.execute(
      `INSERT INTO deployment_logs
        (id, deployment_id, level, step, message)
       VALUES (?, ?, ?, ?, ?)`,
      [uuid(), deploymentId, level, step, message]
    );
  }
}
