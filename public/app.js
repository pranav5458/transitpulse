// ---------- 1. Map (no route is shown until the user picks a bus) ----------
const map = L.map('map').setView([26.2389, 73.0243], 12);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);
const routeLayer = L.layerGroup().addTo(map);

// ---------- 2. Bus icon helpers (also used by nearby.js) ----------
function busIcon(heading, small) {
  const w = small ? 20 : 30;
  const h = small ? 31 : 46;
  return L.divIcon({
    className: 'busicon',
    iconSize: [w, h],
    iconAnchor: [w / 2, h / 2],
    html: '<div class="busbody" style="width:' + w + 'px;height:' + h + 'px;transform:rotate(' + Math.round(heading || 0) + 'deg)">' +
      '<svg width="' + w + '" height="' + h + '" viewBox="0 0 30 46">' +
      '<rect x="3" y="2" width="24" height="42" rx="7" fill="#0F766E" stroke="#fff" stroke-width="2.5"/>' +
      '<rect x="7" y="6" width="16" height="8" rx="2.5" fill="#d9f2ee"/>' +
      '<rect x="7" y="17" width="16" height="22" rx="2.5" fill="#0b5e57"/>' +
      '<circle cx="9" cy="41" r="1.6" fill="#fff"/><circle cx="21" cy="41" r="1.6" fill="#fff"/>' +
      '</svg></div>'
  });
}

function bearing(a, b) {
  const toRad = x => x * Math.PI / 180;
  const toDeg = x => x * 180 / Math.PI;
  const y = Math.sin(toRad(b[1] - a[1])) * Math.cos(toRad(b[0]));
  const x = Math.cos(toRad(a[0])) * Math.sin(toRad(b[0])) -
            Math.sin(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.cos(toRad(b[1] - a[1]));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

// Glide a marker to a new position instead of jumping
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

// ---------- 3. Page elements and user ----------
const routeSelect = document.getElementById('routeSelect');
const routeDesc = document.getElementById('routeDesc');
const stopSelect = document.getElementById('stopSelect');
const etaEl = document.getElementById('eta');
const confEl = document.getElementById('confidence');
const infoEl = document.getElementById('info');
const shareToggle = document.getElementById('shareToggle');
const shareStatus = document.getElementById('shareStatus');
const userNameEl = document.getElementById('userName');

const authToken = localStorage.getItem('token');
const me = JSON.parse(localStorage.getItem('user') || '{}');

let current = null;        // the route of the bus the user picked
let lastEstimate = null;
let busMarker = null;
let lastBusPos = null;

// ---------- 4. Live updates (Socket.IO) ----------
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

function removeBus() {
  if (busMarker) { map.removeLayer(busMarker); busMarker = null; lastBusPos = null; }
}

function showEstimate() {
  if (!current) return;
  const est = lastEstimate;
  if (!est || !est.active) {
    removeBus();
    etaEl.textContent = '-- min';
    confEl.textContent = 'No live data';
    confEl.className = 'badge';
    infoEl.textContent = 'No passengers are sharing on this route right now.';
    return;
  }

  const pos = [est.lat, est.lng];
  if (!busMarker) {
    busMarker = L.marker(pos, { icon: busIcon(0), zIndexOffset: 1000 }).addTo(map).bindTooltip('Bus (estimated)');
  } else {
    if (lastBusPos && Math.abs(pos[0] - lastBusPos[0]) + Math.abs(pos[1] - lastBusPos[1]) > 0.00003) {
      busMarker.setIcon(busIcon(bearing(lastBusPos, pos)));
    }
    moveMarker(busMarker, pos, 1500);
  }
  lastBusPos = pos;

  const eta = est.etas[stopSelect.value];
  etaEl.textContent = eta === null ? 'Passed' : (eta === 0 ? 'Arriving' : eta + ' min');
  confEl.textContent = est.confidence.charAt(0).toUpperCase() + est.confidence.slice(1) + ' confidence';
  confEl.className = 'badge ' + est.confidence;

  let text = 'Based on ' + est.reportCount + ' report' + (est.reportCount === 1 ? '' : 's');
  if (est.ignored > 0) text += ' (' + est.ignored + ' ignored)';
  text += ' | speed about ' + Math.round(est.speed * 3.6) + ' km/h';
  infoEl.textContent = text;
}

// ---------- 5. Show one route (only after the user taps a bus) ----------
function loadRoute(index) {
  stopSharing();
  current = ROUTES[index];
  lastEstimate = null;
  removeBus();
  const path = current.path || current.stops.map(s => [s.lat, s.lng]);

  routeLayer.clearLayers();
  const line = L.polyline(path, { color: '#0F766E', weight: 6 }).addTo(routeLayer);
    L.polyline(path, { color: '#ffffff', weight: 3, opacity: 0.9, className: 'flowdash', interactive: false }).addTo(routeLayer);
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
    option.textContent = stop.name;
    stopSelect.appendChild(option);
  });
  stopSelect.value = current.stops.length - 1;

  routeDesc.textContent = current.desc + ' (' + current.stops.length + ' stops)';
  showEstimate();
  socket.emit('subscribe', current.id);
}

