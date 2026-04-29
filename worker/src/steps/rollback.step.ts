import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function rollbackStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "rollbacking", "Rolling back to previous release.");
}
