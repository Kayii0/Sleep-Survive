const API = new URLSearchParams(location.search).get('api') || (location.protocol === 'file:' ? 'http://localhost:3010/api/note' : '/api/note');
const CATEGORIES = { general: 'Général', meteo: 'Météo', materiel: 'Matériel', sante: 'Santé', itineraire: 'Itinéraire', observation: 'Observation' };
const $ = id => document.getElementById(id);
let notes = [], category = '', requestNumber = 0, controller, toastTimer, previousFocus, busy = false;
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const formatDate = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date inconnue' : date.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
};
function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}
function filters() {
  $('category-filters').innerHTML = Object.entries({ '': 'Toutes', ...CATEGORIES }).map(([id, label]) => `<button type="button" class="cat-pill${id === category ? ' active' : ''}" data-category="${id}" aria-pressed="${id === category}">${label}</button>`).join('');
}
function render(data) {
  notes = data.items;
  $('hero-total').textContent = data.summary.totalNotes;
  $('hero-value').textContent = `${data.summary.importantCount} importante${data.summary.importantCount === 1 ? '' : 's'} · ${data.summary.categoryCount} catégorie${data.summary.categoryCount === 1 ? '' : 's'}`;
  $('hero-meta').textContent = 'Vos notes sont enregistrées.';
  $('section-title').textContent = `${category ? CATEGORIES[category] : 'Toutes les notes'} (${notes.length})`;
  $('notes-list').innerHTML = notes.length ? notes.map(note => `<li class="forecast-item note-item${note.important ? ' low-alert' : ''}">
    <button type="button" class="note-open" data-edit="${note.id}" aria-label="Ouvrir la note : ${escapeHtml(note.titre)}">
      <span class="note-title">${escapeHtml(note.titre)}</span>
      <span class="note-preview">${escapeHtml(note.contenu || 'Aucun contenu.')}</span>
      <span class="note-meta"><span class="note-category">${escapeHtml(CATEGORIES[note.categorie] || note.categorie)}</span><time datetime="${escapeHtml(note.date_modification)}">${formatDate(note.date_modification)}</time></span>
      <span class="note-open-label">Ouvrir la note</span>
    </button>
    <button type="button" class="star-btn" data-important="${note.id}" aria-pressed="${!!note.important}" aria-label="${note.important ? 'Retirer des notes importantes' : 'Marquer comme importante'} : ${escapeHtml(note.titre)}">${note.important ? '★' : '☆'}</button>
  </li>`).join('') : `<li class="empty-state">${$('search-input').value || category || $('important-filter').checked ? 'Aucune note ne correspond à ces filtres.' : 'Votre carnet est vide. Ajoutez votre première note.'}</li>`;
}
async function loadNotes() {
  const version = ++requestNumber;
  controller?.abort();
  controller = new AbortController();
  $('refresh-btn').classList.add('loading');
  const url = new URL(API, location.href);
  url.searchParams.set('q', $('search-input').value.trim());
  if (category) url.searchParams.set('categorie', category);
  if ($('important-filter').checked) url.searchParams.set('important', '1');
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.items) || !data.summary) throw new Error('Réponse du serveur invalide');
    if (version === requestNumber) render(data);
  } catch (error) {
    if (version !== requestNumber || error.name === 'AbortError') return;
    notes = [];
    $('hero-total').textContent = '—';
    $('hero-value').textContent = 'Notes indisponibles';
    $('hero-meta').textContent = 'Vérifiez que le serveur est démarré, puis actualisez.';
    $('notes-list').innerHTML = '<li class="empty-state">Impossible de charger les notes. Réessayez avec le bouton Actualiser.</li>';
  } finally {
    if (version === requestNumber) $('refresh-btn').classList.remove('loading');
  }
}
async function mutate(method, id, payload) {
  const response = await fetch(id ? `${API.replace(/\/$/, '').split('?')[0]}/${encodeURIComponent(id)}${API.includes('?') ? '?' + API.split('?').slice(1).join('?') : ''}` : API, {
    method, headers: { 'Content-Type': 'application/json' }, ...(payload ? { body: JSON.stringify(payload) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}
function openModal(note) {
  previousFocus = document.activeElement;
  $('note-form').reset();
  $('form-title').setCustomValidity('');
  $('form-id').value = note?.id ?? '';
  $('form-title').value = note?.titre ?? '';
  $('form-content').value = note?.contenu ?? '';
  $('form-category').value = note?.categorie ?? 'general';
  $('form-important').checked = !!note?.important;
  $('modal-title').textContent = note ? 'Modifier la note' : 'Nouvelle note';
  $('delete-note-btn').hidden = !note;
  $('form-dates').hidden = !note;
  if (note) $('form-dates').textContent = `Créée le ${formatDate(note.date_creation)} · Modifiée le ${formatDate(note.date_modification)}`;
  $('form-error').hidden = true;
  $('note-modal').hidden = false;
  document.querySelector('.app-shell').inert = true;
  $('form-title').focus();
}
function closeModal() {
  if (busy) return;
  $('note-modal').hidden = true;
  document.querySelector('.app-shell').inert = false;
  (previousFocus?.isConnected ? previousFocus : $('open-add-modal-btn')).focus();
}
async function save(method, payload) {
  if (busy) return;
  busy = true;
  $('save-note-btn').disabled = $('delete-note-btn').disabled = true;
  $('form-error').hidden = true;
  try {
    await mutate(method, $('form-id').value, payload);
    busy = false;
    closeModal();
    toast(method === 'DELETE' ? 'Note supprimée.' : 'Note enregistrée.');
    await loadNotes();
  } catch (error) {
    $('form-error').textContent = `Enregistrement impossible : ${error.message}`;
    $('form-error').hidden = false;
  } finally {
    busy = false;
    $('save-note-btn').disabled = $('delete-note-btn').disabled = false;
  }
}
$('form-category').innerHTML = Object.entries(CATEGORIES).map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
filters();
$('category-filters').addEventListener('click', event => {
  const button = event.target.closest('[data-category]');
  if (!button) return;
  category = button.dataset.category;
  filters(); loadNotes();
});
$('notes-list').addEventListener('click', async event => {
  const button = event.target.closest('[data-edit], [data-important]');
  if (!button) return;
  const note = notes.find(entry => String(entry.id) === (button.dataset.edit || button.dataset.important));
  if (!note) return;
  if (button.dataset.edit) return openModal(note);
  button.disabled = true;
  try { await mutate('PATCH', note.id, { important: !note.important }); await loadNotes(); }
  catch (error) { toast(error.message); button.disabled = false; }
});
$('note-form').addEventListener('submit', event => {
  event.preventDefault();
  const titre = $('form-title').value.trim();
  if (!titre) { $('form-title').setCustomValidity('Saisissez un titre.'); $('form-title').reportValidity(); return; }
  save($('form-id').value ? 'PATCH' : 'POST', { titre, contenu: $('form-content').value, categorie: $('form-category').value, important: $('form-important').checked });
});
$('form-title').addEventListener('input', () => $('form-title').setCustomValidity(''));
$('delete-note-btn').addEventListener('click', () => {
  if (confirm('Supprimer définitivement cette note ?')) save('DELETE');
});
$('open-add-modal-btn').addEventListener('click', () => openModal());
$('close-modal-btn').addEventListener('click', closeModal);
$('note-modal').addEventListener('click', event => { if (event.target === $('note-modal')) closeModal(); });
document.addEventListener('keydown', event => {
  if ($('note-modal').hidden) return;
  if (event.key === 'Escape') { event.preventDefault(); closeModal(); }
  if (event.key === 'Tab') {
    const nodes = [...$('note-modal').querySelectorAll('button, input, textarea, select')].filter(el => !el.hidden && el.type !== 'hidden' && !el.disabled);
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});
$('search-input').addEventListener('input', loadNotes);
$('important-filter').addEventListener('change', loadNotes);
$('refresh-btn').addEventListener('click', loadNotes);
$('reset-filters-btn').addEventListener('click', () => {
  category = ''; $('search-input').value = ''; $('important-filter').checked = false;
  filters(); loadNotes();
});
loadNotes();
