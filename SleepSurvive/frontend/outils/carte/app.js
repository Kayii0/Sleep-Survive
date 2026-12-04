(() => {
  'use strict';
  const bouton = document.getElementById('localiser');
  const etatCarte = document.getElementById('etat-carte');
  const etatGPS = document.getElementById('etat-gps');
  const fond = getComputedStyle(document.documentElement).getPropertyValue('--fond').trim() || '#d9c29a';
  let carte;
  let marqueur;
  let dernierePosition;

  // Garder les données et les libellés OSM, avec un style adapté à l’application.
  function colorer(style) {
    style.layers = style.layers.filter(layer => ['background', 'fill', 'line', 'symbol'].includes(layer.type));
    for (const layer of style.layers) {
      const paint = layer.paint = { ...layer.paint };
      if (layer.type === 'background') paint['background-color'] = fond;
      if (layer.type === 'fill') {
        delete paint['fill-pattern'];
        paint['fill-color'] = fond;
        paint['fill-outline-color'] = fond;
        if (/water|building/.test(layer['source-layer'] || '')) {
          paint['fill-color'] = '#000000';
          paint['fill-outline-color'] = '#000000';
          paint['fill-opacity'] = /water/.test(layer['source-layer']) ? 0.12 : 0.08;
        }
      }
      if (layer.type === 'line') {
        delete paint['line-pattern'];
        paint['line-color'] = '#000000';
        if (/transportation/.test(layer['source-layer'] || '')) paint['line-opacity'] = 1;
      }
      if (layer.type === 'symbol') {
        layer.layout = { ...layer.layout };
        delete layer.layout['icon-image'];
        paint['text-color'] = '#000000';
        paint['text-halo-color'] = fond;
        paint['text-halo-width'] = 1.5;
      }
    }
    return style;
  }

  function afficherPosition() {
    if (!carte || !dernierePosition) return;
    const { longitude, latitude } = dernierePosition.coords;
    if (!marqueur) {
      const point = document.createElement('div');
      point.className = 'position-gps';
      point.setAttribute('role', 'img');
      point.setAttribute('aria-label', 'Votre dernière position GPS');
      marqueur = new maplibregl.Marker({ element: point });
    }
    marqueur.setLngLat([longitude, latitude]).addTo(carte);
    carte.jumpTo({ center: [longitude, latitude], zoom: 16 });
  }

  async function chargerCarte() {
    try {
      if (!window.maplibregl) throw new Error('Bibliothèque indisponible');
      const reponse = await fetch('https://tiles.openfreemap.org/styles/liberty', { signal: AbortSignal.timeout(15000) });
      if (!reponse.ok) throw new Error('Fond indisponible');
      const style = colorer(await reponse.json());
      carte = new maplibregl.Map({
        container: 'carte', style, center: [2.35, 46.6], zoom: 5,
        attributionControl: false, locale: {
          'NavigationControl.ZoomIn': 'Zoomer', 'NavigationControl.ZoomOut': 'Dézoomer',
          'NavigationControl.ResetBearing': 'Orienter vers le nord'
        }
      });
      carte.addControl(new maplibregl.NavigationControl(), 'top-right');
      carte.addControl(new maplibregl.ScaleControl({ unit: 'metric' }));
      carte.addControl(new maplibregl.AttributionControl({ compact: false }));
      const delai = setTimeout(() => { etatCarte.textContent = 'Le chargement est lent. Vérifiez votre connexion Internet.'; }, 20000);
      carte.on('load', () => {
        clearTimeout(delai);
        etatCarte.textContent = 'Carte prête. Déplacez-la ou zoomez pour explorer les chemins.';
      });
      carte.on('error', () => {
        etatCarte.textContent = 'Certaines données de la carte ne sont pas disponibles. Vérifiez votre connexion et rechargez la page.';
      });
      afficherPosition();
      window.addEventListener('pagehide', () => { clearTimeout(delai); carte.remove(); }, { once: true });
    } catch {
      etatCarte.textContent = 'Impossible de charger la carte. Vérifiez votre connexion ou la compatibilité du navigateur, puis rechargez la page. Les coordonnées GPS restent accessibles.';
    }
  }

  bouton.addEventListener('click', () => {
    if (!window.isSecureContext || !navigator.geolocation) {
      etatGPS.textContent = 'La localisation nécessite HTTPS ou localhost et un navigateur compatible.';
      return;
    }
    bouton.disabled = true;
    etatGPS.textContent = 'Recherche de votre position…';
    navigator.geolocation.getCurrentPosition(position => {
      dernierePosition = position;
      const { latitude, longitude, accuracy } = position.coords;
      document.getElementById('latitude').textContent = `${latitude.toFixed(5)}°`;
      document.getElementById('longitude').textContent = `${longitude.toFixed(5)}°`;
      document.getElementById('precision').textContent = `± ${Math.round(accuracy)} m`;
      etatGPS.textContent = 'Position actualisée.';
      bouton.textContent = 'Me localiser à nouveau';
      bouton.disabled = false;
      afficherPosition();
    }, erreur => {
      const messages = {
        1: 'Accès à la position refusé. Autorisez la localisation dans les réglages du navigateur puis réessayez.',
        2: 'Position indisponible. Vérifiez que la localisation est activée sur votre appareil.',
        3: 'La recherche de position a expiré. Placez-vous dans un endroit dégagé et réessayez.'
      };
      etatGPS.textContent = messages[erreur.code] || 'Impossible de vous localiser. Réessayez.';
      bouton.disabled = false;
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
  chargerCarte();
})();
