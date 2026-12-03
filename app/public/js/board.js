const lastShown = {};

function tick() {
  document.getElementById('clock').textContent = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

async function refresh() {
  const res = await api('api/board');
  const notice = document.getElementById('board-error');
  if (!res.ok) {
    notice.textContent = res.data?.error || 'The queue is not available right now.';
    notice.hidden = false;
    return;
  }
  notice.hidden = true;

  const tiles = document.getElementById('tiles');
  tiles.replaceChildren(...res.data.nowServing.map((c) => {
    const tile = document.createElement('article');
    tile.className = 'tile';
    const label = document.createElement('p');
    label.textContent = `Counter ${c.counter}`;
    const number = bold(c.token || '—');
    if (!c.token) number.className = 'idle';
    // Flash the tile when this counter calls a new patient.
    if (c.token && lastShown[c.counter] && lastShown[c.counter] !== c.token) tile.classList.add('flash');
    lastShown[c.counter] = c.token;
    tile.append(label, number);
    return tile;
  }));

  const next = document.getElementById('next-list');
  if (res.data.next.length === 0) {
    const li = document.createElement('li');
    li.className = 'next-empty';
    li.textContent = 'No one waiting';
    next.replaceChildren(li);
  } else {
    next.replaceChildren(...res.data.next.map((id, i) => {
      const li = document.createElement('li');
      const pos = document.createElement('span');
      pos.textContent = i === 0 ? 'next' : `#${i + 1}`;
      li.append(id, pos);
      return li;
    }));
  }

  document.getElementById('b-waiting').textContent = res.data.waiting;
  document.getElementById('b-served').textContent = res.data.servedToday;
  document.getElementById('b-avg').textContent = `${res.data.avgWaitMinutes} min`;
}

(async () => {
  tick();
  setInterval(tick, 10000);
  await loadInfo();
  refresh();
  setInterval(refresh, 3000);
})();
