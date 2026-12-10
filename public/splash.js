let gone = false;

function go() {
  if (gone) return;
  gone = true;
  const loggedIn = !!localStorage.getItem('token');
  location.replace(loggedIn ? '/home.html' : '/login.html');
}

setTimeout(go, 3000);                       // after the animation
document.addEventListener('click', go);     // tap to skip
document.addEventListener('keydown', go);