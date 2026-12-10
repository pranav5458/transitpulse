const authToken = localStorage.getItem('token');
if (!authToken) location.href = '/login.html';

document.getElementById('logoutBtn').addEventListener('click', () => {
  localStorage.clear();
  location.href = '/login.html';
});

// Names are typed by users, so escape them before putting them into HTML
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// ---------- Map with all routes ----------
const map = L.map('map').setView([26.28, 73.02], 12);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

const colors = ['#0F766E', '#2563EB', '#B45309', '#7C3AED', '#BE185D'];
const colorOf = {};
const buses = {};
const allBounds = L.latLngBounds([]);

ROUTES.forEach((r, i) => {
  colorOf[r.id] = colors[i % colors.length];
  const path = r.path || r.stops.map(s => [s.lat, s.lng]);
  const line = L.polyline(path, { color: colorOf[r.id], weight: 5, opacity: 0.8 })
    .addTo(map).bindTooltip(r.name);
  allBounds.extend(line.getBounds());
});
map.fitBounds(allBounds, { padding: [20, 20] });

// ---------- Load and draw the statistics ----------
async function load() {
  const status = document.getElementById('status');
  try {
    const res = await fetch('/api/stats', { headers: { Authorization: 'Bearer ' + authToken } });
    if (res.status === 401) { localStorage.clear(); location.href = '/login.html'; return; }
    if (res.status === 403) { location.href = '/'; return; }
    render(await res.json());
    status.textContent = 'Updated ' + new Date().toLocaleTimeString();
  } catch (err) {
    status.textContent = 'Cannot reach server';
  }
}

function render(d) {
  document.getElementById('cActive').textContent = d.activeRoutes;
  document.getElementById('cSharing').textContent = d.sharing;
  document.getElementById('cAccepted').textContent = d.accepted;
  document.getElementById('cRejected').textContent = d.rejected;
  document.getElementById('cUsers').textContent = d.totalUsers;

  // Routes table
  document.getElementById('routesBody').innerHTML = d.routes.map(r => {
    const conf = r.confidence
      ? '<span class="badge ' + r.confidence + '">' + r.confidence + '</span>'
      : '<span class="badge">no data</span>';
    return '<tr><td>' + esc(r.name) + '</td><td>' + r.sharing + '</td><td>' +
           r.accepted + '</td><td>' + r.rejected + '</td><td>' + conf + '</td></tr>';
  }).join('');

  // Bus markers
  d.routes.forEach(r => {
    if (r.active) {
      if (!buses[r.id]) {
        buses[r.id] = L.circleMarker([r.lat, r.lng], {
          radius: 11, color: '#fff', fillColor: colorOf[r.id], fillOpacity: 1, weight: 3
        }).addTo(map).bindTooltip(r.name + ' bus');
      }
      buses[r.id].setLatLng([r.lat, r.lng]);
    } else if (buses[r.id]) {
      map.removeLayer(buses[r.id]);
      delete buses[r.id];
    }
  });

  // Top contributors
  document.getElementById('topList').innerHTML = d.topUsers.length
    ? d.topUsers.map(u => '<li><span>' + esc(u.name) + '</span><b>' + u.points + ' pts</b></li>').join('')
    : '<li>No points awarded yet</li>';

  // Recently rejected reports
  document.getElementById('rejectedList').innerHTML = d.recentRejected.length
    ? d.recentRejected.map(r => '<li><span>' + esc(r.routeId) + ': ' + esc(r.reason || 'rejected') +
        '</span><span>' + new Date(r.createdAt).toLocaleTimeString() + '</span></li>').join('')
    : '<li>None in the last 5 minutes</li>';
}

load();
setInterval(load, 4000);