import "dotenv/config";
import cors from "cors";
import express from "express";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import type {
  CommandHealth,
  DeploymentEvent,
  DeploymentPlan,
  DeploymentStatus,
  DeployRequest,
  DeployResponse,
  PackageManager,
  ProjectStack,
  UserFacingError,
  UserFacingErrorCode
} from "@deploy/shared";

const app = express();

app.use(cors());
app.use(express.json());

const AGENT_PORT = Number(process.env.AGENT_PORT ?? 4000);
const AGENT_HOST = process.env.AGENT_HOST ?? "0.0.0.0";
const AGENT_CONTAINER_PORT = Number(process.env.AGENT_CONTAINER_PORT ?? 3000);
const LAN_IP_OVERRIDE = process.env.LAN_IP?.trim();
const AGENT_DEPLOY_ROOT = path.resolve(
  process.cwd(),
  process.env.AGENT_DEPLOY_ROOT ?? "./data/apps"
);

interface DeploymentRecord {
  id: string;
  repoUrl: string;
  branch?: string;
  appName: string;
  hostPort: number;
  containerName?: string;
  imageName?: string;
  status: DeploymentStatus;
  success: boolean;
  deploymentDir?: string;
  serviceUrl?: string;
  plan?: DeploymentPlan;
  error?: string;
  userError?: UserFacingError;
  events: DeploymentEvent[];
  createdAt: string;
  updatedAt: string;
}

const deployments = new Map<string, DeploymentRecord>();

app.get("/health", async (_req, res) => {
  const lanIp = getLanIp();
  const [dockerAvailability, gitAvailability] = await Promise.all([
    checkDockerHealth(),
    checkGitHealth()
  ]);

  res.json({
    ok: true,
    status: "ready",
    host: AGENT_HOST,
    port: AGENT_PORT,
    deploymentCount: deployments.size,
    lanIp,
    docker: dockerAvailability,
    git: gitAvailability
  });
});

app.post("/deploy", async (req: express.Request, res: express.Response) => {
  const validation = validateDeployRequest(req.body);
  if (!validation.ok) {
    return res.status(400).json({
      error: validation.error.message,
      userError: validation.error
    });
  }

  await fs.mkdir(AGENT_DEPLOY_ROOT, { recursive: true });

  const payload = validation.value;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const deployment: DeploymentRecord = {
    id,
    repoUrl: payload.repoUrl,
    branch: payload.branch,
    appName: payload.appName,
    hostPort: payload.hostPort,
    status: "IDLE",
    success: false,
    events: [],
    createdAt: now,
    updatedAt: now
  };

  deployments.set(id, deployment);
  appendEvent(deployment, "IDLE", "Deployment created and queued.");

  void executeDeployment(deployment);

  return res.status(202).json(toDeployResponse(deployment));
});

app.get(
  "/deployments/:id",
  (req: express.Request<{ id: string }>, res: express.Response<DeployResponse | { error: string }>) => {
    const deployment = deployments.get(req.params.id);
    if (!deployment) {
      return res.status(404).json({ error: "Deployment not found." });
    }

    return res.json(toDeployResponse(deployment));
  }
);

app.get(
  "/deployments/:id/logs",
  async (
    req: express.Request<{ id: string }>,
    res: express.Response<
      | { id: string; events: DeploymentEvent[]; containerLogs?: string }
      | { error: string }
    >
  ) => {
    const deployment = deployments.get(req.params.id);
    if (!deployment) {
      return res.status(404).json({ error: "Deployment not found." });
    }

    const containerLogs = await getContainerLogs(deployment);

    return res.json({
      id: deployment.id,
      events: deployment.events,
      containerLogs: containerLogs || undefined
    });
  }
);

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof SyntaxError && "body" in error) {
    return res.status(400).json({ error: "Invalid JSON payload." });
  }

  const message = error instanceof Error ? error.message : "Internal server error.";
  return res.status(500).json({ error: message });
});

void startAgent().catch((error) => {
  const message = error instanceof Error ? error.message : "Unknown startup error.";
  console.error(`Failed to start agent: ${message}`);
  process.exit(1);
});

