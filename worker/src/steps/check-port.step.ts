import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function checkPortStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "checking_port", "Checking container port and server availability.");
}
