const ROUTES = require('../public/data.js');
const { haversine } = require('../utils/geo');
const tracker = require('./tracker');

const MAX_WALK = 1500;      // meters: farthest you will walk to or from a stop
const WALK_SPEED = 1.3;     // m/s
const DEFAULT_SPEED = 6;    // m/s, used when a route has no live bus
const MISS_TOLERANCE = 30;  // seconds

function plan(oLat, oLng, dLat, dLng) {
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
      if (walkO[i] > MAX_WALK) continue;
      for (let j = i + 1; j < r.stops.length; j++) {
        if (walkD[j] > MAX_WALK) continue;

        const walkSec = walkO[i] / WALK_SPEED;
        const rideSec = (geo.stopDist[j] - geo.stopDist[i]) / speed;
        const lastSec = walkD[j] / WALK_SPEED;

        let busSec = null, boardSec = walkSec;
        if (live) {
          busSec = (geo.stopDist[i] - est.dist) / speed;
          if (busSec < -5) continue;                        // bus already passed the stop
          if (busSec < walkSec - MISS_TOLERANCE) continue;  // you cannot walk there in time
          boardSec = Math.max(busSec, walkSec);
        }

        const total = boardSec + rideSec + lastSec;
        if (!best || total < best.total) {
          best = { i, j, total, busSec, rideSec, walkSec, lastSec };
        }
      }
    }

    if (best) {
      const bs = r.stops[best.i], as = r.stops[best.j];
      options.push({
        routeId: r.id,
        name: r.name,
        desc: r.desc,
        live: live,
        confidence: live ? est.confidence : null,
        board: { name: bs.name, lat: bs.lat, lng: bs.lng, index: best.i },
        alight: { name: as.name, lat: as.lat, lng: as.lng, index: best.j },
        walkToM: Math.round(walkO[best.i]),
        walkFromM: Math.round(walkD[best.j]),
        busEtaMin: live ? Math.max(0, Math.round(best.busSec / 60)) : null,
        rideMin: Math.max(1, Math.round(best.rideSec / 60)),
        totalMin: live ? Math.max(1, Math.round(best.total / 60)) : null,
        sortKey: best.total
      });
    }
  });

  // Live buses first (fastest total), then routes without a live bus
  options.sort((a, b) => (b.live - a.live) || (a.sortKey - b.sortKey));
  return options;
}

module.exports = { plan };