async function startAgent() {
  await fs.mkdir(AGENT_DEPLOY_ROOT, { recursive: true });
  console.log(`Agent deploy root ready at ${AGENT_DEPLOY_ROOT}`);

  app.listen(AGENT_PORT, AGENT_HOST, () => {
    console.log(`Agent listening on http://${AGENT_HOST}:${AGENT_PORT}`);
  });
}

async function executeDeployment(deployment: DeploymentRecord) {
  try {
    const deploymentDir = path.join(AGENT_DEPLOY_ROOT, deployment.id);
    const repoDir = path.join(deploymentDir, "repo");

    deployment.deploymentDir = repoDir;
    await cloneRepository(deployment, deploymentDir, repoDir);

    updateStatus(
      deployment,
      "ANALYZING_PROJECT",
      "Inspecting repository to detect project stack and commands."
    );
    const plan = await analyzeRepository(repoDir);
    deployment.plan = plan;
    appendEvent(
      deployment,
      "ANALYZING_PROJECT",
      `Detected stack ${plan.stack} and package manager ${plan.packageManager}.`
    );

    updateStatus(
      deployment,
      "GENERATING_FILES",
      "Generating Dockerfile.autodeploy and docker-compose.autodeploy.yml from deployment plan."
    );
    const generatedDockerfile = await generateDockerfileAutodeploy(
      repoDir,
      plan,
      deployment
    );
    const generatedComposeFile = await generateComposeAutodeploy(
      repoDir,
      plan,
      deployment
    );
    appendEvent(
      deployment,
      "GENERATING_FILES",
      `Generated ${generatedDockerfile} and ${generatedComposeFile}.`
    );

    await ensureDockerAvailable(deployment);
    await deployWithCompose(repoDir, generatedComposeFile, deployment);

    const serviceUrl = `http://${getLanIp()}:${deployment.hostPort}`;
    deployment.serviceUrl = serviceUrl;
    await runHealthCheck(serviceUrl, deployment);

    deployment.success = true;
    updateStatus(deployment, "DEPLOYED", `Service is reachable at ${serviceUrl}`);
  } catch (error) {
    const userError = normalizeUserFacingError(error);

    deployment.success = false;
    deployment.error = userError.message;
    deployment.userError = userError;
    updateStatus(deployment, "FAILED", `Deployment failed: ${userError.message}`);
  }
}

async function analyzeRepository(
  deploymentDir: string
): Promise<DeploymentPlan> {
  const packageJson = await readPackageJson(deploymentDir);
  const stack = await detectProjectStack(deploymentDir, packageJson);
  const packageManager = await detectPackageManager(deploymentDir);

  return buildDeploymentPlan(stack, packageManager, packageJson);
}

async function deployWithCompose(
  deploymentDir: string,
  composeFileName: string,
  deployment: DeploymentRecord
) {
  const safeAppName = sanitizeAppName(deployment.appName);
  deployment.containerName = `autodeploy-${safeAppName}`;
  deployment.imageName = `autodeploy-${safeAppName}:${deployment.id}`;

  await cleanupPreviousContainer(deployment);

  updateStatus(
    deployment,
    "BUILDING_IMAGE",
    `Building services with Docker Compose file ${composeFileName}.`
  );
  await runCommand(
    "docker",
    ["compose", "-f", composeFileName, "up", "-d", "--build"],
    deploymentDir,
    deployment,
    "BUILDING_IMAGE"
  );
  updateStatus(
    deployment,
    "STARTING_CONTAINER",
    `Containers started using ${composeFileName}.`
  );
}

async function runCommand(
  command: string,
  args: string[],
  cwd: string,
  deployment: DeploymentRecord,
  status: DeploymentStatus
) {
  appendEvent(deployment, status, `> ${command} ${args.join(" ")}`);

  await new Promise<void>((resolve, reject) => {
    const outputChunks: string[] = [];
    const child = spawn(command, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"]
    });

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString().trim();
      if (text) {
        outputChunks.push(text);
        appendEvent(deployment, status, text);
      }
    });

    child.stderr.on("data", (chunk) => {
      const text = chunk.toString().trim();
      if (text) {
        outputChunks.push(text);
        appendEvent(deployment, status, text);
      }
    });

    child.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        reject(
          new Error(getMissingCommandMessage(command))
        );
        return;
      }

      reject(error);
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      const commandOutput = outputChunks.join("\n");
      reject(
        new Error(
          classifyCommandFailure(command, args, commandOutput, code ?? undefined)
        )
      );
    });
  });
}

