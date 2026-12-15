const express = require('express');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const requireAuth = require('../middleware/auth');
const { istDay, istMonday } = require('../utils/dates');

const router = express.Router();
const CO2_G_PER_KM = Number(process.env.CO2_G_PER_KM) || 40;

const LEVELS = [
  { name: 'Newcomer', km: 0 },
  { name: 'Commuter', km: 10 },
  { name: 'Regular', km: 50 },
  { name: 'Pathfinder', km: 150 },
  { name: 'City Champion', km: 400 }
];

// GET /api/impact
router.get('/', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ error: 'User not found' });

    const km = user.totalKm || 0;
    const routes = (user.routesRidden || []).length;
    const best = user.bestStreak || 0;
    const coupons = await Coupon.countDocuments({ userId: user._id });

    // level
    let li = 0;
    LEVELS.forEach((l, i) => { if (km >= l.km) li = i; });
    const cur = LEVELS[li], next = LEVELS[li + 1] || null;
    const level = {
      name: cur.name, number: li + 1, total: LEVELS.length,
      next: next ? next.name : null,
      toNextKm: next ? +(next.km - km).toFixed(1) : 0,
      percent: next ? Math.round((km - cur.km) / (next.km - cur.km) * 100) : 100
    };

    // streak (it only counts if the user rode today or yesterday)
    const today = istDay(0), yesterday = istDay(-1);
    const doneToday = user.lastRideDay === today;
    const alive = doneToday || user.lastRideDay === yesterday;
    const streak = alive ? (user.streak || 0) : 0;

    // week
    const weekKm = user.weekStart === istMonday() ? (user.weekKm || 0) : 0;
    const goal = user.weeklyGoal || 10;

    const badges = [
      { id: 'first', name: 'First ride', desc: 'Share your first kilometre', earned: km > 0 },
      { id: 'km10', name: '10 km club', desc: 'Travel 10 km', earned: km >= 10 },
      { id: 'km50', name: '50 km club', desc: 'Travel 50 km', earned: km >= 50 },
      { id: 'km100', name: '100 km club', desc: 'Travel 100 km', earned: km >= 100 },
      { id: 's3', name: '3-day streak', desc: 'Ride 3 days in a row', earned: best >= 3 },
      { id: 's7', name: '7-day streak', desc: 'Ride 7 days in a row', earned: best >= 7 },
      { id: 'explorer', name: 'Explorer', desc: 'Ride 3 different routes', earned: routes >= 3 },
      { id: 'coupon', name: 'Coupon collector', desc: 'Claim your first coupon', earned: coupons >= 1 },
      { id: 'goal', name: 'Goal getter', desc: 'Reach your weekly goal', earned: weekKm >= goal }
    ];

    // community (real riders only, the simulator accounts are left out)
    const agg = await User.aggregate([
      { $match: { email: { $not: /^sim\d+@test\.com$/ } } },
      { $group: { _id: null, km: { $sum: '$totalKm' }, riders: { $sum: { $cond: [{ $gt: ['$totalKm', 0] }, 1, 0] } } } }
    ]);
    const c = agg[0] || { km: 0, riders: 0 };

    res.json({
      km: km,
      co2g: km * CO2_G_PER_KM,
      co2PerKm: CO2_G_PER_KM,
      rideDays: user.rideDays || 0,
      routes: routes,
      level: level,
      streak: streak, bestStreak: best, doneToday: doneToday,
      week: { km: weekKm, goal: goal },
      badges: badges,
      community: { km: c.km, co2g: c.km * CO2_G_PER_KM, riders: c.riders }
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/impact/goal : choose the weekly goal
router.post('/goal', requireAuth, async (req, res) => {
  const km = Number(req.body.km);
  if (![5, 10, 20, 30, 50].includes(km)) return res.status(400).json({ error: 'Choose 5, 10, 20, 30 or 50 km' });
  await User.updateOne({ _id: req.user.id }, { weeklyGoal: km });
  res.json({ ok: true });
});

module.exports = router;