const ROUTES = require('../public/data.js');
const { buildRoute } = require('../utils/geo');

const FRESH_MS = 30000;      // ignore reports older than this
const MAX_OFF_ROUTE = 150;   // meters: reject reports farther from the route
const AGREE_RADIUS = 300;    // meters: reports must be this close to the median
const MIN_GAP_MS = 2000;     // one report per user every 2 seconds
const DEFAULT_SPEED = 6;     // m/s (about 22 km/h) when speed is unknown
const MIN_SPEED = 2;
const MAX_SPEED = 20;

const routes = {};         // routeId -> built route geometry
const state = {};          // routeId -> { userId -> { dist, ts, speed } }
const lastReportAt = {};   // userId -> time of last report (rate limit)

ROUTES.forEach(r => {
  routes[r.id] = buildRoute(r);
  state[r.id] = {};
});

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Validate one report and store it if it is good
function processReport(routeId, userId, lat, lng, now = Date.now()) {
  const route = routes[routeId];
  if (!route) return { accepted: false, reason: 'Unknown route' };
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { accepted: false, reason: 'Invalid location' };
  }
  if (lastReportAt[userId] && now - lastReportAt[userId] < MIN_GAP_MS) {
    return { accepted: false, rateLimited: true, reason: 'Sending reports too fast' };
  }
  lastReportAt[userId] = now;

  const snap = route.snap(lat, lng);
  if (snap.offRoute > MAX_OFF_ROUTE) {
    return {
      accepted: false,
      offRoute: snap.offRoute,
      reason: 'You are ' + Math.round(snap.offRoute) + ' m away from the route'
    };
  }

  // Estimate this user's speed, and how far they moved since the last report
  const prev = state[routeId][userId];
  let speed = prev ? prev.speed : null;
  let movedM = 0;
  if (prev) {
    const dt = (now - prev.ts) / 1000;
    if (dt > 0 && dt <= 30) {
      const v = (snap.dist - prev.dist) / dt;
      if (v >= MIN_SPEED && v <= MAX_SPEED) speed = speed ? 0.6 * speed + 0.4 * v : v;
      if (v >= 0.5 && v <= MAX_SPEED) movedM = snap.dist - prev.dist;   // only real forward movement counts
    }
  }

  state[routeId][userId] = { dist: snap.dist, ts: now, speed: speed };
  return { accepted: true, dist: snap.dist, offRoute: snap.offRoute, movedM: movedM };
}

// Combine all fresh reports of a route into one estimate
function getEstimate(routeId, now = Date.now()) {
  const route = routes[routeId];
  if (!route) return null;

  const users = state[routeId];
  for (const id of Object.keys(users)) {
    if (now - users[id].ts > FRESH_MS) delete users[id];
  }
  const fresh = Object.values(users).map(r => ({ ...r, age: (now - r.ts) / 1000 }));
  if (fresh.length === 0) return { routeId: routeId, active: false };

  // Speed: median of known speeds, else default
  const speeds = fresh.map(r => r.speed).filter(v => v);
  const speed = speeds.length ? median(speeds) : DEFAULT_SPEED;

  // Move each report forward by speed x age (the bus kept moving)
  const adjusted = fresh.map(r => ({ ...r, pos: Math.min(route.length, r.dist + speed * r.age) }));

  // Keep only reports that agree with the median
  const med = median(adjusted.map(r => r.pos));
  let agree = adjusted.filter(r => Math.abs(r.pos - med) <= AGREE_RADIUS);
  if (agree.length === 0) {
    agree = [adjusted.reduce((a, b) => (a.age < b.age ? a : b))]; // fall back to the freshest
  }

  // Weighted average: newer reports count more
  let wSum = 0, pSum = 0;
  for (const r of agree) {
    const w = 1 / (1 + r.age / 10);
    wSum += w;
    pSum += w * r.pos;
  }
  const dist = pSum / wSum;
  const positions = agree.map(r => r.pos);
  const spread = Math.max(...positions) - Math.min(...positions);

  let confidence = 'low';
  if (agree.length >= 3 && spread <= 200) confidence = 'high';
  else if (agree.length >= 2) confidence = 'medium';
  if (agree.length < fresh.length && confidence === 'high') confidence = 'medium';

  // ETA in minutes for every stop (null = bus already passed it)
  const etas = route.stopDist.map(sd => {
    const remaining = sd - dist;
    if (remaining < -50) return null;
    return Math.max(0, Math.round(remaining / speed / 60));
  });

  const pos = route.pointAt(dist);
  return {
    routeId: routeId,
    active: true,
    lat: pos[0],
    lng: pos[1],
    dist: dist,
    speed: speed,
    reportCount: agree.length,
    ignored: fresh.length - agree.length,
    confidence: confidence,
    etas: etas,
    updatedAt: now
  };
}

module.exports = {
  processReport,
  getEstimate,
  routeIds: Object.keys(routes),
  routes
};