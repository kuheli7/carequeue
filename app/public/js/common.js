// Shared helpers for all CareQueue pages. URLs are relative so the pages
// work behind kubectl port-forward and behind a path prefix.

async function api(path, { method = 'GET', body, pin } = {}) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (pin) headers['X-Staff-Pin'] = pin;
  try {
    const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    let data = null;
    try { data = await res.json(); } catch { /* empty body */ }
    const [version, sha] = (res.headers.get('X-App-Version') || '').split('+');
    renderFooter(res.headers.get('X-Served-By'), res.headers.get('X-Served-Node'), version, sha);
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: 'Cannot reach the clinic server.' } };
  }
}

let appInfo = null;

async function loadInfo() {
  const res = await api('api/info');
  if (!res.ok) return null;
  appInfo = res.data;
  document.querySelectorAll('[data-clinic-name]').forEach((el) => { el.textContent = appInfo.clinicName; });
  document.querySelectorAll('[data-clinic-tagline]').forEach((el) => { el.textContent = appInfo.clinicTagline; });
  document.title = `${document.title.split(' · ')[0]} · ${appInfo.clinicName}`;
  renderFooter(appInfo.pod, appInfo.node, appInfo.version, appInfo.gitSha);
  return appInfo;
}

// Every response carries the pod, node and version that answered it, so the
// footer changes as soon as a different pod (or a new version) serves the page.
function renderFooter(pod, node, version, sha) {
  const footer = document.getElementById('served-by');
  if (!footer || !pod) return;
  if (version) footer.dataset.version = version;
  if (sha) footer.dataset.sha = sha;
  footer.replaceChildren();
  const left = document.createElement('span');
  left.append('Served by pod ', bold(pod), ' on node ', bold(node || '?'));
  const right = document.createElement('span');
  right.append('CareQueue ', bold(`v${footer.dataset.version || '?'}`), ' · build ', bold(footer.dataset.sha || '?'));
  footer.append(left, right);
}

function bold(text) {
  const b = document.createElement('b');
  b.textContent = text;
  return b;
}

function minutesText(min) {
  if (!min) return 'Next';
  return `~${min} min`;
}

function timeAgo(ms) {
  const mins = Math.floor((Date.now() - ms) / 60000);
  if (mins < 1) return 'just now';
  return `${mins} min`;
}
