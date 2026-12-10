function haversine(a, b) {
  const R = 6371000;
  const toRad = x => x * Math.PI / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function buildRoute(route) {
  const path = route.path || route.stops.map(s => [s.lat, s.lng]);
  const cum = [0];
  for (let i = 1; i < path.length; i++) {
    cum.push(cum[i - 1] + haversine(path[i - 1], path[i]));
  }
  const length = cum[cum.length - 1];

  // [lat, lng] at a given distance (meters) from the route start
  function pointAt(d) {
    d = Math.max(0, Math.min(d, length));
    for (let i = 1; i < cum.length; i++) {
      if (d <= cum[i]) {
        const seg = cum[i] - cum[i - 1];
        const t = seg === 0 ? 0 : (d - cum[i - 1]) / seg;
        const a = path[i - 1], b = path[i];
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
    }
    return path[path.length - 1];
  }

  // Nearest point on the route: { dist: meters along route, offRoute: meters away }
  function snap(lat, lng) {
    let best = { dist: 0, offRoute: Infinity };
    const kx = Math.cos(lat * Math.PI / 180);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const ax = a[1] * kx, ay = a[0], bx = b[1] * kx, by = b[0];
      const px = lng * kx, py = lat;
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const off = haversine([lat, lng], point);
      if (off < best.offRoute) {
        best = { dist: cum[i - 1] + t * (cum[i] - cum[i - 1]), offRoute: off };
      }
    }
    return best;
  }

  const stopDist = route.stops.map(s => snap(s.lat, s.lng).dist);
  return { id: route.id, path, length, pointAt, snap, stopDist };
}

module.exports = { haversine, buildRoute };