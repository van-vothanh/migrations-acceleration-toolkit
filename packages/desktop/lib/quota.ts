/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */

// EC2 vCPU quota check (L-1216C47A: Running On-Demand Standard instances).
export const QUOTA_CODE = 'L-1216C47A';
// Standard families counted by that quota: A, C, D, H, I, M, R, T, Z
const STANDARD_FAMILY = /^[acdhimrtz]/;

const VCPUS: Record<string, Record<string, number>> = {
  t4g: { large: 2, xlarge: 4, '2xlarge': 8 },
  m7g: { large: 2, xlarge: 4, '2xlarge': 8, '4xlarge': 16, '8xlarge': 32, '12xlarge': 48, '16xlarge': 64 },
};

export function vcpusFor(instanceClass: string, instanceSize: string): number {
  const n = VCPUS[instanceClass]?.[instanceSize];
  if (!n) throw new Error(`Unknown instance type ${instanceClass}.${instanceSize}`);
  return n;
}

// [instanceType, coreCount, threadsPerCore], as returned by describe-instances
export type InstanceUsageRow = [instanceType: string, coreCount: number, threadsPerCore: number];

export function runningStandardVcpus(rows: InstanceUsageRow[]): number {
  return rows
    .filter(([type]) => STANDARD_FAMILY.test(type))
    .reduce((sum, [, cores, threads]) => sum + (cores || 0) * (threads || 1), 0);
}

export interface QuotaEvaluation {
  quota: number;
  used: number;
  needed: number;
  available: number;
  ok: boolean;
}

export function evaluate(
  { quota, used, needed }: { quota: number; used: number; needed: number },
): QuotaEvaluation {
  const available = quota - used;
  return { quota, used, needed, available, ok: needed <= available };
}
