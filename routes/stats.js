const express = require('express');
const User = require('../models/User.js');
const Report = require('../models/Report.js');
const requireAuth = require('../middleware/auth');
const requireOperator = require('../middleware/operator');
const tracker = require('../services/tracker');
const ROUTES = require('../public/data.js');

const router = express.Router();
const WINDOW_MS = 5 * 60 * 1000;   // statistics for the last 5 minutes

router.get('/', requireAuth, requireOperator, async (req, res) => {
  try {
    const since = new Date(Date.now() - WINDOW_MS);

    // Count accepted and rejected reports per route
    const grouped = await Report.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { routeId: '$routeId', accepted: '$accepted' }, n: { $sum: 1 } } }
    ]);
    const perRoute = {};
    let accepted = 0, rejected = 0;
    grouped.forEach(g => {
      const id = g._id.routeId;
      perRoute[id] = perRoute[id] || { accepted: 0, rejected: 0 };
      if (g._id.accepted) { perRoute[id].accepted += g.n; accepted += g.n; }
      else { perRoute[id].rejected += g.n; rejected += g.n; }
    });

    // Live state of every route comes from the tracker
    let sharingTotal = 0, activeRoutes = 0;
    const routes = ROUTES.map(r => {
      const est = tracker.getEstimate(r.id);
      const c = perRoute[r.id] || { accepted: 0, rejected: 0 };
      const sharing = est.active ? est.reportCount + est.ignored : 0;
      if (est.active) activeRoutes++;
      sharingTotal += sharing;
      return {
        id: r.id, name: r.name, desc: r.desc,
        active: !!est.active,
        sharing: sharing,
        confidence: est.active ? est.confidence : null,
        lat: est.active ? est.lat : null,
        lng: est.active ? est.lng : null,
        accepted: c.accepted, rejected: c.rejected
      };
    });

    const topUsers = await User.find({ role: 'passenger', points: { $gt: 0 } })
      .sort({ points: -1 }).limit(5).select('name points');
    const recentRejected = await Report.find({ accepted: false, createdAt: { $gte: since } })
      .sort({ createdAt: -1 }).limit(5).select('routeId reason createdAt');
    const totalUsers = await User.countDocuments();

    res.json({
      activeRoutes, sharing: sharingTotal, accepted, rejected, totalUsers,
      routes, topUsers, recentRejected
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;