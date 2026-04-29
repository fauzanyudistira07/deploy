export type DeploymentStatus =
  | "IDLE"
  | "CLONING_REPO"
  | "ANALYZING_PROJECT"
  | "GENERATING_FILES"
  | "BUILDING_IMAGE"
  | "STARTING_CONTAINER"
  | "HEALTH_CHECKING"
  | "DEPLOYED"
  | "FAILED";

export type ProjectStack = "nextjs" | "vite" | "express" | "static" | "unknown";
export type PackageManager = "pnpm" | "yarn" | "npm";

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
  code: UserFacingErrorCode;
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
