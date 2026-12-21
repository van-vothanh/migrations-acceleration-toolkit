/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */

// Orchestrates the local-run and deploy flows. UI-independent: callers inject
// `log` (stream sink) and `confirm` (async yes/no dialog).
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import { run } from './proc';
import * as runner from './runner';
import * as quota from './quota';
import { readContext, writeContext, validate } from './context';
import type { DesktopContext, RunnerContext } from './types';

export type LogFn = (chunk: string) => void;
export type ConfirmFn = (message: string) => Promise<boolean>;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function dockerPreflight(): Promise<void> {
  const r = await run('docker', ['info']);
  if (r.code !== 0) throw new Error('Docker is not running. Start Docker and try again.');
}

type HealthCheck = (url: string) => Promise<boolean>;

function checkHealth(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve((res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(3000, () => { req.destroy(); resolve(false); });
  });
}

interface RunLocalOptions {
  health?: HealthCheck;
  attempts?: number;
  intervalMs?: number;
}

export async function runLocal(
  ctx: RunnerContext,
  log: LogFn,
  { health = checkHealth, attempts = 120, intervalMs = 5000 }: RunLocalOptions = {},
): Promise<string> {
  const { image, repoRoot } = ctx;
  await dockerPreflight();
  fs.mkdirSync(path.join(repoRoot, 'dist'), { recursive: true });
  log('==> Building bundles in the cdk-runner image\n');
  const b = await run('docker', runner.bundleArgs({ image, repoRoot }), { onData: log });
  if (b.code !== 0) throw new Error('Bundle build failed');
  log('==> docker compose up --build\n');
  // MAT_DATA_HOST_DIR tells the backend (running inside mat-platform) the
  // real host path backing its /data/mat bind mount, so it can translate
  // paths before asking the host daemon to bind-mount them into engine
  // containers - see toHostDataPath() in packages/common.
  const matDataHostDir = path.join(repoRoot, '.mat-data');
  // Not awaited: compose stays attached for the lifetime of the app.
  const compose = run('docker', ['compose', 'up', '--build'], {
    cwd: path.join(repoRoot, 'packages', 'infra'), onData: log, env: { MAT_DATA_HOST_DIR: matDataHostDir },
  });
  let exited = false;
  compose.then((r) => { exited = true; log(`docker compose exited with code ${r.code}\n`); });
  for (let i = 0; i < attempts; i++) {
    if (exited) throw new Error('docker compose exited before the platform became healthy');
    if (await health('http://localhost:2022/api/healthcheck')) return 'http://localhost:4200';
    await sleep(intervalMs);
  }
  throw new Error('Timed out waiting for mat-platform healthcheck');
}

// `down` rather than `stop`: also removes the containers, so a later `up
// --build` recreates them cleanly instead of reusing a stopped one.
export async function stopLocal(ctx: RunnerContext, log: LogFn): Promise<void> {
  const r = await run('docker', ['compose', 'down'], {
    cwd: path.join(ctx.repoRoot, 'packages', 'infra'), onData: log,
  });
  if (r.code !== 0) throw new Error('docker compose down failed');
}

function runnerBase(ctx: RunnerContext) {
  return { image: ctx.image, home: ctx.home, env: ctx.env };
}

async function docker(ctx: RunnerContext, cmd: string[], onData?: LogFn) {
  return run('docker', runner.runArgs({ ...runnerBase(ctx), cmd }), { onData });
}

interface AuthInfo {
  account: string;
  arn: string;
  region: string;
}

async function checkAuth(ctx: RunnerContext, log: LogFn): Promise<AuthInfo> {
  const r = await docker(ctx, ['aws', 'sts', 'get-caller-identity', '--output', 'json']);
  if (r.code !== 0) throw new Error(`AWS authentication failed (check ~/.aws / SSO login):\n${r.output}`);
  const id = JSON.parse(r.output);
  const reg = await docker(ctx, ['aws', 'configure', 'get', 'region']);
  const region = ctx.env.AWS_REGION || ctx.env.AWS_DEFAULT_REGION || reg.output.trim() || 'unknown';
  log(`AWS account ${id.Account} (${id.Arn}), region ${region}\n`);
  return { account: id.Account, arn: id.Arn, region };
}

