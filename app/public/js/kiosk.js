const form = document.getElementById('token-form');
const takeCard = document.getElementById('take-card');
const ticket = document.getElementById('ticket');
const formError = document.getElementById('form-error');
const STORAGE_KEY = 'carequeue-token';

function showTicket(id) {
  takeCard.hidden = true;
  ticket.hidden = false;
  document.getElementById('ticket-number').textContent = id;
  document.getElementById('ticket-label').textContent = id.startsWith('S-') ? 'Your priority token' : 'Your token';
}

function renderStatus(data) {
  const status = document.getElementById('ticket-status');
  if (data.status === 'called') {
    ticket.classList.add('called');
    status.textContent = `Please go to Counter ${data.counter} now`;
    document.getElementById('ticket-ahead').textContent = '0';
    document.getElementById('ticket-wait').textContent = 'Now';
    return;
  }
  ticket.classList.remove('called');
  status.textContent = data.ahead === 0 ? 'You are next. Please stay nearby.' : 'Please wait to be called';
  document.getElementById('ticket-ahead').textContent = String(data.ahead);
  document.getElementById('ticket-wait').textContent = minutesText(data.estimatedWaitMinutes);
}

async function refreshTicket() {
  const id = localStorage.getItem(STORAGE_KEY);
  if (!id) return;
  const res = await api(`api/tokens/${encodeURIComponent(id)}`);
  if (res.status === 404) { resetTicket(); return; }
  if (res.ok) renderStatus(res.data);
}

function resetTicket() {
  localStorage.removeItem(STORAGE_KEY);
  ticket.hidden = true;
  ticket.classList.remove('called');
  takeCard.hidden = false;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = document.getElementById('take-btn');
  button.disabled = true;
  formError.hidden = true;
  const res = await api('api/tokens', { method: 'POST', body: { name: document.getElementById('name').value, senior: document.getElementById('senior').checked } });
  button.disabled = false;
  if (!res.ok) {
    formError.textContent = res.data?.error || 'Could not create a token. Please try again.';
    formError.hidden = false;
    return;
  }
  localStorage.setItem(STORAGE_KEY, res.data.token);
  document.getElementById('name').value = '';
  document.getElementById('senior').checked = false;
  showTicket(res.data.token);
  renderStatus({ status: 'waiting', ...res.data });
  refreshBoard();
});

document.getElementById('new-token').addEventListener('click', resetTicket);

async function refreshBoard() {
  const res = await api('api/board');
  const notice = document.getElementById('board-error');
  if (!res.ok) {
    notice.textContent = res.data?.error || 'The queue is not available right now.';
    notice.hidden = false;
    return;
  }
  notice.hidden = true;
  const list = document.getElementById('now-serving');
  list.replaceChildren(...res.data.nowServing.map((c) => {
    const li = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = `Counter ${c.counter}`;
    li.append(label, bold(c.token || '—'));
    return li;
  }));
  document.getElementById('waiting-count').textContent = res.data.waiting;
  document.getElementById('served-count').textContent = res.data.servedToday;
  document.getElementById('avg-wait').textContent = res.data.avgWaitMinutes;
}

(async () => {
  await loadInfo();
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) { showTicket(saved); refreshTicket(); }
  refreshBoard();
  setInterval(() => { refreshBoard(); refreshTicket(); }, 4000);
})();
