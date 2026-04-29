export type DeploymentStatus =
  | "IDLE"
  | "CLONING_REPO"
  | "ANALYZING_PROJECT"
  | "GENERATING_FILES"
  | "BUILDING_IMAGE"
  | "STARTING_CONTAINER"
  | "HEALTH_CHECKING"
  | "DEPLOYED"
  | "FAILED"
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

export type ProjectStack =
  | "nextjs"
  | "vite"
  | "express"
  | "static"
  | "dockerfile"
  | "docker-compose"
  | "prebuilt-image"
  | "unknown";
export type PackageManager = "pnpm" | "yarn" | "npm";
export type LogLevel = "info" | "success" | "warning" | "error" | "debug";
export type EnvironmentName = "development" | "staging" | "production";
export type QueueDriver = "inline" | "redis";
export type UserFacingErrorCode =
  | "GIT_NOT_INSTALLED"
  | "DOCKER_NOT_INSTALLED"
  | "DOCKER_DAEMON_NOT_RUNNING"
  | "DOCKER_SOCKET_PERMISSION_DENIED"
  | "INVALID_GITHUB_URL"
  | "PORT_ALREADY_IN_USE"
  | "UNSUPPORTED_PROJECT_STACK"
  | "MISSING_PACKAGE_JSON_SCRIPTS"
  | "UNKNOWN";

export interface UserFacingError {
  code: UserFacingErrorCode | string;
  title: string;
  message: string;
}

export interface CommandHealth {
  available: boolean;
  detail: string;
  error?: UserFacingError;
}

export interface DeploymentEvent {
  status: DeploymentStatus;
  message: string;
  timestamp: string;
}

export interface DeploymentPlan {
  stack: ProjectStack;
  packageManager: PackageManager;
  installCommand: string;
  buildCommand?: string;
  startCommand: string;
  internalPort: number;
  outputDir?: string;
}

export interface DeployRequest {
  repoUrl: string;
  branch?: string;
  appName: string;
  hostPort: number;
}

export interface DeployResponse {
  id: string;
  success: boolean;
  status: DeploymentStatus;
  plan?: DeploymentPlan;
  deploymentDir?: string;
  serviceUrl?: string;
  events: DeploymentEvent[];
  error?: string;
  userError?: UserFacingError;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface DashboardSummary {
  totalProjects: number;
  runningApps: number;
  failedDeployments: number;
  pendingApprovals: number;
  cpuUsage: number;
  ramUsage: number;
  diskUsage: number;
  recentDeployments: DeploymentSummary[];
}

export interface DeploymentSummary {
  id: string;
  projectId: string;
  projectName: string;
  branch: string;
  status: DeploymentStatus;
  timeLabel: string;
  commitHash?: string;
  serverName?: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  environment: EnvironmentName;
  domain: string | null;
  branch: string;
  status: string;
  owner: string | null;
  serverName: string | null;
  lastDeployAt: string | null;
}

export interface ProjectDetail extends ProjectSummary {
  repoProvider: string;
  repoUrl: string;
  rootDirectory: string;
  deployType: ProjectStack;
  dockerfilePath: string | null;
  composeFilePath: string | null;
  internalPort: number;
  healthCheckPath: string;
  restartPolicy: string;
  currentVersion?: string | null;
  commitHash?: string | null;
  containerName?: string | null;
  envVars: ProjectEnvVar[];
  network: DockerNetworkConfig | null;
  volumes: DockerVolumeConfig[];
  database: ProjectDatabaseConfig | null;
  domainConfig: ProjectDomain | null;
  policy: DeploymentPolicy;
}

export interface ProjectEnvVar {
  id?: string;
  key: string;
  value?: string;
  maskedValue?: string;
  isSecret: boolean;
  isRequired: boolean;
}

export interface DockerNetworkConfig {
  id?: string;
  mode: "auto" | "existing" | "shared_proxy";
  name: string;
  useExistingNetwork?: boolean;
  isExternal?: boolean;
}

export interface DockerVolumeConfig {
  id?: string;
  name: string;
  mountPath: string;
  type: "named" | "bind";
  readOnly?: boolean;
}

export interface ProjectDatabaseConfig {
  id?: string;
  enabled: boolean;
  type?: "postgres" | "mysql" | "redis";
  version?: string;
  name?: string;
  user?: string;
  password?: string;
  volumeName?: string;
  status?: string;
}

export interface ProjectDomain {
  id?: string;
  domain: string;
  sslEnabled: boolean;
  forceHttps: boolean;
  proxyProvider: string;
  status?: string;
}

export interface DeploymentPolicy {
  requireApproval: boolean;
  approvalScope?: string;
  rollbackOnFailure: boolean;
  keepPreviousReleases: number;
  deployTimeoutMinutes: number;
}

export interface CreateProjectPayload {
  name: string;
  description?: string;
  teamId?: string | null;
  serverId?: string | null;
  environment: EnvironmentName;
  repoProvider: string;
  repoUrl: string;
  defaultBranch: string;
  rootDirectory?: string;
  autoDeployOnPush?: boolean;
  deployType: ProjectStack;
  dockerfilePath?: string;
  composeFilePath?: string;
  internalPort: number;
  healthCheckPath?: string;
  restartPolicy?: string;
  envVars: ProjectEnvVar[];
  network?: DockerNetworkConfig | null;
  volumes?: DockerVolumeConfig[];
  database?: ProjectDatabaseConfig | null;
  domain?: string;
  sslEnabled?: boolean;
  forceHttps?: boolean;
  proxyProvider?: string;
  requireApproval?: boolean;
  approvalScope?: string;
  rollbackOnFailure?: boolean;
  keepPreviousReleases?: number;
  deployTimeoutMinutes?: number;
}

export interface ProjectEnvironmentPayload {
  key: string;
  value: string;
  isSecret: boolean;
  isRequired: boolean;
}

export interface DeploymentRecord {
  id: string;
  projectId: string;
  projectName: string;
  serverId: string | null;
  branch: string;
  commitHash: string | null;
  imageTag: string | null;
  status: DeploymentStatus;
  triggerType: string;
  triggeredBy: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationSeconds: number | null;
  errorMessage: string | null;
  rollbackEnabled: boolean;
  previousDeploymentId: string | null;
  deploymentNumber: number;
}

export interface DeploymentLogRecord {
  id: string;
  deploymentId: string;
  level: LogLevel;
  step: string | null;
  message: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface ApprovalRecord {
  id: string;
  deploymentId: string;
  requestedBy: string | null;
  approvedBy: string | null;
  status: string;
  reason: string | null;
  createdAt: string;
  approvedAt: string | null;
}

export interface ServerRecord {
  id: string;
  name: string;
  host: string;
  ipAddress: string | null;
  sshUser: string | null;
  status: string;
  dockerEnabled: boolean;
  proxyEnabled: boolean;
}

export interface DomainRecord {
  id: string;
  projectId: string;
  domain: string;
  sslEnabled: boolean;
  forceHttps: boolean;
  proxyProvider: string;
  status: string;
}

export interface HealthResponse {
  ok: boolean;
  status: "ready" | "degraded";
  mysql: CommandHealth;
  queue: CommandHealth;
  workerMode: QueueDriver;
}

export interface DeploymentJobPayload {
  deploymentId: string;
  projectId: string;
  requestedBy: string | null;
}
