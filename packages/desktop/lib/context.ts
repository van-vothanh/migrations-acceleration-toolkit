/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */

// Read/write packages/infra/cdk.context.json using the same keys and rules as
// read_cdk_context()/update_cdk_context() in deploy.sh, so CLI and GUI are
// interchangeable.
import fs from 'node:fs';
import path from 'node:path';
import type { DesktopContext } from './types';

const STRING_KEYS = [
  'hostedZoneId', 'hostedZoneName', 'domainName', 'cognitoUserPoolId',
  'cognitoUserPoolDomain', 'adminUserEmail', 'tlsCertificateArn',
] as const;

const DEFAULT_KEYS = [
  'instanceClass', 'instanceSize', 'ebsVolumeSize', 'dataStorage', 'chatAgent', 'chatModel',
] as const;

export const DEFAULTS: Record<(typeof DEFAULT_KEYS)[number], string> = {
  instanceClass: 't4g',
  instanceSize: 'large',
  ebsVolumeSize: '100',
  dataStorage: 'ebs',
  chatAgent: 'strands',
  chatModel: 'global.anthropic.claude-sonnet-5-5',
};

type RawContext = Record<string, unknown>;

export function contextPath(repoRoot: string): string {
  return path.join(repoRoot, 'packages', 'infra', 'cdk.context.json');
}

function readRaw(file: string): RawContext {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw e;
  }
}

export function readContext(repoRoot: string): DesktopContext {
  const raw = readRaw(contextPath(repoRoot));
  const out: Partial<DesktopContext> = {};
  for (const k of STRING_KEYS) out[k] = raw[k] != null ? String(raw[k]) : '';
  for (const k of DEFAULT_KEYS) {
    const v = raw[k];
    out[k] = v != null && v !== '' ? String(v) : DEFAULTS[k];
  }
  // Every key of DesktopContext is one of STRING_KEYS or DEFAULT_KEYS, so the
  // two loops above always leave `out` fully populated.
  return out as DesktopContext;
}

const has = (v: unknown): boolean => v !== undefined && v !== null && String(v) !== '';

export function instanceSizes(cls: string): string[] {
  return cls === 't4g'
    ? ['large', 'xlarge', '2xlarge']
    : ['large', 'xlarge', '2xlarge', '4xlarge', '8xlarge', '12xlarge', '16xlarge'];
}

export function validate(v: Partial<DesktopContext>): string[] {
  const errors: string[] = [];
  if (!['t4g', 'm7g'].includes(v.instanceClass ?? '')) errors.push('Instance class must be t4g or m7g');
  if (!instanceSizes(v.instanceClass ?? '').includes(v.instanceSize ?? '')) {
    errors.push(`Instance size ${v.instanceSize} is not available for ${v.instanceClass}`);
  }
  if (!['ebs', 'efs'].includes(v.dataStorage ?? '')) errors.push('Data storage must be ebs or efs');
  if (v.dataStorage === 'ebs' && !/^[0-9]+$/.test(String(v.ebsVolumeSize))) {
    errors.push('EBS volume size must be an integer');
  }
  if (!['kiro', 'strands'].includes(v.chatAgent ?? '')) errors.push('Chat agent must be kiro or strands');
  if (!has(v.adminUserEmail)) errors.push('Admin user email is required');
  return errors;
}

// Mirrors update_cdk_context(): groups are only written when complete, and
// empty values never clobber saved ones. Unknown keys are preserved.
export function writeContext(repoRoot: string, v: Partial<DesktopContext>): void {
  const file = contextPath(repoRoot);
  const ctx = readRaw(file);
  if (has(v.hostedZoneId) && has(v.hostedZoneName) && has(v.domainName)) {
    Object.assign(ctx, {
      hostedZoneId: v.hostedZoneId, hostedZoneName: v.hostedZoneName, domainName: v.domainName,
    });
  }
  if (has(v.tlsCertificateArn)) ctx.tlsCertificateArn = v.tlsCertificateArn;
  if (has(v.cognitoUserPoolId) && has(v.cognitoUserPoolDomain)) {
    ctx.cognitoUserPoolId = v.cognitoUserPoolId;
    ctx.cognitoUserPoolDomain = v.cognitoUserPoolDomain;
  }
  if (has(v.instanceClass) && has(v.instanceSize)) {
    ctx.instanceClass = v.instanceClass;
    ctx.instanceSize = v.instanceSize;
  }
  for (const k of ['ebsVolumeSize', 'dataStorage', 'adminUserEmail', 'chatAgent', 'chatModel'] as const) {
    if (has(v[k])) ctx[k] = String(v[k]);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(ctx, null, 2) + '\n');
}
