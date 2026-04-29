import { useEffect, useMemo, useState } from "react";

import type {
  DashboardSummary,
  DeploymentLogRecord,
  DeploymentRecord,
  HealthResponse,
  ProjectDetail,
  ProjectSummary,
  ServerRecord
} from "@deploy/shared";

type SidebarItem =
  | "Dashboard"
  | "Projects"
  | "Deployments"
  | "Environments"
  | "Servers"
  | "Domains"
  | "Secrets"
  | "Users & Roles"
  | "Audit Logs"
  | "Settings";

type DeploymentState =
  | "queued"
  | "validating"
  | "waiting_approval"
  | "preparing"
  | "cloning"
  | "pulling"
  | "checkout"
  | "generating_env"
  | "checking_port"
  | "creating_network"
  | "creating_volume"
  | "building_image"
  | "starting_container"
  | "configuring_proxy"
  | "issuing_ssl"
  | "health_checking"
  | "success"
  | "failed"
  | "rollbacking"
  | "rollback_success"
  | "rollback_failed"
  | "cancelled";

type LogLevel = "info" | "success" | "warning" | "error" | "debug";

interface ProjectRecord {
  name: string;
  environment: string;
  domain: string;
  branch: string;
  status: "Running" | "Failed" | "Stopped";
  lastDeploy: string;
  owner: string;
  server: string;
}

const sidebarItems: SidebarItem[] = [
  "Dashboard",
  "Projects",
  "Deployments",
  "Environments",
  "Servers",
  "Domains",
  "Secrets",
  "Users & Roles",
  "Audit Logs",
  "Settings"
];

const dashboardMetrics = [
  { label: "Total Projects", value: "12", note: "+3 this month", tone: "blue" },
  { label: "Running Apps", value: "10", note: "2 stopped", tone: "green" },
  { label: "Failed Deployments", value: "2", note: "Need follow-up", tone: "red" },
  { label: "Pending Approvals", value: "4", note: "Prod only", tone: "amber" }
];

const serverMetrics = [
  { label: "CPU Usage", value: 45 },
  { label: "RAM Usage", value: 63 },
  { label: "Disk Usage", value: 71 }
];

const recentDeployments = [
  {
    project: "api-staging",
    branch: "staging",
    status: "success",
    time: "2 min ago",
    commit: "b91e2d4",
    server: "ubuntu-worker-01"
  },
  {
    project: "web-prod",
    branch: "main",
    status: "failed",
    time: "10 min ago",
    commit: "af103da",
    server: "ubuntu-worker-02"
  },
  {
    project: "worker-dev",
    branch: "develop",
    status: "queued",
    time: "15 min ago",
    commit: "7d2149c",
    server: "ubuntu-worker-01"
  }
];

const projects: ProjectRecord[] = [
  {
    name: "api-staging",
    environment: "staging",
    domain: "api-staging.company.com",
    branch: "staging",
    status: "Running",
    lastDeploy: "2026-04-29 09:40",
    owner: "Backend Team",
    server: "ubuntu-worker-01"
  },
  {
    name: "web-production",
    environment: "production",
    domain: "app.company.com",
    branch: "main",
    status: "Failed",
    lastDeploy: "2026-04-29 09:32",
    owner: "Frontend Team",
    server: "ubuntu-worker-02"
  },
  {
    name: "admin-dev",
    environment: "development",
    domain: "admin-dev.company.local",
    branch: "develop",
    status: "Stopped",
    lastDeploy: "2026-04-29 08:15",
    owner: "Platform Team",
    server: "ubuntu-worker-01"
  }
];

const deploymentSteps: { name: string; state: "done" | "current" | "todo" }[] = [
  { name: "Validate Config", state: "done" },
  { name: "Clone Repository", state: "done" },
  { name: "Generate Env", state: "done" },
  { name: "Build Image", state: "done" },
  { name: "Start Container", state: "current" },
  { name: "Configure Proxy", state: "todo" },
  { name: "Health Check", state: "todo" }
];

const deploymentFlow = [
  "User klik Deploy",
  "Backend cek authentication",
  "Backend cek permission",
  "Backend validasi input",
  "Jika production, cek approval",
  "Buat deployment record",
  "Masukkan job ke Redis Queue",
  "Worker Ubuntu ambil job",
  "Worker tulis log realtime",
  "Clone atau pull repo",
  "Checkout branch",
  "Generate .env terenkripsi",
  "Cek Docker, port, network, volume",
  "Build image dan start container",
  "Setup proxy dan SSL",
  "Health check",
  "Rollback jika aktif",
  "Status success atau failed"
];

const logEntries: { level: LogLevel; timestamp: string; message: string }[] = [
  { level: "info", timestamp: "10:00:01", message: "Validating config and deployment policy." },
  { level: "success", timestamp: "10:00:03", message: "Repository access granted for api-staging." },
  { level: "info", timestamp: "10:00:06", message: "Cloning repository branch staging." },
  { level: "debug", timestamp: "10:01:10", message: "Generated .env with 14 variables." },
  {
    level: "warning",
    timestamp: "10:01:34",
    message: "Port 3000 already reserved, using service network routing only."
  },
  { level: "info", timestamp: "10:02:11", message: "Building Docker image api-staging:b91e2d4." },
  { level: "error", timestamp: "10:02:44", message: "Traefik route is waiting for SSL challenge." }
];

const statuses: DeploymentState[] = [
  "queued",
  "validating",
  "waiting_approval",
  "preparing",
  "cloning",
  "pulling",
  "checkout",
  "generating_env",
  "checking_port",
  "creating_network",
  "creating_volume",
  "building_image",
  "starting_container",
  "configuring_proxy",
  "issuing_ssl",
  "health_checking",
  "success",
  "failed",
  "rollbacking",
  "rollback_success",
  "rollback_failed",
  "cancelled"
];

