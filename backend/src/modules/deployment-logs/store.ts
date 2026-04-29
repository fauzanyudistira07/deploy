import type { Pool, RowDataPacket } from "mysql2/promise";
import { v4 as uuid } from "uuid";

import type { DeploymentLogRecord, LogLevel } from "@deploy/shared";

import type { RealtimeLogBroker } from "../../common/logger/realtime-log-broker";

export async function appendDeploymentLog(
  pool: Pool,
  broker: RealtimeLogBroker,
  input: {
    deploymentId: string;
    level: LogLevel;
    step: string | null;
    message: string;
    metadata?: Record<string, unknown>;
  }
) {
  const id = uuid();
  await pool.execute(
    `INSERT INTO deployment_logs
      (id, deployment_id, level, step, message, metadata)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, input.deploymentId, input.level, input.step, input.message, input.metadata ? JSON.stringify(input.metadata) : null]
  );

  const record: DeploymentLogRecord = {
    id,
    deploymentId: input.deploymentId,
    level: input.level,
    step: input.step,
    message: input.message,
    metadata: input.metadata ?? null,
    createdAt: new Date().toISOString()
  };
  broker.publish(record);
  return record;
}

export async function loadDeploymentLogs(pool: Pool, deploymentId: string): Promise<DeploymentLogRecord[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM deployment_logs WHERE deployment_id = ? ORDER BY created_at ASC",
    [deploymentId]
  );

  return rows.map((row) => ({
    id: row.id,
    deploymentId: row.deployment_id,
    level: row.level,
    step: row.step,
    message: row.message,
    metadata: row.metadata,
    createdAt: new Date(row.created_at).toISOString()
  }));
}
