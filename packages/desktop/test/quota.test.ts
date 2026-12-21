/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
import test from 'node:test';
import assert from 'node:assert';
import * as q from '../lib/quota';
import * as r from '../lib/runner';

test('vcpus', () => {
  assert.equal(q.vcpusFor('m7g', '12xlarge'), 48);
  assert.throws(() => q.vcpusFor('t4g', '4xlarge'));
});
test('running usage counts only standard families', () => {
  assert.equal(q.runningStandardVcpus([['t3.large', 1, 2], ['m5.xlarge', 2, 2], ['p4d.24xlarge', 48, 2]]), 6);
});
test('evaluate', () => {
  assert.equal(q.evaluate({ quota: 10, used: 8, needed: 4 }).ok, false);
  assert.equal(q.evaluate({ quota: 10, used: 4, needed: 4 }).ok, true);
});
test('socket mount differs on windows', () => {
  assert.match(r.dockerSocketMount('win32'), /^\/\/var/);
  assert.match(r.dockerSocketMount('linux'), /^\/var/);
  const a = r.startArgs({ image: 'i', repoRoot: '/repo', home: '/home/u', platform: 'linux', env: {} });
  assert.ok(a.includes('/home/u/.aws:/root/.aws:ro'));
});