const formSections = [
  {
    index: "01",
    title: "Basic Information",
    preview: "Project Name, Description, Team / Owner, Environment",
    fields: ["Project Name *", "Description", "Team / Owner", "Environment *"]
  },
  {
    index: "02",
    title: "Repository",
    preview: "GitHub, GitLab, internal repo whitelist, branch, root directory",
    fields: [
      "Repository Provider *",
      "Repository URL *",
      "Branch *",
      "Root Directory",
      "Auto Deploy on Push"
    ]
  },
  {
    index: "03",
    title: "Build & Runtime",
    preview: "Dockerfile, Compose, prebuilt image, health check, restart policy",
    fields: [
      "Deploy Type *",
      "Dockerfile Path",
      "Docker Compose Path",
      "Internal App Port *",
      "Health Check Path",
      "Restart Policy"
    ]
  },
  {
    index: "04",
    title: "Environment Variables",
    preview: "Key-value table, secret masking, import .env, download example",
    fields: ["Key", "Value", "Secret", "Required"]
  },
  {
    index: "05",
    title: "Docker Network",
    preview: "Auto create per project plus shared proxy network",
    fields: ["Network Mode *", "Network Name", "Use Existing Network"]
  },
  {
    index: "06",
    title: "Docker Volumes",
    preview: "Named or bind volumes with read-only toggle",
    fields: ["Volume Name", "Mount Path", "Type", "Read Only"]
  },
  {
    index: "07",
    title: "Database Service",
    preview: "Optional PostgreSQL, MySQL, or Redis sidecar",
    fields: [
      "Enable Database",
      "Database Type",
      "Database Version",
      "Database Name",
      "Database User",
      "Database Password",
      "Database Volume"
    ]
  },
  {
    index: "08",
    title: "Domain, Proxy, SSL",
    preview: "Traefik, Let's Encrypt, Force HTTPS",
    fields: ["Domain/Subdomain *", "Proxy Provider *", "Enable SSL *", "Force HTTPS"]
  },
  {
    index: "09",
    title: "Deployment Policy",
    preview: "Approval, rollback, keep releases, timeout",
    fields: ["Require Approval", "Rollback on Failure", "Keep Previous Releases", "Deploy Timeout"]
  },
  {
    index: "10",
    title: "Review & Submit",
    preview: "Ringkasan akhir sebelum Create Project atau Create & Deploy",
    fields: ["Project", "Repo", "Domain", "Port", "SSL", "Database", "Rollback"]
  }
];

const envRows = [
  { key: "NODE_ENV", value: "production", secret: "No", required: "Yes" },
  { key: "DATABASE_URL", value: "********", secret: "Yes", required: "Yes" },
  { key: "JWT_SECRET", value: "********", secret: "Yes", required: "Yes" }
];

const volumeRows = [
  { name: "api-storage", mountPath: "/app/storage", type: "named", readOnly: "No" },
  { name: "postgres-data", mountPath: "/var/lib/postgresql/data", type: "named", readOnly: "No" }
];

const errorStates = [
  {
    step: "building_image",
    status: "Failed",
    reason: "Docker build failed: npm ERR! Cannot find module express",
    fix: "Cek package.json, Dockerfile, dan dependency install command."
  },
  {
    step: "starting_container",
    status: "Failed",
    reason: "Missing environment variable DATABASE_URL",
    fix: "Tambahkan DATABASE_URL di menu Environment."
  },
  {
    step: "configuring_proxy",
    status: "Failed",
    reason: "Domain already used by another project",
    fix: "Gunakan domain lain atau hapus domain lama."
  },
  {
    step: "issuing_ssl",
    status: "Warning / Failed",
    reason: "Let's Encrypt challenge failed",
    fix: "Pastikan DNS, port 80/443, dan mode proxy Cloudflare sudah benar."
  }
];

const roleRows = [
  { role: "developer", scope: "Create project, deploy non-prod, lihat log" },
  { role: "reviewer", scope: "Approve production deployment" },
  { role: "ops", scope: "Manage server, domain, secret, worker policy" },
  { role: "platform-admin", scope: "Full access + audit + settings" }
];

const auditRows = [
  {
    time: "2026-04-29 09:41",
    user: "fauzan.admin",
    action: "deployment.created",
    resource: "DEP-1024",
    metadata: "project=api-staging branch=staging"
  },
  {
    time: "2026-04-29 09:43",
    user: "salsa.reviewer",
    action: "approval.approved",
    resource: "APR-184",
    metadata: "deployment=DEP-1024"
  },
  {
    time: "2026-04-29 09:45",
    user: "ubuntu-worker-01",
    action: "proxy.configured",
    resource: "api-staging.company.com",
    metadata: "provider=traefik ssl=enabled"
  }
];

const apiGroups = [
  {
    title: "Auth",
    endpoints: ["POST /api/auth/login", "POST /api/auth/logout", "GET /api/auth/me"]
  },
  {
    title: "Projects",
    endpoints: [
      "GET /api/projects",
      "POST /api/projects",
      "GET /api/projects/:id",
      "PATCH /api/projects/:id",
      "DELETE /api/projects/:id"
    ]
  },
  {
    title: "Deployments",
    endpoints: [
      "POST /api/projects/:id/deploy",
      "POST /api/projects/:id/redeploy",
      "POST /api/projects/:id/rollback",
      "POST /api/projects/:id/restart",
      "POST /api/projects/:id/stop",
      "GET /api/projects/:id/deployments",
      "GET /api/deployments/:id"
    ]
  },
  {
    title: "Logs & Approval",
    endpoints: [
      "GET /api/deployments/:id/logs",
      "GET /api/deployments/:id/logs/stream",
      "GET /api/approvals",
      "POST /api/approvals/:id/approve",
      "POST /api/approvals/:id/reject"
    ]
  },
  {
    title: "Env & Webhooks",
    endpoints: [
      "GET /api/projects/:id/env",
      "POST /api/projects/:id/env",
      "PATCH /api/projects/:id/env/:envId",
      "DELETE /api/projects/:id/env/:envId",
      "POST /api/webhooks/github",
      "POST /api/webhooks/gitlab"
    ]
  }
];

const architectureModules = [
  "auth",
  "users",
  "teams",
  "projects",
  "deployments",
  "deployment-logs",
  "environments",
  "servers",
  "domains",
  "secrets",
  "approvals",
  "audit-logs",
  "docker",
  "git",
  "proxy",
  "webhooks"
];

const workerSteps = [
  "validate-config.step.ts",
  "prepare-folder.step.ts",
  "clone-repo.step.ts",
  "checkout-branch.step.ts",
  "generate-env.step.ts",
  "check-port.step.ts",
  "setup-network.step.ts",
  "setup-volume.step.ts",
  "build-image.step.ts",
  "start-container.step.ts",
  "configure-proxy.step.ts",
  "issue-ssl.step.ts",
  "health-check.step.ts",
  "rollback.step.ts"
];

