if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'offline.js')
      .catch(() => { /* The game also runs without browser offline-cache permission. */ });
  });
}
