if (window.location.pathname.replace(/\/$/, '') === '/admi') {
  import('./admin-entry.jsx');
} else {
  import('./store.jsx');
}
