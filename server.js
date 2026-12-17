require('dns').setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();

const express = require('express');
const http = require('http');
const path = require('path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const tracker = require('./services/tracker');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/reports', require('./routes/reports')(io));
app.use('/api/stats', require('./routes/stats'));
app.use('/api/plan', require('./routes/plan'));
app.use('/api/rewards', require('./routes/rewards'));
app.use('/api/impact', require('./routes/impact'));
app.use('/api/notices', require('./routes/notices'));

// Only logged-in users can connect to the live channel
io.use((socket, next) => {
  try {
    socket.user = jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    next(new Error('unauthorized'));
  }
});

io.on('connection', (socket) => {
  socket.on('subscribe', (routeId) => {
    [...socket.rooms].forEach(r => { if (r.startsWith('route:')) socket.leave(r); });
    socket.join('route:' + routeId);
    socket.emit('estimate', tracker.getEstimate(routeId));
  });
});

// Every 3 seconds: refresh estimates so old reports expire on screen
setInterval(() => {
  tracker.routeIds.forEach(id => {
    io.to('route:' + id).emit('estimate', tracker.getEstimate(id));
  });
}, 3000);

const PORT = process.env.PORT || 3000;

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    server.listen(PORT, () => {
      console.log('TransitPulse running at http://localhost:' + PORT);
    });
  })
  .catch(err => {
    console.log('MongoDB connection failed:', err.message);
  });