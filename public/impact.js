(function () {
  const authToken = localStorage.getItem('token');
  const root = document.getElementById('impact');
  if (!root) return;
  let last = '';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }
  function co2Text(g) { return g < 1000 ? Math.round(g) + ' g' : (g / 1000).toFixed(2) + ' kg'; }

  const LEAF = '<svg class="leaf" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 19c0-8 5-14 14-14 0 9-6 14-14 14z"/><path d="M5 19l8-8"/></svg>';
  const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#f97316" d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/><path fill="#fbbf24" d="M12 12c1 1.5 2.5 2 2.5 4a2.5 2.5 0 0 1-5 0c0-1 .6-1.7 1.2-2.2.2.8.6 1.2 1 1.2 0-1.2-.3-2 .3-3z"/></svg>';
  const MEDAL = '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20"/><polygon points="24,11 27.5,19.5 36.5,20.2 29.7,26 31.8,34.8 24,30 16.2,34.8 18.3,26 11.5,20.2 20.5,19.5"/></svg>';

  function render(d) {
    const wp = Math.min(1, d.week.km / d.week.goal);
    const goals = [5, 10, 20, 30, 50].map(g =>
      '<option value="' + g + '"' + (g === d.week.goal ? ' selected' : '') + '>' + g + ' km</option>').join('');

    let streakMsg = 'Ride today to start a streak';
    if (d.streak > 0 && d.doneToday) streakMsg = 'Done for today. Come back tomorrow!';
    else if (d.streak > 0) streakMsg = 'Ride today to keep your streak alive';

    root.innerHTML =
      '<section class="impactcard">' + LEAF +
        '<div class="ibig"><b>' + co2Text(d.co2g) + '</b><span>of CO2 avoided by taking the bus</span></div>' +
        '<div class="irow">' +
          '<div><b>' + d.km.toFixed(1) + '</b><span>km shared</span></div>' +
          '<div><b>' + d.rideDays + '</b><span>ride days</span></div>' +
          '<div><b>' + d.routes + '</b><span>routes</span></div>' +
        '</div>' +
        '<button id="shareImpact" class="share ghost" type="button">Share my impact</button>' +
        '<p class="inote">An estimate, not a measurement: about ' + d.co2PerKm + ' g of CO2 avoided per km, compared with an average petrol bike or car, minus the bus\'s own share per passenger.</p>' +
      '</section>' +

      '<section class="icard">' +
        '<div class="itop"><b>Level ' + d.level.number + ': ' + esc(d.level.name) + '</b><span>' +
          (d.level.next ? d.level.toNextKm + ' km to ' + esc(d.level.next) : 'Top level reached') + '</span></div>' +
        '<div class="bar"><i style="width:' + d.level.percent + '%"></i></div>' +
      '</section>' +

      '<section class="icols">' +
        '<div class="icard streak">' + FLAME + '<b class="snum">' + d.streak + '</b><span>day streak</span><small>' + streakMsg + '</small></div>' +
        '<div class="icard goal">' +
          '<div class="gring"><svg viewBox="0 0 80 80" aria-hidden="true"><circle class="rtrack" cx="40" cy="40" r="34"/><circle class="rbar" cx="40" cy="40" r="34" style="stroke-dasharray:213.6;stroke-dashoffset:' + (213.6 * (1 - wp)).toFixed(1) + '"/></svg>' +
            '<div class="gtxt"><b>' + d.week.km.toFixed(1) + '</b><span>km</span></div></div>' +
          '<span>This week</span>' +
          '<select id="goalSel" aria-label="Weekly goal">' + goals + '</select>' +
        '</div>' +
      '</section>' +

      '<section class="icard">' +
        '<div class="itop"><b>Badges</b><span>' + d.badges.filter(b => b.earned).length + ' of ' + d.badges.length + '</span></div>' +
        '<div class="badges">' + d.badges.map(b =>
          '<div class="badge2' + (b.earned ? ' on' : '') + '" title="' + esc(b.desc) + '">' + MEDAL +
          '<span>' + esc(b.name) + '</span><small>' + (b.earned ? 'Earned' : esc(b.desc)) + '</small></div>').join('') + '</div>' +
      '</section>' +

      '<section class="icard community">' +
        '<div class="itop"><b>Together we have...</b></div>' +
        '<div class="irow dark">' +
          '<div><b>' + d.community.km.toFixed(0) + '</b><span>km shared</span></div>' +
          '<div><b>' + co2Text(d.community.co2g) + '</b><span>CO2 avoided</span></div>' +
          '<div><b>' + d.community.riders + '</b><span>riders</span></div>' +
        '</div>' +
      '</section>';

    document.getElementById('goalSel').addEventListener('change', async (e) => {
      await fetch('/api/impact/goal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + authToken },
        body: JSON.stringify({ km: Number(e.target.value) })
      });
      last = '';
      load();
    });

    document.getElementById('shareImpact').addEventListener('click', async () => {
      const text = 'I have travelled ' + d.km.toFixed(1) + ' km by bus and avoided about ' + co2Text(d.co2g) +
        ' of CO2 with TransitPulse. Join me! ' + location.origin;
      const btn = document.getElementById('shareImpact');
      try {
        if (navigator.share) await navigator.share({ title: 'My TransitPulse impact', text: text });
        else { await navigator.clipboard.writeText(text); btn.textContent = 'Copied to clipboard'; }
      } catch (e) { /* the user closed the share box */ }
    });
  }

  async function load() {
    try {
      const res = await fetch('/api/impact', { headers: { Authorization: 'Bearer ' + authToken } });
      if (res.status === 401) { localStorage.clear(); location.href = '/login.html'; return; }
      const d = await res.json();
      const j = JSON.stringify(d);
      if (j !== last) { last = j; render(d); }
    } catch (e) { /* try again next time */ }
  }

  load();
  setInterval(load, 10000);
})();