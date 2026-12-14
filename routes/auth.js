const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const requireAuth = require('../middleware/auth');

const router = express.Router();
const googleClient = new OAuth2Client();

function makeToken(user) {
  return jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

function publicUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role, points: user.points, avatar: user.avatar || '' };
}

// GET /api/auth/config : lets the login page know if Google sign-in is set up
router.get('/config', (req, res) => {
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null });
});

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email and password are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    const exists = await User.findOne({ email: email.toLowerCase() });
    if (exists) return res.status(409).json({ error: 'This email is already registered' });

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, passwordHash });
    res.status(201).json({ token: makeToken(user), user: publicUser(user) });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const user = await User.findOne({ email: email.toLowerCase() });
    if (user && !user.passwordHash) {
      return res.status(401).json({ error: 'This account uses Google. Tap "Continue with Google".' });
    }
    const ok = user && await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Wrong email or password' });

    res.json({ token: makeToken(user), user: publicUser(user) });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/google : log in or register with a Google token
router.post('/google', async (req, res) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).json({ error: 'Google sign-in is not set up yet' });
    const credential = req.body.credential;
    if (!credential) return res.status(400).json({ error: 'Missing Google credential' });

    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: clientId });
    const p = ticket.getPayload();
    if (!p.email || !p.email_verified) {
      return res.status(401).json({ error: 'Your Google email is not verified' });
    }
    const email = p.email.toLowerCase();

    let user = await User.findOne({ $or: [{ googleId: p.sub }, { email: email }] });
    if (!user) {
      user = await User.create({
        name: p.name || email.split('@')[0],
        email: email,
        googleId: p.sub,
        avatar: p.picture || ''
      });
    } else {
      let changed = false;
      if (!user.googleId) { user.googleId = p.sub; changed = true; }
      if (p.picture && user.avatar !== p.picture) { user.avatar = p.picture; changed = true; }
      if (changed) await user.save();
    }
    res.json({ token: makeToken(user), user: publicUser(user) });
  } catch (err) {
    console.log('Google sign-in failed:', err.message);
    res.status(401).json({ error: 'Google sign-in failed. Please try again.' });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(401).json({ error: 'User not found' });
  res.json({ user: publicUser(user) });
});

module.exports = router;