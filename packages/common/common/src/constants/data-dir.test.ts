/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * `MAT_DATA_DIR`/`MAT_DATA_HOST_DIR` are resolved at module load, so each
 * case imports the module fresh with the environment stubbed - the pattern
 * `host.test.ts` established.
 */
async function loadModule(env: { dataDir?: string; hostDir?: string } = {}) {
  vi.resetModules();
  vi.stubEnv('MAT_DATA_DIR', env.dataDir ?? '');
  vi.stubEnv('MAT_DATA_HOST_DIR', env.hostDir ?? '');
  return import('./data-dir.js');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('toHostDataPath', () => {
  it('is a no-op when MAT_DATA_HOST_DIR is unset', async () => {
    const { toHostDataPath } = await loadModule({ dataDir: '/data/mat' });

    expect(toHostDataPath('/data/mat/engines/repo-abc/data')).toBe(
      '/data/mat/engines/repo-abc/data',
    );
  });

  it('rewrites a MAT_DATA_DIR-rooted path onto the real host directory', async () => {
    const { toHostDataPath } = await loadModule({
      dataDir: '/data/mat',
      hostDir: '/Users/dev/mat-repo/.mat-data',
    });

    expect(toHostDataPath('/data/mat/engines/repo-abc/data')).toBe(
      '/Users/dev/mat-repo/.mat-data/engines/repo-abc/data',
    );
  });

  it('rewrites MAT_DATA_DIR itself', async () => {
    const { toHostDataPath } = await loadModule({
      dataDir: '/data/mat',
      hostDir: '/Users/dev/mat-repo/.mat-data',
    });

    expect(toHostDataPath('/data/mat')).toBe('/Users/dev/mat-repo/.mat-data');
  });
});