const ubuntuPaths = [
  "/srv/internal-deployer/projects/api-staging/repo",
  "/srv/internal-deployer/projects/api-staging/.env",
  "/srv/internal-deployer/projects/api-staging/docker-compose.generated.yml",
  "/srv/internal-deployer/projects/api-staging/releases",
  "/srv/internal-deployer/logs",
  "/srv/internal-deployer/scripts",
  "/srv/internal-deployer/proxy",
  "/srv/internal-deployer/backups"
];

const schemaCards = [
  { table: "users", fields: "id, name, email, password_hash, role, is_active, created_at" },
  { table: "teams", fields: "id, name, description, created_at" },
  { table: "team_members", fields: "id, team_id, user_id, role, created_at" },
  { table: "servers", fields: "id, name, host, ip_address, ssh_user, status, docker_enabled" },
  { table: "projects", fields: "id, team_id, server_id, name, slug, repo_url, deploy_type, internal_port" },
  { table: "project_domains", fields: "id, project_id, domain, ssl_enabled, force_https, proxy_provider" },
  { table: "project_env_vars", fields: "id, project_id, key, encrypted_value, is_secret, is_required" },
  { table: "docker_networks", fields: "id, project_id, name, mode, is_external" },
  { table: "docker_volumes", fields: "id, project_id, name, mount_path, type, read_only" },
  { table: "databases", fields: "id, project_id, db_type, db_version, db_name, encrypted_password" },
  { table: "deployments", fields: "id, project_id, server_id, deployment_number, branch, status, trigger_type" },
  { table: "deployment_logs", fields: "id, deployment_id, level, step, message, metadata, created_at" },
  { table: "approvals", fields: "id, deployment_id, requested_by, approved_by, status, approved_at" },
  { table: "audit_logs", fields: "id, user_id, action, resource_type, resource_id, metadata, created_at" },
  { table: "webhooks", fields: "id, project_id, provider, secret, branch_filter, enabled" }
];

const securityChecklist = [
  "Login dan RBAC wajib aktif di semua endpoint.",
  "HTTPS, CSRF protection, rate limit, dan input validation di gateway API.",
  "Secret harus dienkripsi, tidak boleh muncul di UI log atau audit metadata.",
  "Jangan pernah jalankan shell command langsung dari input user.",
  "Whitelist repository provider dan domain uniqueness check sebelum deploy.",
  "Docker socket tidak boleh diekspos ke publik, backup database dan firewall wajib ada."
];

const mvpPhases = [
  "Phase 1: Login, Create Project, Deploy, Redeploy, Realtime Logs, Deployment History, Env Manager, Docker Compose, Traefik, SSL, Basic Rollback.",
  "Phase 2: Roles, Production Approval, GitHub/GitLab Webhook, Audit Logs, Server Metrics, Backup, Domain Manager.",
  "Phase 3: Multi-server worker, Image Registry, Vulnerability Scan, Blue-green Deploy, Canary Deploy, SSO, Kubernetes Support."
];

const projectPayload = `{
  "name": "api-staging",
  "teamId": "team-id",
  "serverId": "server-id",
  "repoProvider": "github",
  "repoUrl": "git@github.com:company/api.git",
  "defaultBranch": "staging",
  "rootDirectory": "/",
  "deployType": "docker-compose",
  "composeFilePath": "docker-compose.yml",
  "internalPort": 3000,
  "healthCheckPath": "/health",
  "domain": "api-staging.company.com",
  "sslEnabled": true,
  "forceHttps": true
}`;

const generatedCompose = `services:
  app:
    build:
      context: ./repo
      dockerfile: Dockerfile
    container_name: api-staging-app
    restart: always
    env_file:
      - .env
    networks:
      - api-staging-network
      - proxy
    volumes:
      - api-storage:/app/storage
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.api-staging.rule=Host(\`api-staging.company.com\`)"
      - "traefik.http.services.api-staging.loadbalancer.server.port=3000"

  db:
    image: postgres:16
    container_name: api-staging-db
    restart: always
    networks:
      - api-staging-network

networks:
  api-staging-network:
  proxy:
    external: true`;

const pageMeta: Record<SidebarItem, { kicker: string; title: string; description: string }> = {
  Dashboard: {
    kicker: "Control Center",
    title: "Observability and queue status for the full deployment lifecycle.",
    description: "Ringkasan project, deploy terbaru, kesehatan server, dan pipeline worker Ubuntu."
  },
  Projects: {
    kicker: "Project Catalog",
    title: "Project registry dan form konfigurasi deploy yang lengkap.",
    description: "Semua input utama ada di sini: repo, runtime, env, volume, database, domain, dan policy."
  },
  Deployments: {
    kicker: "Execution Flow",
    title: "Realtime logs, state machine, dan error handling deploy.",
    description: "Fokus pada job queue, progress step, rollback, dan panduan perbaikan saat deploy gagal."
  },
  Environments: {
    kicker: "Runtime Config",
    title: "Environment variables, review summary, dan kebijakan release.",
    description: "Masking secret, import .env, required variable check, dan ringkasan submit."
  },
  Servers: {
    kicker: "Worker Fleet",
    title: "Server Ubuntu, direktori kerja, worker steps, dan kapasitas deploy.",
    description: "Menjelaskan bagaimana backend, Redis, dan worker berinteraksi dengan Docker dan proxy."
  },
  Domains: {
    kicker: "Routing Layer",
    title: "Domain mapping, Traefik proxy, SSL, dan compose output.",
    description: "Atur subdomain, HTTPS redirect, dan generated Docker Compose per project."
  },
  Secrets: {
    kicker: "Secret Governance",
    title: "Enkripsi, redaction policy, dan keamanan input sensitif.",
    description: "Semua rahasia runtime harus dimask, dienkripsi, dan dipisah dari log deployment."
  },
  "Users & Roles": {
    kicker: "Access Control",
    title: "RBAC dan approval workflow untuk production deployment.",
    description: "Pisahkan developer, reviewer, ops, dan admin agar deploy lebih aman."
  },
  "Audit Logs": {
    kicker: "Traceability",
    title: "Audit event dan API surface untuk pelacakan semua aksi.",
    description: "Semua perubahan penting dicatat: login, deploy, approval, secret, domain, dan policy."
  },
  Settings: {
    kicker: "Platform Blueprint",
    title: "Arsitektur backend, database schema, API, dan roadmap MVP.",
    description: "Halaman referensi desain lengkap untuk implementasi backend NestJS dan worker Ubuntu."
  }
};

