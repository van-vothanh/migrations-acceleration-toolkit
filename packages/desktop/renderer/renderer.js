const $ = (id) => document.getElementById(id);
const SIZES = {
  t4g: ['large', 'xlarge', '2xlarge'],
  m7g: ['large', 'xlarge', '2xlarge', '4xlarge', '8xlarge', '12xlarge', '16xlarge'],
};
const form = $('form');
const logEl = $('log');

function show(id) {
  for (const s of ['picker', 'local', 'deploy']) $(s).classList.toggle('hidden', s !== id);
}
function fillSizes(selected) {
  form.instanceSize.replaceChildren(...SIZES[form.instanceClass.value].map((s) => new Option(s, s)));
  form.instanceSize.value = SIZES[form.instanceClass.value].includes(selected) ? selected : 'large';
}
function toggleEbs() { form.ebsVolumeSize.disabled = form.dataStorage.value !== 'ebs'; }

window.mat.onLog((s) => {
  logEl.textContent += s;
  logEl.scrollTop = logEl.scrollHeight;
});

$('pick-local').onclick = () => show('local');
$('pick-deploy').onclick = async () => {
  const ctx = await window.mat.readContext();
  for (const [k, v] of Object.entries(ctx)) if (form.elements[k]) form.elements[k].value = v;
  fillSizes(ctx.instanceSize);
  toggleEbs();
  show('deploy');
};
form.instanceClass.onchange = () => fillSizes();
form.dataStorage.onchange = toggleEbs;

$('local-start').onclick = async () => {
  $('error').textContent = '';
  logEl.classList.remove('hidden');
  const r = await window.mat.startLocal();
  if (!r.ok) { $('error').textContent = r.error; return; }
  const wv = document.createElement('webview');
  wv.src = r.url;
  $('view').replaceChildren(wv);
};

form.onsubmit = async (e) => {
  e.preventDefault();
  $('error').textContent = '';
  logEl.classList.remove('hidden');
  const values = Object.fromEntries(new FormData(form));
  const r = await window.mat.startDeploy(values);
  if (!r.ok) $('error').textContent = r.error;
  else logEl.textContent += `\nDeploy ${r.result}\n`;
};
