(function () {
  const authToken = localStorage.getItem('token');
  const $ = id => document.getElementById(id);
  const C = 326.7;   // ring length for r = 52
  let lastJson = '';
  let justClaimed = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }
  function headers() { return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + authToken }; }

  function render(d) {
    $('rwPoints').textContent = d.points;
    $('rbar').style.strokeDashoffset = C * (1 - Math.min(d.points, d.cost) / d.cost);
    $('stKm').textContent = (d.totalKm || 0).toFixed(1);
    $('stRate').textContent = d.pointsPerKm;
    $('stCoupons').textContent = d.coupons.length;

    const claim = $('claimBtn');
    if (d.points >= d.cost) {
      $('rwNext').textContent = 'You have enough points. Claim your coupon!';
      claim.disabled = false;
    } else {
      const need = d.cost - d.points;
      $('rwNext').textContent = need + ' more points for your next coupon (about ' + (need / d.pointsPerKm).toFixed(1) + ' km of travel)';
      claim.disabled = true;
    }

    $('coupons').innerHTML = d.coupons.length ? d.coupons.map(c =>
      '<div class="ticket' + (c.used ? ' used' : '') + (c.id === justClaimed ? ' new' : '') + '">' +
      (c.used ? '' : '<button type="button" data-id="' + c.id + '">Mark used</button>') +
      '<div class="rtitle">' + esc(c.title) + '</div>' +
      '<div class="rsub">' + esc(c.detail) + ' Valid until ' + new Date(c.expiresAt).toLocaleDateString() + '.</div>' +
      '<span class="code">' + esc(c.code) + '</span></div>'
    ).join('') : '<p class="info">No coupons yet. Share your location on a bus to start earning.</p>';

    $('topList').innerHTML = d.top.length ? d.top.map((u, i) =>
      '<div class="toprow' + (u.me ? ' me' : '') + '"><span>' + (i + 1) + '. ' + esc(u.name) + (u.me ? ' (you)' : '') +
      '</span><span>' + u.km.toFixed(1) + ' km</span></div>'
    ).join('') : '<p class="info">Nobody has shared yet. Be the first!</p>';

    const me = JSON.parse(localStorage.getItem('user') || '{}');
    me.points = d.points;
    localStorage.setItem('user', JSON.stringify(me));
  }

  async function load() {
    try {
      const res = await fetch('/api/rewards', { headers: headers() });
      if (res.status === 401) { localStorage.clear(); location.href = '/login.html'; return; }
      const d = await res.json();
      const j = JSON.stringify(d);
      if (j !== lastJson) { lastJson = j; render(d); }
    } catch (e) { $('rwNext').textContent = 'Could not load your rewards.'; }
  }

  $('claimBtn').addEventListener('click', async () => {
    $('claimBtn').disabled = true;
    try {
      const res = await fetch('/api/rewards/claim', { method: 'POST', headers: headers() });
      const d = await res.json();
      if (!res.ok) { $('rwMsg').textContent = d.error || 'Could not claim'; return; }
      justClaimed = d.coupon.id;
      $('rwMsg').textContent = 'Coupon claimed: ' + d.coupon.code;
      lastJson = '';
      await load();
    } catch (e) { $('rwMsg').textContent = 'Could not reach the server.'; }
  });

  $('coupons').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    await fetch('/api/rewards/use', { method: 'POST', headers: headers(), body: JSON.stringify({ id: b.dataset.id }) });
    lastJson = '';
    load();
  });

  load();
  setInterval(load, 5000);    // live updates while someone rides
})();