const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String },
  googleId: { type: String, index: true, sparse: true },
  avatar: { type: String, default: '' },
  role: { type: String, enum: ['passenger', 'operator'], default: 'passenger' },
  points: { type: Number, default: 0 },
  totalKm: { type: Number, default: 0 },
  rideDays: { type: Number, default: 0 },
  streak: { type: Number, default: 0 },
  bestStreak: { type: Number, default: 0 },
  lastRideDay: { type: String, default: '' },
  weekKm: { type: Number, default: 0 },
  weekStart: { type: String, default: '' },
  weeklyGoal: { type: Number, default: 10 },
  routesRidden: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', userSchema);