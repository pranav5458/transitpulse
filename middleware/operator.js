const User = require('../models/User');

module.exports = async function requireOperator(req, res, next) {
  try {
    const user = await User.findById(req.user.id);
    if (!user || user.role !== 'operator') {
      return res.status(403).json({ error: 'Operators only' });
    }
    next();
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
};