import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function setupVolumeStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "creating_volume", "Ensuring Docker volumes are ready.");
}
