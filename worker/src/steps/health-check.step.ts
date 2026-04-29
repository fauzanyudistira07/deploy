import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function healthCheckStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "health_checking", "Executing HTTP health check.");
}
