import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function validateConfigStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "validating", "Validating project configuration.");
}
