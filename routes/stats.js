const express = require('express');
const User = require('../models/User');
const Report = require('../models/Report');
const Notice = require('../models/Notice');
const requireAuth = require('../middleware/auth');
const requireOperator = require('../middleware/operator');
const tracker = require('../services/tracker');
const ROUTES = require('../public/data.js');
const { istDay } = require('../utils/dates');

const router = express.Router();
const WINDOW_MS = 5 * 60 * 1000;
const CO2_G_PER_KM = Number(process.env.CO2_G_PER_KM) || 40;
const SIM = /^sim\d+@test\.com$/;      // simulator accounts are left out of the real-rider totals

function reasonGroup(r) {
  r = String(r || '');
  if (r.startsWith('You are')) return 'Off the route';
  if (r.startsWith('Unknown route')) return 'Unknown route';
  if (r.startsWith('Invalid')) return 'Invalid location';
  return 'Other';
}

router.get('/', requireAuth, requireOperator, async (req, res) => {
  try {
    const now = Date.now();
    const since5 = new Date(now - WINDOW_MS);
    const since15 = new Date(now - 15 * 60 * 1000);
    const since30 = new Date(now - 30 * 60 * 1000);
    const since60 = new Date(now - 60 * 60 * 1000);
    const startToday = new Date(istDay(0) + 'T00:00:00+05:30');

    const [grouped, timelineRaw, reasonRaw, suspiciousRaw, topUsers, totals, notices, totalUsers, newToday] = await Promise.all([
      Report.aggregate([
        { $match: { createdAt: { $gte: since5 } } },
        { $group: { _id: { routeId: '$routeId', accepted: '$accepted' }, n: { $sum: 1 } } }
      ]),
      Report.aggregate([
        { $match: { createdAt: { $gte: since30 } } },
        { $group: { _id: { m: { $floor: { $divide: [{ $toLong: '$createdAt' }, 60000] } }, accepted: '$accepted' }, n: { $sum: 1 } } }
      ]),
      Report.aggregate([
        { $match: { accepted: false, createdAt: { $gte: since60 } } },
        { $group: { _id: '$reason', n: { $sum: 1 } } }
      ]),
      Report.aggregate([
        { $match: { accepted: false, createdAt: { $gte: since15 } } },
        { $group: { _id: '$userId', n: { $sum: 1 } } },
        { $sort: { n: -1 } },
        { $limit: 5 }
      ]),
      User.find({ role: 'passenger', totalKm: { $gt: 0 } }).sort({ totalKm: -1 }).limit(5).select('name totalKm points'),
      User.aggregate([
        { $match: { email: { $not: SIM } } },
        { $group: { _id: null, km: { $sum: '$totalKm' }, riders: { $sum: { $cond: [{ $gt: ['$totalKm', 0] }, 1, 0] } } } }
      ]),
      Notice.find({ expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(10),
      User.countDocuments(),
      User.countDocuments({ createdAt: { $gte: startToday } })
    ]);

    // reports per route (last 5 minutes)
    const perRoute = {};
    let accepted = 0, rejected = 0;
    grouped.forEach(g => {
      const id = g._id.routeId;
      perRoute[id] = perRoute[id] || { accepted: 0, rejected: 0 };
      if (g._id.accepted) { perRoute[id].accepted += g.n; accepted += g.n; }
      else { perRoute[id].rejected += g.n; rejected += g.n; }
    });

    // live state of every route
    let sharingTotal = 0, activeRoutes = 0;
    const routes = ROUTES.map(r => {
      const est = tracker.getEstimate(r.id);
      const c = perRoute[r.id] || { accepted: 0, rejected: 0 };
      const live = !!(est && est.active);
      const sharing = live ? est.reportCount + est.ignored : 0;
      if (live) activeRoutes++;
      sharingTotal += sharing;
      const total = c.accepted + c.rejected;
      return {
        id: r.id, name: r.name, desc: r.desc, live: live, sharing: sharing,
        confidence: live ? est.confidence : null,
        speedKmh: live ? Math.round(est.speed * 3.6) : null,
        lat: live ? est.lat : null, lng: live ? est.lng : null,
        accepted: c.accepted, rejected: c.rejected,
        rejectRate: total ? Math.round(c.rejected / total * 100) : 0
      };
    });

    // reports per minute, last 30 minutes
    const tl = {};
    timelineRaw.forEach(t => {
      tl[t._id.m] = tl[t._id.m] || { ok: 0, bad: 0 };
      if (t._id.accepted) tl[t._id.m].ok += t.n; else tl[t._id.m].bad += t.n;
    });
    const nowMin = Math.floor(now / 60000);
    const timeline = [];
    for (let i = 29; i >= 0; i--) {
      const m = nowMin - i;
      timeline.push({ t: m * 60000, ok: (tl[m] || {}).ok || 0, bad: (tl[m] || {}).bad || 0 });
    }

    // rejection reasons, last hour
    const rg = {};
    reasonRaw.forEach(r => { const k = reasonGroup(r._id); rg[k] = (rg[k] || 0) + r.n; });
    const reasons = Object.keys(rg).map(k => ({ name: k, n: rg[k] })).sort((a, b) => b.n - a.n);

    // users sending many invalid reports
    const ids = suspiciousRaw.map(s => s._id).filter(Boolean);
    const named = await User.find({ _id: { $in: ids } }).select('name');
    const nameOf = {};
    named.forEach(u => { nameOf[String(u._id)] = u.name; });
    const suspicious = suspiciousRaw.filter(s => s._id)
      .map(s => ({ name: nameOf[String(s._id)] || 'Unknown user', count: s.n }));

    // alerts
    const alerts = [];
    routes.forEach(r => {
      if (r.live && r.confidence === 'low') {
        alerts.push({ level: 'warn', text: r.desc + ': only ' + r.sharing + ' passenger sharing, so the estimate has low confidence.' });
      }
      if (r.accepted + r.rejected >= 10 && r.rejectRate >= 30) {
        alerts.push({ level: 'danger', text: r.desc + ': ' + r.rejectRate + '% of reports were rejected in the last 5 minutes.' });
      }
    });
    suspicious.filter(s => s.count >= 8).forEach(s => {
      alerts.push({ level: 'danger', text: s.name + ' sent ' + s.count + ' invalid reports in the last 15 minutes.' });
    });
    if (activeRoutes === 0) alerts.push({ level: 'info', text: 'No passenger is sharing a location right now.' });
    if (alerts.length === 0) alerts.push({ level: 'ok', text: 'All clear. Nothing needs attention.' });

    const c = totals[0] || { km: 0, riders: 0 };
    res.json({
      generatedAt: now,
      totalRoutes: ROUTES.length,
      activeRoutes: activeRoutes, sharing: sharingTotal,
      accepted: accepted, rejected: rejected,
      rejectRate: (accepted + rejected) ? Math.round(rejected / (accepted + rejected) * 100) : 0,
      totalUsers: totalUsers, newToday: newToday,
      riders: c.riders, km: c.km, co2g: c.km * CO2_G_PER_KM,
      routes: routes, timeline: timeline, reasons: reasons, suspicious: suspicious, alerts: alerts,
      topUsers: topUsers.map(u => ({ name: u.name, km: u.totalKm, points: u.points })),
      notices: notices.map(n => ({ id: n._id, title: n.title, body: n.body, level: n.level, expiresAt: n.expiresAt }))
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;