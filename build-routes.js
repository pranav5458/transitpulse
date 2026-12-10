require('dns').setServers(['8.8.8.8', '1.1.1.1']);
const fs = require('fs');
const { haversine } = require('./utils/geo');

const UA = { 'User-Agent': 'TransitPulse-college-project/1.0' };
const VIEWBOX = '72.85,26.45,73.20,26.10';
const VIRTUAL_EVERY = 700;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cache = {};
const PLACES = fs.existsSync('public/places.js') ? require('./public/places.js') : [];

// routes.txt line:  Title | stop; stop; stop | expected km (optional)
const DEFS = fs.readFileSync('routes.txt', 'utf8').split(/\r?\n/)
  .filter(l => l.trim() && !l.trim().startsWith('#') && l.includes('|'))
  .map((l, n) => {
    const parts = l.split('|');
    return {
      num: n + 1,
      title: parts[0].trim(),
      stops: parts[1].split(';').map(s => s.trim()).filter(Boolean),
      km: parts[2] ? Number(parts[2]) : null
    };
  });

console.log('Read ' + DEFS.length + ' routes from routes.txt');
if (DEFS.length === 0) {
  console.log('routes.txt is empty or has no lines with the | sign. Nothing was changed.');
  process.exit(1);
}

async function search(q) {
  const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&bounded=1&viewbox=' +
    VIEWBOX + '&q=' + encodeURIComponent(q);
  const res = await fetch(url, { headers: UA });
  const data = await res.json();
  await sleep(1200);
  return data.length ? data[0] : null;
}

async function geocode(spec) {
  if (cache[spec] !== undefined) return cache[spec];

  // Exact coordinates: "Name @lat,lng"  (best option)
  const m = spec.match(/^(.*?)\s*@\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*$/);
  if (m) {
    cache[spec] = { name: m[1].split('/')[0].trim(), lat: +m[2], lng: +m[3], found: 'your coordinates', weak: false };
    return cache[spec];
  }
  // Look in our saved places first (exact name, then a close name)
  const alts = spec.split('/').map(s => s.trim()).filter(Boolean);
  for (const nm of alts) {
    const low = nm.toLowerCase();
    let p = PLACES.find(x => x.n.toLowerCase() === low);
    const exact = !!p;
    if (!p) {
      const safe = low.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp('\\b' + safe + '\\b');
      const close = PLACES.filter(x => re.test(x.n.toLowerCase()));
      close.sort((a, b) => a.n.length - b.n.length);
      p = close[0];
    }
    if (p) {
      cache[spec] = { name: nm, lat: p.lat, lng: p.lng, found: 'places.js: ' + p.n, weak: !exact };
      return cache[spec];
    }
  }

  // Fallback: search by name (unreliable, so always check the result)
  const names = spec.split('/').map(s => s.trim()).filter(Boolean);
  let hit = null;
  let used = names[0];
  for (const nm of names) {
    hit = await search(nm + ', Jodhpur');
    if (hit) { used = nm; break; }
  }
  if (!hit) { cache[spec] = null; return null; }

  const first = hit.display_name.split(',')[0].toLowerCase();
  const words = used.toLowerCase().split(/\s+/).filter(w => w.length >= 4);
  const matched = words.filter(w => first.includes(w)).length;
  const weak = words.length > 0 && matched < words.length / 2;
  cache[spec] = { name: names[0], lat: +hit.lat, lng: +hit.lon, found: hit.display_name, weak: weak };
  return cache[spec];
}

async function roadPath(points) {
  const coords = points.map(p => p.lng + ',' + p.lat).join(';');
  const res = await fetch('https://router.project-osrm.org/route/v1/driving/' + coords +
    '?overview=full&geometries=geojson', { headers: UA });
  const data = await res.json();
  if (data.code !== 'Ok') throw new Error('routing failed: ' + data.code);
  const pts = data.routes[0].geometry.coordinates.map(c => [c[1], c[0]]);
  const thin = [pts[0]];
  for (const p of pts) {
    if (haversine(thin[thin.length - 1], p) >= 40) thin.push(p);
  }
  if (thin[thin.length - 1] !== pts[pts.length - 1]) thin.push(pts[pts.length - 1]);
  return thin;
}

