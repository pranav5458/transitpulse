require('dns').setServers(['8.8.8.8', '1.1.1.1']);
const fs = require('fs');
const { haversine } = require('./utils/geo');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const BBOX = '26.10,72.85,26.45,73.20';   // south,west,north,east around Jodhpur
const CENTER = [26.2389, 73.0243];
const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
   'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
];

// 1) General list: areas, stations, colleges, hospitals, landmarks (English names only)
const QUERY = `[out:json][timeout:90];
(
  node["place"~"^(suburb|neighbourhood|quarter|locality|village|hamlet|town)$"]["name"](${BBOX});
  node["highway"="bus_stop"]["name"](${BBOX});
  nwr["railway"~"^(station|halt)$"]["name"](${BBOX});
  nwr["amenity"~"^(hospital|college|university|bus_station|marketplace|cinema|courthouse)$"]["name"](${BBOX});
  nwr["tourism"~"^(attraction|museum|viewpoint)$"]["name"](${BBOX});
  nwr["historic"~"^(fort|gate|monument|palace)$"]["name"](${BBOX});
  nwr["shop"="mall"]["name"](${BBOX});
);
out center tags;`;

// 2) Well-known places: [name shown to users, English or Hindi spellings to look for]
const WANTED = [
  ['Ghantaghar', 'Ghanta ?Ghar|Clock Tower|घंटाघर|घण्टाघर'],
  ['Sardarpura', 'Sardarpura|सरदारपुरा'],
  ['Ratanada Polo Palace', 'Ratanada|रातानाडा'],
  ['Sojati Gate', 'Sojati|सोजती'],
  ['Jalori Gate', 'Jalori Gate|जालोरी'],
  ['Siwanchi Gate', 'Siwanchi|Sinwanchi|सिवांची|सिवाँची'],
  ['Nagori Gate', 'Nagori Gate|नागौरी'],
  ['Chandpole', 'Chand ?pol|चांदपोल|चाँदपोल'],
  ['From Mandore', 'Mandore|मंडोर'],
  ['Kaylana Lake', 'Kaylana|Kailana|कायलाना'],
  ['Kalyana', 'Kalyana|कल्याणा'],
  ['Paota', 'Paota|पावटा'],
  ['Chopasni', 'Chopasni|चोपासनी'],
  ['Basni', 'Basni|बासनी'],
  ['Banar', 'Banar|Banad|बनाड़|बनाड'],
  ['Jhalamand', 'Jhalamand|झालामंड'],
  ['Kudi', 'Kudi Bhagtasani|कुड़ी|कूड़ी'],
  ['Mahamandir', 'Mahamandir|महामंदिर'],
  ['Pal Road', 'Pal Road|पाल रोड'],
  ['Pratap Nagar', 'Pratap Nagar|प्रताप नगर'],
  ['Residency Road', 'Residency Road|रेजीडेंसी|रेज़ीडेंसी'],
  ['Bhagat Ki Kothi', 'Bhagat Ki Kothi|भगत की कोठी'],
  ['Boranada', 'Boranada|Bornada|बोरानाडा|बोरनाडा'],
  ['Shikargarh', 'Shikargarh|शिकारगढ़|शिकारगढ'],
  ['Tanavara', 'Tanawara|Tanavada|तनावड़ा|तनवाड़ा'],
  ['Kali Beri', 'Kali ?Beri|काली बेरी|कालीबेरी'],
  ['High Court', 'High Court|हाईकोर्ट|हाई कोर्ट'],
  ['Umaid Bhawan', 'Umaid Bhawan|उम्मेद भवन'],
  ['Mehrangarh Fort', 'Mehrangarh|मेहरानगढ़|मेहरानगढ'],
  ['Jaswant Thada', 'Jaswant Thada|जसवंत थड़ा'],
  ['Raika Bagh', 'Raika Bagh|रायका बाग|रैका बाग'],
  ['Rai Ka Bagh', 'Rai Ka Bagh|राइका बाग|राई का बाग'],
  ['Sangariya', 'Sangariya|संगरिया'],
  ['Masuriya', 'Masuria|Masuriya|मसूरिया'],
  ['Kamla Nehru Nagar', 'Kamla Nehru Nagar|कमला नेहरू नगर'],
  ['Sardar Market', 'Sardar Market|सरदार मार्केट'],
  ['Nai Sarak', 'Nai Sarak|नई सड़क'],
  ['IIT Jodhpur', 'Indian Institute of Technology|आईआईटी'],
  ['MBM COLEGE ROD', 'MBM|M B M']
];

