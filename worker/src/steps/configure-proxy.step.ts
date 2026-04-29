import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function configureProxyStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "configuring_proxy", "Configuring Traefik routing and middleware.");
}
