(function () {
  // 1) Sections fade up as they scroll into view
  var items = document.querySelectorAll('.sec2, .promo, .graffiti, .hcard, .stats');
  items.forEach(function (el) { el.classList.add('reveal'); });
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add('in'); });
  }

  // 2) A ripple where you tap
  var RIP = '.share, .ico, .pill, .tile, .rcard, .gcard, .rec, .opt, .rowitem';
  document.addEventListener('pointerdown', function (e) {
    var el = e.target.closest ? e.target.closest(RIP) : null;
    if (!el || el.disabled) return;
    var r = el.getBoundingClientRect();
    var d = Math.max(r.width, r.height);
    var s = document.createElement('span');
    s.className = 'rip';
    s.style.width = s.style.height = d + 'px';
    s.style.left = (e.clientX - r.left - d / 2) + 'px';
    s.style.top = (e.clientY - r.top - d / 2) + 'px';
    el.appendChild(s);
    setTimeout(function () { s.remove(); }, 650);
  });

  // 3) The destination box suggests real places from your own data
  var to = document.getElementById('toInput');
  if (to && document.body.classList.contains('home2') && typeof ROUTES !== 'undefined') {
    var names = [];
    ROUTES.forEach(function (r) {
      r.stops.forEach(function (s) { if (!s.virtual && names.indexOf(s.name) < 0) names.push(s.name); });
    });
    names.sort(function () { return Math.random() - 0.5; });
    var hints = ['Where are you going?'].concat(names.slice(0, 5).map(function (n) { return 'Try: ' + n; }));
    var n = 0;
    setInterval(function () {
      if (document.activeElement === to || to.value) return;
      n = (n + 1) % hints.length;
      to.placeholder = hints[n];
    }, 2600);
  }
    // 4) The glow and the tilt follow the cursor
  var FX = '.tile, .rcard, .rec, .opt, .icard, .impactcard, .hcard, .badge2, .sbox, .ticket, .rowitem';
  var TILT = '.tile, .rcard, .badge2, .sbox, .streak, .goal';
  document.addEventListener('pointermove', function (e) {
    var el = e.target.closest ? e.target.closest(FX) : null;
    if (!el) return;
    var r = el.getBoundingClientRect();
    var x = e.clientX - r.left, y = e.clientY - r.top;
    el.style.setProperty('--mx', x + 'px');
    el.style.setProperty('--my', y + 'px');
    if (e.pointerType === 'mouse' && el.matches(TILT)) {
      el.style.setProperty('--ry', ((x / r.width - 0.5) * 10).toFixed(1) + 'deg');
      el.style.setProperty('--rx', ((0.5 - y / r.height) * 10).toFixed(1) + 'deg');
    }
  });
  document.addEventListener('pointerout', function (e) {
    var el = e.target.closest ? e.target.closest(FX) : null;
    if (el && !el.contains(e.relatedTarget)) {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    }
  });
  
})();