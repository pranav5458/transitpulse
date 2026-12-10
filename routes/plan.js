const express = require('express');
const requireAuth = require('../middleware/auth');
const { plan } = require('../services/planner');

const router = express.Router();

// GET /api/plan?oLat=&oLng=&dLat=&dLng=
router.get('/', requireAuth, (req, res) => {
  const keys = ['oLat', 'oLng', 'dLat', 'dLng'];
  const v = keys.map(k => (req.query[k] === undefined ? NaN : Number(req.query[k])));
  if (v.some(x => !Number.isFinite(x))) {
    return res.status(400).json({ error: 'Start and destination are required' });
  }
  res.json({ options: plan(v[0], v[1], v[2], v[3]) });
});

module.exports = router;