function extractRepoName(repoUrl: string) {
  const lastPart = repoUrl.split("/").filter(Boolean).pop() ?? "repo";
  return lastPart.replace(/\.git$/, "");
}

function getLanIp() {
  if (LAN_IP_OVERRIDE) {
    return LAN_IP_OVERRIDE;
  }

  const interfaces = os.networkInterfaces();

  for (const networkInterface of Object.values(interfaces)) {
    for (const details of networkInterface ?? []) {
      if (details.family === "IPv4" && !details.internal) {
        return details.address;
      }
    }
  }

  return "127.0.0.1";
}

async function findFirstExistingFile(baseDir: string, candidates: string[]) {
  for (const candidate of candidates) {
    if (await fileExists(path.join(baseDir, candidate))) {
      return candidate;
    }
  }

  return undefined;
}

async function fileExists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function detectProjectStack(
  deploymentDir: string,
  packageJson: PackageJson | null
): Promise<ProjectStack> {
  const deps = {
    ...packageJson?.dependencies,
    ...packageJson?.devDependencies
  };

  if (deps.next) {
    return "nextjs";
  }

  if (deps.vite || (await hasViteConfig(deploymentDir))) {
    return "vite";
  }

  if (deps.express) {
    return "express";
  }

  if (await fileExists(path.join(deploymentDir, "index.html"))) {
    return "static";
  }

  return "unknown";
}

async function runHealthCheck(serviceUrl: string, deployment: DeploymentRecord) {
  const healthCheckUrl = `http://127.0.0.1:${deployment.hostPort}`;
  const timeoutAt = Date.now() + 30_000;
  let attempt = 0;
  let lastError = "Health check did not complete.";

  updateStatus(deployment, "HEALTH_CHECKING", `Checking ${healthCheckUrl}`);

  while (Date.now() < timeoutAt) {
    attempt += 1;
    appendEvent(
      deployment,
      "HEALTH_CHECKING",
      `Health check attempt ${attempt} against ${healthCheckUrl}.`
    );

    try {
      const response = await fetchWithTimeout(healthCheckUrl, 2_000);
      if (!response.ok) {
        lastError = `Health check returned HTTP ${response.status}`;
      } else {
        appendEvent(
          deployment,
          "HEALTH_CHECKING",
          `Health check passed with HTTP ${response.status}.`
        );
        return;
      }
    } catch (error) {
      lastError =
        error instanceof Error ? error.message : "Unknown health check error.";
    }

    appendEvent(
      deployment,
      "HEALTH_CHECKING",
      `Health check attempt ${attempt} failed: ${lastError}`
    );

    if (Date.now() < timeoutAt) {
      await sleep(2_000);
    }
  }

  const containerLogs = await getContainerLogs(deployment);
  if (containerLogs) {
    appendEvent(
      deployment,
      "FAILED",
      `Recent container logs:\n${containerLogs}`
    );
  }

  throw new Error(`Health check failed after 30 seconds: ${lastError}`);
}

function appendEvent(
  deployment: DeploymentRecord,
  status: DeploymentStatus,
  message: string
) {
  deployment.events.push({
    status,
    message,
    timestamp: new Date().toISOString()
  });
  deployment.updatedAt = new Date().toISOString();
}

function updateStatus(
  deployment: DeploymentRecord,
  status: DeploymentStatus,
  message: string
) {
  deployment.status = status;
  appendEvent(deployment, status, message);
}

function toDeployResponse(deployment: DeploymentRecord): DeployResponse {
  return {
    id: deployment.id,
    success: deployment.success,
    status: deployment.status,
    plan: deployment.plan,
    deploymentDir: deployment.deploymentDir,
    serviceUrl: deployment.serviceUrl,
    events: deployment.events,
    error: deployment.error,
    userError: deployment.userError
  };
}

