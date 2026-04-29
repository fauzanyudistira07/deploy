import { v4 as uuid } from "uuid";
import type { PoolConnection } from "mysql2/promise";

export async function createAuditLog(
  connection: PoolConnection,
  input: {
    userId: string | null;
    action: string;
    resourceType: string | null;
    resourceId: string | null;
    ipAddress: string | null;
    userAgent: string | null;
    metadata: Record<string, unknown> | null;
  }
) {
  await connection.execute(
    `INSERT INTO audit_logs
      (id, user_id, action, resource_type, resource_id, ip_address, user_agent, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), input.userId, input.action, input.resourceType, input.resourceId, input.ipAddress, input.userAgent, input.metadata ? JSON.stringify(input.metadata) : null]
  );
}
