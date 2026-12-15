const express = require('express');
const crypto = require('crypto');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const requireAuth = require('../middleware/auth');

const router = express.Router();
const COST = 100;                                         // points per coupon
const POINTS_PER_KM = Number(process.env.POINTS_PER_KM) || 5;

// Demo offers. A real deployment would use offers from the transport department or local partners.
const OFFERS = [
  { title: 'Rs 10 off on a bus pass', detail: 'Valid on your next bus pass purchase.' },
  { title: 'Rs 25 off on a monthly pass', detail: 'Valid on one monthly pass.' },
  { title: 'Free single ride', detail: 'One free city bus ride.' }
];

function shortName(name) {
  const p = String(name || 'Rider').trim().split(/\s+/);
  return p[0] + (p[1] ? ' ' + p[1].charAt(0).toUpperCase() + '.' : '');
}

// GET /api/rewards
router.get('/', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ error: 'User not found' });
    const coupons = await Coupon.find({ userId: user._id }).sort({ createdAt: -1 }).limit(20);
    const top = await User.find({ role: 'passenger', totalKm: { $gt: 0 } })
      .sort({ totalKm: -1 }).limit(5).select('name totalKm');
    res.json({
      points: user.points,
      totalKm: user.totalKm || 0,
      cost: COST,
      pointsPerKm: POINTS_PER_KM,
      coupons: coupons.map(c => ({
        id: c._id, code: c.code, title: c.title, detail: c.detail, expiresAt: c.expiresAt, used: c.used
      })),
      top: top.map(u => ({ name: shortName(u.name), km: u.totalKm, me: String(u._id) === String(user._id) }))
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/rewards/claim : spend 100 points, get a coupon
router.post('/claim', requireAuth, async (req, res) => {
  try {
    const user = await User.findOneAndUpdate(
      { _id: req.user.id, points: { $gte: COST } },
      { $inc: { points: -COST } },
      { new: true }
    );
    if (!user) return res.status(400).json({ error: 'You need ' + COST + ' points to claim a coupon' });

    const count = await Coupon.countDocuments({ userId: user._id });
    const offer = OFFERS[count % OFFERS.length];
    const coupon = await Coupon.create({
      userId: user._id,
      code: 'TP-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
      title: offer.title,
      detail: offer.detail,
      cost: COST,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    });
    res.json({
      points: user.points,
      coupon: { id: coupon._id, code: coupon.code, title: coupon.title, detail: coupon.detail, expiresAt: coupon.expiresAt, used: false }
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/rewards/use : mark a coupon as used
router.post('/use', requireAuth, async (req, res) => {
  try {
    await Coupon.findOneAndUpdate({ _id: req.body.id, userId: req.user.id }, { used: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: 'Could not update the coupon' });
  }
});

module.exports = router;