function validateDeployRequest(input: unknown):
  | { ok: true; value: DeployRequest }
  | { ok: false; error: UserFacingError } {
  if (!input || typeof input !== "object") {
    return {
      ok: false,
      error: makeUserFacingError(
        "UNKNOWN",
        "Request body is invalid.",
        "Request body must be a JSON object."
      )
    };
  }

  const candidate = input as Partial<Record<keyof DeployRequest, unknown>>;

  if (typeof candidate.repoUrl !== "string" || candidate.repoUrl.trim() === "") {
    return {
      ok: false,
      error: makeUserFacingError(
        "INVALID_GITHUB_URL",
        "GitHub URL is invalid.",
        "repoUrl is required and must be a non-empty string."
      )
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(candidate.repoUrl);
  } catch {
    return {
      ok: false,
      error: makeUserFacingError(
        "INVALID_GITHUB_URL",
        "GitHub URL is invalid.",
        "Use a full public GitHub repository URL like https://github.com/owner/repo."
      )
    };
  }

  if (parsedUrl.protocol !== "https:" || parsedUrl.hostname !== "github.com") {
    return {
      ok: false,
      error: makeUserFacingError(
        "INVALID_GITHUB_URL",
        "GitHub URL is invalid.",
        "Use an https GitHub repository URL like https://github.com/owner/repo."
      )
    };
  }

  const pathSegments = parsedUrl.pathname.split("/").filter(Boolean);
  if (pathSegments.length < 2) {
    return {
      ok: false,
      error: makeUserFacingError(
        "INVALID_GITHUB_URL",
        "GitHub URL is invalid.",
        "Use a repository URL with both owner and repo name, like https://github.com/owner/repo."
      )
    };
  }

  if (
    candidate.branch !== undefined &&
    (typeof candidate.branch !== "string" || candidate.branch.trim() === "")
  ) {
    return {
      ok: false,
      error: makeUserFacingError(
        "UNKNOWN",
        "Branch value is invalid.",
        "branch must be a non-empty string when provided."
      )
    };
  }

  if (typeof candidate.appName !== "string" || candidate.appName.trim() === "") {
    return {
      ok: false,
      error: makeUserFacingError(
        "UNKNOWN",
        "App name is invalid.",
        "appName is required and must be a non-empty string."
      )
    };
  }

  if (!/^[a-z0-9-]+$/i.test(candidate.appName)) {
    return {
      ok: false,
      error: makeUserFacingError(
        "UNKNOWN",
        "App name is invalid.",
        "appName may contain only letters, numbers, and hyphens."
      )
    };
  }

  if (
    typeof candidate.hostPort !== "number" ||
    !Number.isInteger(candidate.hostPort) ||
    candidate.hostPort < 1 ||
    candidate.hostPort > 65535
  ) {
    return {
      ok: false,
      error: makeUserFacingError(
        "UNKNOWN",
        "Host port is invalid.",
        "hostPort must be an integer between 1 and 65535."
      )
    };
  }

  return {
    ok: true,
    value: {
      repoUrl: candidate.repoUrl.trim(),
      branch: typeof candidate.branch === "string" ? candidate.branch.trim() : undefined,
      appName: candidate.appName.trim(),
      hostPort: candidate.hostPort
    }
  };
}

function sanitizeAppName(appName: string) {
  return appName.replace(/[^a-zA-Z0-9-_]/g, "-").toLowerCase();
}

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
}

async function readPackageJson(deploymentDir: string): Promise<PackageJson | null> {
  const packageJsonPath = path.join(deploymentDir, "package.json");
  if (!(await fileExists(packageJsonPath))) {
    return null;
  }

  return JSON.parse(await fs.readFile(packageJsonPath, "utf8")) as PackageJson;
}

async function hasViteConfig(deploymentDir: string) {
  const viteConfigCandidates = [
    "vite.config.ts",
    "vite.config.js",
    "vite.config.mjs",
    "vite.config.cjs"
  ];

  return (await findFirstExistingFile(deploymentDir, viteConfigCandidates)) !== undefined;
}

async function detectPackageManager(deploymentDir: string): Promise<PackageManager> {
  if (await fileExists(path.join(deploymentDir, "pnpm-lock.yaml"))) {
    return "pnpm";
  }

  if (await fileExists(path.join(deploymentDir, "yarn.lock"))) {
    return "yarn";
  }

  if (await fileExists(path.join(deploymentDir, "package-lock.json"))) {
    return "npm";
  }

  return "npm";
}

