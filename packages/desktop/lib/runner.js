// Builds `docker` argument lists for running steps in the cdk-runner image.
const path = require('node:path');

const CONTAINER = 'mat-cdk-runner';

function dockerSocketMount(platform) {
  // Docker Desktop on Windows exposes the daemon to Linux containers through
  // this POSIX-style path (the named pipe itself cannot be bind mounted).
  return platform === 'win32'
    ? '//var/run/docker.sock:/var/run/docker.sock'
    : '/var/run/docker.sock:/var/run/docker.sock';
}

function awsMount(home) {
  return `${path.join(home, '.aws')}:/root/.aws:ro`;
}

function passthroughEnv(env) {
  const args = [];
  for (const k of ['AWS_PROFILE', 'AWS_REGION', 'AWS_DEFAULT_REGION']) {
    if (env[k]) args.push('-e', `${k}=${env[k]}`);
  }
  return args;
}

// One-shot command (preflight checks).
function runArgs({ image, home, env, cmd }) {
  return [
    'run', '--rm',
    '-v', awsMount(home),
    ...passthroughEnv(env),
    image, ...cmd,
  ];
}

// Long-lived container so build, bootstrap and deploy share state while the
// UI can ask questions between steps (e.g. "Build failed - deploy anyway?").
function startArgs({ image, repoRoot, home, platform, env }) {
  return [
    'run', '-d', '--name', CONTAINER,
    '-v', awsMount(home),
    '-v', dockerSocketMount(platform),
    '-v', `${path.join(repoRoot, 'packages', 'infra')}:/app/packages/infra`,
    '-e', 'CDK_DOCKER=/app/packages/infra/docker-wrapper.sh',
    ...passthroughEnv(env),
    image, 'sleep', 'infinity',
  ];
}

const execArgs = (cmd) => ['exec', CONTAINER, 'bash', '-lc', cmd];

// Same chain as deploy.sh lines 314-316
const BUILD_CMD =
  '(cd engines/database && npm ci && npm run build) && pnpm install --frozen-lockfile && pnpm build:all';

const BOOTSTRAP_CMD = 'cd packages/infra && cdk bootstrap';
const DEPLOY_CMD = 'cd packages/infra && cdk deploy --require-approval=never';

// Mirrors generate_self_signed_cert/import_certificate_to_acm in deploy.sh.
// Prints the ARN on the final line prefixed with CERTIFICATE_ARN=.
const CERT_CMD = [
  'set -e',
  'mkdir -p packages/infra/certs',
  'openssl req -x509 -newkey rsa:2048 -sha256 -days 365 -nodes -keyout packages/infra/certs/private.key -out packages/infra/certs/certificate.pem -subj "/CN=mat.internal" -addext "subjectAltName=DNS:mat.internal"',
  'openssl x509 -in packages/infra/certs/certificate.pem -out packages/infra/certs/certificate.pem -outform PEM',
  'arn=$(aws acm import-certificate --certificate fileb://packages/infra/certs/certificate.pem --private-key fileb://packages/infra/certs/private.key --output text --query CertificateArn)',
  'echo "CERTIFICATE_ARN=$arn"',
].join('\n');

// Local-run bundle build; exports dist/ to the host.
function bundleArgs({ image, repoRoot }) {
  return [
    'run', '--rm',
    '-v', `${path.join(repoRoot, 'dist')}:/app/dist`,
    image, 'bash', '-lc',
    'pnpm nx run-many -t bundle --projects=@mat/frontend,@mat/backend,@mat/kiro-agent --output-style=stream',
  ];
}

module.exports = {
  CONTAINER, runArgs, startArgs, execArgs, bundleArgs, dockerSocketMount,
  BUILD_CMD, BOOTSTRAP_CMD, DEPLOY_CMD, CERT_CMD,
};
