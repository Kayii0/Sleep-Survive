


window.addEventListener('DOMContentLoaded', () => {
  navigator.geolocation.getCurrentPosition(onSuccess, onError, { timeout: 8000 });
});