function buildDeploymentPlan(
  stack: ProjectStack,
  packageManager: PackageManager,
  packageJson: PackageJson | null
): DeploymentPlan {
  if (stack === "unknown") {
    throw createUserFacingError(
      "UNSUPPORTED_PROJECT_STACK",
      "Project stack is unsupported.",
      "The agent currently supports Next.js, Vite, Express, and static sites."
    );
  }

  const installCommand = getInstallCommand(packageManager);
  const buildCommand = getBuildCommand(packageManager);
  const startCommand = getStartCommand(packageManager);
  const hasBuildScript = Boolean(packageJson?.scripts?.build);
  const hasStartScript = Boolean(packageJson?.scripts?.start);

  switch (stack) {
    case "nextjs":
      if (!hasBuildScript || !hasStartScript) {
        throw createUserFacingError(
          "MISSING_PACKAGE_JSON_SCRIPTS",
          "Required package.json scripts are missing.",
          "Next.js projects must define both build and start scripts."
        );
      }
      return {
        stack,
        packageManager,
        installCommand,
        buildCommand,
        startCommand,
        internalPort: 3000
      };
    case "express":
      if (!hasStartScript) {
        throw createUserFacingError(
          "MISSING_PACKAGE_JSON_SCRIPTS",
          "Required package.json scripts are missing.",
          "Express projects must define a start script."
        );
      }
      return {
        stack,
        packageManager,
        installCommand,
        buildCommand: hasBuildScript ? buildCommand : undefined,
        startCommand,
        internalPort: 3000
      };
    case "vite":
      if (!hasBuildScript) {
        throw createUserFacingError(
          "MISSING_PACKAGE_JSON_SCRIPTS",
          "Required package.json scripts are missing.",
          "Vite projects must define a build script."
        );
      }
      return {
        stack,
        packageManager,
        installCommand,
        buildCommand,
        startCommand: "npx serve -s dist -l 80",
        internalPort: 80,
        outputDir: "dist"
      };
    case "static":
      return {
        stack,
        packageManager,
        installCommand,
        startCommand: "npx serve . -l 80",
        internalPort: 80
      };
    default:
      return {
        stack,
        packageManager,
        installCommand,
        startCommand,
        internalPort: 3000
      };
  }
}

function getInstallCommand(packageManager: PackageManager) {
  switch (packageManager) {
    case "pnpm":
      return "pnpm install";
    case "yarn":
      return "yarn install";
    default:
      return "npm install";
  }
}

function getBuildCommand(packageManager: PackageManager) {
  switch (packageManager) {
    case "pnpm":
      return "pnpm build";
    case "yarn":
      return "yarn build";
    default:
      return "npm run build";
  }
}

function getStartCommand(packageManager: PackageManager) {
  switch (packageManager) {
    case "pnpm":
      return "pnpm start";
    case "yarn":
      return "yarn start";
    default:
      return "npm run start";
  }
}

async function cloneRepository(
  deployment: DeploymentRecord,
  deploymentDir: string,
  repoDir: string
) {
  updateStatus(
    deployment,
    "CLONING_REPO",
    `Preparing repository directory at ${repoDir}`
  );

  await ensureGitAvailable(deployment);
  await resetDeploymentDirectory(deploymentDir);
  await fs.mkdir(deploymentDir, { recursive: true });

  appendEvent(
    deployment,
    "CLONING_REPO",
    `Cloning ${deployment.repoUrl}${deployment.branch ? `#${deployment.branch}` : ""} into ${repoDir}`
  );

  const cloneArgs = ["clone", "--progress", "--depth", "1"];
  if (deployment.branch) {
    cloneArgs.push("--branch", deployment.branch);
  }
  cloneArgs.push(deployment.repoUrl, repoDir);

  try {
    await runCommand("git", cloneArgs, deploymentDir, deployment, "CLONING_REPO");
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown git clone error.";
    throw new Error(`Failed to clone repository: ${message}`);
  }
}

async function ensureGitAvailable(deployment: DeploymentRecord) {
  try {
    await runCommand("git", ["--version"], process.cwd(), deployment, "CLONING_REPO");
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown git error.";
    throw new Error(`Git is required but unavailable: ${message}`);
  }
}

