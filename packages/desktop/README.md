# MAT Desktop

Electron wizard that wraps the local-run and AWS-deploy paths of `deploy.sh` and
`packages/infra/docker-compose.yml`. The only host dependency is **Docker**; all
Node/pnpm/CDK/AWS CLI/openssl work runs in the `cdk-runner` image
(`Dockerfile.cdk-runner` at the repo root).

This package is excluded from the pnpm workspace (like `engines/database`) and
uses npm, so Electron is not installed in the cdk-runner image.

Source is TypeScript, compiled in place next to each `.ts` file (no `dist/`):
`npm run build` runs `tsc` twice, once for the main/preload/lib/test files
(Node-targeted) and once for `renderer/renderer.ts` (DOM-targeted, since it
runs in the browser-like renderer process and can't share lib settings with
the Node side). `npm start`, `npm test` and `npm run package` all run the
build first.

```bash
cd packages/desktop
npm install
npm start          # npm test runs the unit tests (no Electron needed)
```

Run it from a repository checkout (override with `MAT_REPO_ROOT`). The runner
image defaults to `mat.cdkRunnerImage` in `package.json`; override with
`MAT_CDK_RUNNER_IMAGE` (e.g. a locally built image:
`docker build -f Dockerfile.cdk-runner -t mat-cdk-runner:dev .`).

The window has two tabs: **Main** (mode picker, forms, buttons, the running
webview) and **Logs** (the shared stdout/stderr pane). Starting a build or
deploy switches to Logs automatically; switching back to Main doesn't lose it.

- **Run locally**: `docker info` preflight, bundle build in the runner image
  (exports `dist/`), `docker compose up --build`, polls
  `http://localhost:2022/api/healthcheck`, then embeds `http://localhost:4200`.
  Start is disabled from the first click until Stop or a failure returns the UI
  to idle; Stop runs `docker compose down` to remove the `mat-platform` and
  `kiro-agent` containers.
- **Deploy to AWS**: form prefilled from / saved to `packages/infra/cdk.context.json`
  (same keys and rules as `deploy.sh`). Preflight: `docker info`,
  `sts get-caller-identity`, `CDKToolkit` stack check (bootstrap only if
  missing) and the EC2 vCPU quota (`L-1216C47A`). Build, bootstrap and deploy run
  in one long-lived runner container with `~/.aws` (read-only), the Docker socket
  and `packages/infra/` mounted. Closing the window mid-deploy asks for confirmation.

Notes: on Windows the socket is mounted as `//var/run/docker.sock` (untested);
packaging is unsigned (`npm run package`).
