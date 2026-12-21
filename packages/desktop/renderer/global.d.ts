/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */

// Ambient types for the API preload.ts exposes via contextBridge. This
// program compiles against the DOM lib, not Node's, so it declares its own
// plain shapes instead of importing lib/types.ts.
type DeployValues = Record<string, string>;

type LocalStartResult = { ok: true; url: string } | { ok: false; error: string };
type LocalStopResult = { ok: true } | { ok: false; error: string };
type DeployStartResult = { ok: true; result: string } | { ok: false; error: string };

interface MatApi {
  readContext: () => Promise<DeployValues>;
  startLocal: () => Promise<LocalStartResult>;
  stopLocal: () => Promise<LocalStopResult>;
  startDeploy: (values: DeployValues) => Promise<DeployStartResult>;
  onLog: (cb: (chunk: string) => void) => void;
}

interface Window {
  mat: MatApi;
}

// lib.dom.d.ts does not know about Electron's <webview> tag.
interface HTMLWebViewElement extends HTMLElement {
  src: string;
}

interface HTMLElementTagNameMap {
  webview: HTMLWebViewElement;
}
