// EC2 vCPU quota check (L-1216C47A: Running On-Demand Standard instances).
const QUOTA_CODE = 'L-1216C47A';
// Standard families counted by that quota: A, C, D, H, I, M, R, T, Z
const STANDARD_FAMILY = /^[acdhimrtz]/;

const VCPUS = {
  t4g: { large: 2, xlarge: 4, '2xlarge': 8 },
  m7g: { large: 2, xlarge: 4, '2xlarge': 8, '4xlarge': 16, '8xlarge': 32, '12xlarge': 48, '16xlarge': 64 },
};

function vcpusFor(instanceClass, instanceSize) {
  const n = VCPUS[instanceClass] && VCPUS[instanceClass][instanceSize];
  if (!n) throw new Error(`Unknown instance type ${instanceClass}.${instanceSize}`);
  return n;
}

// rows: [[instanceType, coreCount, threadsPerCore], ...] from describe-instances
function runningStandardVcpus(rows) {
  return rows
    .filter(([type]) => STANDARD_FAMILY.test(type))
    .reduce((sum, [, cores, threads]) => sum + (cores || 0) * (threads || 1), 0);
}

function evaluate({ quota, used, needed }) {
  const available = quota - used;
  return { quota, used, needed, available, ok: needed <= available };
}

module.exports = { QUOTA_CODE, vcpusFor, runningStandardVcpus, evaluate };
