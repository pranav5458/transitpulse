require('dns').setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();
const mongoose = require('mongoose');

mongoose.connect(process.env.MONGO_URI)
  .then(() => { console.log('MongoDB connected'); process.exit(0); })
  .catch(err => { console.log('Connection failed:', err.message); process.exit(1); });