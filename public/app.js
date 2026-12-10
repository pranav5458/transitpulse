// ---------- 1. Map ----------
const map = L.map('map').setView([26.28, 73.02], 13);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);
const routeLayer = L.layerGroup().addTo(map);

// ---------- 2. Page elements and user ----------
const routeSelect = document.getElementById('routeSelect');
const routeDesc = document.getElementById('routeDesc');
const stopSelect = document.getElementById('stopSelect');
const etaEl = document.getElementById('eta');
const confEl = document.getElementById('confidence');
const infoEl = document.getElementById('info');
const shareBtn = document.getElementById('shareBtn');
const shareStatus = document.getElementById('shareStatus');
const userNameEl = document.getElementById('userName');

const authToken = localStorage.getItem('token');
const me = JSON.parse(localStorage.getItem('user') || '{}');

let current = null;        // selected route
let lastEstimate = null;   // latest estimate from the server

const busMarker = L.circleMarker([0, 0], {
  radius: 12, color: '#fff', fillColor: '#0F766E', fillOpacity: 1, weight: 3
}).bindTooltip('Bus (estimated)');
let busOnMap = false;

// ---------- 3. Live updates (Socket.IO) ----------
const socket = io({ auth: { token: authToken } });

socket.on('connect', () => {
  if (current) socket.emit('subscribe', current.id);
});
socket.on('connect_error', (err) => {
  if (err.message === 'unauthorized') {
    localStorage.clear();
    location.href = '/login.html';
  }
});
socket.on('estimate', (est) => {
  if (!current || !est || est.routeId !== current.id) return;
  lastEstimate = est;
  showEstimate();
});

function showEstimate() {
  const est = lastEstimate;
  if (!est || !est.active) {
    if (busOnMap) { map.removeLayer(busMarker); busOnMap = false; }
    etaEl.textContent = '-- min';
    confEl.textContent = 'No live data';
    confEl.className = 'badge';
    infoEl.textContent = 'No passengers are sharing on this route right now.';
    return;
  }
  if (!busOnMap) { busMarker.addTo(map); busOnMap = true; }
  busMarker.setLatLng([est.lat, est.lng]);

  const eta = est.etas[stopSelect.value];
  etaEl.textContent = eta === null ? 'Passed' : (eta === 0 ? 'Arriving' : eta + ' min');

  confEl.textContent = est.confidence.charAt(0).toUpperCase() + est.confidence.slice(1) + ' confidence';
  confEl.className = 'badge ' + est.confidence;

  let text = 'Based on ' + est.reportCount + ' report' + (est.reportCount === 1 ? '' : 's');
  if (est.ignored > 0) text += ' (' + est.ignored + ' ignored)';
  text += ' | speed about ' + Math.round(est.speed * 3.6) + ' km/h';
  infoEl.textContent = text;
}

// ---------- 4. Load a route ----------
function loadRoute(index) {
  stopSharing();
  current = ROUTES[index];
  lastEstimate = null;
  const path = current.path || current.stops.map(s => [s.lat, s.lng]);

  routeLayer.clearLayers();
  const line = L.polyline(path, { color: '#0F766E', weight: 6 }).addTo(routeLayer);
  map.fitBounds(line.getBounds(), { padding: [30, 30] });

  stopSelect.innerHTML = '';
    current.stops.forEach((stop, i) => {
    if (!stop.virtual) {
      L.circleMarker([stop.lat, stop.lng], {
        radius: 8, color: '#12202B', fillColor: '#fff', fillOpacity: 1, weight: 3
      }).addTo(routeLayer).bindPopup(stop.name);
    }
    const option = document.createElement('option');
    option.value = i;
    option.textContent = stop.virtual ? '(road point ' + i + ')' : stop.name;
    stopSelect.appendChild(option);
  });
  stopSelect.value = current.stops.length - 1;

  routeDesc.textContent = current.desc + ' (' + current.stops.length + ' stops)';
  showEstimate();
  socket.emit('subscribe', current.id);
}

stopSelect.addEventListener('change', showEstimate);
routeSelect.addEventListener('change', () => loadRoute(routeSelect.value));

// ---------- 5. Share my location (sends real reports) ----------
let watchId = null;
let userMarker = null;
let lastSent = 0;

function updatePoints(points) {
  me.points = points;
  localStorage.setItem('user', JSON.stringify(me));
  userNameEl.textContent = me.name + ' (' + points + ' pts)';
}

