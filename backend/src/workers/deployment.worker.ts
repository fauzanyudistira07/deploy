import type { Pool, RowDataPacket } from "mysql2/promise";

import type { DeploymentStatus } from "@deploy/shared";

import type { RealtimeLogBroker } from "../common/logger/realtime-log-broker";
import { appendDeploymentLog } from "../modules/deployment-logs/store";

const STEP_SEQUENCE: Array<{ status: DeploymentStatus; message: string; level: "info" | "success" }> = [
  { status: "validating", message: "Validating config and policy checks.", level: "info" },
  { status: "preparing", message: "Preparing deployment workspace.", level: "info" },
  { status: "cloning", message: "Cloning repository to target worker.", level: "info" },
  { status: "checkout", message: "Checking out deployment branch.", level: "info" },
  { status: "generating_env", message: "Generating encrypted runtime environment.", level: "info" },
  { status: "checking_port", message: "Checking Docker port, network, and volume availability.", level: "info" },
  { status: "creating_network", message: "Creating application network and joining proxy network.", level: "info" },
  { status: "creating_volume", message: "Ensuring named volumes are ready.", level: "info" },
  { status: "building_image", message: "Building Docker image from deployment spec.", level: "info" },
  { status: "starting_container", message: "Starting application and database containers.", level: "info" },
  { status: "configuring_proxy", message: "Applying Traefik routing labels and proxy rules.", level: "info" },
  { status: "issuing_ssl", message: "Issuing local SSL configuration request.", level: "info" },
  { status: "health_checking", message: "Running HTTP health checks.", level: "info" }
];

export async function runInlineDeploymentWorker(pool: Pool, broker: RealtimeLogBroker, deploymentId: string) {
  const startedAt = new Date();
  await pool.execute("UPDATE deployments SET started_at = CURRENT_TIMESTAMP, status = 'validating' WHERE id = ?", [deploymentId]);

  for (const step of STEP_SEQUENCE) {
    await pool.execute("UPDATE deployments SET status = ? WHERE id = ?", [step.status, deploymentId]);
    await appendDeploymentLog(pool, broker, {
      deploymentId,
      level: step.level,
      step: step.status,
      message: step.message
    });
    await sleep(250);
  }

  const [deploymentRows] = await pool.query<RowDataPacket[]>(
    `SELECT d.id, p.domain, p.ssl_enabled
     FROM deployments d
     LEFT JOIN project_domains p ON p.project_id = d.project_id
     WHERE d.id = ?`,
    [deploymentId]
  );

  const deployment = deploymentRows[0];
  const finishedAt = new Date();
  const durationSeconds = Math.max(1, Math.round((finishedAt.getTime() - startedAt.getTime()) / 1000));
  await pool.execute(
    `UPDATE deployments
     SET status = 'success', finished_at = CURRENT_TIMESTAMP, duration_seconds = ?, commit_hash = 'local-simulated', image_tag = CONCAT('release-', DATE_FORMAT(NOW(), '%Y%m%d%H%i%s'))
     WHERE id = ?`,
    [durationSeconds, deploymentId]
  );
  await appendDeploymentLog(pool, broker, {
    deploymentId,
    level: "success",
    step: "success",
    message: deployment?.domain
      ? `Deployment completed. Domain ${deployment.domain} is ready for routing.`
      : "Deployment completed successfully."
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
