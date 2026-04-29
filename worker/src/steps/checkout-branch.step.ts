import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function checkoutBranchStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "checkout", "Checking out requested branch.");
}
