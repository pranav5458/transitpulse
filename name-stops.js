const fs = require('fs');
const ROUTES = require('./public/data.js');
const PLACES = require('./public/places.js');
const { haversine } = require('./utils/geo');

const MAX = 600;   // meters
let renamed = 0;

ROUTES.forEach(r => {
  r.stops.forEach(s => {
    if (!s.virtual) return;
    let best = null, bd = Infinity;
    PLACES.forEach(p => {
      const d = haversine([s.lat, s.lng], [p.lat, p.lng]);
      if (d < bd) { bd = d; best = p; }
    });
    if (best && bd <= MAX) { s.name = 'Near ' + best.n; renamed++; }
  });
});

fs.writeFileSync('public/data.js', 'const ROUTES = [\n' + ROUTES.map(r => JSON.stringify(r)).join(',\n') +
  '\n];\nif (typeof module !== \'undefined\') module.exports = ROUTES;\n');
console.log('Renamed', renamed, 'road points after the nearest place.');