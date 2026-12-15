(function () {
  var items = [
    { href: '/home.html', label: 'Home', icon: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>' },
    { href: '/rewards.html', label: 'Rewards', icon: '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M12 8v13M5 13v8h14v-8"/><path d="M12 8C10 3 6 4 7.5 7c.6 1 2.8 1 4.5 1zM12 8c2-5 6-4 4.5-1-.6 1-2.8 1-4.5 1z"/>' },
    { href: '/account.html', label: 'Account', icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>' }
  ];
  var nav = document.createElement('nav');
  nav.className = 'bottomnav';
  nav.innerHTML = items.map(function (i) {
    return '<a href="' + i.href + '"' + (location.pathname === i.href ? ' class="active"' : '') +
      '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      i.icon + '</svg>' + i.label + '</a>';
  }).join('');
  document.body.appendChild(nav);
})();