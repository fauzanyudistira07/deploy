import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function generateEnvStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "generating_env", "Generating runtime .env file with redacted secrets.");
}
