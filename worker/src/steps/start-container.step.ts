import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function startContainerStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "starting_container", "Starting application containers.");
}
