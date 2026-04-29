import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function issueSslStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "issuing_ssl", "Issuing SSL certificate workflow.");
}
