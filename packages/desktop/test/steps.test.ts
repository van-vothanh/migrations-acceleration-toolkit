/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */

// Drives lib/steps.ts against a fake `docker` executable on PATH.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RunnerContext } from '../lib/types';
import * as steps from '../lib/steps';

function setup(script: string): { ctx: RunnerContext; calls: () => string[]; d: string } {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mat-steps-'));
  const bin = path.join(d, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'docker'), `#!/bin/bash\necho "$@" >> "${d}/calls.log"\n${script}\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(d, 'repo/packages/infra'), { recursive: true });
  process.env.PATH = `${bin}:${(process.env.PATH ?? '').split(':').filter((p) => !p.includes('mat-steps-')).join(':')}`;
  const calls = () => fs.readFileSync(path.join(d, 'calls.log'), 'utf8').trim().split('\n');
  const ctx: RunnerContext = { image: 'img:1', repoRoot: path.join(d, 'repo'), home: '/home/u', platform: 'linux', env: {} };
  return { ctx, calls, d };
}

const values = {
  instanceClass: 't4g', instanceSize: 'large', dataStorage: 'ebs', ebsVolumeSize: '100',
  chatAgent: 'strands', chatModel: 'm', adminUserEmail: 'a@b.c',
  hostedZoneId: '', hostedZoneName: '', domainName: '',
  cognitoUserPoolId: '', cognitoUserPoolDomain: '', tlsCertificateArn: '',
};

const HAPPY = `
case "$*" in
  info) exit 0;;
  *sts*) echo '{"Account":"123","Arn":"arn:x"}';;
  *"configure get region"*) echo us-east-1;;
  *get-service-quota*) echo 32.0;;
  *describe-instances*) echo '[["m5.large",1,2]]';;
  *describe-stacks*) exit \${STACK_RC:-0};;
  *CERTIFICATE_ARN*|*"openssl req"*) echo CERTIFICATE_ARN=arn:cert;;
  *) exit 0;;
esac`;

test('dockerPreflight fails with friendly message', async () => {
  setup('exit 1');
  await assert.rejects(steps.dockerPreflight(), /Docker is not running/);
});

test('deploy happy path: skips bootstrap, writes context, uses cert', async () => {
  const { ctx, calls, d } = setup(HAPPY);
  const logs: string[] = [];
  const r = await steps.deploy(ctx, values, { log: (s) => logs.push(s), confirm: async () => true });
  assert.equal(r, 'deployed');
  const c = calls().join('\n');
  assert.match(c, /cdk deploy --require-approval=never/);
  assert.doesNotMatch(c, /cdk bootstrap/);
  assert.match(c, /-v .*\.aws:\/root\/\.aws:ro/);
  assert.match(c, /rm -f mat-cdk-runner/);
  const j = JSON.parse(fs.readFileSync(path.join(d, 'repo/packages/infra/cdk.context.json'), 'utf8'));
  assert.equal(j.adminUserEmail, 'a@b.c');
  assert.equal(j.tlsCertificateArn, 'arn:cert');
});

test('deploy bootstraps when CDKToolkit missing', async () => {
  process.env.STACK_RC = '1';
  const { ctx, calls } = setup(HAPPY);
  const r = await steps.deploy(ctx, values, { log() {}, confirm: async () => true });
  assert.equal(r, 'deployed');
  assert.match(calls().join('\n'), /cdk bootstrap/);
  delete process.env.STACK_RC;
});

test('build failure asks and aborts on no; container removed', async () => {
  const { ctx, calls } = setup(`case "$*" in *"pnpm install"*) exit 1;; esac\n${HAPPY}`);
  const asked: string[] = [];
  const r = await steps.deploy(ctx, values, {
    log() {}, confirm: async (m) => { asked.push(m); return !/Build failed/.test(m); },
  });
  assert.equal(r, 'cancelled');
  assert.ok(asked.some((m) => /Build failed/.test(m)));
  assert.doesNotMatch(calls().join('\n'), /cdk deploy/);
  assert.match(calls().slice(-1)[0], /rm -f/);
});

test('quota exceeded prompts', async () => {
  const { ctx } = setup(HAPPY.replace('echo 32.0', 'echo 3.0'));
  const asked: string[] = [];
  const r = await steps.deploy(ctx, values, { log() {}, confirm: async (m) => { asked.push(m); return false; } });
  assert.equal(r, 'cancelled');
  assert.match(asked[0], /vCPUs/);
});

test('runLocal builds bundles, compose, returns url when healthy', async () => {
  const { ctx, calls } = setup('[ "$1" = compose ] && sleep 2; exit 0');
  const url = await steps.runLocal(ctx, () => {}, {
    health: async () => { await new Promise((r) => setTimeout(r, 300)); return true; }, intervalMs: 1,
  });
  assert.equal(url, 'http://localhost:4200');
  assert.match(calls().join('\n'), /nx run-many -t bundle --projects=@mat\/frontend,@mat\/backend,@mat\/kiro-agent/);
  assert.match(calls().join('\n'), /compose up --build/);
});

test('runLocal errors if compose exits early', async () => {
  const { ctx } = setup('exit 0');
  await assert.rejects(
    steps.runLocal(ctx, () => {}, { health: async () => false, intervalMs: 20, attempts: 5 }),
    /exited|Timed out/,
  );
});

test('stopLocal runs compose down from packages/infra', async () => {
  const { ctx, calls } = setup('exit 0');
  await steps.stopLocal(ctx, () => {});
  assert.match(calls().join('\n'), /compose down/);
});

test('stopLocal throws when compose down fails', async () => {
  const { ctx } = setup('exit 1');
  await assert.rejects(steps.stopLocal(ctx, () => {}), /docker compose down failed/);
});