function pathKm(path) {
  let d = 0;
  for (let i = 1; i < path.length; i++) d += haversine(path[i - 1], path[i]);
  return d / 1000;
}

function build(real, path) {
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + haversine(path[i - 1], path[i]));

  const items = real.map(s => {
    let best = 0, bd = Infinity;
    path.forEach((p, i) => {
      const d = haversine([s.lat, s.lng], p);
      if (d < bd) { bd = d; best = i; }
    });
    return { idx: best, stop: { name: s.name, lat: +s.lat.toFixed(5), lng: +s.lng.toFixed(5) } };
  });

  const realDist = items.map(it => cum[it.idx]);
  let last = 0, k = 0;
  for (let i = 1; i < path.length - 1; i++) {
    const nearReal = realDist.some(d => Math.abs(d - cum[i]) < 300);
    if (nearReal) {
      last = cum[i];
    } else if (cum[i] - last >= VIRTUAL_EVERY) {
      k++;
      items.push({
        idx: i,
        stop: { name: 'Road point ' + k, lat: +path[i][0].toFixed(5), lng: +path[i][1].toFixed(5), virtual: true }
      });
      last = cum[i];
    }
  }
  items.sort((a, b) => a.idx - b.idx);
  return {
    stops: items.map(it => it.stop),
    path: path.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)])
  };
}

async function main() {
  if (fs.existsSync('public/data.js')) fs.copyFileSync('public/data.js', 'public/data.backup.js');
  const routes = [];
  const problems = [];

  for (const def of DEFS) {
    console.log('\n' + def.num + '. ' + def.title);
    const real = [];
    for (const name of def.stops) {
      const g = await geocode(name);
      if (g) {
        real.push(g);
        console.log('  ' + (g.weak ? 'CHECK ' : 'ok    ') + g.name + ' -> ' + g.found.split(',').slice(0, 3).join(','));
        if (g.weak) problems.push('Check this match: ' + g.name + ' -> ' + g.found.split(',')[0]);
      } else {
        console.log('  MISS  ' + name);
        problems.push(def.title + ': could not find ' + name);
      }
    }
    if (real.length < 2) {
      console.log('  skipped (needs at least 2 found stops)');
      continue;
    }
    try {
      const path = await roadPath(real);
      const km = pathKm(path);
      let note = '';
      if (def.km && Math.abs(km - def.km) / def.km > 0.4) {
        note = '   <-- CHECK: the guide says about ' + def.km + ' km';
        problems.push(def.title + ': built ' + km.toFixed(1) + ' km but the guide says ' + def.km + ' km');
      }
      const fwd = build(real, path);
      const firstName = real[0].name;
      const lastName = real[real.length - 1].name;
      routes.push({ id: 'r' + def.num, name: def.title, desc: def.title, stops: fwd.stops, path: fwd.path });
      routes.push({
        id: 'r' + def.num + 'b',
        name: lastName + ' to ' + firstName,
        desc: lastName + ' to ' + firstName,
        stops: [...fwd.stops].reverse(),
        path: [...fwd.path].reverse()
      });
      console.log('  built: ' + fwd.stops.length + ' stops, ' + km.toFixed(1) + ' km' + note);
    } catch (err) {
      console.log('  routing failed: ' + err.message);
      problems.push(def.title + ': ' + err.message);
    }
  }
  if (routes.length === 0) {
    console.log('\nNo routes could be built, so public/data.js was NOT changed.');
    if (problems.length) console.log('Problems:\n - ' + problems.join('\n - '));
    return;
  }

  const out = 'const ROUTES = [\n' + routes.map(r => JSON.stringify(r)).join(',\n') +
    '\n];\nif (typeof module !== \'undefined\') module.exports = ROUTES;\n';
  fs.writeFileSync('public/data.js', out);
  console.log('\nWrote public/data.js with ' + routes.length + ' routes.');
  if (problems.length) console.log('Problems to fix in routes.txt:\n - ' + problems.join('\n - '));
}

main();