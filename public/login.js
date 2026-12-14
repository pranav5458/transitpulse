// If already logged in, go straight to the app
if (localStorage.getItem('token')) location.href = '/home.html';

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

function finish(data) {
  localStorage.setItem('token', data.token);
  localStorage.setItem('user', JSON.stringify(data.user));
  location.href = '/home.html';
}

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
    if (!res.ok) { message.textContent = data.error || 'Something went wrong'; return; }
    finish(data);
  } catch (err) {
    message.textContent = 'Could not reach the server. Is it running?';
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitBtn.click();
});

// ---------- Continue with Google ----------
async function onGoogle(resp) {
  message.textContent = 'Signing in with Google...';
  try {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: resp.credential })
    });
    const data = await res.json();
    if (!res.ok) { message.textContent = data.error || 'Google sign-in failed'; return; }
    finish(data);
  } catch (err) {
    message.textContent = 'Could not reach the server.';
  }
}

function startGoogle(clientId, tries) {
  if (!window.google || !google.accounts || !google.accounts.id) {
    if (tries < 30) setTimeout(() => startGoogle(clientId, tries + 1), 200);
    return;
  }
  google.accounts.id.initialize({ client_id: clientId, callback: onGoogle });
  const card = document.querySelector('.auth-card');
  google.accounts.id.renderButton(document.getElementById('googleBtn'), {
    theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with',
    width: Math.max(200, Math.min(320, card.clientWidth - 48))
  });
  document.getElementById('googleSection').classList.remove('hidden');
}

fetch('/api/auth/config')
  .then(r => r.json())
  .then(cfg => { if (cfg.googleClientId) startGoogle(cfg.googleClientId, 0); })
  .catch(() => {});