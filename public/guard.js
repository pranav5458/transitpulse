const token = localStorage.getItem('token');
if (!token) {
  location.href = '/login.html';
}

// Check the token is still valid, and show the user's name
fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
  .then(res => {
    if (!res.ok) throw new Error('invalid');
    return res.json();
  })
  .then(data => {
    document.getElementById('userName').textContent = data.user.name + ' (' + data.user.points + ' pts)';
        if (data.user.role === 'operator') document.getElementById('dashLink').classList.remove('hidden');
  })
  .catch(() => {
    localStorage.clear();
    location.href = '/login.html';
  });

document.getElementById('logoutBtn').addEventListener('click', () => {
  localStorage.clear();
  location.href = '/login.html';
});