stopSelect.addEventListener('change', showEstimate);
routeSelect.addEventListener('change', () => loadRoute(routeSelect.value));

// ---------- 6. Location sharing: starts by itself once you pick a bus ----------
let watchId = null;
let userMarker = null;
let lastSent = 0;
const MAX_OFF_ROUTE_M = 200;   // location is only sent while you are near this bus route

function sharingAllowed() { return localStorage.getItem('shareOn') !== '0'; }
function setShare(text) { shareStatus.textContent = text; }

function updatePoints(points) {
  me.points = points;
  localStorage.setItem('user', JSON.stringify(me));
  userNameEl.textContent = me.name + ' (' + points + ' pts)';
}

// How far (in metres) a point is from the route line that is shown
function distToRoute(lat, lng) {
  if (!current) return Infinity;
  const path = current.path || current.stops.map(s => [s.lat, s.lng]);
  const kx = Math.cos(lat * Math.PI / 180);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const ax = a[1] * kx, ay = a[0], bx = b[1] * kx, by = b[0];
    const px = lng * kx, py = lat;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const m = Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) * 111320;
    if (m < best) best = m;
  }
  return best;
}

function startSharing() {
  if (watchId !== null || !current) return;
  if (!navigator.geolocation) { setShare('Your browser does not support location.'); return; }
  setShare('Getting your location...');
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

      // Nothing leaves your phone until you are on this bus route
      if (distToRoute(lat, lng) > MAX_OFF_ROUTE_M) {
        setShare('Waiting for you to board. Your location is not sent yet.');
        return;
      }

      if (Date.now() - lastSent < 3000) return;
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
        if (watchId === null) return;
        if (data.accepted) {
          setShare('Sharing is on.' +
            (data.totalKm !== undefined ? ' ' + data.totalKm.toFixed(2) + ' km shared in total.' : '') +
            (data.earned ? ' +' + data.earned + ' pts' : ''));
          if (data.points !== undefined) updatePoints(data.points);
        } else {
          setShare('Report not used: ' + data.reason);
        }
      } catch (err) {
        setShare('Could not reach the server.');
      }
    },
    (err) => {
      setShare(err.code === 1
        ? 'Location is blocked in your browser. Allow it to earn points.'
        : 'Could not get location: ' + err.message);
      stopSharing();
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
  );
}

function stopSharing() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  if (userMarker) { map.removeLayer(userMarker); userMarker = null; }
  setShare(sharingAllowed() ? 'Starts when you pick a bus.' : 'Sharing is paused. No location is sent.');
}

// Called when the user picks a bus
function autoShare() {
  if (sharingAllowed()) startSharing();
  else setShare('Sharing is paused. Switch it on to earn points.');
}

shareToggle.checked = sharingAllowed();
shareToggle.addEventListener('change', () => {
  localStorage.setItem('shareOn', shareToggle.checked ? '1' : '0');
  if (shareToggle.checked) {
    if (current) startSharing(); else setShare('Starts when you pick a bus.');
  } else {
    stopSharing();
  }
});

