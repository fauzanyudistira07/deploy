CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'developer',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teams (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS team_members (
  id CHAR(36) PRIMARY KEY,
  team_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  role VARCHAR(50) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_team_members_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  CONSTRAINT fk_team_members_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS servers (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  host VARCHAR(255) NOT NULL,
  ip_address VARCHAR(100) NULL,
  ssh_user VARCHAR(100) NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'active',
  docker_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  proxy_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS projects (
  id CHAR(36) PRIMARY KEY,
  team_id CHAR(36) NULL,
  server_id CHAR(36) NULL,
  name VARCHAR(150) NOT NULL,
  slug VARCHAR(150) NOT NULL UNIQUE,
  description TEXT NULL,
  environment VARCHAR(50) NOT NULL DEFAULT 'staging',
  repo_provider VARCHAR(50) NULL,
  repo_url TEXT NOT NULL,
  default_branch VARCHAR(150) NOT NULL,
  root_directory VARCHAR(255) NOT NULL DEFAULT '/',
  auto_deploy_on_push BOOLEAN NOT NULL DEFAULT FALSE,
  deploy_type VARCHAR(50) NOT NULL,
  dockerfile_path VARCHAR(255) NULL,
  compose_file_path VARCHAR(255) NULL,
  internal_port INT NOT NULL,
  health_check_path VARCHAR(255) NOT NULL DEFAULT '/',
  restart_policy VARCHAR(50) NOT NULL DEFAULT 'always',
  status VARCHAR(50) NOT NULL DEFAULT 'created',
  require_approval BOOLEAN NOT NULL DEFAULT FALSE,
  approval_scope VARCHAR(50) NULL,
  rollback_on_failure BOOLEAN NOT NULL DEFAULT TRUE,
  keep_previous_releases INT NOT NULL DEFAULT 5,
  deploy_timeout_minutes INT NOT NULL DEFAULT 10,
  created_by CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_projects_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
  CONSTRAINT fk_projects_server FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE SET NULL,
  CONSTRAINT fk_projects_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS project_domains (
  id CHAR(36) PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  domain VARCHAR(255) NOT NULL UNIQUE,
  ssl_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  force_https BOOLEAN NOT NULL DEFAULT TRUE,
  proxy_provider VARCHAR(50) NOT NULL DEFAULT 'traefik',
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_project_domains_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS project_env_vars (
  id CHAR(36) PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  `key` VARCHAR(255) NOT NULL,
  encrypted_value TEXT NOT NULL,
  is_secret BOOLEAN NOT NULL DEFAULT TRUE,
  is_required BOOLEAN NOT NULL DEFAULT FALSE,
  created_by CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_project_env_vars_project_key (project_id, `key`),
  CONSTRAINT fk_project_env_vars_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_project_env_vars_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS docker_networks (
  id CHAR(36) PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  name VARCHAR(255) NOT NULL,
  mode VARCHAR(50) NOT NULL DEFAULT 'auto',
  is_external BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_docker_networks_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS docker_volumes (
  id CHAR(36) PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  name VARCHAR(255) NOT NULL,
  mount_path VARCHAR(255) NOT NULL,
  type VARCHAR(50) NOT NULL DEFAULT 'named',
  read_only BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_docker_volumes_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `databases` (
  id CHAR(36) PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  db_type VARCHAR(50) NULL,
  db_version VARCHAR(50) NULL,
  db_name VARCHAR(150) NULL,
  db_user VARCHAR(150) NULL,
  encrypted_password TEXT NULL,
  volume_name VARCHAR(255) NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_databases_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS deployments (
  id CHAR(36) PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  server_id CHAR(36) NULL,
  deployment_number INT NOT NULL,
  branch VARCHAR(150) NOT NULL,
  commit_hash VARCHAR(100) NULL,
  image_tag VARCHAR(255) NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'queued',
  trigger_type VARCHAR(50) NOT NULL DEFAULT 'manual',
  triggered_by CHAR(36) NULL,
  started_at TIMESTAMP NULL,
  finished_at TIMESTAMP NULL,
  duration_seconds INT NULL,
  error_message TEXT NULL,
  rollback_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  previous_deployment_id CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_deployments_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_deployments_server FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE SET NULL,
  CONSTRAINT fk_deployments_triggered_by FOREIGN KEY (triggered_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS deployment_logs (
  id CHAR(36) PRIMARY KEY,
  deployment_id CHAR(36) NOT NULL,
  level VARCHAR(50) NOT NULL,
  step VARCHAR(100) NULL,
  message TEXT NOT NULL,
  metadata JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_deployment_logs_deployment FOREIGN KEY (deployment_id) REFERENCES deployments(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS approvals (
  id CHAR(36) PRIMARY KEY,
  deployment_id CHAR(36) NOT NULL,
  requested_by CHAR(36) NULL,
  approved_by CHAR(36) NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  reason TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approved_at TIMESTAMP NULL,
  CONSTRAINT fk_approvals_deployment FOREIGN KEY (deployment_id) REFERENCES deployments(id) ON DELETE CASCADE,
  CONSTRAINT fk_approvals_requested_by FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_approvals_approved_by FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NULL,
  action VARCHAR(150) NOT NULL,
  resource_type VARCHAR(100) NULL,
  resource_id CHAR(36) NULL,
  ip_address VARCHAR(100) NULL,
  user_agent TEXT NULL,
  metadata JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS webhooks (
  id CHAR(36) PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  provider VARCHAR(50) NULL,
  secret TEXT NOT NULL,
  branch_filter VARCHAR(150) NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_webhooks_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

INSERT IGNORE INTO users (id, name, email, role) VALUES
('00000000-0000-0000-0000-000000000001', 'Platform Admin', 'admin@local.test', 'platform-admin');

INSERT IGNORE INTO teams (id, name, description) VALUES
('00000000-0000-0000-0000-000000000002', 'Platform Team', 'Core deployment platform team'),
('00000000-0000-0000-0000-000000000003', 'Backend Team', 'API and service owners');

INSERT IGNORE INTO servers (id, name, host, ip_address, ssh_user, status, docker_enabled, proxy_enabled) VALUES
('00000000-0000-0000-0000-000000000010', 'ubuntu-worker-01', 'ubuntu-worker-01.local', '192.168.1.50', 'deployer', 'active', TRUE, TRUE);
