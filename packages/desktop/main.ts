/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import os from 'node:os';
import pkg from './package.json';
import * as steps from './lib/steps';
import { readContext } from './lib/context';
import type { DesktopContext, RunnerContext } from './lib/types';

// The app runs against a repository checkout (compose file, cdk.context.json).
const repoRoot = process.env.MAT_REPO_ROOT || path.resolve(__dirname, '..', '..');
const image = process.env.MAT_CDK_RUNNER_IMAGE || pkg.mat.cdkRunnerImage;
const ctx = (): RunnerContext =>
  ({ repoRoot, image, home: os.homedir(), platform: process.platform, env: process.env });

let win: BrowserWindow | undefined;
let busy = false; // bootstrap/deploy in progress

function createWindow(): void {
  win = new BrowserWindow({
    width: 1100, height: 800,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, webviewTag: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('close', (e) => {
    if (!busy) return;
    const choice = dialog.showMessageBoxSync(win!, {
      type: 'warning', buttons: ['Keep running', 'Quit anyway'], defaultId: 0, cancelId: 0,
      message: 'A deployment is in progress.',
      detail: 'Closing now can leave the CloudFormation deployment unfinished.',
    });
    if (choice === 0) e.preventDefault();
  });
}

const log = (s: string): void => {
  if (win && !win.isDestroyed()) win.webContents.send('log', s);
};
const confirm = async (message: string): Promise<boolean> =>
  (await dialog.showMessageBox(win!, { type: 'question', buttons: ['No', 'Yes'], defaultId: 1, cancelId: 0, message }))
    .response === 1;

ipcMain.handle('context:read', () => readContext(repoRoot));
ipcMain.handle('local:start', async () => {
  try { return { ok: true, url: await steps.runLocal(ctx(), log) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
});
ipcMain.handle('local:stop', async () => {
  try { await steps.stopLocal(ctx(), log); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
});
ipcMain.handle('deploy:start', async (_e, values: DesktopContext) => {
  if (busy) return { ok: false, error: 'A deployment is already running' };
  busy = true;
  try { return { ok: true, result: await steps.deploy(ctx(), values, { log, confirm }) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
  finally { busy = false; }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