function startSharing() {
  if (!navigator.geolocation) {
    shareStatus.textContent = 'Your browser does not support location.';
    return;
  }
  shareStatus.textContent = 'Asking for permission...';
  watchId = navigator.geolocation.watchPosition(
    async (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;

      if (!userMarker) {
        userMarker = L.circleMarker([lat, lng], {
          radius: 7, color: '#fff', fillColor: '#2563EB', fillOpacity: 1, weight: 2
        }).addTo(map).bindTooltip('You');
      } else {
        userMarker.setLatLng([lat, lng]);
      }

      if (Date.now() - lastSent < 3000) return;   // send at most every 3 seconds
      lastSent = Date.now();

      try {
        const res = await fetch('/api/reports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + authToken },
          body: JSON.stringify({ routeId: current.id, lat: lat, lng: lng })
        });
        if (res.status === 401) {
          localStorage.clear();
          location.href = '/login.html';
          return;
        }
        const data = await res.json();
        if (watchId === null) return;   // user already stopped sharing
        if (data.accepted) {
          shareStatus.textContent = 'Sharing your location. Report accepted.';
          if (data.points !== undefined) updatePoints(data.points);
        } else {
          shareStatus.textContent = 'Report not used: ' + data.reason;
        }
      } catch (err) {
        shareStatus.textContent = 'Could not reach the server.';
      }
    },
    (err) => {
      shareStatus.textContent = 'Could not get location: ' + err.message;
      stopSharing();
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
  );
  shareBtn.textContent = 'Stop sharing';
  shareBtn.classList.add('stop');
}

function stopSharing() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  if (userMarker) { map.removeLayer(userMarker); userMarker = null; }
  shareBtn.textContent = 'Share my location';
  shareBtn.classList.remove('stop');
  shareStatus.textContent = 'Location sharing is off.';
}

shareBtn.addEventListener('click', () => {
  if (watchId === null) startSharing(); else stopSharing();
});

// ---------- 6. Start ----------
ROUTES.forEach((r, i) => {
  const option = document.createElement('option');
  option.value = i;
  option.textContent = r.desc;
  routeSelect.appendChild(option);
});
loadRoute(0);
// ---------- 8. Trip planner ----------
const planLayer = L.layerGroup().addTo(map);
const fromInput = document.getElementById('fromInput');
const toInput = document.getElementById('toInput');
const planMsg = document.getElementById('planMsg');
const planList = document.getElementById('planList');
const fromMapBtn = document.getElementById('fromMapBtn');
const toMapBtn = document.getElementById('toMapBtn');

// Stop names for the autocomplete lists (same name = same place)
const stopByName = {};
ROUTES.forEach(r => r.stops.forEach(s => { if (!s.virtual) stopByName[s.name.toLowerCase()] = s; }));
const stopListEl = document.getElementById('stopList');
Object.values(stopByName).forEach(s => {
  const o = document.createElement('option');
  o.value = s.name;
  stopListEl.appendChild(o);
});

let origin = null, dest = null;
let originMarker = null, destMarker = null;
let pickMode = null;       // 'from' or 'to' while waiting for a map tap
let planned = false;
let lastOptions = [];
let selectedIndex = -1;

function setPoint(kind, lat, lng, label) {
  const color = kind === 'from' ? '#16a34a' : '#dc2626';
  const marker = L.circleMarker([lat, lng], {
    radius: 9, color: '#fff', fillColor: color, fillOpacity: 1, weight: 3
  }).addTo(map).bindTooltip(kind === 'from' ? 'From' : 'To');

  if (kind === 'from') {
    if (originMarker) map.removeLayer(originMarker);
    originMarker = marker;
    origin = { lat: lat, lng: lng };
    fromInput.value = label;
  } else {
    if (destMarker) map.removeLayer(destMarker);
    destMarker = marker;
    dest = { lat: lat, lng: lng };
    toInput.value = label;
  }
  planned = false;
}

function setPickMode(mode) {
  pickMode = mode;
  fromMapBtn.classList.toggle('on', mode === 'from');
  toMapBtn.classList.toggle('on', mode === 'to');
  if (mode) planMsg.textContent = 'Tap the map to set ' + (mode === 'from' ? 'your start' : 'your destination') + '.';
}

fromMapBtn.addEventListener('click', () => setPickMode(pickMode === 'from' ? null : 'from'));
toMapBtn.addEventListener('click', () => setPickMode(pickMode === 'to' ? null : 'to'));

map.on('click', (e) => {
  if (!pickMode) return;
  setPoint(pickMode, e.latlng.lat, e.latlng.lng, 'Pinned location');
  planMsg.textContent = '';
  setPickMode(null);
});

// Typing a stop name
function typedStop(kind, input) {
  const s = stopByName[input.value.trim().toLowerCase()];
  if (s) { setPoint(kind, s.lat, s.lng, s.name); planMsg.textContent = ''; }
  else if (input.value.trim()) planMsg.textContent = 'Pick a stop from the list, or use "Pick on map".';
}
fromInput.addEventListener('change', () => typedStop('from', fromInput));
toInput.addEventListener('change', () => typedStop('to', toInput));

