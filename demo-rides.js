require('dns').setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('./models/User');
const ROUTES = require('./public/data.js');
const { buildRoute } = require('./utils/geo');

const BASE = process.env.BASE || 'http://localhost:3000';
const email = (process.argv[2] || '').toLowerCase();
const routeId = process.argv[3] || ROUTES[0].id;
const SPEED = 15, INTERVAL = 3000;   // 15 m/s = 54 km/h

(async () => {
  if (!email) { console.log('Usage: node demo-ride.js your@email.com r1'); process.exit(1); }
  const route = ROUTES.find(r => r.id === routeId);
  if (!route) { console.log('Unknown route id. Try one of:', ROUTES.map(r => r.id).join(', ')); process.exit(1); }

  await mongoose.connect(process.env.MONGO_URI);
  const user = await User.findOne({ email });
  await mongoose.disconnect();
  if (!user) { console.log('No user with that email'); process.exit(1); }
  const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '2h' });

  const geo = buildRoute(route);
  console.log('Riding "' + route.desc + '" as ' + user.name + ' (Ctrl+C to stop)');
  let dist = 0;
  setInterval(async () => {
    dist += SPEED * (INTERVAL / 1000);
    if (dist > geo.length) { console.log('Reached the end of the route.'); process.exit(0); }
    const p = geo.pointAt(dist);
    try {
      const res = await fetch(BASE + '/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ routeId: routeId, lat: p[0], lng: p[1] })
      });
      const d = await res.json();
      console.log(d.accepted ? 'ok  points: ' + d.points + '  km: ' + (d.totalKm || 0).toFixed(2) : 'rejected: ' + d.reason);
    } catch (e) { console.log('server not reachable'); }
  }, INTERVAL);
})();