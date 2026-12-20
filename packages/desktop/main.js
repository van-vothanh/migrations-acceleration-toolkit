const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const os = require('node:os');
const pkg = require('./package.json');
const steps = require('./lib/steps');
const { readContext } = require('./lib/context');

// The app runs against a repository checkout (compose file, cdk.context.json).
const repoRoot = process.env.MAT_REPO_ROOT || path.resolve(__dirname, '..', '..');
const image = process.env.MAT_CDK_RUNNER_IMAGE || pkg.mat.cdkRunnerImage;
const ctx = () => ({ repoRoot, image, home: os.homedir(), platform: process.platform, env: process.env });

let win;
let busy = false; // bootstrap/deploy in progress

function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 800,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, webviewTag: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('close', (e) => {
    if (!busy) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning', buttons: ['Keep running', 'Quit anyway'], defaultId: 0, cancelId: 0,
      message: 'A deployment is in progress.',
      detail: 'Closing now can leave the CloudFormation deployment unfinished.',
    });
    if (choice === 0) e.preventDefault();
  });
}

const log = (s) => win && !win.isDestroyed() && win.webContents.send('log', s);
const confirm = async (message) =>
  (await dialog.showMessageBox(win, { type: 'question', buttons: ['No', 'Yes'], defaultId: 1, cancelId: 0, message })).response === 1;

ipcMain.handle('context:read', () => readContext(repoRoot));
ipcMain.handle('local:start', async () => {
  try { return { ok: true, url: await steps.runLocal(ctx(), log) }; }
  catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('deploy:start', async (_e, values) => {
  if (busy) return { ok: false, error: 'A deployment is already running' };
  busy = true;
  try { return { ok: true, result: await steps.deploy(ctx(), values, { log, confirm }) }; }
  catch (e) { return { ok: false, error: e.message }; }
  finally { busy = false; }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
