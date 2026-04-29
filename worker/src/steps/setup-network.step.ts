import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function setupNetworkStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "creating_network", "Creating Docker network and joining proxy network.");
}
