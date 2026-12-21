/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
import path from 'path';

/**
 * The root data directory for MAT.
 *
 * Controlled by the `MAT_DATA_DIR` environment variable.
 * Defaults to `/tmp/mat` for local development.
 * In deployed containers this should be set to a persistent path (e.g. `/data/mat`).
 */
export const MAT_DATA_DIR: string = process.env.MAT_DATA_DIR || '/tmp/mat';

/**
 * Resolve a sub-path relative to the MAT data directory.
 *
 * @example
 * ```ts
 * matDataPath('workflows')        // => '/tmp/mat/workflows'
 * matDataPath('chat', 'sessions') // => '/tmp/mat/chat/sessions'
 * ```
 */
export function matDataPath(...segments: string[]): string {
  return path.join(MAT_DATA_DIR, ...segments);
}

/**
 * Real host path backing `MAT_DATA_DIR`, when the process that will reach
 * the Docker daemon isn't itself the host — docker-outside-of-docker, as in
 * local dev's `docker compose` setup, where the backend's view of its own
 * data directory (`MAT_DATA_DIR`, e.g. `/data/mat`) is a path inside its own
 * container, not one the host daemon can resolve.
 *
 * Set via the `MAT_DATA_HOST_DIR` environment variable to whatever host path
 * is bind-mounted at `MAT_DATA_DIR`. Left unset wherever the two already
 * coincide: the AWS deployment (`-v /data:/data`, so `/data/mat` is the same
 * path on both sides) and native `nx serve-local`, where the backend talks to
 * the host daemon directly.
 */
export const MAT_DATA_HOST_DIR: string | undefined =
  process.env.MAT_DATA_HOST_DIR;

/**
 * Rewrite a path under `MAT_DATA_DIR` onto its real host-side location, for
 * bind-mounting into a sibling container launched via a mounted Docker
 * socket. A no-op unless `MAT_DATA_HOST_DIR` is set.
 *
 * @example
 * ```ts
 * // MAT_DATA_DIR=/data/mat, MAT_DATA_HOST_DIR=/Users/dev/mat-repo/.mat-data
 * toHostDataPath('/data/mat/engines/repo-abc/data')
 * // => '/Users/dev/mat-repo/.mat-data/engines/repo-abc/data'
 * ```
 */
export function toHostDataPath(containerPath: string): string {
  if (!MAT_DATA_HOST_DIR) return containerPath;
  return path.join(MAT_DATA_HOST_DIR, path.relative(MAT_DATA_DIR, containerPath));
}
