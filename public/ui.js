(function () {
  const body = document.body;
  const drawerEl = document.getElementById('drawer');
  const titleEl = document.getElementById('drawerTitle');

  function setState(s) {
    body.classList.remove('state-search', 'state-results', 'state-ride');
    body.classList.add('state-' + s);
    titleEl.textContent = s === 'ride' ? 'Your bus' : 'Buses for your trip';
    drawerEl.classList.remove('collapsed');
  }

  document.getElementById('drawerHandle').addEventListener('click', () => {
    drawerEl.classList.toggle('collapsed');
  });

  const t = JSON.parse(sessionStorage.getItem('trip') || 'null');

  function saveRecent() {
    let list = [];
    try { list = JSON.parse(localStorage.getItem('recentTrips') || '[]'); } catch (e) {}
    list = list.filter(x => !(x.fromName === t.fromName && x.toName === t.toName));
    list.unshift(t);
    localStorage.setItem('recentTrips', JSON.stringify(list.slice(0, 5)));
  }

  window.onPlanned = function (count) {
    if (count === 0) return;
    saveRecent();
    setState('results');
    map.fitBounds(L.latLngBounds([[origin.lat, origin.lng], [dest.lat, dest.lng]]), {
      paddingTopLeft: [40, 110],
      paddingBottomRight: [40, Math.round(window.innerHeight * 0.42)]
    });
  };

  window.onSelected = function () { setState('ride'); };

  document.getElementById('editTrip').addEventListener('click', () => { location.href = '/home.html'; });
  document.getElementById('backBtn').addEventListener('click', () => {
    setState('results');
    findBuses(true);
  });

  if (!t) {
    location.replace('/home.html');
  } else {
    document.getElementById('tripFrom').textContent = t.fromName;
    document.getElementById('tripTo').textContent = t.toName;
    setPoint('from', t.fromLat, t.fromLng, t.fromName);
    setPoint('to', t.toLat, t.toLng, t.toName);
    findBuses(false);
  }
})();