function typeOf(t) {
  if (t.place) return 'area';
  if (t.highway === 'bus_stop') return 'bus stop';
  if (t.railway) return 'railway station';
  if (t.amenity === 'hospital') return 'hospital';
  if (t.amenity === 'college' || t.amenity === 'university') return 'college';
  if (t.amenity === 'bus_station') return 'bus station';
  return 'landmark';
}
const RANK = { 'area': 0, 'railway station': 1, 'bus station': 2, 'landmark': 3, 'college': 4, 'hospital': 5, 'bus stop': 6 };

async function fetchOverpass(query) {
  for (let round = 1; round <= 3; round++) {
    for (const url of SERVERS) {
      try {
        console.log('Asking', url, '(try ' + round + ')...');
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'TransitPulse-college-project/1.0' },
          body: new URLSearchParams({ data: query })
        });
        const text = await res.text();
        if (!res.ok || text.trim().startsWith('<')) {
          console.log('  server busy (status ' + res.status + ')');
          continue;
        }
        return JSON.parse(text);
      } catch (err) {
        console.log('  failed:', err.message);
      }
    }
    console.log('  waiting 15 seconds before trying again...');
    await sleep(15000);
  }
  throw new Error('OpenStreetMap servers are busy. Wait a few minutes and run the script again.');
}

function coords(el) {
  const lat = el.lat !== undefined ? el.lat : (el.center && el.center.lat);
  const lng = el.lon !== undefined ? el.lon : (el.center && el.center.lon);
  return [lat, lng];
}

(async () => {
  // ----- general places -----
  const data1 = await fetchOverpass(QUERY);
  const list = [];
  for (const el of data1.elements) {
    const t = el.tags || {};
    const name = (t['name:en'] || t.name || '').trim();
    const [lat, lng] = coords(el);
    if (!name || !/[A-Za-z]/.test(name) || lat === undefined) continue;
    list.push({ n: name, t: typeOf(t), lat: +lat.toFixed(5), lng: +lng.toFixed(5) });
  }

  // ----- well-known places, English or Hindi -----
  await sleep(10000);
  const all = WANTED.map(w => w[1]).join('|');
  const WQUERY = `[out:json][timeout:90];
(
  nwr["name"~"${all}",i](${BBOX});
  nwr["name:en"~"${all}",i](${BBOX});
  nwr["alt_name"~"${all}",i](${BBOX});
  nwr["name:hi"~"${all}",i](${BBOX});
);
out center tags;`;
  const data2 = await fetchOverpass(WQUERY);

  const found = {};
  for (const el of data2.elements) {
    const t = el.tags || {};
    const [lat, lng] = coords(el);
    if (lat === undefined) continue;
    const texts = [t.name, t['name:en'], t.alt_name, t['name:hi'], t.old_name].filter(Boolean);
    for (const [en, pat] of WANTED) {
      const re = new RegExp(pat, 'i');
      if (!texts.some(x => re.test(x))) continue;
      const score = (t.place ? 0 : 1) * 1e9 + haversine(CENTER, [lat, lng]);   // prefer real areas, then nearest to the center
      if (!found[en] || score < found[en].score) {
        found[en] = { score, lat, lng, osm: texts[0], kind: t.place || t.amenity || t.railway || t.tourism || t.historic || t.highway || 'other' };
      }
    }
  }

  const wanted = [];
  console.log('\nWell-known places:');
  for (const [en] of WANTED) {
    const f = found[en];
    if (f) {
      wanted.push({ n: en, t: 'area', lat: +f.lat.toFixed(5), lng: +f.lng.toFixed(5) });
      console.log('  found    ' + en + '   (OpenStreetMap calls it: ' + f.osm + ', ' + f.kind + ')');
    } else {
      console.log('  MISSING  ' + en);
    }
  }

  // ----- your own places: extra-places.txt lines like  Name @lat,lng -----
    const extra = [];
  if (fs.existsSync('extra-places.txt')) {
    fs.readFileSync('extra-places.txt', 'utf8').split(/\r?\n/).forEach(line => {
      const m = line.match(/^(.*?)\s*@\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*$/);
      if (m) extra.push({ n: m[1].trim(), t: 'area', lat: +m[2], lng: +m[3] });
    });
  }

  // ----- merge: yours first, then well-known, then the general list -----
  list.sort((a, b) => (RANK[a.t] - RANK[b.t]) || a.n.localeCompare(b.n));
  const seen = new Set();
  const places = [...extra, ...wanted, ...list].filter(p => {
    const k = p.n.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 6000);

  fs.writeFileSync('public/places.js',
    'const PLACES = [\n' + places.map(p => JSON.stringify(p)).join(',\n') +
    '\n];\nif (typeof module !== \'undefined\') module.exports = PLACES;\n');
  console.log('\nSaved ' + places.length + ' places to public/places.js (' + extra.length + ' from extra-places.txt)');
})();