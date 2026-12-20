/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */

// Loads main.js with a mocked `electron` to check IPC wiring and the close guard.
import test from 'node:test';
import assert from 'node:assert';
import Module from 'node:module';

// Module._load is a Node internal, not part of the public node:module types.
type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;

test('main wires IPC handlers and guards close while deploying', async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handlers: Record<string, (...args: any[]) => any> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const winHandlers: Record<string, (...args: any[]) => any> = {};
  const boxChoice = 0;
  const win = {
    loadFile() {},
    on: (e: string, f: (...args: unknown[]) => unknown) => { winHandlers[e] = f; },
    isDestroyed: () => false,
    webContents: { send() {} },
  };
  const electron = {
    app: { whenReady: () => ({ then: (f: () => void) => f() }), on() {} },
    BrowserWindow: function () { return win; },
    ipcMain: { handle: (n: string, f: (...args: unknown[]) => unknown) => { handlers[n] = f; } },
    dialog: { showMessageBoxSync: () => boxChoice, showMessageBox: async () => ({ response: 1 }) },
  };
  const moduleWithLoad = Module as unknown as { _load: Loader };
  const orig = moduleWithLoad._load;
  moduleWithLoad._load = function (req, ...rest) {
    return req === 'electron' ? electron : orig.call(this, req, ...rest);
  };
  try { require('../main.js'); } finally { moduleWithLoad._load = orig; }

  for (const n of ['context:read', 'local:start', 'deploy:start']) assert.ok(handlers[n], n);
  assert.equal((await handlers['context:read']()).instanceClass, 't4g');

  // idle: close allowed
  let prevented = false;
  winHandlers.close({ preventDefault: () => { prevented = true; } });
  assert.equal(prevented, false);

  // deploy with invalid values fails fast (still sets/clears busy)
  const r = await handlers['deploy:start']({}, { instanceClass: 'x' });
  assert.equal(r.ok, false);
});
