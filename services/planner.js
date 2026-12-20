const ROUTES = require('../public/data.js');
const { haversine } = require('../utils/geo');
const tracker = require('./tracker');

const WALK_SPEED = 1.3;     // m/s
const DEFAULT_SPEED = 6;    // m/s, when a route has no live bus
const MISS_TOLERANCE = 30;  // seconds
const RANK = { live: 0, missed: 1, none: 2, passed: 3 };

function plan(oLat, oLng, dLat, dLng, maxWalk) {
  const options = [];

  ROUTES.forEach(r => {
    const geo = tracker.routes[r.id];
    const est = tracker.getEstimate(r.id);
    const live = !!(est && est.active);
    const speed = live ? est.speed : DEFAULT_SPEED;

    const walkO = r.stops.map(s => haversine([oLat, oLng], [s.lat, s.lng]));
    const walkD = r.stops.map(s => haversine([dLat, dLng], [s.lat, s.lng]));

    let best = null;
    for (let i = 0; i < r.stops.length; i++) {
      if (walkO[i] > maxWalk) continue;
      for (let j = i + 1; j < r.stops.length; j++) {
        if (walkD[j] > maxWalk) continue;

        const walkSec = walkO[i] / WALK_SPEED;
        const rideSec = (geo.stopDist[j] - geo.stopDist[i]) / speed;
        const lastSec = walkD[j] / WALK_SPEED;

        let status = 'none', busSec = null, boardSec = walkSec;
        if (live) {
          busSec = (geo.stopDist[i] - est.dist) / speed;
          if (busSec < -5) status = 'passed';                              // bus already went by
          else if (busSec < walkSec - MISS_TOLERANCE) status = 'missed';   // live, but you cannot walk there in time
          else { status = 'live'; boardSec = Math.max(busSec, walkSec); }
        }

        const total = boardSec + rideSec + lastSec;
        const score = RANK[status] * 1e7 + total;
        if (!best || score < best.score) {
          best = { i, j, status, busSec, walkSec, rideSec, total, score };
        }
      }
    }

    if (best) {
      const bs = r.stops[best.i], as = r.stops[best.j];
      const isLive = best.status === 'live';
      const hasBus = isLive || best.status === 'missed';
      options.push({
        routeId: r.id,
        name: r.name,
        desc: r.desc,
        live: isLive,
        status: best.status,
        confidence: hasBus ? est.confidence : null,
        board: { name: bs.name, lat: bs.lat, lng: bs.lng, index: best.i },
        alight: { name: as.name, lat: as.lat, lng: as.lng, index: best.j },
        walkToM: Math.round(walkO[best.i]),
        walkFromM: Math.round(walkD[best.j]),
        walkMin: Math.max(1, Math.round(best.walkSec / 60)),
        busEtaMin: hasBus ? Math.max(0, Math.round(best.busSec / 60)) : null,
        rideMin: Math.max(1, Math.round(best.rideSec / 60)),
        totalMin: isLive ? Math.max(1, Math.round(best.total / 60)) : null,
        sortKey: best.score
      });
    }
  });

  options.sort((a, b) => a.sortKey - b.sortKey);
  return options;
}

// Closest real bus stops to a point (used when no bus is found)
function nearestStops(lat, lng, n) {
  const seen = {};
  ROUTES.forEach(r => r.stops.forEach(s => {
    if (s.virtual) return;
    const d = haversine([lat, lng], [s.lat, s.lng]);
    const k = s.name.toLowerCase();
    if (!seen[k] || d < seen[k].meters) seen[k] = { name: s.name, meters: Math.round(d) };
  }));
  return Object.values(seen).sort((a, b) => a.meters - b.meters).slice(0, n);
}

module.exports = { plan, nearestStops };