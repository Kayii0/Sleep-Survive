(() => {
  'use strict';
  const bouton = document.getElementById('activer');
  const statut = document.getElementById('statut');
  const rose = document.getElementById('rose');
  const cap = document.getElementById('cap');
  const direction = document.getElementById('direction');
  const points = ['Nord', 'Nord-est', 'Est', 'Sud-est', 'Sud', 'Sud-ouest', 'Ouest', 'Nord-ouest'];
  let delai;
  let dernierCap = null;
  const normaliser = valeur => ((valeur % 360) + 360) % 360;

  function arreter() {
    clearTimeout(delai);
    window.removeEventListener('deviceorientationabsolute', orienter);
    window.removeEventListener('deviceorientation', orienter);
  }

  function erreur(message) {
    arreter();
    dernierCap = null;
    cap.textContent = '—°';
    direction.textContent = 'Indisponible';
    statut.textContent = message;
    bouton.disabled = false;
    bouton.textContent = 'Réessayer';
  }

  function orienter(event) {
    let valeur;
    // Safari fournit directement un cap magnétique. Un alpha relatif ne suffit pas.
    if (Number.isFinite(event.webkitCompassHeading) && event.webkitCompassHeading >= 0) {
      if (Number.isFinite(event.webkitCompassAccuracy) && event.webkitCompassAccuracy < 0) return;
      valeur = event.webkitCompassHeading;
    } else if (event.absolute === true && Number.isFinite(event.alpha)) {
      valeur = 360 - event.alpha;
    } else {
      return;
    }
    const angleEcran = window.screen?.orientation?.angle ?? window.orientation ?? 0;
    valeur = normaliser(valeur + angleEcran);
    const arrondi = Math.round(valeur) % 360;
    // Conserver une rotation continue lors du passage de 359° à 0°.
    dernierCap = dernierCap === null ? valeur : dernierCap + normaliser(valeur - dernierCap + 180) - 180;
    rose.style.setProperty('--rotation', `${-dernierCap}deg`);
    cap.textContent = `${arrondi}°`;
    direction.textContent = points[Math.round(valeur / 45) % 8];
    clearTimeout(delai);
    statut.textContent = 'Boussole active. Gardez votre téléphone à plat.';
    bouton.textContent = 'Boussole activée';
    delai = setTimeout(() => erreur('Le signal des capteurs a été interrompu. Réactivez la boussole.'), 15000);
  }

  bouton.addEventListener('click', async () => {
    arreter();
    dernierCap = null;
    if (!window.isSecureContext) {
      erreur('Ouvrez cette page en HTTPS ou sur localhost pour accéder aux capteurs.');
      return;
    }
    if (!window.DeviceOrientationEvent) {
      erreur('Ce navigateur ne prend pas en charge la boussole. Essayez sur un téléphone compatible.');
      return;
    }
    bouton.disabled = true;
    statut.textContent = 'En attente des capteurs…';
    try {
      if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
        const permission = await window.DeviceOrientationEvent.requestPermission(true);
        if (permission !== 'granted') {
          erreur('Accès aux capteurs refusé. Autorisez les mouvements et l’orientation dans les réglages du navigateur.');
          return;
        }
      }
      window.addEventListener('deviceorientationabsolute', orienter);
      window.addEventListener('deviceorientation', orienter);
      delai = setTimeout(() => erreur('Aucun cap disponible. Vérifiez les autorisations et utilisez un téléphone équipé d’une boussole.'), 10000);
    } catch {
      erreur('Impossible d’activer les capteurs. Vérifiez les autorisations du navigateur puis réessayez.');
    }
  });
  window.addEventListener('pagehide', arreter);
})();
