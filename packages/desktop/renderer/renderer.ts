/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el;
};

const button = (id: string): HTMLButtonElement => $(id) as HTMLButtonElement;

const SIZES: Record<string, string[]> = {
  t4g: ['large', 'xlarge', '2xlarge'],
  m7g: ['large', 'xlarge', '2xlarge', '4xlarge', '8xlarge', '12xlarge', '16xlarge'],
};

// lib.dom.d.ts does not model a form's dynamic named-control properties
// (form.instanceClass etc.), even though browsers support them at runtime.
interface DeployForm extends HTMLFormElement {
  instanceClass: HTMLSelectElement;
  instanceSize: HTMLSelectElement;
  dataStorage: HTMLSelectElement;
  ebsVolumeSize: HTMLInputElement;
  chatAgent: HTMLSelectElement;
  chatModel: HTMLInputElement;
  adminUserEmail: HTMLInputElement;
}

const form = $('form') as DeployForm;
const logEl = $('log');

function show(id: string): void {
  for (const s of ['picker', 'local', 'deploy']) $(s).classList.toggle('hidden', s !== id);
}

// The log pane lives in its own tab so a running build/deploy doesn't clutter
// the form/buttons/webview; switching to 'logs' happens automatically when an
// action starts, but the user can flip back to 'main' without losing it.
type Tab = 'main' | 'logs';

function showTab(tab: Tab): void {
  for (const t of ['main', 'logs'] as const) {
    $(`tab-${t}`).classList.toggle('active', t === tab);
    $(`panel-${t}`).classList.toggle('hidden', t !== tab);
  }
}

// idle: nothing running, Start enabled. building: bundle build / compose up /
// healthcheck in flight, both disabled. running: MAT is up, only Stop enabled.
type LocalState = 'idle' | 'building' | 'running';

function setLocalState(state: LocalState): void {
  button('local-start').disabled = state !== 'idle';
  button('local-stop').disabled = state !== 'running';
}

function backToPicker(): void {
  $('error').textContent = '';
  logEl.textContent = '';
  showTab('main');
  $('view').replaceChildren();
  setLocalState('idle');
  show('picker');
}

function fillSizes(selected?: string): void {
  const sizes = SIZES[form.instanceClass.value];
  form.instanceSize.replaceChildren(...sizes.map((s) => new Option(s, s)));
  form.instanceSize.value = selected && sizes.includes(selected) ? selected : 'large';
}

function toggleEbs(): void {
  form.ebsVolumeSize.disabled = form.dataStorage.value !== 'ebs';
}

// appendChild, not `logEl.textContent += s`: += reads the whole existing
// text, appends, and writes it back as one new node, so a long build (lint +
// compile + test + synth across every package) makes each chunk slower than
// the last - the renderer falls behind and visibly "catches up" long after
// the build itself has finished. A new text node per chunk stays O(1).
window.mat.onLog((s) => {
  logEl.appendChild(document.createTextNode(s));
  logEl.scrollTop = logEl.scrollHeight;
});

$('pick-local').onclick = () => show('local');
$('pick-deploy').onclick = async () => {
  const ctx = await window.mat.readContext();
  for (const [k, v] of Object.entries(ctx)) {
    const el = form.elements.namedItem(k);
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.value = v;
  }
  fillSizes(ctx.instanceSize);
  toggleEbs();
  show('deploy');
};
form.instanceClass.onchange = () => fillSizes();
form.dataStorage.onchange = toggleEbs;

$('tab-main').onclick = () => showTab('main');
$('tab-logs').onclick = () => showTab('logs');

$('local-back').onclick = backToPicker;
$('deploy-back').onclick = backToPicker;

$('local-start').onclick = async () => {
  $('error').textContent = '';
  showTab('logs');
  button('local-back').disabled = true;
  setLocalState('building');
  try {
    const r = await window.mat.startLocal();
    if (!r.ok) { $('error').textContent = r.error; setLocalState('idle'); return; }
    const wv = document.createElement('webview');
    wv.src = r.url;
    $('view').replaceChildren(wv);
    setLocalState('running');
  } finally {
    button('local-back').disabled = false;
  }
};

$('local-stop').onclick = async () => {
  $('error').textContent = '';
  button('local-stop').disabled = true;
  const r = await window.mat.stopLocal();
  if (!r.ok) { $('error').textContent = r.error; button('local-stop').disabled = false; return; }
  $('view').replaceChildren();
  setLocalState('idle');
};

form.onsubmit = async (e) => {
  e.preventDefault();
  $('error').textContent = '';
  showTab('logs');
  button('deploy-back').disabled = true;
  try {
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const r = await window.mat.startDeploy(values);
    if (!r.ok) $('error').textContent = r.error;
    else logEl.appendChild(document.createTextNode(`\nDeploy ${r.result}\n`));
  } finally {
    button('deploy-back').disabled = false;
  }
};
