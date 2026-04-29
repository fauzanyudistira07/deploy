# Local Deploy MVP Monorepo

Minimal monorepo for a desktop app that sends a GitHub repo URL to a local Ubuntu agent. The agent clones the repo, detects a supported stack, generates Docker files automatically, runs the container, and returns a LAN URL.

## Structure

```text
apps/
  desktop/   Tauri + React + TypeScript UI
  agent/     Node.js + TypeScript + Express deployment agent
packages/
  shared/    Shared TypeScript types
examples/
  express-app/ Minimal Express sample app for local deployment testing
```

## Prerequisites

- Ubuntu machine for the agent
- Node.js 20+
- pnpm 9+
- Git
- Docker
- Docker Compose plugin
- Rust toolchain for Tauri desktop builds on the desktop machine

## Complete local Ubuntu setup

The commands below assume Ubuntu on the machine that will run the agent.

### 1. Install Node.js

```bash
sudo apt update
sudo apt install -y curl
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

### 2. Install pnpm

```bash
sudo npm install -g pnpm
pnpm -v
```

### 3. Install Docker

```bash
sudo apt update
sudo apt install -y docker.io
sudo systemctl enable --now docker
docker --version
```

### 4. Install Docker Compose plugin

On many Ubuntu systems, the Docker package already provides `docker compose`. Check it first:

```bash
docker compose version
```

If that command is missing, install the Compose plugin package:

```bash
sudo apt update
sudo apt install -y docker-compose-plugin
docker compose version
```

### 5. Install Git

```bash
sudo apt update
sudo apt install -y git
git --version
```

### Optional: allow Docker without sudo

```bash
sudo usermod -aG docker $USER
newgrp docker
docker ps
```

If `newgrp docker` is not enough, sign out and sign back in before retrying Docker commands.

## Project setup

1. Install dependencies:

```bash
pnpm install
```

This works from the repo root and installs every workspace package.

2. Copy env files and adjust them if needed:

```bash
cp apps/agent/.env.example apps/agent/.env
cp apps/desktop/.env.example apps/desktop/.env
```

On Windows PowerShell, use:

```powershell
Copy-Item apps/agent/.env.example apps/agent/.env
Copy-Item apps/desktop/.env.example apps/desktop/.env
```

## Run the app locally

### 6. Run the agent

Start the agent on the Ubuntu machine:

```bash
pnpm dev:agent
```

The agent creates its deployment data directory automatically at startup and listens on the configured host and port.

### 7. Run the desktop app

Start the desktop app on the desktop machine:

```bash
pnpm dev:desktop
```

Or run both from one machine during development:

```bash
pnpm dev
```

### 8. Deploy a public GitHub repo

In the desktop app:

1. Click `Test connection` and confirm Git and Docker are available.
2. Enter a public GitHub repository URL such as `https://github.com/owner/repo`.
3. Optionally enter a branch name. Leave it blank to use the repository default branch.
4. Enter the app name and host port.
5. Click `Deploy`.

The agent will clone the repo, detect the project stack, generate `Dockerfile.autodeploy` and `docker-compose.autodeploy.yml`, start the container, and show the final service URL.

### 9. Access from another device using `http://LAN_IP:PORT`

After deployment succeeds, the desktop UI shows a LAN URL such as:

```text
http://192.168.1.10:8080
```

To open the app from another phone, tablet, or computer on the same network:

1. Make sure the other device is on the same LAN as the agent.
2. Use the LAN URL shown in the desktop UI.
3. Open `http://LAN_IP:PORT` in a browser on the other device.

Optional helper script:

```bash
sudo ./scripts/open-port.sh 8080
```

The script checks whether `ufw` exists, opens the given TCP port, and prints a LAN URL hint. It is not run automatically.

## Agent behavior

The current MVP uses one deployment flow:

- clone the public GitHub repo
- detect a supported stack
- generate `Dockerfile.autodeploy`
- generate `docker-compose.autodeploy.yml`
- run `docker compose -f docker-compose.autodeploy.yml up -d --build`
- health check the service on the selected host port

Supported auto-detected stacks:

- Next.js
- Vite
- Express
- Static sites

Public repositories that fit these stack rules are the supported deployment targets for this MVP.

## MVP assumptions

- The target repository is public or already accessible from the Ubuntu agent.
- For generated Docker deployments, the repository must expose the scripts the agent expects for that stack.
- The deployed app must listen on the generated container port.

## Sample project

A minimal Express app is included at `examples/express-app` with:

- `package.json`
- `server.js`
- a `start` script
- port binding on `process.env.PORT || 3000`

## Deploy the sample locally

To test the sample app with the desktop client, push `examples/express-app` to a GitHub repository and deploy that repository URL from the app.

1. Create a new GitHub repo for the sample.
2. Copy the sample app into that repo root.
3. Push it to GitHub.
4. Start the local agent:

```bash
pnpm dev:agent
```

5. Start the desktop app:

```bash
pnpm dev:desktop
```

6. In the desktop UI, deploy the GitHub URL with values like:

- Repo URL: `https://github.com/<your-user>/<your-sample-repo>`
- Branch: leave blank to use the repo default branch, or enter `main`
- App name: `express-sample`
- Host port: `8080`

The agent should detect the repo as an Express app, generate Docker files automatically, and return a LAN URL such as `http://<agent-lan-ip>:8080`.

## Troubleshooting

### Port already used

If deployment fails with `Port already in use`:

- Choose a different host port in the desktop app, such as `8081` or `3001`.
- Or stop the process that is already using the port.

To inspect a port on Ubuntu:

```bash
sudo ss -ltnp | grep :8080
```

### Docker permission denied

If you see `Permission denied to the Docker socket`:

- Add your user to the `docker` group.
- Refresh the shell session or sign out and sign back in.

```bash
sudo usermod -aG docker $USER
newgrp docker
docker ps
```

### Firewall blocks LAN access

If deployment succeeds locally but another device cannot open `http://LAN_IP:PORT`:

- Confirm the app opens on the agent machine first.
- Confirm both devices are on the same local network.
- Allow the chosen port through the firewall.

For `ufw`:

```bash
sudo ufw allow 8080/tcp
sudo ufw status
```

Or use the helper script manually:

```bash
sudo ./scripts/open-port.sh 8080
```

### Git clone failed

If deployment fails with `Git clone failed`:

- Verify the repository URL is correct and public.
- Confirm the branch exists.
- Test cloning directly on the agent machine.

```bash
git clone https://github.com/owner/repo.git
```

If the direct clone fails, fix repository access or the URL before retrying from the desktop app.

## Useful scripts

- `pnpm dev`
- `pnpm dev:agent`
- `pnpm dev:desktop`
- `pnpm build`
- `pnpm --filter @deploy/desktop bundle`
- `pnpm typecheck`
