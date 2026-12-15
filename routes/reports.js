const express = require('express');
const User = require('../models/User');
const Report = require('../models/Report');
const requireAuth = require('../middleware/auth');
const tracker = require('../services/tracker');
const { istDay, istMonday } = require('../utils/dates');

const POINTS_PER_KM = Number(process.env.POINTS_PER_KM) || 5;

// Update streak, weekly distance and routes ridden after real distance was travelled
async function trackActivity(user, routeId, km) {
  const today = istDay(0), yesterday = istDay(-1), week = istMonday();
  const set = {}, inc = {};
  if (user.lastRideDay !== today) {
    set.lastRideDay = today;
    set.streak = user.lastRideDay === yesterday ? (user.streak || 0) + 1 : 1;
    set.bestStreak = Math.max(user.bestStreak || 0, set.streak);
    inc.rideDays = 1;
  }
  if (user.weekStart !== week) { set.weekStart = week; set.weekKm = km; }
  else { inc.weekKm = km; }

  const update = { $addToSet: { routesRidden: String(routeId).replace(/b$/, '') } };
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(inc).length) update.$inc = inc;
  await User.updateOne({ _id: user._id }, update);
}

module.exports = function (io) {
  const router = express.Router();
  const carry = {};   // userId -> points that are not a whole number yet

  // POST /api/reports   body: { routeId, lat, lng }
  router.post('/', requireAuth, async (req, res) => {
    try {
      const { routeId } = req.body;
      const lat = Number(req.body.lat);
      const lng = Number(req.body.lng);
      const userId = req.user.id;
      const now = Date.now();

      const result = tracker.processReport(routeId, userId, lat, lng, now);

      if (!result.rateLimited) {
        Report.create({
          userId: userId, routeId: routeId, lat: lat, lng: lng,
          accepted: result.accepted, reason: result.reason
        }).catch(() => {});
      }

      let points, totalKm, earned = 0;
      if (result.accepted) {
        const km = (result.movedM || 0) / 1000;
        if (km > 0) {
          carry[userId] = (carry[userId] || 0) + km * POINTS_PER_KM;
          earned = Math.floor(carry[userId]);
          carry[userId] -= earned;
          const user = await User.findByIdAndUpdate(
            userId, { $inc: { points: earned, totalKm: km } }, { new: true });
          if (user) {
            points = user.points;
            totalKm = user.totalKm;
            trackActivity(user, routeId, km).catch(e => console.log('activity:', e.message));
          }
        }
        io.to('route:' + routeId).emit('estimate', tracker.getEstimate(routeId, now));
      }

      res.json({ accepted: result.accepted, reason: result.reason, points: points, totalKm: totalKm, earned: earned });
    } catch (err) {
      console.log(err);
      res.status(500).json({ error: 'Server error' });
    }
  });

  return router;
};