async function resetDeploymentDirectory(deploymentDir: string) {
  const resolvedRoot = path.resolve(AGENT_DEPLOY_ROOT);
  const resolvedTarget = path.resolve(deploymentDir);
  const relativeTarget = path.relative(resolvedRoot, resolvedTarget);

  if (
    relativeTarget.startsWith("..") ||
    path.isAbsolute(relativeTarget) ||
    resolvedTarget === resolvedRoot
  ) {
    throw new Error("Refusing to delete deployment directory outside agent data root.");
  }

  await fs.rm(resolvedTarget, { recursive: true, force: true });
}

async function ensureDockerAvailable(deployment: DeploymentRecord) {
  try {
    await runCommand("docker", ["--version"], process.cwd(), deployment, "BUILDING_IMAGE");
    await runCommand(
      "docker",
      ["compose", "version"],
      process.cwd(),
      deployment,
      "BUILDING_IMAGE"
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown Docker error.";
    throw new Error(`Docker is required but unavailable: ${message}`);
  }
}

async function cleanupPreviousContainer(deployment: DeploymentRecord) {
  if (!deployment.containerName) {
    return;
  }

  appendEvent(
    deployment,
    "STARTING_CONTAINER",
    `Checking for existing container ${deployment.containerName} before deployment.`
  );

  const existingContainer = await runSimpleCommand("docker", [
    "ps",
    "-a",
    "--filter",
    `name=^${deployment.containerName}$`,
    "--format",
    "{{.Names}}"
  ]).catch(() => "");

  if (!existingContainer.trim()) {
    appendEvent(
      deployment,
      "STARTING_CONTAINER",
      `No existing container named ${deployment.containerName} found.`
    );
    return;
  }

  appendEvent(
    deployment,
    "STARTING_CONTAINER",
    `Removing previous container ${deployment.containerName}.`
  );
  await runCommand(
    "docker",
    ["rm", "-f", deployment.containerName],
    process.cwd(),
    deployment,
    "STARTING_CONTAINER"
  );
}

async function getContainerLogs(deployment: DeploymentRecord) {
  if (!deployment.containerName) {
    return "";
  }

  try {
    return await runSimpleCommand("docker", [
      "logs",
      "--tail",
      "100",
      deployment.containerName
    ]);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to fetch container logs.";
    return `Unable to fetch container logs: ${message}`;
  }
}

async function runSimpleCommand(command: string, args: string[]) {
  return await new Promise<string>((resolve, reject) => {
    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];
    const child = spawn(command, args, {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"]
    });

    child.stdout.on("data", (chunk) => {
      stdoutChunks.push(chunk.toString());
    });

    child.stderr.on("data", (chunk) => {
      stderrChunks.push(chunk.toString());
    });

    child.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        reject(new Error(`${command} is not installed or not available on PATH.`));
        return;
      }

      reject(error);
    });

    child.on("close", (code) => {
      const output = [...stdoutChunks, ...stderrChunks].join(" ").trim();
      if (code === 0) {
        resolve(output);
        return;
      }

      reject(new Error(output || `${command} exited with code ${code ?? "unknown"}`));
    });
  });
}

async function fetchWithTimeout(url: string, timeoutMs: number) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      method: "GET",
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateDockerfileAutodeploy(
  repoDir: string,
  plan: DeploymentPlan,
  deployment: DeploymentRecord
) {
  const dockerfileName = "Dockerfile.autodeploy";
  const dockerfilePath = path.join(repoDir, dockerfileName);
  const dockerfileContents = buildDockerfileContents(plan);

  await fs.writeFile(dockerfilePath, dockerfileContents, "utf8");
  appendEvent(
    deployment,
    "GENERATING_FILES",
    `Wrote ${dockerfileName} for stack ${plan.stack}.`
  );

  return dockerfileName;
}