// Auto-detect my location
document.getElementById('locBtn').addEventListener('click', () => {
  if (!navigator.geolocation) { planMsg.textContent = 'Your browser does not support location.'; return; }
  planMsg.textContent = 'Finding your location...';
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      setPoint('from', pos.coords.latitude, pos.coords.longitude, 'My location');
      map.setView([pos.coords.latitude, pos.coords.longitude], 15);
      planMsg.textContent = 'Location found (accuracy about ' + Math.round(pos.coords.accuracy) + ' m).';
    },
    (err) => { planMsg.textContent = 'Could not get location: ' + err.message; },
    { enableHighAccuracy: true, timeout: 10000 }
  );
});

// Ask the server for the best buses
async function findBuses(silent) {
  if (!origin || !dest) { planMsg.textContent = 'Set both From and To first.'; return; }
  if (!silent) planMsg.textContent = 'Searching...';
  const q = new URLSearchParams({ oLat: origin.lat, oLng: origin.lng, dLat: dest.lat, dLng: dest.lng });
  try {
    const res = await fetch('/api/plan?' + q, { headers: { Authorization: 'Bearer ' + authToken } });
    if (res.status === 401) { localStorage.clear(); location.href = '/login.html'; return; }
    const data = await res.json();
    if (!res.ok) { planMsg.textContent = data.error || 'Something went wrong'; return; }
    planned = true;
    renderOptions(data.options);
    if (!silent && window.onPlanned) window.onPlanned(data.options.length);
  } catch (err) {
    planMsg.textContent = 'Could not reach the server.';
  }
}
document.getElementById('findBtn').addEventListener('click', () => findBuses(false));

function renderOptions(options) {
  lastOptions = options;
  if (options.length === 0) {
    planList.innerHTML = '';
    planMsg.textContent = 'No direct bus found within 1.5 km of both places, or the buses have already passed. Try other places.';
    return;
  }
  planMsg.textContent = options.length + ' option' + (options.length === 1 ? '' : 's') + ' found. Tap one to see it on the map.';
  const firstLive = options.findIndex(o => o.live);
  const soonest = options.reduce((best, o, i) =>
    (o.live && (best < 0 || o.busEtaMin < options[best].busEtaMin)) ? i : best, -1);

  planList.innerHTML = options.map((o, i) => {
    const tags = (i === firstLive ? '<span class="tag">Fastest</span>' : '') +
                 (i === soonest && options.filter(x => x.live).length > 1 ? '<span class="tag">Bus arrives first</span>' : '');
    const badge = o.live
      ? '<span class="badge ' + o.confidence + '">live</span>'
      : '<span class="badge">no live bus</span>';
    const l1 = 'Walk ' + o.walkToM + ' m to ' + o.board.name + (o.live ? ', bus arrives in ' + o.busEtaMin + ' min' : '');
    const l2 = 'Ride ' + o.rideMin + ' min to ' + o.alight.name + ', then walk ' + o.walkFromM + ' m';
    const total = o.live ? 'About ' + o.totalMin + ' min in total' : 'Ride only, no live bus right now';
    return '<button class="opt' + (i === selectedIndex ? ' sel' : '') + '" type="button" data-i="' + i + '">' +
            '<div class="top"><span>' + o.desc + tags + '</span>' + badge + '</div>' +
      '<div class="line">' + l1 + '</div><div class="line">' + l2 + '</div>' +
      '<div class="total">' + total + '</div></button>';
  }).join('');
}

planList.addEventListener('click', (e) => {
  const btn = e.target.closest('.opt');
  if (!btn) return;
  selectedIndex = Number(btn.dataset.i);
  const o = lastOptions[selectedIndex];

  const idx = ROUTES.findIndex(r => r.id === o.routeId);
  routeSelect.value = idx;
  loadRoute(idx);
  stopSelect.value = o.board.index;   // ETA shown is for the stop where you board
  showEstimate();

  planLayer.clearLayers();
  const dash = { color: '#2563eb', weight: 4, dashArray: '6 8' };
  L.polyline([[origin.lat, origin.lng], [o.board.lat, o.board.lng]], dash).addTo(planLayer);
  L.polyline([[o.alight.lat, o.alight.lng], [dest.lat, dest.lng]], dash).addTo(planLayer);
  map.fitBounds(L.latLngBounds([
    [origin.lat, origin.lng], [dest.lat, dest.lng],
    [o.board.lat, o.board.lng], [o.alight.lat, o.alight.lng]
  ]), { paddingTopLeft: [40, 120], paddingBottomRight: [40, Math.round(window.innerHeight * 0.45)] });

  renderOptions(lastOptions);   // highlight the chosen card
});  if (window.onSelected) window.onSelected();

// Keep the results fresh while the user is waiting
setInterval(() => { if (planned && origin && dest && !document.body.classList.contains('state-ride')) findBuses(true); }, 10000);