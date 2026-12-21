/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
import { spawn } from 'node:child_process';
import type { CommandResult } from './types';

export interface RunOptions {
  onData?: (chunk: string) => void;
  cwd?: string;
  // Merged over process.env, not a replacement for it.
  env?: NodeJS.ProcessEnv;
}

// Run a command, streaming each chunk to onData. Resolves {code, output}.
export function run(cmd: string, args: string[], { onData, cwd, env }: RunOptions = {}): Promise<CommandResult> {
  return new Promise((resolve) => {
    let output = '';
    let child;
    try {
      child = spawn(cmd, args, { cwd, env: env ? { ...process.env, ...env } : undefined });
    } catch (e) {
      resolve({ code: -1, output: String(e) });
      return;
    }
    const handle = (d: Buffer) => { const s = d.toString(); output += s; if (onData) onData(s); };
    child.stdout.on('data', handle);
    child.stderr.on('data', handle);
    child.on('error', (e) => resolve({ code: -1, output: output + String(e) }));
    child.on('close', (code) => resolve({ code, output }));
  });
}
