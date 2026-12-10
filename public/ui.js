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

  // Called by app.js when buses were found
  window.onPlanned = function (count) {
    if (count === 0) return;   // stay on the search card, the message explains why
    document.getElementById('tripFrom').textContent = document.getElementById('fromInput').value;
    document.getElementById('tripTo').textContent = document.getElementById('toInput').value;
    setState('results');
    map.fitBounds(L.latLngBounds([[origin.lat, origin.lng], [dest.lat, dest.lng]]), {
      paddingTopLeft: [40, 110],
      paddingBottomRight: [40, Math.round(window.innerHeight * 0.42)]
    });
  };

  // Called by app.js when the user taps one bus
  window.onSelected = function () { setState('ride'); };

  document.getElementById('editTrip').addEventListener('click', () => setState('search'));
  document.getElementById('backBtn').addEventListener('click', () => {
    setState('results');
    findBuses(true);
  });
})();