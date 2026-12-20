// Read/write packages/infra/cdk.context.json using the same keys and rules as
// read_cdk_context()/update_cdk_context() in deploy.sh, so CLI and GUI are
// interchangeable.
const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  instanceClass: 't4g',
  instanceSize: 'large',
  ebsVolumeSize: '100',
  dataStorage: 'ebs',
  chatAgent: 'strands',
  chatModel: 'global.anthropic.claude-sonnet-5-5',
};

const STRING_KEYS = [
  'hostedZoneId', 'hostedZoneName', 'domainName', 'cognitoUserPoolId',
  'cognitoUserPoolDomain', 'adminUserEmail', 'tlsCertificateArn',
];

function contextPath(repoRoot) {
  return path.join(repoRoot, 'packages', 'infra', 'cdk.context.json');
}

function readRaw(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw e;
  }
}

function readContext(repoRoot) {
  const raw = readRaw(contextPath(repoRoot));
  const out = {};
  for (const k of STRING_KEYS) out[k] = raw[k] != null ? String(raw[k]) : '';
  for (const [k, d] of Object.entries(DEFAULTS)) {
    out[k] = raw[k] != null && raw[k] !== '' ? String(raw[k]) : d;
  }
  return out;
}

const has = (v) => v !== undefined && v !== null && String(v) !== '';

function validate(v) {
  const errors = [];
  if (!['t4g', 'm7g'].includes(v.instanceClass)) errors.push('Instance class must be t4g or m7g');
  if (!instanceSizes(v.instanceClass).includes(v.instanceSize)) {
    errors.push(`Instance size ${v.instanceSize} is not available for ${v.instanceClass}`);
  }
  if (!['ebs', 'efs'].includes(v.dataStorage)) errors.push('Data storage must be ebs or efs');
  if (v.dataStorage === 'ebs' && !/^[0-9]+$/.test(String(v.ebsVolumeSize))) {
    errors.push('EBS volume size must be an integer');
  }
  if (!['kiro', 'strands'].includes(v.chatAgent)) errors.push('Chat agent must be kiro or strands');
  if (!has(v.adminUserEmail)) errors.push('Admin user email is required');
  return errors;
}

function instanceSizes(cls) {
  return cls === 't4g'
    ? ['large', 'xlarge', '2xlarge']
    : ['large', 'xlarge', '2xlarge', '4xlarge', '8xlarge', '12xlarge', '16xlarge'];
}

// Mirrors update_cdk_context(): groups are only written when complete, and
// empty values never clobber saved ones. Unknown keys are preserved.
function writeContext(repoRoot, v) {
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
  for (const k of ['ebsVolumeSize', 'dataStorage', 'adminUserEmail', 'chatAgent', 'chatModel']) {
    if (has(v[k])) ctx[k] = String(v[k]);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(ctx, null, 2) + '\n');
}

module.exports = { readContext, writeContext, validate, instanceSizes, contextPath, DEFAULTS };
