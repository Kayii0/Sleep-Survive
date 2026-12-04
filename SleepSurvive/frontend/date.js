// Date locale du visiteur, actualisée au changement de jour.
(() => {
  const dates = document.querySelectorAll('time.date');
  const format = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
  let timer;

  function actualiserDate() {
    clearTimeout(timer);
    const maintenant = new Date();
    const annee = maintenant.getFullYear();
    const mois = String(maintenant.getMonth() + 1).padStart(2, '0');
    const jour = String(maintenant.getDate()).padStart(2, '0');

    dates.forEach(date => {
      date.textContent = format.format(maintenant);
      date.dateTime = `${annee}-${mois}-${jour}`;
    });

    const minuit = new Date(annee, maintenant.getMonth(), maintenant.getDate() + 1);
    timer = setTimeout(actualiserDate, minuit.getTime() - maintenant.getTime());
  }

  actualiserDate();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) actualiserDate();
  });
})();