const apiBaseUrl = (
  import.meta.env.VITE_API_URL ??
  import.meta.env.VITE_AGENT_URL ??
  `${window.location.protocol}//${window.location.hostname}:5050`
).replace(/\/$/, "");

export default function App() {
  const [activePage, setActivePage] = useState<SidebarItem>("Dashboard");
  const [selectedProject, setSelectedProject] = useState<ProjectRecord>(projects[0]);
  const [selectedStatus, setSelectedStatus] = useState<DeploymentState>("starting_container");
  const [logFilter, setLogFilter] = useState<"all" | LogLevel>("all");
  const [dashboardData, setDashboardData] = useState<DashboardSummary | null>(null);
  const [projectRows, setProjectRows] = useState<ProjectSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedProjectDetail, setSelectedProjectDetail] = useState<ProjectDetail | null>(null);
  const [serverRows, setServerRows] = useState<ServerRecord[]>([]);
  const [apiHealth, setApiHealth] = useState<HealthResponse | null>(null);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [apiError, setApiError] = useState<string | null>(null);
  const [deploymentLogs, setDeploymentLogs] = useState<DeploymentLogRecord[]>([]);
  const [currentDeployment, setCurrentDeployment] = useState<DeploymentRecord | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  useEffect(() => {
    void loadInitialData();
  }, []);

  useEffect(() => {
    if (!selectedProjectId) {
      return;
    }

    void loadProjectDetail(selectedProjectId);
  }, [selectedProjectId]);

  useEffect(() => {
    const deploymentId = dashboardData?.recentDeployments[0]?.id;
    if (!deploymentId) {
      return;
    }

    void loadDeployment(deploymentId);
  }, [dashboardData?.recentDeployments]);

  const visibleLogs = useMemo(
    () => {
      const source = deploymentLogs.length
        ? deploymentLogs.map((entry) => ({
            level: entry.level,
            timestamp: new Date(entry.createdAt).toLocaleTimeString(),
            message: entry.message
          }))
        : logEntries;
      return logFilter === "all" ? source : source.filter((entry) => entry.level === logFilter);
    },
    [deploymentLogs, logFilter]
  );

  const dashboardMetricCards = dashboardData
    ? [
        { label: "Total Projects", value: String(dashboardData.totalProjects), note: "Stored in MySQL", tone: "blue" },
        { label: "Running Apps", value: String(dashboardData.runningApps), note: "Latest active services", tone: "green" },
        { label: "Failed Deployments", value: String(dashboardData.failedDeployments), note: "Need follow-up", tone: "red" },
        { label: "Pending Approvals", value: String(dashboardData.pendingApprovals), note: "Production only", tone: "amber" }
      ]
    : dashboardMetrics;

  const recentDeploymentRows = dashboardData
    ? dashboardData.recentDeployments.map((item) => ({
        project: item.projectName,
        branch: item.branch,
        status: item.status,
        time: item.timeLabel,
        commit: item.commitHash ?? "-",
        server: item.serverName ?? "-"
      }))
    : recentDeployments;

  const projectTableRows: ProjectRecord[] = projectRows.length
    ? projectRows.map((project) => ({
        name: project.name,
        environment: project.environment,
        domain: project.domain ?? "-",
        branch: project.branch,
        status:
          project.status.toLowerCase() === "failed"
            ? "Failed"
            : project.status.toLowerCase() === "stopped"
              ? "Stopped"
              : "Running",
        lastDeploy: project.lastDeployAt ? new Date(project.lastDeployAt).toLocaleString() : "-",
        owner: project.owner ?? "-",
        server: project.serverName ?? "-"
      }))
    : projects;

  const healthMetrics = [
    { label: "CPU Usage", value: dashboardData?.cpuUsage ?? serverMetrics[0].value },
    { label: "RAM Usage", value: dashboardData?.ramUsage ?? serverMetrics[1].value },
    { label: "Disk Usage", value: dashboardData?.diskUsage ?? serverMetrics[2].value }
  ];

  const effectiveProject = selectedProjectDetail
    ? {
        status: selectedProjectDetail.status,
        currentVersion: selectedProjectDetail.currentVersion ?? "-",
        branch: selectedProjectDetail.branch,
        commitHash: selectedProjectDetail.commitHash ?? "-",
        domain: selectedProjectDetail.domain ?? "-",
        server: selectedProjectDetail.serverName ?? "-",
        containerName: selectedProjectDetail.containerName ?? `${selectedProjectDetail.slug}-app`,
        lastDeploy: selectedProjectDetail.lastDeployAt ? new Date(selectedProjectDetail.lastDeployAt).toLocaleString() : "-"
      }
    : {
        status: selectedProject.status,
        currentVersion: "release-2026.04.29",
        branch: selectedProject.branch,
        commitHash: "b91e2d4f03",
        domain: selectedProject.domain,
        server: selectedProject.server,
        containerName: `${selectedProject.name}-app`,
        lastDeploy: `${selectedProject.lastDeploy} WIB`
      };

  async function loadInitialData() {
    try {
      const [health, summary, projectsData, serversData, approvalsData] = await Promise.all([
        fetchJson<HealthResponse>("/health"),
        fetchJson<DashboardSummary>("/api/dashboard/summary"),
        fetchJson<ProjectSummary[]>("/api/projects"),
        fetchJson<ServerRecord[]>("/api/servers"),
        fetchJson<any[]>("/api/approvals")
      ]);

      setApiHealth(health);
      setDashboardData(summary);
      setProjectRows(projectsData);
      setServerRows(serversData);
      setPendingApprovalsCount(approvalsData.filter((item) => item.status === "pending").length);
      setApiError(null);

      if (projectsData[0]) {
        setSelectedProjectId(projectsData[0].id);
        setSelectedProject({
          name: projectsData[0].name,
          environment: projectsData[0].environment,
          domain: projectsData[0].domain ?? "-",
          branch: projectsData[0].branch,
          status: "Running",
          lastDeploy: projectsData[0].lastDeployAt ? new Date(projectsData[0].lastDeployAt).toLocaleString() : "-",
          owner: projectsData[0].owner ?? "-",
          server: projectsData[0].serverName ?? "-"
        });
      }
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Failed to reach backend API.");
    }
  }

  async function loadProjectDetail(projectId: string) {
    try {
      const detail = await fetchJson<ProjectDetail>(`/api/projects/${projectId}`);
      setSelectedProjectDetail(detail);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Failed to load project detail.");
    }
  }

  async function loadDeployment(deploymentId: string) {
    try {
      const detail = await fetchJson<DeploymentRecord & { logs: DeploymentLogRecord[] }>(`/api/deployments/${deploymentId}`);
      setCurrentDeployment(detail);
      setSelectedStatus((statuses.includes(detail.status as DeploymentState) ? detail.status : "queued") as DeploymentState);
      setDeploymentLogs(detail.logs);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Failed to load deployment.");
    }
  }

  async function handleDeploy(projectName: string) {
    const project = projectRows.find((item) => item.name === projectName);
    if (!project) {
      return;
    }

    try {
      const deployment = await postJson<DeploymentRecord & { logs: DeploymentLogRecord[] }>(
        `/api/projects/${project.id}/deploy`,
        {}
      );
      setActionMessage(`Deployment #${deployment.deploymentNumber} queued for ${project.name}.`);
      setActivePage("Deployments");
      await Promise.all([loadDeployment(deployment.id), loadInitialData()]);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Deploy action failed.");
    }
  }

  return (
    <main className="platform-shell">
      <aside className="sidebar">
        <div className="brand-block">
          <p className="brand-kicker">Internal Platform</p>
          <h1>Deploy Center</h1>
          <p>Dashboard internal untuk deploy aplikasi ke Ubuntu dengan Docker, proxy, SSL, queue, dan audit.</p>
        </div>

        <nav className="sidebar-nav">
          {sidebarItems.map((item) => (
            <button
              key={item}
              type="button"
              className={activePage === item ? "nav-item active" : "nav-item"}
              onClick={() => setActivePage(item)}
            >
              <span>{item}</span>
              {item === "Deployments" && <strong>18</strong>}
              {item === "Secrets" && <strong>34</strong>}
              {item === "Audit Logs" && <strong>128</strong>}
            </button>
          ))}
        </nav>

        <section className="sidebar-foot">
          <span>Worker Queue</span>
          <strong>{apiHealth?.workerMode === "redis" ? "Redis worker mode" : "Inline local mode"}</strong>
          <p>{apiHealth?.queue.detail ?? "Queue status will appear after backend health check succeeds."}</p>
        </section>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <label className="search-box">
            <span>Search</span>
            <input type="text" placeholder="Search project, domain, deployment ID, audit action" />
          </label>

          <div className="topbar-actions">
            <div className="chip">{apiHealth?.mysql.available ? "MySQL connected" : "MySQL offline"}</div>
            <div className="chip">{pendingApprovalsCount} approvals</div>
            <div className="profile-card">
              <strong>Fauzan Admin</strong>
              <span>platform-admin</span>
            </div>
          </div>
        </header>

        <section className="page-body">
          <section className="page-heading">
            <div>
              <p className="section-kicker">{pageMeta[activePage].kicker}</p>
              <h2>{pageMeta[activePage].title}</h2>
              <p>
                {pageMeta[activePage].description}
                {apiError ? ` API error: ${apiError}` : ""}
                {actionMessage ? ` ${actionMessage}` : ""}
              </p>
            </div>

            <div className="heading-actions">
              <button type="button" className="ghost-button">
                Export Spec
              </button>
              <button type="button" className="primary-button" onClick={() => setActivePage("Projects")}>
                Create & Deploy
              </button>
            </div>
          </section>

          {activePage === "Dashboard" && (
            <>
              <section className="metrics-grid">
                {dashboardMetricCards.map((metric) => (
                  <article key={metric.label} className={`metric-card tone-${metric.tone}`}>
                    <span>{metric.label}</span>
                    <strong>{metric.value}</strong>
                    <p>{metric.note}</p>
                  </article>
                ))}
              </section>

              <section className="content-grid">
                <article className="panel panel-wide">
                  <PanelHead kicker="Dashboard" title="Recent deployments" />
                  <DataTable
                    headers={["Project", "Branch", "Status", "Commit", "Server", "Time"]}
                    rows={recentDeploymentRows.map((item) => [
                      item.project,
                      item.branch,
                      <span className={`status-pill ${item.status}`} key={`${item.project}-status`}>
                        {item.status}
                      </span>,
                      item.commit,
                      item.server,
                      item.time
                    ])}
                  />
                </article>

                <article className="panel">
                  <PanelHead kicker="Server Health" title="Primary Ubuntu Worker" />
                  <div className="health-stack">
                    {healthMetrics.map((metric) => (
                      <HealthBar key={metric.label} label={metric.label} value={metric.value} />
                    ))}
                  </div>
                  <div className="server-facts">
                    <Fact label="Docker" value={serverRows[0]?.dockerEnabled ? "healthy" : "unknown"} />
                    <Fact label="Proxy" value={serverRows[0]?.proxyEnabled ? "Traefik" : "disabled"} />
                    <Fact label="SSL" value="Let's Encrypt" />
                    <Fact label="Queue" value={apiHealth?.workerMode === "redis" ? "redis mode" : "inline mode"} />
                  </div>
                </article>
              </section>

              <section className="content-grid">
                <article className="panel panel-wide">
                  <PanelHead kicker="Architecture Flow" title="Developer to worker lifecycle" />
                  <div className="architecture-flow">
                    {[
                      "Developer isi form",
                      "Backend validasi RBAC + input",
                      "Job masuk Redis queue",
                      "Worker Ubuntu deploy Docker",
                      "Proxy + SSL aktif",
                      "Log realtime tampil",
                      "Status success / failed / rollback"
                    ].map((item) => (
                      <div key={item} className="flow-node">
                        {item}
                      </div>
                    ))}
                  </div>
                </article>

                <article className="panel">
                  <PanelHead kicker="Platform Modules" title="Backend + worker scope" />
                  <div className="pill-grid">
                    {architectureModules.concat(["bullmq", "socket.io / sse", "traefik", "docker compose"]).map((item) => (
                      <span key={item} className="tag">
                        {item}
                      </span>
                    ))}
                  </div>
                </article>
              </section>
            </>
          )}

          {activePage === "Projects" && (
            <>
              <section className="content-grid">
                <article className="panel panel-wide">
                  <PanelHead
                    kicker="Projects"
                    title="Operational project list"
                    actions={
                      <div className="inline-actions">
                        <button type="button" className="ghost-button">
                          New Project
                        </button>
                        <button type="button" className="primary-button" onClick={() => setActivePage("Environments")}>
                          Review Config
                        </button>
                      </div>
                    }
                  />
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Project Name</th>
                          <th>Environment</th>
                          <th>Domain</th>
                          <th>Branch</th>
                          <th>Status</th>
                          <th>Last Deploy</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                    {projectTableRows.map((project) => (
                      <tr key={project.name}>
                        <td>
                              <button
                                type="button"
                                className="row-link"
                                onClick={() => {
                                  setSelectedProject(project);
                                  const resolved = projectRows.find((item) => item.name === project.name);
                                  setSelectedProjectId(resolved?.id ?? null);
                                }}
                              >
                                {project.name}
                              </button>
                            </td>
                            <td>{project.environment}</td>
                            <td>{project.domain}</td>
                            <td>{project.branch}</td>
                            <td>
                              <span className={`status-pill ${project.status.toLowerCase()}`}>{project.status}</span>
                            </td>
                            <td>{project.lastDeploy}</td>
                            <td>
                              <div className="action-row">
                                {["Deploy", "Redeploy", "Logs", "Settings", "Stop", "Restart", "Rollback"].map(
                                  (action) => (
                                    <button
                                      key={action}
                                      type="button"
                                      className="mini-button"
                                      onClick={() => {
                                        if (action === "Deploy" || action === "Redeploy") {
                                          void handleDeploy(project.name);
                                        } else if (action === "Logs") {
                                          setActivePage("Deployments");
                                        }
                                      }}
                                    >
                                      {action}
                                    </button>
                                  )
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>

                <article className="panel">
                  <PanelHead kicker="Project Detail" title={selectedProjectDetail?.name ?? selectedProject.name} />
                  <div className="detail-tabs">
                    {["Overview", "Deployments", "Logs", "Environment", "Docker", "Domain & SSL", "Settings", "Audit"].map(
                      (tab) => (
                        <span key={tab} className={tab === "Overview" ? "detail-tab active" : "detail-tab"}>
                          {tab}
                        </span>
                      )
                    )}
                  </div>
                  <div className="detail-grid">
                    <Fact label="Status" value={effectiveProject.status} />
                    <Fact label="Current Version" value={effectiveProject.currentVersion} />
                    <Fact label="Branch" value={effectiveProject.branch} />
                    <Fact label="Commit Hash" value={effectiveProject.commitHash} />
                    <Fact label="Domain" value={effectiveProject.domain} />
                    <Fact label="Server" value={effectiveProject.server} />
                    <Fact label="Container Name" value={effectiveProject.containerName} />
                    <Fact label="Last Deploy" value={effectiveProject.lastDeploy} />
                  </div>
                  <div className="action-row">
                    {["Redeploy", "Restart", "Stop", "Rollback", "Open App"].map((action) => (
                      <button key={action} type="button" className="mini-button strong">
                        {action}
                      </button>
                    ))}
                  </div>
                </article>
              </section>

              <section className="content-grid">
                <article className="panel panel-wide">
                  <PanelHead kicker="Create Project" title="Primary deployment form" />
                  <div className="form-stack">
                    {formSections.map((section) => (
                      <FormSection key={section.index} {...section} />
                    ))}
                  </div>
                </article>

                <article className="panel">
                  <PanelHead kicker="Validation Rules" title="Backend guardrails" />
                  <ul className="rule-list">
                    <li>Repo URL hanya boleh GitHub, GitLab, atau internal whitelist.</li>
                    <li>Branch tidak boleh mengandung shell token atau command separator.</li>
                    <li>Root directory tidak boleh keluar dari repo root.</li>
                    <li>Deploy type wajib sinkron dengan path Dockerfile atau Compose.</li>
                    <li>Internal port, domain, volume, dan network harus lolos validasi sebelum queue.</li>
                    <li>Secret terenkripsi, masked di UI, dan di-redact dari log worker.</li>
                  </ul>
                </article>
              </section>
            </>
          )}

          {activePage === "Deployments" && (
            <>
              <section className="content-grid">
                <article className="panel">
                  <div className="panel-head">
                    <div>
                      <p className="panel-kicker">Deployment Logs</p>
                      <h3>Deployment #{currentDeployment?.deploymentNumber ? `DEP-${String(currentDeployment.deploymentNumber).padStart(4, "0")}` : "DEP-1024"}</h3>
                    </div>
                    <span className={`status-pill ${currentDeployment?.status ?? "running"}`}>{currentDeployment?.status ?? "running"}</span>
                  </div>
                  <div className="step-list">
                    {deploymentSteps.map((step) => (
                      <div key={step.name} className={`step-item ${step.state}`}>
                        <span>{step.state === "done" ? "OK" : step.state === "current" ? "IN" : "..."}</span>
                        <strong>{step.name}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="filter-row">
                    {["all", "info", "success", "warning", "error", "debug"].map((filter) => (
                      <button
                        key={filter}
                        type="button"
                        className={logFilter === filter ? "filter-chip active" : "filter-chip"}
                        onClick={() => setLogFilter(filter as "all" | LogLevel)}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>
                  <div className="log-console">
                    {visibleLogs.map((entry) => (
                      <div key={`${entry.timestamp}-${entry.message}`} className={`log-line ${entry.level}`}>
                        <span>[{entry.timestamp}]</span>
                        <strong>{entry.level}</strong>
                        <p>{entry.message}</p>
                      </div>
                    ))}
                  </div>
                </article>

                <article className="panel">
                  <PanelHead kicker="Deployment Status" title="Detailed state machine" />
                  <label className="status-select">
                    <span>Preview status</span>
                    <select
                      value={selectedStatus}
                      onChange={(event) => setSelectedStatus(event.target.value as DeploymentState)}
                    >
                      {statuses.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="status-preview">
                    <span>Current lifecycle state</span>
                    <strong>{selectedStatus}</strong>
                    <p>Backend update record deployment, stream log realtime, dan jalankan rollback saat policy mengizinkan.</p>
                  </div>
                  <div className="tag-cloud">
                    {statuses.map((status) => (
                      <span key={status} className={status === selectedStatus ? "tag active" : "tag"}>
                        {status}
                      </span>
                    ))}
                  </div>
                </article>
              </section>

              <section className="content-grid">
                <article className="panel panel-wide">
                  <PanelHead kicker="Flow Detail" title="End-to-end deployment sequence" />
                  <div className="timeline-list">
                    {deploymentFlow.map((item, index) => (
                      <div key={item} className="timeline-row">
                        <span>{String(index + 1).padStart(2, "0")}</span>
                        <p>{item}</p>
                      </div>
                    ))}
                  </div>
                </article>

                <article className="panel">
                  <PanelHead kicker="Error Handling" title="UI failure guidance" />
                  <div className="stack-list">
                    {errorStates.map((item) => (
                      <div key={item.step} className="info-card">
                        <strong>{item.step}</strong>
                        <span>{item.status}</span>
                        <p>{item.reason}</p>
                        <small>{item.fix}</small>
                      </div>
                    ))}
                  </div>
                </article>
              </section>
            </>
          )}

          {activePage === "Environments" && (
            <section className="content-grid">
              <article className="panel panel-wide">
                <PanelHead kicker="Environment Variables" title="Key-value manager" />
                <div className="inline-actions">
                  <button type="button" className="mini-button strong">
                    Add Variable
                  </button>
                  <button type="button" className="mini-button">
                    Import .env
                  </button>
                  <button type="button" className="mini-button">
                    Download Example .env
                  </button>
                </div>
                <DataTable
                  headers={["Key", "Value", "Secret", "Required"]}
                  rows={envRows.map((row) => [row.key, row.value, row.secret, row.required])}
                />
                <div className="info-grid">
                  <div className="info-card">
                    <strong>Masking rule</strong>
                    <p>Nilai secret selalu tampil sebagai `********` dan tidak pernah masuk realtime log.</p>
                  </div>
                  <div className="info-card">
                    <strong>Encryption rule</strong>
                    <p>Secret disimpan sebagai `encrypted_value`, bukan plaintext `.env` di database.</p>
                  </div>
                  <div className="info-card">
                    <strong>Validation rule</strong>
                    <p>Variable required divalidasi sebelum container start untuk menghindari crash loop.</p>
                  </div>
                </div>
              </article>

              <article className="panel">
                <PanelHead kicker="Review & Submit" title="Final summary before queue" />
                <div className="summary-list">
                  <SummaryRow label="Project" value={selectedProjectDetail?.name ?? "api-staging"} />
                  <SummaryRow label="Repo" value={selectedProjectDetail?.repoUrl ?? "git@github.com:company/api.git"} />
                  <SummaryRow label="Branch" value={selectedProjectDetail?.branch ?? "staging"} />
                  <SummaryRow label="Domain" value={selectedProjectDetail?.domain ?? "api-staging.company.com"} />
                  <SummaryRow label="Port" value={String(selectedProjectDetail?.internalPort ?? 3000)} />
                  <SummaryRow label="SSL" value={selectedProjectDetail?.domainConfig?.sslEnabled ? "Enabled" : "Disabled"} />
                  <SummaryRow label="Database" value={selectedProjectDetail?.database?.type ? `${selectedProjectDetail.database.type} ${selectedProjectDetail.database.version ?? ""}`.trim() : "PostgreSQL 16"} />
                  <SummaryRow label="Rollback" value={selectedProjectDetail?.policy.rollbackOnFailure ? "Enabled" : "Disabled"} />
                </div>
                <div className="action-row">
                  <button type="button" className="ghost-button">
                    Create Project
                  </button>
                  <button type="button" className="primary-button" onClick={() => setActivePage("Deployments")}>
                    Create & Deploy
                  </button>
                </div>
                <div className="checklist-block">
                  <h4>Deployment Policy</h4>
                  <ul className="rule-list compact">
                    <li>Require Approval: Yes, only production.</li>
                    <li>Rollback on Failure: Yes.</li>
                    <li>Keep Previous Releases: 5.</li>
                    <li>Deploy Timeout: 10 minutes.</li>
                  </ul>
                </div>
              </article>
            </section>
          )}

          {activePage === "Servers" && (
            <>
              <section className="content-grid">
                <article className="panel panel-wide">
                  <PanelHead kicker="Worker Structure" title="Ubuntu deployment worker layout" />
                  <div className="pill-grid">
                    {workerSteps.map((step) => (
                      <span key={step} className="tag">
                        {step}
                      </span>
                    ))}
                  </div>
                  <div className="code-map">
                    <div>
                      <span>Services</span>
                      <div className="pill-grid">
                        {["git.service.ts", "docker.service.ts", "proxy.service.ts", "log.service.ts", "shell.service.ts"].map(
                          (service) => (
                            <span key={service} className="tag">
                              {service}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                    <div>
                      <span>Ubuntu folders</span>
                      <div className="stack-list">
                        {ubuntuPaths.map((pathItem) => (
                          <div key={pathItem} className="path-row">
                            {pathItem}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </article>

                <article className="panel">
                  <PanelHead kicker="Servers" title="Target host inventory" />
                  <div className="stack-list">
                    {[
                      "ubuntu-worker-01 | 10.10.0.11 | active | docker enabled",
                      "ubuntu-worker-02 | 10.10.0.12 | active | proxy enabled",
                      "ubuntu-worker-03 | 10.10.0.13 | standby | queue draining"
                    ].map((item) => (
                      <div key={item} className="info-card">
                        <strong>{item}</strong>
                        <p>SSH user `deployer`, Traefik join network `proxy`, metrics sampled every 30s.</p>
                      </div>
                    ))}
                  </div>
                </article>
              </section>
            </>
          )}

          {activePage === "Domains" && (
            <section className="content-grid">
              <article className="panel panel-wide">
                <PanelHead kicker="Domain & SSL" title="Routing policy" />
                <div className="info-grid">
                  <div className="info-card">
                    <strong>Domain/Subdomain</strong>
                    <p>`api-staging.company.com` dengan uniqueness check sebelum proxy config.</p>
                  </div>
                  <div className="info-card">
                    <strong>Proxy Provider</strong>
                    <p>Traefik sebagai default provider untuk auto-routing container berbasis label.</p>
                  </div>
                  <div className="info-card">
                    <strong>Enable SSL</strong>
                    <p>Let's Encrypt aktif, Force HTTPS direkomendasikan untuk semua environment publik.</p>
                  </div>
                </div>
                <div className="code-block">
                  <pre>{generatedCompose}</pre>
                </div>
              </article>

              <article className="panel">
                <PanelHead kicker="Network & Volume" title="Project connectivity" />
                <DataTable
                  headers={["Volume Name", "Mount Path", "Type", "Read Only"]}
                  rows={volumeRows.map((row) => [row.name, row.mountPath, row.type, row.readOnly])}
                />
                <div className="checklist-block">
                  <h4>Network Strategy</h4>
                  <ul className="rule-list compact">
                    <li>Setiap project punya network sendiri.</li>
                    <li>Semua aplikasi publik ikut join ke network `proxy`.</li>
                    <li>Mode bisa `auto`, `existing`, atau `shared proxy network`.</li>
                  </ul>
                </div>
              </article>
            </section>
          )}

          {activePage === "Secrets" && (
            <section className="content-grid">
              <article className="panel panel-wide">
                <PanelHead kicker="Secret Policy" title="Encryption and redaction" />
                <div className="info-grid">
                  {[
                    "Secret harus terenkripsi sebelum disimpan ke PostgreSQL.",
                    "Secret tidak boleh muncul di log build, container, proxy, atau audit.",
                    "UI hanya boleh menampilkan placeholder `********` untuk nilai sensitif.",
                    "Worker harus generate file env sementara lalu hapus atau amankan setelah deploy.",
                    "Tidak ada raw command execution dari input repository, branch, path, atau env value."
                  ].map((item) => (
                    <div key={item} className="info-card">
                      <p>{item}</p>
                    </div>
                  ))}
                </div>
              </article>

              <article className="panel">
                <PanelHead kicker="Security Checklist" title="Mandatory controls" />
                <ul className="rule-list">
                  {securityChecklist.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>
            </section>
          )}

          {activePage === "Users & Roles" && (
            <section className="content-grid">
              <article className="panel panel-wide">
                <PanelHead kicker="RBAC" title="User roles and permissions" />
                <DataTable
                  headers={["Role", "Capability"]}
                  rows={roleRows.map((row) => [row.role, row.scope])}
                />
              </article>

              <article className="panel">
                <PanelHead kicker="Approvals" title="Production deployment workflow" />
                <div className="timeline-list">
                  {[
                    "Production project menandai `require approval`.",
                    "Backend buat record approval dengan status `pending`.",
                    "Reviewer approve atau reject lewat `/api/approvals/:id/*`.",
                    "Jika approve, worker lanjut dari `waiting_approval` ke `preparing`.",
                    "Semua aksi approval masuk audit log."
                  ].map((item, index) => (
                    <div key={item} className="timeline-row">
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      <p>{item}</p>
                    </div>
                  ))}
                </div>
              </article>
            </section>
          )}

          {activePage === "Audit Logs" && (
            <>
              <section className="content-grid">
                <article className="panel panel-wide">
                  <PanelHead kicker="Audit Trail" title="Event log" />
                  <DataTable
                    headers={["Time", "User", "Action", "Resource", "Metadata"]}
                    rows={auditRows.map((row) => [row.time, row.user, row.action, row.resource, row.metadata])}
                  />
                </article>

                <article className="panel">
                  <PanelHead kicker="Tracked Actions" title="Coverage" />
                  <div className="pill-grid">
                    {[
                      "auth.login",
                      "project.created",
                      "project.updated",
                      "deployment.created",
                      "deployment.rollback",
                      "approval.approved",
                      "secret.updated",
                      "domain.changed",
                      "settings.updated"
                    ].map((item) => (
                      <span key={item} className="tag">
                        {item}
                      </span>
                    ))}
                  </div>
                </article>
              </section>

              <section className="panel">
                <PanelHead kicker="API Surface" title="Core endpoints" />
                <div className="api-grid">
                  {apiGroups.map((group) => (
                    <div key={group.title} className="api-card">
                      <strong>{group.title}</strong>
                      {group.endpoints.map((endpoint) => (
                        <span key={endpoint}>{endpoint}</span>
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {activePage === "Settings" && (
            <>
              <section className="content-grid">
                <article className="panel panel-wide">
                  <PanelHead kicker="Backend Blueprint" title="NestJS + PostgreSQL + Redis + Worker" />
                  <div className="code-map">
                    <div>
                      <span>Backend modules</span>
                      <div className="pill-grid">
                        {architectureModules.map((module) => (
                          <span key={module} className="tag">
                            {module}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div>
                      <span>Core stack</span>
                      <div className="pill-grid">
                        {["NestJS", "PostgreSQL", "Redis + BullMQ", "Socket.io / SSE", "Node.js Worker", "Traefik", "Docker Compose"].map(
                          (item) => (
                            <span key={item} className="tag">
                              {item}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="code-block">
                    <pre>{projectPayload}</pre>
                  </div>
                </article>

                <article className="panel">
                  <PanelHead kicker="MVP Roadmap" title="Build in phases" />
                  <ul className="rule-list">
                    {mvpPhases.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </article>
              </section>

              <section className="panel">
                <PanelHead kicker="Database Schema" title="Core tables" />
                <div className="schema-grid">
                  {schemaCards.map((card) => (
                    <div key={card.table} className="schema-card">
                      <strong>{card.table}</strong>
                      <p>{card.fields}</p>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </section>
      </section>
    </main>
  );
}

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`);
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || `Request failed with ${response.status}`);
  }
  return (await response.json()) as T;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || `Request failed with ${response.status}`);
  }
  return (await response.json()) as T;
}

function PanelHead({
  kicker,
  title,
  actions
}: {
  kicker: string;
  title: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="panel-head">
      <div>
        <p className="panel-kicker">{kicker}</p>
        <h3>{title}</h3>
      </div>
      {actions}
    </div>
  );
}

function HealthBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="health-bar">
      <div className="health-meta">
        <span>{label}</span>
        <strong>{value}%</strong>
      </div>
      <div className="health-track">
        <div className="health-fill" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="fact-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function FormSection({
  index,
  title,
  fields,
  preview
}: {
  index: string;
  title: string;
  fields: string[];
  preview: string;
}) {
  return (
    <article className="form-section">
      <div className="form-section-head">
        <span>{index}</span>
        <div>
          <strong>{title}</strong>
          <p>{preview}</p>
        </div>
      </div>
      <div className="field-tags">
        {fields.map((field) => (
          <span key={field} className="tag">
            {field}
          </span>
        ))}
      </div>
    </article>
  );
}

function DataTable({
  headers,
  rows
}: {
  headers: string[];
  rows: React.ReactNode[][];
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={`row-${rowIndex}`}>
              {row.map((cell, cellIndex) => (
                <td key={`cell-${rowIndex}-${cellIndex}`}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="summary-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
