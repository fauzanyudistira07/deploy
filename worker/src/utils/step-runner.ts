import type { Pool } from "mysql2/promise";

import { LogService } from "../services/log.service";

export async function writeStep(pool: Pool, deploymentId: string, step: string, message: string) {
  const logService = new LogService(pool);
  await pool.execute("UPDATE deployments SET status = ? WHERE id = ?", [step, deploymentId]);
  await logService.write(deploymentId, "info", step, message);
}
