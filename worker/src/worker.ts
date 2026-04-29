import "dotenv/config";

import { Worker } from "bullmq";
import mysql from "mysql2/promise";

import { buildImageStep } from "./steps/build-image.step";
import { checkPortStep } from "./steps/check-port.step";
import { checkoutBranchStep } from "./steps/checkout-branch.step";
import { cloneRepoStep } from "./steps/clone-repo.step";
import { configureProxyStep } from "./steps/configure-proxy.step";
import { generateEnvStep } from "./steps/generate-env.step";
import { healthCheckStep } from "./steps/health-check.step";
import { issueSslStep } from "./steps/issue-ssl.step";
import { prepareFolderStep } from "./steps/prepare-folder.step";
import { setupNetworkStep } from "./steps/setup-network.step";
import { setupVolumeStep } from "./steps/setup-volume.step";
import { startContainerStep } from "./steps/start-container.step";
import { validateConfigStep } from "./steps/validate-config.step";

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST ?? "127.0.0.1",
  port: Number(process.env.MYSQL_PORT ?? 3306),
  user: process.env.MYSQL_USER ?? "root",
  password: process.env.MYSQL_PASSWORD ?? "",
  database: process.env.MYSQL_DATABASE ?? "deploy"
});

const worker = new Worker(
  "deployment-jobs",
  async (job) => {
    const deploymentId = job.data.deploymentId as string;
    await validateConfigStep(pool, deploymentId);
    await prepareFolderStep(pool, deploymentId);
    await cloneRepoStep(pool, deploymentId);
    await checkoutBranchStep(pool, deploymentId);
    await generateEnvStep(pool, deploymentId);
    await checkPortStep(pool, deploymentId);
    await setupNetworkStep(pool, deploymentId);
    await setupVolumeStep(pool, deploymentId);
    await buildImageStep(pool, deploymentId);
    await startContainerStep(pool, deploymentId);
    await configureProxyStep(pool, deploymentId);
    await issueSslStep(pool, deploymentId);
    await healthCheckStep(pool, deploymentId);
    await pool.execute(
      "UPDATE deployments SET status = 'success', finished_at = CURRENT_TIMESTAMP WHERE id = ?",
      [deploymentId]
    );
  },
  {
    connection: {
      url: process.env.REDIS_URL ?? "redis://127.0.0.1:6379"
    }
  }
);

worker.on("ready", () => {
  console.log("Deployment worker connected to Redis queue.");
});

worker.on("failed", (job, error) => {
  console.error(`Job ${job?.id ?? "unknown"} failed: ${error.message}`);
});
