import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function prepareFolderStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "preparing", "Preparing project folder under /srv/internal-deployer/projects.");
}
