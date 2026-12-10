const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  routeId: String,
  lat: Number,
  lng: Number,
  accepted: Boolean,
  reason: String,
  createdAt: { type: Date, default: Date.now, index: true }
});

module.exports = mongoose.model('Report', reportSchema);