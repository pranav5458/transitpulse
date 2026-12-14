(function () {
  function fill(u) {
    document.getElementById('accName').textContent = u.name || '';
    document.getElementById('accEmail').textContent = u.email || '';
    const av = document.getElementById('avatar');
    av.textContent = '';
    if (u.avatar) {
      const img = document.createElement('img');
      img.referrerPolicy = 'no-referrer';
      img.alt = '';
      img.src = u.avatar;
      img.onerror = () => { av.textContent = (u.name || '?').trim().charAt(0).toUpperCase(); };
      av.appendChild(img);
    } else {
      av.textContent = (u.name || '?').trim().charAt(0).toUpperCase();
    }
    document.getElementById('accPoints').textContent = u.points || 0;
    document.getElementById('accRole').textContent = u.role === 'operator' ? 'Operator' : 'Passenger';
  }
  fill(JSON.parse(localStorage.getItem('user') || '{}'));
  window.onUser = fill;
})();