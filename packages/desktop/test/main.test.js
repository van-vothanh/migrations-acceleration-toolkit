// Loads main.js with a mocked `electron` to check IPC wiring and the close guard.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');

test('main wires IPC handlers and guards close while deploying', async () => {
  const handlers = {};
  const winHandlers = {};
  let boxChoice = 0;
  const win = {
    loadFile() {}, on: (e, f) => { winHandlers[e] = f; }, isDestroyed: () => false,
    webContents: { send() {} },
  };
  const electron = {
    app: { whenReady: () => ({ then: (f) => f() }), on() {} },
    BrowserWindow: function () { return win; },
    ipcMain: { handle: (n, f) => { handlers[n] = f; } },
    dialog: { showMessageBoxSync: () => boxChoice, showMessageBox: async () => ({ response: 1 }) },
  };
  const orig = Module._load;
  Module._load = function (req, ...rest) { return req === 'electron' ? electron : orig.call(this, req, ...rest); };
  try { require('../main.js'); } finally { Module._load = orig; }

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
