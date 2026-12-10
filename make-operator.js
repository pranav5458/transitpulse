require('dns').setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/user');

(async () => {
  const email = (process.argv[2] || '').toLowerCase();
  if (!email) { console.log('Usage: node make-operator.js your@email.com'); process.exit(1); }
  await mongoose.connect(process.env.MONGO_URI);
  const user = await User.findOneAndUpdate({ email: email }, { role: 'operator' }, { new: true });
  console.log(user ? user.email + ' is now an operator' : 'No user found with that email');
  process.exit(0);
})();