async function isBootstrapped(ctx: RunnerContext): Promise<boolean> {
  const r = await docker(ctx, ['aws', 'cloudformation', 'describe-stacks', '--stack-name', 'CDKToolkit']);
  return r.code === 0;
}

type QuotaCheck = { unknown: true; needed: number } | quota.QuotaEvaluation;

export async function checkQuota(
  ctx: RunnerContext,
  values: Pick<DesktopContext, 'instanceClass' | 'instanceSize'>,
): Promise<QuotaCheck> {
  const needed = quota.vcpusFor(values.instanceClass, values.instanceSize);
  const q = await docker(ctx, [
    'aws', 'service-quotas', 'get-service-quota', '--service-code', 'ec2',
    '--quota-code', quota.QUOTA_CODE, '--query', 'Quota.Value', '--output', 'text',
  ]);
  const u = await docker(ctx, [
    'aws', 'ec2', 'describe-instances', '--filters', 'Name=instance-state-name,Values=running',
    '--query', 'Reservations[].Instances[].[InstanceType,CpuOptions.CoreCount,CpuOptions.ThreadsPerCore]', '--output', 'json',
  ]);
  if (q.code !== 0 || u.code !== 0) return { unknown: true, needed };
  return quota.evaluate({
    quota: Number(q.output.trim()), used: quota.runningStandardVcpus(JSON.parse(u.output)), needed,
  });
}

export type DeployResult = 'cancelled' | 'deployed';

export async function deploy(
  ctx: RunnerContext,
  values: DesktopContext,
  { log, confirm }: { log: LogFn; confirm: ConfirmFn },
): Promise<DeployResult> {
  const errors = validate(values);
  if (errors.length) throw new Error(errors.join('\n'));
  await dockerPreflight();
  const who = await checkAuth(ctx, log);
  const qr = await checkQuota(ctx, values);
  if ('unknown' in qr) {
    log('Could not read the EC2 vCPU quota; skipping the quota check.\n');
  } else {
    log(`EC2 vCPU quota: ${qr.used}/${qr.quota} in use, deploy needs ${qr.needed}\n`);
    if (!qr.ok && !(await confirm(
      `This deploy needs ${qr.needed} vCPUs but only ${qr.available} are available in your Running On-Demand Standard instances quota. Continue anyway?`,
    ))) {
      return 'cancelled';
    }
  }
  if (!(await confirm(`Deploy to account ${who.account} in ${who.region}?`))) return 'cancelled';

  writeContext(ctx.repoRoot, values);

  await run('docker', ['rm', '-f', runner.CONTAINER]);
  const started = await run(
    'docker',
    runner.startArgs({ ...runnerBase(ctx), repoRoot: ctx.repoRoot, platform: ctx.platform }),
    { onData: log },
  );
  if (started.code !== 0) throw new Error('Could not start the cdk-runner container');
  const exec = (cmd: string) => run('docker', runner.execArgs(cmd), { onData: log });
  try {
    const hasZone = values.hostedZoneId && values.hostedZoneName;
    if (!hasZone && !readContext(ctx.repoRoot).tlsCertificateArn) {
      log('==> Generating and importing a self-signed certificate\n');
      const c = await exec(runner.CERT_CMD);
      const m = /CERTIFICATE_ARN=(\S+)/.exec(c.output);
      if (c.code !== 0 || !m) throw new Error('Self-signed certificate setup failed');
      writeContext(ctx.repoRoot, { ...values, tlsCertificateArn: m[1] });
    }
    log('==> Building\n');
    const b = await exec(runner.BUILD_CMD);
    if (b.code !== 0 && !(await confirm('Build failed - deploy anyway?'))) return 'cancelled';
    if (!(await isBootstrapped(ctx))) {
      log('==> CDKToolkit stack not found, bootstrapping\n');
      if ((await exec(runner.BOOTSTRAP_CMD)).code !== 0) throw new Error('cdk bootstrap failed');
    }
    log('==> Deploying\n');
    if ((await exec(runner.DEPLOY_CMD)).code !== 0) throw new Error('cdk deploy failed');
    return 'deployed';
  } finally {
    await run('docker', ['rm', '-f', runner.CONTAINER]);
  }
}
