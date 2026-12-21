/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */

// Builds `docker` argument lists for running steps in the cdk-runner image.
import path from 'node:path';
import type { RunnerContext } from './types';

export const CONTAINER = 'mat-cdk-runner';

export function dockerSocketMount(platform: NodeJS.Platform): string {
  // Docker Desktop on Windows exposes the daemon to Linux containers through
  // this POSIX-style path (the named pipe itself cannot be bind mounted).
  return platform === 'win32'
    ? '//var/run/docker.sock:/var/run/docker.sock'
    : '/var/run/docker.sock:/var/run/docker.sock';
}

function awsMount(home: string): string {
  return `${path.join(home, '.aws')}:/root/.aws:ro`;
}

function passthroughEnv(env: NodeJS.ProcessEnv): string[] {
  const args: string[] = [];
  for (const k of ['AWS_PROFILE', 'AWS_REGION', 'AWS_DEFAULT_REGION']) {
    if (env[k]) args.push('-e', `${k}=${env[k]}`);
  }
  return args;
}

type RunnerBase = Pick<RunnerContext, 'image' | 'home' | 'env'>;

// One-shot command (preflight checks).
export function runArgs({ image, home, env, cmd }: RunnerBase & { cmd: string[] }): string[] {
  return [
    'run', '--rm',
    '-v', awsMount(home),
    ...passthroughEnv(env),
    image, ...cmd,
  ];
}

// Long-lived container so build, bootstrap and deploy share state while the
// UI can ask questions between steps (e.g. "Build failed - deploy anyway?").
export function startArgs(
  { image, repoRoot, home, platform, env }: RunnerBase & Pick<RunnerContext, 'repoRoot' | 'platform'>,
): string[] {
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

export const execArgs = (cmd: string): string[] => ['exec', CONTAINER, 'bash', '-c', cmd];

// A deploy needs infra's compiled TS and the bundles its CDK stack's
// DockerImageAssets read from dist/ (the same bundle targets
// packages/infra/project.json's own "synth" target depends on) - not
// `pnpm build:all`. That target also runs lint, test and checkov for every
// project, and nx.json wires the "lint" target to a license#sync generator
// that crashes inside this container (no .git present). None of those are
// needed to deploy, so this skips them rather than working around them.
// --parallel=1: Docker Desktop's default VM memory (often ~8GB, far less than
// the host's own) can't take nx's default concurrency across this many heavy
// bundlers (frontend's alone emits thousands of chunks) - it gets silently
// OOM-killed mid-build, with no error, because the kernel doing the killing
// is the VM's, not this container's. Serial is slower but actually finishes.
export const BUILD_CMD =
  '(cd engines/database && npm ci && npm run build) && pnpm install --frozen-lockfile && ' +
  'pnpm nx run-many -t compile --all --parallel=1 && ' +
  'pnpm nx run-many -t bundle --parallel=1 --projects=@mat/frontend,@mat/backend,@mat/kiro-agent,@mat/strands-agent,' +
  '@mat/engine-core-api,@mat/engine-core-mcp-server,@mat/engine-core-pilet';

export const BOOTSTRAP_CMD = 'cd packages/infra && cdk bootstrap';
export const DEPLOY_CMD = 'cd packages/infra && cdk deploy --require-approval=never';

// Mirrors generate_self_signed_cert/import_certificate_to_acm in deploy.sh.
// Prints the ARN on the final line prefixed with CERTIFICATE_ARN=.
export const CERT_CMD = [
  'set -e',
  'mkdir -p packages/infra/certs',
  'openssl req -x509 -newkey rsa:2048 -sha256 -days 365 -nodes -keyout packages/infra/certs/private.key -out packages/infra/certs/certificate.pem -subj "/CN=mat.internal" -addext "subjectAltName=DNS:mat.internal"',
  'openssl x509 -in packages/infra/certs/certificate.pem -out packages/infra/certs/certificate.pem -outform PEM',
  'arn=$(aws acm import-certificate --certificate fileb://packages/infra/certs/certificate.pem --private-key fileb://packages/infra/certs/private.key --output text --query CertificateArn)',
  'echo "CERTIFICATE_ARN=$arn"',
].join('\n');

// Local-run bundle build; exports dist/ to the host.
export function bundleArgs({ image, repoRoot }: Pick<RunnerContext, 'image' | 'repoRoot'>): string[] {
  return [
    'run', '--rm',
    '-v', `${path.join(repoRoot, 'dist')}:/app/dist`,
    image, 'bash', '-c',
    'pnpm nx run-many -t bundle --projects=@mat/frontend,@mat/backend,@mat/kiro-agent --output-style=stream',
  ];
}
