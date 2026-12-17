const express = require('express');
const Notice = require('../models/Notice');
const requireAuth = require('../middleware/auth');
const requireOperator = require('../middleware/operator');

const router = express.Router();

// GET /api/notices : active notices, shown to every rider
router.get('/', requireAuth, async (req, res) => {
  try {
    const list = await Notice.find({ expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(5);
    res.json({ notices: list.map(n => ({ id: n._id, title: n.title, body: n.body, level: n.level, createdAt: n.createdAt })) });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/notices : operators only
router.post('/', requireAuth, requireOperator, async (req, res) => {
  try {
    const title = String(req.body.title || '').trim().slice(0, 80);
    const body = String(req.body.body || '').trim().slice(0, 240);
    const level = req.body.level === 'warning' ? 'warning' : 'info';
    const hours = Math.min(48, Math.max(1, Number(req.body.hours) || 6));
    if (!title) return res.status(400).json({ error: 'Add a title' });
    const n = await Notice.create({
      title: title, body: body, level: level, createdBy: req.user.id,
      expiresAt: new Date(Date.now() + hours * 3600 * 1000)
    });
    res.status(201).json({ id: n._id });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/notices/:id : operators only
router.delete('/:id', requireAuth, requireOperator, async (req, res) => {
  try {
    await Notice.deleteOne({ _id: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: 'Could not delete' });
  }
});

module.exports = router;