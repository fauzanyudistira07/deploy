import type { Pool } from "mysql2/promise";

import { writeStep } from "../utils/step-runner";

export async function buildImageStep(pool: Pool, deploymentId: string) {
  await writeStep(pool, deploymentId, "building_image", "Building image with Docker Compose.");
}
