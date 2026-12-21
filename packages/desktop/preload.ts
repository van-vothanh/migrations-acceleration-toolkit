/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('mat', {
  readContext: () => ipcRenderer.invoke('context:read'),
  startLocal: () => ipcRenderer.invoke('local:start'),
  stopLocal: () => ipcRenderer.invoke('local:stop'),
  startDeploy: (values: Record<string, string>) => ipcRenderer.invoke('deploy:start', values),
  onLog: (cb: (chunk: string) => void) => ipcRenderer.on('log', (_e, s: string) => cb(s)),
});
