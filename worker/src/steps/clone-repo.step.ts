import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function cloneRepoStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "cloning", "Cloning repository to worker filesystem.");
}