async function generateComposeAutodeploy(
  repoDir: string,
  plan: DeploymentPlan,
  deployment: DeploymentRecord
) {
  const composeFileName = "docker-compose.autodeploy.yml";
  const composeFilePath = path.join(repoDir, composeFileName);
  const safeAppName = sanitizeAppName(deployment.appName);
  const imageName = `autodeploy-${safeAppName}:${deployment.id}`;
  const containerName = `autodeploy-${safeAppName}`;
  deployment.imageName = imageName;
  deployment.containerName = containerName;
  const composeContents = [
    'services:',
    '  app:',
    `    container_name: ${containerName}`,
    `    image: ${imageName}`,
    '    build:',
    '      context: .',
    '      dockerfile: Dockerfile.autodeploy',
    '    restart: unless-stopped',
    '    ports:',
    `      - "${deployment.hostPort}:${plan.internalPort}"`,
    '    labels:',
    '      autodeploy: "true"',
    `      autodeploy.deploymentId: "${deployment.id}"`
  ].join("\n");

  await fs.writeFile(composeFilePath, composeContents, "utf8");
  appendEvent(
    deployment,
    "GENERATING_FILES",
    `Wrote ${composeFileName} for image ${imageName}.`
  );

  return composeFileName;
}

function buildDockerfileContents(plan: DeploymentPlan) {
  switch (plan.stack) {
    case "nextjs":
      return [
        "FROM node:20-alpine",
        "WORKDIR /app",
        "COPY . .",
        "RUN corepack enable",
        `RUN ${plan.installCommand}`,
        `RUN ${plan.buildCommand}`,
        "EXPOSE 3000",
        `CMD ${toJsonShellCommand(plan.startCommand)}`
      ].join("\n");
    case "express": {
      const lines = [
        "FROM node:20-alpine",
        "WORKDIR /app",
        "COPY . .",
        "RUN corepack enable",
        `RUN ${plan.installCommand}`
      ];

      if (plan.buildCommand) {
        lines.push(`RUN ${plan.buildCommand}`);
      }

      lines.push("EXPOSE 3000", `CMD ${toJsonShellCommand(plan.startCommand)}`);
      return lines.join("\n");
    }
    case "vite":
      return [
        "FROM node:20-alpine AS builder",
        "WORKDIR /app",
        "COPY . .",
        "RUN corepack enable",
        `RUN ${plan.installCommand}`,
        `RUN ${plan.buildCommand}`,
        "",
        "FROM nginx:alpine",
        "COPY --from=builder /app/dist /usr/share/nginx/html",
        "EXPOSE 80"
      ].join("\n");
    case "static":
      return [
        "FROM nginx:alpine",
        "COPY . /usr/share/nginx/html",
        "EXPOSE 80"
      ].join("\n");
    default:
      throw new Error(`Auto-generated Dockerfile is not supported for stack ${plan.stack}.`);
  }
}

function toJsonShellCommand(command: string) {
  return JSON.stringify(["sh", "-c", command]);
}

function getMissingCommandMessage(command: string) {
  if (command === "git") {
    return makeUserFacingError(
      "GIT_NOT_INSTALLED",
      "Git is not installed.",
      "Install Git and make sure it is available on PATH."
    ).message;
  }

  if (command === "docker") {
    return makeUserFacingError(
      "DOCKER_NOT_INSTALLED",
      "Docker is not installed.",
      "Install Docker and make sure it is available on PATH."
    ).message;
  }

  return `${command} is not installed or not available on PATH.`;
}

function classifyCommandFailure(
  command: string,
  args: string[],
  output: string,
  code?: number
) {
  const lower = output.toLowerCase();

  if (command === "docker") {
    if (
      lower.includes("permission denied") &&
      (lower.includes("docker.sock") || lower.includes("connect"))
    ) {
      return makeUserFacingError(
        "DOCKER_SOCKET_PERMISSION_DENIED",
        "Docker permissions are blocked.",
        "Permission denied to the Docker socket. Add the agent user to the docker group or run with appropriate Docker permissions."
      ).message;
    }

    if (
      lower.includes("cannot connect to the docker daemon") ||
      lower.includes("is the docker daemon running") ||
      lower.includes("error during connect")
    ) {
      return makeUserFacingError(
        "DOCKER_DAEMON_NOT_RUNNING",
        "Docker daemon is not running.",
        "Start Docker and try again."
      ).message;
    }

    if (
      lower.includes("bind for 0.0.0.0:") ||
      lower.includes("port is already allocated") ||
      lower.includes("address already in use")
    ) {
      return makeUserFacingError(
        "PORT_ALREADY_IN_USE",
        "Host port is already in use.",
        "Choose a different host port or stop the process using that port."
      ).message;
    }

    if (args[0] === "compose") {
      return `Docker build or startup failed.${output ? ` Details: ${output}` : ""}`;
    }
  }

  if (command === "git") {
    return `Git clone failed.${output ? ` Details: ${output}` : ""}`;
  }

  return output || `${command} exited with code ${code ?? "unknown"}`;
}