// ---------- 7. Trip planner ----------
const planLayer = L.layerGroup().addTo(map);
const fromInput = document.getElementById('fromInput');
const toInput = document.getElementById('toInput');
const planMsg = document.getElementById('planMsg');
const planList = document.getElementById('planList');
const fromMapBtn = document.getElementById('fromMapBtn');
const toMapBtn = document.getElementById('toMapBtn');

// Every place the user can type: searchable places and bus stops
const stopByName = {};
function addPlace(name, lat, lng, type) {
  const k = name.toLowerCase();
  if (!stopByName[k]) stopByName[k] = { name: name, lat: lat, lng: lng, type: type };
}
if (typeof PLACES !== 'undefined') PLACES.forEach(p => addPlace(p.n, p.lat, p.lng, p.t));
ROUTES.forEach(r => r.stops.forEach(s => { if (!s.virtual) addPlace(s.name, s.lat, s.lng, 'bus stop'); }));
const stopListEl = document.getElementById('stopList');
Object.values(stopByName).forEach(s => {
  const o = document.createElement('option');
  o.value = s.name;
  o.label = s.type;
  stopListEl.appendChild(o);
});

let origin = null, dest = null;
let originMarker = null, destMarker = null;
let pickMode = null;
let planned = false;
let lastOptions = [];
let selectedIndex = -1;
let selectedRouteId = null;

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
  if (mode) planMsg.textContent = 'Tap the map to set ' + (mode === 'from' ? 'your pickup' : 'your destination') + '.';
}

fromMapBtn.addEventListener('click', () => setPickMode(pickMode === 'from' ? null : 'from'));
toMapBtn.addEventListener('click', () => setPickMode(pickMode === 'to' ? null : 'to'));

map.on('click', (e) => {
  if (!pickMode) return;
  setPoint(pickMode, e.latlng.lat, e.latlng.lng, 'Pinned location');
  planMsg.textContent = '';
  setPickMode(null);
});

function typedStop(kind, input) {
  const v = input.value.trim().toLowerCase();
  if (!v) return;
  let s = stopByName[v];
  if (!s) s = Object.values(stopByName).find(p => p.name.toLowerCase().includes(v));
  if (s) { setPoint(kind, s.lat, s.lng, s.name); planMsg.textContent = ''; }
  else planMsg.textContent = 'Place not found. Try another spelling, or use "Map" to tap it.';
}
fromInput.addEventListener('change', () => typedStop('from', fromInput));
toInput.addEventListener('change', () => typedStop('to', toInput));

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

async function findBuses(silent) {
  if (!origin || !dest) { planMsg.textContent = 'Set both pickup and destination first.'; return; }
  if (!silent) planMsg.textContent = 'Searching...';
  const q = new URLSearchParams({ oLat: origin.lat, oLng: origin.lng, dLat: dest.lat, dLng: dest.lng });
  try {
    const res = await fetch('/api/plan?' + q, { headers: { Authorization: 'Bearer ' + authToken } });
    if (res.status === 401) { localStorage.clear(); location.href = '/login.html'; return; }
    const data = await res.json();
    if (!res.ok) { planMsg.textContent = data.error || 'Something went wrong'; return; }
    planned = true;
    renderOptions(data.options, data);
        if (!silent) {
      planList.classList.add('enter');
      setTimeout(() => planList.classList.remove('enter'), 1200);
    }
    if (!silent && window.onPlanned) window.onPlanned(data.options.length);
  } catch (err) {
    planMsg.textContent = 'Could not reach the server.';
  }
}
document.getElementById('findBtn').addEventListener('click', () => findBuses(false));

