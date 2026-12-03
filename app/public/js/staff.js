const PIN_KEY = 'carequeue-pin';
const COUNTER_KEY = 'carequeue-counter';
let pin = sessionStorage.getItem(PIN_KEY);
let counter = Number(localStorage.getItem(COUNTER_KEY)) || 1;
let timer = null;

function showConsole(counters) {
  document.getElementById('login-card').hidden = true;
  document.getElementById('console').hidden = false;
  if (counter > counters) counter = 1;
  const pickBox = document.getElementById('counter-pick');
  pickBox.replaceChildren(...Array.from({ length: counters }, (_, i) => {
    const btn = document.createElement('button');
    btn.textContent = `Counter ${i + 1}`;
    btn.className = i + 1 === counter ? 'on' : '';
    btn.addEventListener('click', () => {
      counter = i + 1;
      localStorage.setItem(COUNTER_KEY, String(counter));
      pickBox.querySelectorAll('button').forEach((b, j) => { b.className = j + 1 === counter ? 'on' : ''; });
    });
    return btn;
  }));
  refreshQueue();
  clearInterval(timer);
  timer = setInterval(refreshQueue, 4000);
}

function showLogin(message) {
  sessionStorage.removeItem(PIN_KEY);
  pin = null;
  clearInterval(timer);
  document.getElementById('console').hidden = true;
  document.getElementById('login-card').hidden = false;
  const err = document.getElementById('login-error');
  err.textContent = message || '';
  err.hidden = !message;
}

async function signIn(candidate) {
  const res = await api('api/staff/login', { method: 'POST', pin: candidate });
  if (!res.ok) {
    showLogin(res.status === 401 ? 'That PIN is not correct.' : (res.data?.error || 'Could not sign in.'));
    return;
  }
  pin = candidate;
  sessionStorage.setItem(PIN_KEY, pin);
  showConsole(res.data.counters);
}

async function refreshQueue() {
  const res = await api('api/staff/queue', { pin });
  if (res.status === 401) { showLogin('Please sign in again.'); return; }
  const list = document.getElementById('queue-list');
  if (!res.ok) {
    const li = document.createElement('li');
    li.className = 'queue-empty';
    li.textContent = res.data?.error || 'Queue not available.';
    list.replaceChildren(li);
    return;
  }
  const waiting = res.data.waiting;
  document.getElementById('queue-count').textContent = `${waiting.length} waiting`;
  if (waiting.length === 0) {
    const li = document.createElement('li');
    li.className = 'queue-empty';
    li.textContent = 'No patients waiting.';
    list.replaceChildren(li);
    return;
  }
  list.replaceChildren(...waiting.map((t) => {
    const li = document.createElement('li');
    const name = document.createElement('div');
    name.textContent = t.name || 'Walk-in patient';
    if (t.type === 'senior') {
      const tag = document.createElement('em');
      tag.className = 'tag';
      tag.textContent = 'Senior';
      name.append(' ', tag);
    }
    const since = document.createElement('span');
    since.textContent = `waiting ${timeAgo(t.issuedAt)}`;
    li.append(bold(t.token), name, since);
    return li;
  }));
}

document.getElementById('login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  signIn(document.getElementById('pin').value.trim());
  document.getElementById('pin').value = '';
});

document.getElementById('call-btn').addEventListener('click', async () => {
  const btn = document.getElementById('call-btn');
  const err = document.getElementById('call-error');
  btn.disabled = true;
  err.hidden = true;
  const res = await api('api/staff/call-next', { method: 'POST', pin, body: { counter } });
  btn.disabled = false;
  if (res.status === 401) { showLogin('Please sign in again.'); return; }
  if (!res.ok) {
    err.textContent = res.data?.error || 'Could not call the next patient.';
    err.hidden = false;
    return;
  }
  const box = document.getElementById('last-call');
  box.hidden = false;
  if (!res.data.token) {
    document.getElementById('last-call-label').textContent = 'Queue is empty';
    document.getElementById('last-call-token').textContent = '—';
    document.getElementById('last-call-meta').textContent = 'No patients are waiting right now.';
  } else {
    document.getElementById('last-call-label').textContent = `Called to counter ${res.data.counter}`;
    document.getElementById('last-call-token').textContent = res.data.token;
    const mins = Math.round(res.data.waitedSeconds / 60);
    document.getElementById('last-call-meta').textContent =
      `${res.data.name || 'Walk-in patient'} · waited ${mins < 1 ? 'under a minute' : `${mins} min`}`;
  }
  refreshQueue();
});

document.getElementById('sign-out').addEventListener('click', () => showLogin());

(async () => {
  await loadInfo();
  if (pin) signIn(pin);
})();
