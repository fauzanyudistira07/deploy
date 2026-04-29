import { Router } from "express";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { v4 as uuid } from "uuid";

import type { CreateProjectPayload, ProjectDetail, ProjectSummary } from "@deploy/shared";

import { SecretManager } from "../../common/encryption/secret-manager";
import { getActorFromRequest } from "../../common/guards/demo-auth";
import {
  assertAllowedRepoUrl,
  assertSafeBranch,
  assertSafeRootDirectory,
  slugifyProjectName
} from "../../common/shell/safe-input";
import { createProjectSchema } from "../../common/validators/project.validator";
import type { BackendEnv } from "../../config/env";
import { createAuditLog } from "../audit-logs/store";

export function createProjectsRouter(pool: Pool, env: BackendEnv, secretManager: SecretManager) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT
          p.id,
          p.name,
          p.slug,
          p.description,
          p.environment,
          pd.domain,
          p.default_branch AS branch,
          p.status,
          t.name AS owner,
          s.name AS server_name,
          MAX(d.created_at) AS last_deploy_at
        FROM projects p
        LEFT JOIN teams t ON t.id = p.team_id
        LEFT JOIN servers s ON s.id = p.server_id
        LEFT JOIN project_domains pd ON pd.project_id = p.id
        LEFT JOIN deployments d ON d.project_id = p.id
        GROUP BY p.id, pd.domain, t.name, s.name
        ORDER BY p.created_at DESC`
      );

      const projects: ProjectSummary[] = rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description,
        environment: row.environment,
        domain: row.domain,
        branch: row.branch,
        status: row.status,
        owner: row.owner,
        serverName: row.server_name,
        lastDeployAt: row.last_deploy_at ? new Date(row.last_deploy_at).toISOString() : null
      }));

      res.json(projects);
    } catch (error) {
      next(error);
    }
  });

  router.post("/", async (req, res, next) => {
    const actor = getActorFromRequest(req, env);

    try {
      const payload = createProjectSchema.parse(req.body) as CreateProjectPayload;
      assertAllowedRepoUrl(payload.repoUrl);
      assertSafeBranch(payload.defaultBranch);
      assertSafeRootDirectory(payload.rootDirectory ?? "/");

      if (payload.deployType === "docker-compose" && !payload.composeFilePath) {
        throw new Error("Compose file path is required for docker-compose deploy type.");
      }

      if (payload.deployType === "dockerfile" && !payload.dockerfilePath) {
        throw new Error("Dockerfile path is required for dockerfile deploy type.");
      }

      const slug = slugifyProjectName(payload.name);
      const projectId = uuid();
      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        await connection.execute(
          `INSERT INTO projects (
            id, team_id, server_id, name, slug, description, environment, repo_provider,
            repo_url, default_branch, root_directory, auto_deploy_on_push, deploy_type,
            dockerfile_path, compose_file_path, internal_port, health_check_path,
            restart_policy, status, require_approval, approval_scope, rollback_on_failure,
            keep_previous_releases, deploy_timeout_minutes, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'created', ?, ?, ?, ?, ?, ?)`,
          [
            projectId,
            payload.teamId ?? null,
            payload.serverId ?? env.defaultServerId,
            payload.name,
            slug,
            payload.description ?? null,
            payload.environment,
            payload.repoProvider,
            payload.repoUrl,
            payload.defaultBranch,
            payload.rootDirectory ?? "/",
            payload.autoDeployOnPush ?? false,
            payload.deployType,
            payload.dockerfilePath ?? null,
            payload.composeFilePath ?? null,
            payload.internalPort,
            payload.healthCheckPath ?? "/",
            payload.restartPolicy ?? "always",
            payload.requireApproval ?? false,
            payload.approvalScope ?? "production",
            payload.rollbackOnFailure ?? true,
            payload.keepPreviousReleases ?? 5,
            payload.deployTimeoutMinutes ?? 10,
            actor.id
          ]
        );

        if (payload.domain) {
          await connection.execute(
            `INSERT INTO project_domains
              (id, project_id, domain, ssl_enabled, force_https, proxy_provider, status)
             VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
            [uuid(), projectId, payload.domain, payload.sslEnabled ?? true, payload.forceHttps ?? true, payload.proxyProvider ?? "traefik"]
          );
        }

        for (const envVar of payload.envVars) {
          await connection.execute(
            `INSERT INTO project_env_vars
              (id, project_id, \`key\`, encrypted_value, is_secret, is_required, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              uuid(),
              projectId,
              envVar.key,
              secretManager.encrypt(envVar.value ?? ""),
              envVar.isSecret,
              envVar.isRequired,
              actor.id
            ]
          );
        }

        if (payload.network) {
          await connection.execute(
            `INSERT INTO docker_networks (id, project_id, name, mode, is_external)
             VALUES (?, ?, ?, ?, ?)`,
            [uuid(), projectId, payload.network.name, payload.network.mode, payload.network.mode !== "auto"]
          );
        }

        for (const volume of payload.volumes ?? []) {
          await connection.execute(
            `INSERT INTO docker_volumes (id, project_id, name, mount_path, type, read_only)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [uuid(), projectId, volume.name, volume.mountPath, volume.type, volume.readOnly ?? false]
          );
        }

        if (payload.database) {
          await connection.execute(
            `INSERT INTO \`databases\`
              (id, project_id, enabled, db_type, db_version, db_name, db_user, encrypted_password, volume_name, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
              uuid(),
              projectId,
              payload.database.enabled,
              payload.database.type ?? null,
              payload.database.version ?? null,
              payload.database.name ?? null,
              payload.database.user ?? null,
              payload.database.password ? secretManager.encrypt(payload.database.password) : null,
              payload.database.volumeName ?? null
            ]
          );
        }

        await createAuditLog(connection, {
          userId: actor.id,
          action: "project.created",
          resourceType: "project",
          resourceId: projectId,
          ipAddress: req.ip ?? null,
          userAgent: req.get("user-agent") ?? null,
          metadata: {
            project: payload.name,
            environment: payload.environment,
            deployType: payload.deployType
          }
        });

        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }

      const project = await loadProjectDetail(pool, projectId, secretManager);
      res.status(201).json(project);
    } catch (error) {
      next(error);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const project = await loadProjectDetail(pool, req.params.id, secretManager);
      if (!project) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      res.json(project);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/:id", async (req, res, next) => {
    try {
      const payload = createProjectSchema.partial().parse(req.body);
      const updates: string[] = [];
      const values: Array<string | number | null> = [];

      if (payload.description !== undefined) {
        updates.push("description = ?");
        values.push(payload.description);
      }

      if (payload.defaultBranch !== undefined) {
        assertSafeBranch(payload.defaultBranch);
        updates.push("default_branch = ?");
        values.push(payload.defaultBranch);
      }

      if (payload.internalPort !== undefined) {
        updates.push("internal_port = ?");
        values.push(payload.internalPort);
      }

      if (updates.length === 0) {
        res.status(400).json({ error: "No supported fields to update." });
        return;
      }

      values.push(req.params.id);
      await pool.execute(`UPDATE projects SET ${updates.join(", ")} WHERE id = ?`, values);
      const project = await loadProjectDetail(pool, req.params.id, secretManager);
      res.json(project);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/:id", async (req, res, next) => {
    try {
      await pool.execute("DELETE FROM projects WHERE id = ?", [req.params.id]);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export async function loadProjectDetail(pool: Pool, projectId: string, secretManager: SecretManager): Promise<ProjectDetail | null> {
  const [projectRows] = await pool.query<RowDataPacket[]>(
    `SELECT
      p.*,
      t.name AS owner_name,
      s.name AS server_name,
      pd.id AS domain_id,
      pd.domain,
      pd.ssl_enabled,
      pd.force_https,
      pd.proxy_provider,
      pd.status AS domain_status
    FROM projects p
    LEFT JOIN teams t ON t.id = p.team_id
    LEFT JOIN servers s ON s.id = p.server_id
    LEFT JOIN project_domains pd ON pd.project_id = p.id
    WHERE p.id = ?
    LIMIT 1`,
    [projectId]
  );

  const row = projectRows[0];
  if (!row) {
    return null;
  }

  const [envRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM project_env_vars WHERE project_id = ? ORDER BY `key` ASC",
    [projectId]
  );
  const [networkRows] = await pool.query<RowDataPacket[]>("SELECT * FROM docker_networks WHERE project_id = ?", [projectId]);
  const [volumeRows] = await pool.query<RowDataPacket[]>("SELECT * FROM docker_volumes WHERE project_id = ?", [projectId]);
  const [databaseRows] = await pool.query<RowDataPacket[]>("SELECT * FROM `databases` WHERE project_id = ? LIMIT 1", [projectId]);
  const [deploymentRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM deployments WHERE project_id = ? ORDER BY created_at DESC LIMIT 1",
    [projectId]
  );

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    environment: row.environment,
    domain: row.domain,
    branch: row.default_branch,
    status: row.status,
    owner: row.owner_name,
    serverName: row.server_name,
    lastDeployAt: deploymentRows[0]?.created_at ? new Date(deploymentRows[0].created_at).toISOString() : null,
    repoProvider: row.repo_provider,
    repoUrl: row.repo_url,
    rootDirectory: row.root_directory,
    deployType: row.deploy_type,
    dockerfilePath: row.dockerfile_path,
    composeFilePath: row.compose_file_path,
    internalPort: row.internal_port,
    healthCheckPath: row.health_check_path,
    restartPolicy: row.restart_policy,
    currentVersion: deploymentRows[0]?.image_tag ?? null,
    commitHash: deploymentRows[0]?.commit_hash ?? null,
    containerName: row.slug ? `${row.slug}-app` : null,
    envVars: envRows.map((envRow) => ({
      id: envRow.id,
      key: envRow.key,
      maskedValue: envRow.is_secret ? secretManager.mask(secretManager.decrypt(envRow.encrypted_value)) : secretManager.decrypt(envRow.encrypted_value),
      isSecret: Boolean(envRow.is_secret),
      isRequired: Boolean(envRow.is_required)
    })),
    network: networkRows[0]
      ? {
          id: networkRows[0].id,
          mode: networkRows[0].mode,
          name: networkRows[0].name,
          isExternal: Boolean(networkRows[0].is_external)
        }
      : null,
    volumes: volumeRows.map((volume) => ({
      id: volume.id,
      name: volume.name,
      mountPath: volume.mount_path,
      type: volume.type,
      readOnly: Boolean(volume.read_only)
    })),
    database: databaseRows[0]
      ? {
          id: databaseRows[0].id,
          enabled: Boolean(databaseRows[0].enabled),
          type: databaseRows[0].db_type,
          version: databaseRows[0].db_version,
          name: databaseRows[0].db_name,
          user: databaseRows[0].db_user,
          volumeName: databaseRows[0].volume_name,
          status: databaseRows[0].status
        }
      : null,
    domainConfig: row.domain
      ? {
          id: row.domain_id,
          domain: row.domain,
          sslEnabled: Boolean(row.ssl_enabled),
          forceHttps: Boolean(row.force_https),
          proxyProvider: row.proxy_provider,
          status: row.domain_status ?? "pending"
        }
      : null,
    policy: {
      requireApproval: Boolean(row.require_approval),
      approvalScope: row.approval_scope ?? "production",
      rollbackOnFailure: Boolean(row.rollback_on_failure),
      keepPreviousReleases: row.keep_previous_releases,
      deployTimeoutMinutes: row.deploy_timeout_minutes
    }
  };
}
