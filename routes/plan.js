const express = require('express');
const requireAuth = require('../middleware/auth');
const { plan, nearestStops } = require('../services/planner');
const ROUTES = require('../public/data.js');
const tracker = require('../services/tracker');
const Report = require('../models/Report');

const router = express.Router();

// GET /api/plan?oLat=&oLng=&dLat=&dLng=
router.get('/', requireAuth, (req, res) => {
  const keys = ['oLat', 'oLng', 'dLat', 'dLng'];
  const v = keys.map(k => (req.query[k] === undefined ? NaN : Number(req.query[k])));
  if (v.some(x => !Number.isFinite(x))) {
    return res.status(400).json({ error: 'Start and destination are required' });
  }
    let options = plan(v[0], v[1], v[2], v[3], 1500);
  let widened = false;
  if (options.length === 0) {
    options = plan(v[0], v[1], v[2], v[3], 3000);
    widened = options.length > 0;
  }
  const out = { options: options, widened: widened };
  if (options.length === 0) {
    out.nearest = { from: nearestStops(v[0], v[1], 3), to: nearestStops(v[2], v[3], 3) };
  }
  res.json(out);
});

// GET /api/plan/popular : routes with the most passenger reports this week
router.get('/popular', requireAuth, async (req, res) => {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const rows = await Report.aggregate([
      { $match: { accepted: true, createdAt: { $gte: since } } },
      { $group: { _id: '$routeId', n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 6 }
    ]);
    const make = (r, n) => {
      const first = r.stops[0], last = r.stops[r.stops.length - 1];
      return {
        routeId: r.id, name: r.desc, count: n,
        from: { name: first.name, lat: first.lat, lng: first.lng },
        to: { name: last.name, lat: last.lat, lng: last.lng }
      };
    };
    const list = [];
    rows.forEach(row => {
      const r = ROUTES.find(x => x.id === row._id);
      if (r) list.push(make(r, row.n));
    });
    ROUTES.forEach(r => {
      if (list.length < 6 && !r.id.endsWith('b') && !list.some(x => x.routeId === r.id)) list.push(make(r, 0));
    });
    res.json({ routes: list });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;