function renderOptions(options, extra) {
  lastOptions = options;
  extra = extra || {};

  if (options.length === 0) {
    const n = extra.nearest;
    let html = '<div class="empty"><b>No direct bus for this trip</b>' +
      '<p>No route passes within 3 km of both places. Try a nearby landmark, or start from a bus stop.</p>';
    if (n && n.from.length) html += '<p>Stops near your pickup: ' + n.from.map(s => s.name + ' (' + (s.meters / 1000).toFixed(1) + ' km)').join(', ') + '</p>';
    if (n && n.to.length) html += '<p>Stops near your destination: ' + n.to.map(s => s.name + ' (' + (s.meters / 1000).toFixed(1) + ' km)').join(', ') + '</p>';
    planList.innerHTML = html + '</div>';
    planMsg.textContent = 'No direct bus found.';
    return;
  }

  planMsg.textContent = (extra.widened ? 'No bus within 1.5 km, so these need a longer walk. ' : '') +
    options.length + ' option' + (options.length === 1 ? '' : 's') + ' found. Tap one to see it on the map.';
  const firstLive = options.findIndex(o => o.live);
  const soonest = options.reduce((best, o, i) =>
    (o.live && (best < 0 || o.busEtaMin < options[best].busEtaMin)) ? i : best, -1);

  planList.innerHTML = options.map((o, i) => {
    const tags = (i === firstLive ? '<span class="tag">Fastest</span>' : '') +
                 (i === soonest && options.filter(x => x.live).length > 1 ? '<span class="tag">Bus arrives first</span>' : '');

    let badge, l1, total;
    const walk = 'Walk ' + o.walkToM + ' m (about ' + o.walkMin + ' min) to ' + o.board.name;
    if (o.status === 'live') {
      badge = '<span class="badge ' + o.confidence + '">live</span>';
      l1 = walk + ', bus arrives in ' + o.busEtaMin + ' min';
      total = 'About ' + o.totalMin + ' min in total';
    } else if (o.status === 'missed') {
      badge = '<span class="badge medium">bus nearby</span>';
      l1 = walk + '. A live bus reaches this stop in about ' + o.busEtaMin + ' min, before you can walk there.';
      total = 'You can still catch it further along: choose a later boarding stop below.';
    } else if (o.status === 'passed') {
      badge = '<span class="badge">bus passed</span>';
      l1 = walk + '. The bus has already passed this stop.';
      total = 'Wait for the next bus, or choose a later boarding stop below.';
    } else {
      badge = '<span class="badge">no live bus</span>';
      l1 = walk + '. No passenger is sharing on this route right now.';
      total = 'Be the first to share your location on this bus and earn points';
    }
    const l2 = 'Ride about ' + o.rideMin + ' min to ' + o.alight.name + ', then walk ' + o.walkFromM + ' m';

    return '<button class="opt' + (o.routeId === selectedRouteId ? ' sel' : '') + '" type="button" data-i="' + i + '">' +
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
  selectedRouteId = o.routeId;

  const idx = ROUTES.findIndex(r => r.id === o.routeId);
  routeSelect.value = idx;
  loadRoute(idx);
  stopSelect.value = o.board.index;
  showEstimate();
  autoShare();
  findBuses(true);   

  planLayer.clearLayers();
  const dash = { color: '#2563eb', weight: 4, dashArray: '6 8' };
  L.polyline([[origin.lat, origin.lng], [o.board.lat, o.board.lng]], dash).addTo(planLayer);
  L.polyline([[o.alight.lat, o.alight.lng], [dest.lat, dest.lng]], dash).addTo(planLayer);
  map.fitBounds(L.latLngBounds([
    [origin.lat, origin.lng], [dest.lat, dest.lng],
    [o.board.lat, o.board.lng], [o.alight.lat, o.alight.lng]
  ]), { paddingTopLeft: [40, 120], paddingBottomRight: [40, Math.round(window.innerHeight * 0.45)] });

  renderOptions(lastOptions);
  if (window.onSelected) window.onSelected();
});

// Keep the results fresh while the user is waiting (not once a bus is chosen)
setInterval(() => { if (planned && origin && dest) findBuses(true); }, 5000);

// ---------- 8. Start: only fill the hidden route list. No route is loaded. ----------
ROUTES.forEach((r, i) => {
  const option = document.createElement('option');
  option.value = i;
  option.textContent = r.desc;
  routeSelect.appendChild(option);
});