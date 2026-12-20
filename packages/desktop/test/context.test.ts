/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readContext, writeContext, validate } from '../lib/context';

const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mat-'));
  fs.mkdirSync(path.join(d, 'packages', 'infra'), { recursive: true });
  return d;
};

test('defaults when no context file', () => {
  const c = readContext(tmp());
  assert.equal(c.instanceClass, 't4g');
  assert.equal(c.chatAgent, 'strands');
  assert.equal(c.hostedZoneId, '');
});

test('write preserves unknown keys and skips incomplete groups', () => {
  const d = tmp();
  const f = path.join(d, 'packages/infra/cdk.context.json');
  fs.writeFileSync(f, JSON.stringify({ other: 1, adminUserEmail: 'a@b.c' }));
  writeContext(d, {
    hostedZoneId: 'Z1', hostedZoneName: '', domainName: 'x', adminUserEmail: '',
    instanceClass: 'm7g', instanceSize: '4xlarge',
  });
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.equal(j.other, 1);
  assert.equal(j.adminUserEmail, 'a@b.c');
  assert.equal(j.hostedZoneId, undefined);
  assert.equal(j.instanceSize, '4xlarge');
});

test('validate', () => {
  const ok = {
    instanceClass: 't4g', instanceSize: 'large', dataStorage: 'ebs', ebsVolumeSize: '100',
    chatAgent: 'kiro', adminUserEmail: 'a@b.c',
  };
  assert.deepEqual(validate(ok), []);
  assert.equal(validate({ ...ok, instanceSize: '4xlarge' }).length, 1);
  assert.equal(validate({ ...ok, ebsVolumeSize: 'x' }).length, 1);
});
