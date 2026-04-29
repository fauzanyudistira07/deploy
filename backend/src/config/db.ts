import { readFile } from "node:fs/promises";
import path from "node:path";

import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";

import type { BackendEnv } from "./env";

export async function createDatabasePool(env: BackendEnv): Promise<Pool> {
  const pool = mysql.createPool({
    host: env.mysqlHost,
    port: env.mysqlPort,
    user: env.mysqlUser,
    password: env.mysqlPassword,
    database: env.mysqlDatabase,
    connectionLimit: 10,
    waitForConnections: true,
    multipleStatements: true
  });

  await ensureSchema(pool);
  return pool;
}

async function ensureSchema(pool: Pool) {
  const schemaPath = path.resolve(process.cwd(), "sql", "schema.mysql.sql");
  const schema = await readFile(schemaPath, "utf8");
  await pool.query(schema);
}

export async function checkMysqlHealth(pool: Pool) {
  try {
    await pool.query<RowDataPacket[]>("SELECT 1 AS ok");
    return {
      available: true,
      detail: "MySQL connection is ready."
    };
  } catch (error) {
    return {
      available: false,
      detail: error instanceof Error ? error.message : "Unknown MySQL error."
    };
  }
}
