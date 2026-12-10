const ROUTES = require('./public/data.js');
const { buildRoute } = require('./utils/geo');

const PER_ROUTE = Number(process.argv[2]) || 2;
const BASE = process.env.BASE || 'http://localhost:3000';
const SPEED = 8, INTERVAL = 3000;
const headers = { 'Content-Type': 'application/json' };

async function getToken(n) {
  const email = 'sim' + n + '@test.com', password = 'sim12345';
  let res = await fetch(BASE + '/api/auth/login', { method: 'POST', headers, body: JSON.stringify({ email, password }) });
  if (!res.ok) {
    res = await fetch(BASE + '/api/auth/register', { method: 'POST', headers, body: JSON.stringify({ name: 'Sim ' + n, email, password }) });
  }
  return (await res.json()).token;
}

(async () => {
  const buses = [];
  let n = 0;
  console.log('Creating simulated passengers (first run takes a while)...');
  for (const r of ROUTES) {
    const geo = buildRoute(r);
    const users = [];
    for (let k = 0; k < PER_ROUTE; k++) {
      n++;
      users.push({ n, token: await getToken(n), offset: (Math.random() - 0.5) * 60 });
    }
    buses.push({ id: r.id, geo, dist: Math.random() * geo.length * 0.8, users });
  }
  console.log('Simulating', buses.length, 'buses with', n, 'passengers. Press Ctrl+C to stop.');

  setInterval(async () => {
    let ok = 0, bad = 0;
    await Promise.all(buses.flatMap(b => {
      b.dist += SPEED * (INTERVAL / 1000);
      if (b.dist > b.geo.length) b.dist = 0;
      return b.users.map(async u => {
        let p = b.geo.pointAt(b.dist + u.offset);
        p = [p[0] + (Math.random() - 0.5) * 0.00008, p[1] + (Math.random() - 0.5) * 0.00008];
        try {
          const res = await fetch(BASE + '/api/reports', {
            method: 'POST', headers: { ...headers, Authorization: 'Bearer ' + u.token },
            body: JSON.stringify({ routeId: b.id, lat: p[0], lng: p[1] })
          });
          (await res.json()).accepted ? ok++ : bad++;
        } catch (e) { bad++; }
      });
    }));
    console.log('accepted', ok, '| rejected', bad);
  }, INTERVAL);
})();