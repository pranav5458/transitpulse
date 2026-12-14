const token = localStorage.getItem('token');
if (!token) {
  location.href = '/login.html';
}

fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
  .then(res => {
    if (!res.ok) throw new Error('invalid');
    return res.json();
  })
  .then(data => {
    localStorage.setItem('user', JSON.stringify(data.user));
    const nameEl = document.getElementById('userName');
    if (nameEl) nameEl.textContent = data.user.name + ' (' + data.user.points + ' pts)';
    const dash = document.getElementById('dashLink');
    if (dash && data.user.role === 'operator') dash.classList.remove('hidden');
    if (window.onUser) window.onUser(data.user);
  })
  .catch(() => {
    localStorage.clear();
    location.href = '/login.html';
  });

const logoutEl = document.getElementById('logoutBtn');
if (logoutEl) {
  logoutEl.addEventListener('click', () => {
    localStorage.removeItem('token');   // keep recent trips on this device
    localStorage.removeItem('user');
    location.href = '/login.html';
  });
}