function normalizeUserFacingError(error: unknown) {
  if (isUserFacingError(error)) {
    return error.userFacingError;
  }

  if (error instanceof Error) {
    return classifyErrorMessage(error.message);
  }

  return makeUserFacingError(
    "UNKNOWN",
    "Deployment failed.",
    "Unknown deployment error."
  );
}

function createUserFacingError(
  code: UserFacingErrorCode,
  title: string,
  message: string
) {
  const error = new Error(message) as Error & { userFacingError: UserFacingError };
  error.userFacingError = makeUserFacingError(code, title, message);
  return error;
}

function makeUserFacingError(
  code: UserFacingErrorCode,
  title: string,
  message: string
): UserFacingError {
  return { code, title, message };
}

function isUserFacingError(
  error: unknown
): error is Error & { userFacingError: UserFacingError } {
  return error instanceof Error && "userFacingError" in error;
}

function classifyErrorMessage(message: string): UserFacingError {
  const lower = message.toLowerCase();

  if (lower.includes("git is not installed")) {
    return makeUserFacingError(
      "GIT_NOT_INSTALLED",
      "Git is not installed.",
      message
    );
  }

  if (lower.includes("docker is not installed")) {
    return makeUserFacingError(
      "DOCKER_NOT_INSTALLED",
      "Docker is not installed.",
      message
    );
  }

  if (lower.includes("docker daemon is not running")) {
    return makeUserFacingError(
      "DOCKER_DAEMON_NOT_RUNNING",
      "Docker daemon is not running.",
      message
    );
  }

  if (lower.includes("permission denied to the docker socket")) {
    return makeUserFacingError(
      "DOCKER_SOCKET_PERMISSION_DENIED",
      "Docker permissions are blocked.",
      message
    );
  }

  if (lower.includes("invalid github url")) {
    return makeUserFacingError(
      "INVALID_GITHUB_URL",
      "GitHub URL is invalid.",
      message
    );
  }

  if (lower.includes("port already in use")) {
    return makeUserFacingError(
      "PORT_ALREADY_IN_USE",
      "Host port is already in use.",
      message
    );
  }

  if (lower.includes("unsupported project stack")) {
    return makeUserFacingError(
      "UNSUPPORTED_PROJECT_STACK",
      "Project stack is unsupported.",
      message
    );
  }

  if (lower.includes("missing package.json scripts")) {
    return makeUserFacingError(
      "MISSING_PACKAGE_JSON_SCRIPTS",
      "Required package.json scripts are missing.",
      message
    );
  }

  return makeUserFacingError("UNKNOWN", "Deployment failed.", message);
}

async function checkGitHealth(): Promise<CommandHealth> {
  try {
    const output = await runSimpleCommand("git", ["--version"]);
    return {
      available: true,
      detail: output || "Git is available."
    };
  } catch (error) {
    const userError = normalizeUserFacingError(error);
    return {
      available: false,
      detail: userError.message,
      error: userError
    };
  }
}

async function checkDockerHealth(): Promise<CommandHealth> {
  try {
    await runSimpleCommand("docker", ["--version"]);
  } catch (error) {
    const userError = normalizeUserFacingError(error);
    return {
      available: false,
      detail: userError.message,
      error: userError
    };
  }

  try {
    await runSimpleCommand("docker", ["info"]);
    const composeVersion = await runSimpleCommand("docker", ["compose", "version"]);
    return {
      available: true,
      detail: composeVersion || "Docker is available."
    };
  } catch (error) {
    const userError = normalizeUserFacingError(error);
    return {
      available: false,
      detail: userError.message,
      error: userError
    };
  }
}
