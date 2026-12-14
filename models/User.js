const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String },                    // empty for Google-only accounts
  googleId: { type: String, index: true, sparse: true },
  avatar: { type: String, default: '' },
  role: { type: String, enum: ['passenger', 'operator'], default: 'passenger' },
  points: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', userSchema);