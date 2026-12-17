(function () {
  const authToken = localStorage.getItem('token');
  const me = JSON.parse(localStorage.getItem('user') || '{}');
  const $ = id => document.getElementById(id);
  const fromInput = $('fromInput');
  const toInput = $('toInput');
  const msg = $('homeMsg');
  const locChip = $('locChip');

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  // ----- greeting and points -----
  const hour = new Date().getHours();
  const part = hour < 12 ? 'Good morning' : (hour < 17 ? 'Good afternoon' : 'Good evening');
  $('greeting').textContent = part + ', ' + (me.name ? me.name.split(' ')[0] : 'there');
  function showPoints(p) { $('ptsPill').textContent = (p || 0) + ' pts'; $('promoPts').textContent = p || 0; }
  showPoints(me.points);
  window.onUser = u => showPoints(u.points);

  // ----- places the user can type -----
  const stopByName = {};
  function addPlace(name, lat, lng, type) {
    const k = name.toLowerCase();
    if (!stopByName[k]) stopByName[k] = { name: name, lat: lat, lng: lng, type: type };
  }
  if (typeof PLACES !== 'undefined') PLACES.forEach(p => addPlace(p.n, p.lat, p.lng, p.t));
  ROUTES.forEach(r => r.stops.forEach(s => { if (!s.virtual) addPlace(s.name, s.lat, s.lng, 'bus stop'); }));
  const listEl = $('stopList');
  Object.values(stopByName).forEach(s => {
    const o = document.createElement('option');
    o.value = s.name;
    o.label = s.type;
    listEl.appendChild(o);
  });

  let origin = null, dest = null;

  function pick(kind, input) {
    const v = input.value.trim().toLowerCase();
    if (!v) { if (kind === 'from') origin = null; else dest = null; return; }
    const cur = kind === 'from' ? origin : dest;
    if (cur && cur.name.toLowerCase() === v) return;
    const s = stopByName[v] || Object.values(stopByName).find(p => p.name.toLowerCase().includes(v));
    if (s) {
      if (kind === 'from') origin = s; else dest = s;
      input.value = s.name;
      msg.textContent = '';
    } else {
      if (kind === 'from') origin = null; else dest = null;
      msg.textContent = 'Place not found. Try another spelling.';
    }
  }
  fromInput.addEventListener('change', () => pick('from', fromInput));
  toInput.addEventListener('change', () => pick('to', toInput));

  // ----- location: asked on every open -----
  function dist(a, b) {
    const R = 6371000, rad = x => x * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function nearestArea(lat, lng) {
    if (typeof PLACES === 'undefined') return null;
    let best = null, bd = 2500;
    PLACES.forEach(p => {
      if (p.t !== 'area') return;
      const d = dist({ lat: lat, lng: lng }, { lat: p.lat, lng: p.lng });
      if (d < bd) { bd = d; best = p; }
    });
    return best;
  }
  function setChip(off, text) {
    locChip.textContent = text;
    locChip.className = 'locchip' + (off ? ' off' : '');
  }
  const gate = $('locGate');
  function openGate() { gate.classList.remove('hidden'); }
  function closeGate() { gate.classList.add('hidden'); }

  function askLocation() {
    if (!navigator.geolocation) { setChip(true, 'Location is not supported here'); return; }
    setChip(false, 'Finding your location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        origin = { name: 'My location', lat: pos.coords.latitude, lng: pos.coords.longitude };
        fromInput.value = 'My location';
        const near = nearestArea(origin.lat, origin.lng);
        setChip(false, near ? 'Near ' + near.n : 'Location is on');
        msg.textContent = '';
        closeGate();
      },
      (err) => {
        setChip(true, 'Location is off. Tap to enable');
        if (err.code === 1) openGate();
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }
  locChip.addEventListener('click', askLocation);
  $('locBtn').addEventListener('click', askLocation);
  $('gateTry').addEventListener('click', askLocation);
  $('gateSkip').addEventListener('click', closeGate);
  if (navigator.permissions && navigator.permissions.query) {
    navigator.permissions.query({ name: 'geolocation' }).then(p => {
      p.onchange = () => { if (p.state === 'granted') askLocation(); };
    }).catch(() => {});
  }
  askLocation();

  // ----- go to the buses page -----
  function go(from, to) {
    sessionStorage.setItem('trip', JSON.stringify({
      fromName: from.name, fromLat: from.lat, fromLng: from.lng,
      toName: to.name, toLat: to.lat, toLng: to.lng
    }));
    location.href = '/trip.html';
  }
  function chooseDest(p) {
    dest = p;
    toInput.value = p.name;
    if (!origin) {
      msg.textContent = 'Waiting for your location. Allow it, or type a pickup and tap Find buses.';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    go(origin, p);
  }

  $('findBtn').addEventListener('click', () => {
    pick('from', fromInput);
    pick('to', toInput);
    if (!origin) { msg.textContent = 'Set your pickup first.'; return; }
    if (!dest) { msg.textContent = 'Where do you want to go?'; return; }
    go(origin, dest);
  });

  // ----- recent trips (saved on this device) -----
  const CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  function loadRecents() {
    try { return JSON.parse(localStorage.getItem('recentTrips') || '[]'); } catch (e) { return []; }
  }
  function renderRecents() {
    const list = loadRecents();
    $('recentSection').hidden = list.length === 0;
    $('recentList').innerHTML = list.map((t, i) =>
      '<button class="rec" type="button" data-i="' + i + '">' + CLOCK +
      '<span><div class="rtitle">' + esc(t.fromName) + ' to ' + esc(t.toName) + '</div>' +
      '<div class="rsub">Tap to search again</div></span></button>'
    ).join('');
  }
  $('recentList').addEventListener('click', (e) => {
    const btn = e.target.closest('.rec');
    if (!btn) return;
    const t = loadRecents()[Number(btn.dataset.i)];
    if (!t) return;
    const from = (t.fromName === 'My location' && origin)
      ? origin : { name: t.fromName, lat: t.fromLat, lng: t.fromLng };
    go(from, { name: t.toName, lat: t.toLat, lng: t.toLng });
  });
  $('clearRecent').addEventListener('click', () => { localStorage.removeItem('recentTrips'); renderRecents(); });
  renderRecents();

  // ----- popular places and "go places" (found by name in our place list) -----
  function findPlace(keys) {
    const all = Object.values(stopByName);
    for (const k of keys) {
      const p = all.find(x => x.name.toLowerCase().includes(k));
      if (p) return p;
    }
    return null;
  }
  const TILES = [
    { label: 'Railway Station', keys: ['jodhpur junction', 'jodhpur railway', 'jodhpur jn', 'railway station'], art: 'station' },
    { label: 'Paota', keys: ['paota'], art: 'circle' },
    { label: 'Ghantaghar', keys: ['ghantaghar', 'ghanta ghar', 'clock tower'], art: 'clock' },
    { label: 'Jalori Gate', keys: ['jalori'], art: 'gate' },
    { label: 'Sojati Gate', keys: ['sojati'], art: 'gate' },
    { label: 'Bus Stand', keys: ['bus stand', 'bus station', 'roadways'], art: 'bus' }
  ];
  const GO = [
    { label: 'Jodhpur Junction', keys: ['jodhpur junction', 'jodhpur railway', 'jodhpur jn'], art: 'station' },
    { label: 'Umaid Bhawan Palace', keys: ['umaid bhawan'], art: 'palace' },
    { label: 'Mehrangarh Fort', keys: ['mehrangarh'], art: 'fort' },
    { label: 'Ghantaghar', keys: ['ghantaghar', 'ghanta ghar', 'clock tower'], art: 'clock' }
  ];
  const tileItems = TILES.map(d => ({ d: d, p: findPlace(d.keys) })).filter(x => x.p);
  const goItems = GO.map(d => ({ d: d, p: findPlace(d.keys) })).filter(x => x.p);
  $('tiles').innerHTML = tileItems.map((x, i) =>
    '<button class="tile" type="button" data-i="' + i + '">' + ART[x.d.art] + '<span>' + esc(x.d.label) + '</span></button>').join('');
  $('goPlaces').innerHTML = goItems.map((x, i) =>
    '<button class="gcard" type="button" data-i="' + i + '">' + ART[x.d.art] + '<span>' + esc(x.d.label) + '</span></button>').join('');
  $('tiles').addEventListener('click', e => {
    const b = e.target.closest('.tile'); if (b) chooseDest(tileItems[Number(b.dataset.i)].p);
  });
  $('goPlaces').addEventListener('click', e => {
    const b = e.target.closest('.gcard'); if (b) chooseDest(goItems[Number(b.dataset.i)].p);
  });
  if (tileItems.length === 0) $('tiles').parentElement.hidden = true;
  if (goItems.length === 0) $('goPlaces').parentElement.hidden = true;

  // ----- popular routes (from the server) -----
  let popular = [];
  const popEl = $('popularList');
  fetch('/api/plan/popular', { headers: { Authorization: 'Bearer ' + authToken } })
    .then(res => res.json())
    .then(data => {
      popular = data.routes || [];
      popEl.innerHTML = popular.length ? popular.map((r, i) =>
        '<button class="rcard" type="button" data-i="' + i + '">' +
        '<div class="rname">' + esc(r.name) + '</div>' +
        '<div class="rmeta">' + (r.count > 0 ? r.count + ' passenger reports this week' : 'Suggested route') + '</div>' +
        '<span class="rgo">Search</span></button>'
      ).join('') : '<p class="info">No routes yet.</p>';
    })
    .catch(() => { popEl.innerHTML = '<p class="info">Could not load routes.</p>'; });
  popEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.rcard');
    if (!btn) return;
    const r = popular[Number(btn.dataset.i)];
    if (r) go(r.from, r.to);
  });
    // ----- sharing preference (used by the buses page) -----
  const shareOpt = $('shareOpt');
  shareOpt.checked = localStorage.getItem('shareOn') !== '0';
  shareOpt.addEventListener('change', () => {
    localStorage.setItem('shareOn', shareOpt.checked ? '1' : '0');
  });
    // ----- notices from the transport operator -----
  fetch('/api/notices', { headers: { Authorization: 'Bearer ' + authToken } })
    .then(r => r.json())
    .then(d => {
      $('notices').innerHTML = (d.notices || []).map(n =>
        '<div class="notice' + (n.level === 'warning' ? ' warn' : '') + '"><b>' + esc(n.title) + '</b>' +
        (n.body ? '<span>' + esc(n.body) + '</span>' : '') + '</div>').join('');
    })
    .catch(() => {});
})();