(function () {
  const authToken = localStorage.getItem('token');
  if (!authToken) { location.href = '/login.html'; return; }
  const $ = id => document.getElementById(id);
  const AUTH = { Authorization: 'Bearer ' + authToken };
  const JSONH = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + authToken };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }
  function countUp(el, to, dec) {
    const from = Number(el.dataset.v || 0);
    el.dataset.v = to;
    const t0 = performance.now();
    (function step(now) {
      const k = Math.min(1, (now - t0) / 600);
      el.textContent = (from + (to - from) * k).toFixed(dec || 0);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  function co2Text(g) { return g < 1000 ? Math.round(g) + ' g' : (g / 1000).toFixed(2) + ' kg'; }
  const baseOf = id => id.replace(/b$/, '');

  function bearing(a, b) {
    const rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI;
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return (deg(Math.atan2(y, x)) + 360) % 360;
  }
  function moveMarker(marker, to, ms) {
    const from = marker.getLatLng();
    if (marker._anim) cancelAnimationFrame(marker._anim);
    const t0 = performance.now();
    function step(now) {
      const k = Math.min(1, (now - t0) / ms);
      marker.setLatLng([from.lat + (to[0] - from.lat) * k, from.lng + (to[1] - from.lng) * k]);
      if (k < 1) marker._anim = requestAnimationFrame(step);
    }
    marker._anim = requestAnimationFrame(step);
  }
  function busIcon(color, heading) {
    return L.divIcon({
      className: 'dbus', iconSize: [22, 34], iconAnchor: [11, 17],
      html: '<div style="transform:rotate(' + Math.round(heading || 0) + 'deg)"><svg width="22" height="34" viewBox="0 0 30 46">' +
        '<rect x="3" y="2" width="24" height="42" rx="7" fill="' + color + '" stroke="#fff" stroke-width="3"/>' +
        '<rect x="7" y="6" width="16" height="8" rx="2.5" fill="#fff" opacity=".85"/></svg></div>'
    });
  }

  // ---------- map ----------
  const map = L.map('map').setView([26.2389, 73.0243], 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  const COLORS = ['#0F766E', '#2563EB', '#B45309', '#7C3AED', '#BE185D', '#0891B2', '#65A30D', '#DC2626', '#475569', '#EA580C'];
  const forward = ROUTES.filter(r => !/b$/.test(r.id));
  const colorOf = {}, lines = {};
  const allBounds = L.latLngBounds([]);
  forward.forEach((r, i) => {
    colorOf[r.id] = COLORS[i % COLORS.length];
    const path = r.path || r.stops.map(s => [s.lat, s.lng]);
    lines[r.id] = L.polyline(path, { color: colorOf[r.id], weight: 4, opacity: 0.55 })
      .addTo(map).bindTooltip(r.desc, { sticky: true });
    lines[r.id].on('click', () => focusRoute(r.id));
    allBounds.extend(lines[r.id].getBounds());
  });
  if (allBounds.isValid()) map.fitBounds(allBounds, { padding: [20, 20] });

  $('legend').innerHTML = forward.map(r =>
    '<button class="lg" type="button" data-id="' + r.id + '"><i style="background:' + colorOf[r.id] + '"></i>' + esc(r.desc) + '</button>').join('');

  // ---------- state ----------
  let data = null, paused = false, filter = 'all', selected = null;
  let q = '', sortKey = 'sharing', sortDir = -1;
  const buses = {}, lastPos = {};

  function focusRoute(id) {
    const base = baseOf(id);
    selected = selected === base ? null : base;
    if (selected && lines[selected]) map.fitBounds(lines[selected].getBounds(), { padding: [30, 30] });
    applyMap();
    renderTable();
    if (selected && window.innerWidth < 980) $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function applyMap() {
    if (!data) return;
    const liveBase = {};
    data.routes.forEach(r => { if (r.live) liveBase[baseOf(r.id)] = true; });

    forward.forEach(r => {
      const ln = lines[r.id];
      const show = filter === 'all' || liveBase[r.id] || selected === r.id;
      if (show && !map.hasLayer(ln)) ln.addTo(map);
      if (!show && map.hasLayer(ln)) map.removeLayer(ln);
      ln.setStyle({
        weight: selected === r.id ? 7 : 4,
        opacity: selected ? (selected === r.id ? 1 : 0.25) : (liveBase[r.id] ? 0.9 : 0.45)
      });
    });
    document.querySelectorAll('.lg').forEach(b => b.classList.toggle('on', b.dataset.id === selected));

    data.routes.forEach(r => {
      if (r.live) {
        const pos = [r.lat, r.lng];
        const color = colorOf[baseOf(r.id)] || '#0F766E';
        const tip = esc(r.desc) + '<br>' + r.sharing + ' sharing, ' + r.confidence + ' confidence';
        if (!buses[r.id]) {
          buses[r.id] = L.marker(pos, { icon: busIcon(color, 0), zIndexOffset: 500 }).addTo(map).bindTooltip(tip);
        } else {
          const prev = lastPos[r.id];
          if (prev && Math.abs(pos[0] - prev[0]) + Math.abs(pos[1] - prev[1]) > 0.00003) {
            buses[r.id].setIcon(busIcon(color, bearing(prev, pos)));
          }
          moveMarker(buses[r.id], pos, 1500);
          buses[r.id].setTooltipContent(tip);
        }
        lastPos[r.id] = pos;
      } else if (buses[r.id]) {
        map.removeLayer(buses[r.id]);
        delete buses[r.id];
        delete lastPos[r.id];
      }
    });
  }

  // ---------- panels ----------
  function renderKpis(d) {
    countUp($('kActive'), d.activeRoutes);
    $('kActiveSub').textContent = 'of ' + d.totalRoutes + ' routes';
    countUp($('kSharing'), d.sharing);
    countUp($('kAccepted'), d.accepted);
    countUp($('kRate'), d.rejectRate);
    $('kRateSub').textContent = d.rejected + ' rejected (%)';
    countUp($('kRiders'), d.riders);
    $('kRidersSub').textContent = d.totalUsers + ' registered, ' + d.newToday + ' new today';
    countUp($('kKm'), d.km, 1);
    $('kKmSub').textContent = 'km, about ' + co2Text(d.co2g) + ' CO2 avoided';
  }

  function renderChart(tl) {
    const W = 600, Ht = 150, padL = 26, padB = 18, top = 8;
    const max = Math.max(4, ...tl.map(b => b.ok + b.bad));
    const bw = (W - padL) / tl.length;
    const ch = Ht - padB - top;
    let s = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" role="img" aria-label="Reports per minute">';
    [0, 0.5, 1].forEach(f => {
      const y = top + ch * (1 - f);
      s += '<line class="grid" x1="' + padL + '" x2="' + W + '" y1="' + y + '" y2="' + y + '"/>' +
           '<text class="ax" x="0" y="' + (y + 4) + '">' + Math.round(max * f) + '</text>';
    });
    tl.forEach((b, i) => {
      const x = padL + i * bw + 1;
      const hOk = ch * b.ok / max, hBad = ch * b.bad / max;
      const label = new Date(b.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      s += '<g><title>' + label + ': ' + b.ok + ' accepted, ' + b.bad + ' rejected</title>' +
        '<rect class="bok" x="' + x + '" y="' + (top + ch - hOk) + '" width="' + (bw - 2) + '" height="' + hOk + '" rx="2"/>' +
        '<rect class="bbad" x="' + x + '" y="' + (top + ch - hOk - hBad) + '" width="' + (bw - 2) + '" height="' + hBad + '" rx="2"/></g>';
    });
    s += '<text class="ax" x="' + padL + '" y="' + (Ht - 3) + '">30 min ago</text>' +
         '<text class="ax" text-anchor="end" x="' + W + '" y="' + (Ht - 3) + '">now</text></svg>';
    $('chart').innerHTML = s;
  }

  function renderAlerts(d) {
    $('alerts').innerHTML = d.alerts.map(a => '<div class="alert ' + a.level + '">' + esc(a.text) + '</div>').join('');
  }

  function renderNotices(d) {
    $('nList').innerHTML = d.notices.length ? d.notices.map(n =>
      '<div class="nitem"><div><span class="tag2 ' + n.level + '">' + (n.level === 'warning' ? 'Warning' : 'Info') + '</span><b>' + esc(n.title) + '</b>' +
      '<small>' + esc(n.body || '') + ' Ends ' + new Date(n.expiresAt).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) + '</small></div>' +
      '<button type="button" data-id="' + n.id + '">Remove</button></div>').join('') : '';
  }

  function renderTop(d) {
    $('top').innerHTML = d.topUsers.length ? d.topUsers.map((u, i) =>
      '<div class="toprow"><span>' + (i + 1) + '. ' + esc(u.name) + '</span><span>' + u.km.toFixed(1) + ' km, ' + u.points + ' pts</span></div>').join('')
      : '<p class="muted">Nobody has shared yet.</p>';
  }

  function renderReasons(d) {
    const total = d.reasons.reduce((s, r) => s + r.n, 0);
    $('reasons').innerHTML = d.reasons.length ? d.reasons.map(r =>
      '<div class="rb"><div class="rbl"><span>' + esc(r.name) + '</span><b>' + r.n + '</b></div>' +
      '<div class="rbt"><i style="width:' + Math.round(r.n / total * 100) + '%"></i></div></div>').join('')
      : '<p class="muted">No rejected reports in the last hour.</p>';
  }

  const RANK = { high: 3, medium: 2, low: 1 };
  function val(r, k) {
    if (k === 'desc') return r.desc.toLowerCase();
    if (k === 'live') return r.live ? 1 : 0;
    if (k === 'confidence') return RANK[r.confidence] || 0;
    if (k === 'speedKmh') return r.speedKmh === null ? -1 : r.speedKmh;
    return r[k];
  }
  function renderTable() {
    if (!data) return;
    let list = data.routes.slice();
    if (q) list = list.filter(r => r.desc.toLowerCase().includes(q));
    list.sort((a, b) => {
      const x = val(a, sortKey), y = val(b, sortKey);
      return (x < y ? -1 : x > y ? 1 : 0) * sortDir;
    });
    document.querySelectorAll('#tHead th').forEach(th => {
      th.classList.toggle('sorted', th.dataset.k === sortKey);
      th.textContent = th.textContent.replace(/ [▲▼]$/, '') + (th.dataset.k === sortKey ? (sortDir < 0 ? ' ▼' : ' ▲') : '');
    });
    $('tBody').innerHTML = list.map(r =>
      '<tr data-id="' + r.id + '"' + (selected === baseOf(r.id) ? ' class="sel"' : '') + '>' +
      '<td><b>' + esc(r.desc) + '</b></td>' +
      '<td><span class="st ' + (r.live ? 'live' : 'quiet') + '">' + (r.live ? 'Live' : 'Quiet') + '</span></td>' +
      '<td>' + r.sharing + '</td>' +
      '<td><span class="cf ' + (r.confidence || 'none') + '">' + (r.confidence || 'no data') + '</span></td>' +
      '<td>' + (r.speedKmh === null ? '-' : r.speedKmh + ' km/h') + '</td>' +
      '<td>' + (r.accepted + r.rejected) + '</td><td>' + r.rejected + '</td><td>' + r.rejectRate + '%</td></tr>').join('');
  }

  function render() {
    renderKpis(data);
    renderChart(data.timeline);
    renderAlerts(data);
    renderNotices(data);
    renderTop(data);
    renderReasons(data);
    renderTable();
    applyMap();
  }

  // ---------- loading ----------
  function setLive(state) { $('liveDot').className = 'live' + (state === 'ok' ? '' : ' ' + state); }

  async function load() {
    if (paused) return;
    try {
      const res = await fetch('/api/stats', { headers: AUTH });
      if (res.status === 401) { localStorage.clear(); location.href = '/login.html'; return; }
      if (res.status === 403) { location.href = '/home.html'; return; }
      data = await res.json();
      render();
      setLive('ok');
      $('updated').textContent = 'Live, updated ' + new Date(data.generatedAt).toLocaleTimeString();
    } catch (err) {
      setLive('err');
      $('updated').textContent = 'Cannot reach the server';
    }
  }

  // ---------- controls ----------
  $('pauseBtn').addEventListener('click', () => {
    paused = !paused;
    $('pauseBtn').textContent = paused ? 'Resume' : 'Pause';
    if (paused) { setLive('off'); $('updated').textContent = 'Paused'; } else { load(); }
  });
  $('logoutBtn').addEventListener('click', () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    location.href = '/login.html';
  });
  document.querySelectorAll('.fchip').forEach(b => b.addEventListener('click', () => {
    filter = b.dataset.f;
    document.querySelectorAll('.fchip').forEach(x => x.classList.toggle('on', x === b));
    applyMap();
  }));
  $('legend').addEventListener('click', e => {
    const b = e.target.closest('.lg');
    if (b) focusRoute(b.dataset.id);
  });
  $('tSearch').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); renderTable(); });
  $('tHead').addEventListener('click', e => {
    const th = e.target.closest('th');
    if (!th) return;
    if (sortKey === th.dataset.k) sortDir = -sortDir; else { sortKey = th.dataset.k; sortDir = th.dataset.k === 'desc' ? 1 : -1; }
    renderTable();
  });
  $('tBody').addEventListener('click', e => {
    const tr = e.target.closest('tr');
    if (tr) focusRoute(tr.dataset.id);
  });

  // notices
  $('nPublish').addEventListener('click', async () => {
    const title = $('nTitle').value.trim();
    if (!title) { $('nMsg').textContent = 'Add a title first.'; return; }
    try {
      const res = await fetch('/api/notices', {
        method: 'POST', headers: JSONH,
        body: JSON.stringify({ title: title, body: $('nBody').value.trim(), level: $('nLevel').value, hours: Number($('nHours').value) })
      });
      const d = await res.json();
      if (!res.ok) { $('nMsg').textContent = d.error || 'Could not publish'; return; }
      $('nTitle').value = ''; $('nBody').value = '';
      $('nMsg').textContent = 'Published. Riders will see it on their home page.';
      load();
    } catch (e) { $('nMsg').textContent = 'Could not reach the server.'; }
  });
  $('nList').addEventListener('click', async e => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    await fetch('/api/notices/' + b.dataset.id, { method: 'DELETE', headers: AUTH });
    load();
  });

  // export
  $('csvBtn').addEventListener('click', () => {
    if (!data) return;
    const cell = v => '"' + String(v).replace(/"/g, '""') + '"';
    const rows = [['Route', 'Status', 'Passengers sharing', 'Confidence', 'Speed km/h', 'Reports (5 min)', 'Rejected', 'Reject rate %']]
      .concat(data.routes.map(r => [r.desc, r.live ? 'Live' : 'Quiet', r.sharing, r.confidence || '', r.speedKmh === null ? '' : r.speedKmh,
        r.accepted + r.rejected, r.rejected, r.rejectRate]));
    const csv = rows.map(r => r.map(cell).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'transitpulse-routes-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });

  load();
  setInterval(load, 4000);
})();