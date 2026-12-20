const { spawn } = require('node:child_process');

// Run a command, streaming each chunk to onData. Resolves {code, output}.
function run(cmd, args, { onData, cwd } = {}) {
  return new Promise((resolve) => {
    let output = '';
    let child;
    try {
      child = spawn(cmd, args, { cwd });
    } catch (e) {
      return resolve({ code: -1, output: String(e) });
    }
    const handle = (d) => { const s = d.toString(); output += s; if (onData) onData(s); };
    child.stdout.on('data', handle);
    child.stderr.on('data', handle);
    child.on('error', (e) => resolve({ code: -1, output: output + String(e) }));
    child.on('close', (code) => resolve({ code, output }));
  });
}

module.exports = { run };
