// If already logged in, go straight to the tracking page
if (localStorage.getItem('token')) location.href = '/';

const tabLogin = document.getElementById('tabLogin');
const tabRegister = document.getElementById('tabRegister');
const nameRow = document.getElementById('nameRow');
const submitBtn = document.getElementById('submitBtn');
const message = document.getElementById('message');

let mode = 'login';

function setMode(newMode) {
  mode = newMode;
  tabLogin.classList.toggle('active', mode === 'login');
  tabRegister.classList.toggle('active', mode === 'register');
  nameRow.classList.toggle('hidden', mode === 'login');
  submitBtn.textContent = mode === 'login' ? 'Log in' : 'Create account';
  message.textContent = '';
}

tabLogin.addEventListener('click', () => setMode('login'));
tabRegister.addEventListener('click', () => setMode('register'));

submitBtn.addEventListener('click', async () => {
  const body = {
    email: document.getElementById('email').value.trim(),
    password: document.getElementById('password').value
  };
  if (mode === 'register') body.name = document.getElementById('name').value.trim();

  message.textContent = 'Please wait...';
  try {
    const res = await fetch('/api/auth/' + mode, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) {
      message.textContent = data.error || 'Something went wrong';
      return;
    }
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    location.href = '/';
  } catch (err) {
    message.textContent = 'Could not reach the server. Is it running?';
  }
});

// Press Enter to submit
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitBtn.click();
});