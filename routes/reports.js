const express = require('express');
const User = require('../models/User');
const Report = require('../models/Report');
const requireAuth = require('../middleware/auth');
const tracker = require('../services/tracker');

const POINT_GAP_MS = 15000;  // at most 1 point per user every 15 seconds

module.exports = function (io) {
  const router = express.Router();
  const lastPointAt = {};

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

      let points;
      if (result.accepted) {
        if (!lastPointAt[userId] || now - lastPointAt[userId] >= POINT_GAP_MS) {
          lastPointAt[userId] = now;
          const user = await User.findByIdAndUpdate(userId, { $inc: { points: 1 } }, { new: true });
          if (user) points = user.points;
        }
        io.to('route:' + routeId).emit('estimate', tracker.getEstimate(routeId, now));
      }

      res.json({ accepted: result.accepted, reason: result.reason, points: points });
    } catch (err) {
      console.log(err);
      res.status(500).json({ error: 'Server error' });
    }
  });

  return router;
};