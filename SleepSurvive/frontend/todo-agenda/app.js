// Page ouverte en double-cliquant sur le fichier (file://) : on vise le back directement.
// Page servie par le back (http://localhost:3010/todo-agenda/) : adresse relative.
const API_URL =
  window.location.protocol === "file:"
    ? "http://localhost:3010/api/tasks"
    : "/api/tasks";

const PRIORITY_LABELS = { 1: "Basse", 2: "Normale", 3: "Haute" };

let currentSearch = "";
let currentFilter = "all";
let itemsCache = [];
let toastTimer = null;

const taskListEl = document.getElementById("task-list");
const agendaListEl = document.getElementById("agenda-list");
const searchInputEl = document.getElementById("search-input");
const refreshBtnEl = document.getElementById("refresh-btn");
const filterPillsEl = document.getElementById("filter-pills");

const modalEl = document.getElementById("task-modal");
const modalTitleEl = document.getElementById("modal-title");
const taskFormEl = document.getElementById("task-form");
const formIdEl = document.getElementById("form-task-id");
const formTitleEl = document.getElementById("form-title");
const formDateEl = document.getElementById("form-date");
const formTimeEl = document.getElementById("form-time");
const formPriorityEl = document.getElementById("form-priority");
const deleteBtnEl = document.getElementById("delete-task-btn");
const toastEl = document.getElementById("toast");

/* ---------- Utilitaires ---------- */

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

// Transforme un objet Date en AAAA-MM-JJ
function toDateStr(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function todayStr() {
  return toDateStr(new Date());
}

function addDays(dateStr, days) {
  const date = new Date(`${dateStr}T00:00:00`);
  date.setDate(date.getDate() + days);
  return toDateStr(date);
}

function formatDay(dateStr) {
  if (!dateStr) return "Sans date";
  const today = todayStr();
  if (dateStr === today) return "Aujourd'hui";
  if (dateStr === addDays(today, 1)) return "Demain";
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short"
  });
}

function isOverdue(item) {
  return !item.done && Boolean(item.due_date) && item.due_date < todayStr();
}

// Les filtres se font dans le navigateur
function applyFilter(items) {
  const today = todayStr();
  switch (currentFilter) {
    case "todo":
      return items.filter((item) => !item.done);
    case "today":
      return items.filter((item) => !item.done && item.due_date === today);
    case "overdue":
      return items.filter(isOverdue);
    case "done":
      return items.filter((item) => item.done);
    default:
      return items;
  }
}

/* ---------- Affichage ---------- */

function taskItemHtml(item, { showDate }) {
  const overdue = isOverdue(item);
  const parts = [];
  if (showDate && item.due_date) parts.push(formatDay(item.due_date));
  if (item.due_time) parts.push(item.due_time);
  if (parts.length === 0) parts.push(showDate ? "Sans échéance" : "Toute la journée");
  if (overdue) parts.push("En retard");

  const classes = ["forecast-item"];
  if (item.done) classes.push("done");
  if (overdue) classes.push("low-alert");

  const id = escapeHtml(item.id);
  return `
    <li class="${classes.join(" ")}">
      <div class="forecast-left">
        <button class="check-btn${item.done ? " checked" : ""}" type="button" data-action="toggle" data-id="${id}"
          aria-pressed="${item.done ? "true" : "false"}"
          aria-label="${item.done ? "Marquer comme à faire" : "Marquer comme terminée"}">✓</button>
        <div class="forecast-text">
          <button class="item-title-btn" type="button" data-action="edit" data-id="${id}" title="Modifier cette tâche">
            ${escapeHtml(item.title)}
          </button>
          <span class="forecast-sub">${escapeHtml(parts.join(" · "))}</span>
        </div>
      </div>
      <span class="prio prio-${item.priority}">${PRIORITY_LABELS[item.priority] || ""}</span>
    </li>
  `;
}

function renderTasks() {
  const items = applyFilter(itemsCache);

  if (items.length === 0) {
    taskListEl.innerHTML = `
      <li class="empty-state">
        Aucune tâche ici. Ajoutez-en une avec le bouton « + Ajouter une tâche ».
      </li>`;
    return;
  }

  taskListEl.innerHTML = items.map((item) => taskItemHtml(item, { showDate: true })).join("");
}

function renderAgenda() {
  const pending = itemsCache.filter((item) => !item.done);

  if (pending.length === 0) {
    agendaListEl.innerHTML = `<p class="empty-state">Rien de prévu. Profitez-en !</p>`;
    return;
  }

  const groups = new Map();
  for (const item of pending) {
    const key = item.due_date || "none";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const keys = [...groups.keys()].sort((a, b) => {
    if (a === "none") return 1;
    if (b === "none") return -1;
    return a.localeCompare(b);
  });

  agendaListEl.innerHTML = keys
    .map((key) => {
      const label = key === "none" ? "Sans date" : formatDay(key);
      const late = key !== "none" && key < todayStr() ? " (en retard)" : "";
      const tasks = groups.get(key);
      return `
        <section class="agenda-day">
          <h3 class="agenda-day-title">
            ${escapeHtml(label + late)}
            <span class="section-badge">${tasks.length}</span>
          </h3>
          <ul class="forecast-list">
            ${tasks.map((item) => taskItemHtml(item, { showDate: false })).join("")}
          </ul>
        </section>`;
    })
    .join("");
}

function renderSummary(data) {
  const s = data.summary || { total: 0, remaining: 0, completed: 0, overdue: 0, today: 0 };

  // Carte principale
  document.getElementById("hero-remaining").textContent = s.remaining;
  document.getElementById("hero-value").textContent =
    `${s.today} aujourd'hui · ${s.overdue} en retard`;
  document.getElementById("hero-meta").textContent =
    `${s.completed} terminée(s) sur ${s.total}`;

  // Barre d'avancement
  const pct = s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0;
  document.getElementById("progress-panel").innerHTML = `
    <div class="bar-row">
      <span class="bar-day">Avancement</span>
      <div class="bar-track" aria-hidden="true">
        <div class="bar-fill" style="width: ${pct}%;"></div>
      </div>
      <span class="bar-values">${pct} %</span>
    </div>`;

  // Cartes de détails
  const detailItems = [
    { label: "Total", value: `${s.total}` },
    { label: "À faire", value: `${s.remaining}` },
    { label: "Terminées", value: `${s.completed}` },
    { label: "En retard", value: `${s.overdue}` },
    { label: "Aujourd'hui", value: `${s.today}` },
    { label: "Base SQLite", value: "todo.db (table tasks)" }
  ];
  document.getElementById("details-grid").innerHTML = detailItems
    .map(
      (entry) => `
      <div class="detail-card">
        <span class="detail-label">${entry.label}</span>
        <span class="detail-value">${escapeHtml(entry.value)}</span>
      </div>`
    )
    .join("");

  document.getElementById("json-output").textContent = JSON.stringify(data, null, 2);
}

/* ---------- Appels à l'API ---------- */

// Petite fonction commune : envoie la requête et renvoie la réponse JSON
async function request(url, method, payload) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `HTTP ${res.status}`);
  }
  return res.json().catch(() => ({}));
}

async function fetchTasks() {
  refreshBtnEl.classList.add("loading");
  const url = new URL(API_URL, window.location.href);
  if (currentSearch.trim() !== "") {
    url.searchParams.set("q", currentSearch.trim());
  }

  try {
    const res = await fetch(url.toString(), { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    itemsCache = data.items || [];
    renderTasks();
    renderAgenda();
    renderSummary(data);
  } catch (err) {
    document.getElementById("hero-remaining").textContent = "--";
    document.getElementById("hero-value").textContent = "Serveur inaccessible";
    document.getElementById("hero-meta").textContent = `Lancez "node server.js" puis actualisez (${err.message})`;
    taskListEl.innerHTML = `
      <li class="empty-state">
        Impossible de joindre <strong>${escapeHtml(API_URL)}</strong>.
        Lancez le back avec <code>node server.js</code>.
      </li>`;
  } finally {
    refreshBtnEl.classList.remove("loading");
  }
}

async function toggleTask(id) {
  const item = itemsCache.find((entry) => entry.id === id);
  if (!item) return;

  try {
    const result = await request(`${API_URL}/${encodeURIComponent(id)}`, "PATCH", {
      done: !item.done
    });
    showToast(result.item.done ? "Tâche terminée" : "Tâche remise à faire");
    await fetchTasks();
  } catch (err) {
    showToast(`Erreur : ${err.message}`);
  }
}

/* ---------- Fenêtre d'ajout / modification ---------- */

function openCreateModal() {
  formIdEl.value = "";
  modalTitleEl.textContent = "Nouvelle tâche";
  formTitleEl.value = "";
  formDateEl.value = todayStr();
  formTimeEl.value = "";
  formPriorityEl.value = "2";
  deleteBtnEl.hidden = true;
  modalEl.hidden = false;
  formTitleEl.focus();
}

function openEditModal(item) {
  formIdEl.value = item.id;
  modalTitleEl.textContent = "Modifier la tâche";
  formTitleEl.value = item.title;
  formDateEl.value = item.due_date || "";
  formTimeEl.value = item.due_time || "";
  formPriorityEl.value = String(item.priority);
  deleteBtnEl.hidden = false;
  modalEl.hidden = false;
  formTitleEl.focus();
}

function closeModal() {
  modalEl.hidden = true;
}

function switchView(targetId) {
  document.querySelectorAll(".view").forEach((view) => {
    const active = view.id === targetId;
    view.hidden = !active;
    view.classList.toggle("active", active);
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.target === targetId);
  });
}

/* ---------- Événements ---------- */

// Un seul gestionnaire pour la liste ET l'agenda : on regarde sur quel bouton on a cliqué
function handleTaskClick(event) {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const id = btn.dataset.id;

  if (btn.dataset.action === "toggle") {
    toggleTask(id);
  } else if (btn.dataset.action === "edit") {
    const item = itemsCache.find((entry) => entry.id === id);
    if (item) openEditModal(item);
  }
}

taskListEl.addEventListener("click", handleTaskClick);
agendaListEl.addEventListener("click", handleTaskClick);

filterPillsEl.addEventListener("click", (event) => {
  const pill = event.target.closest("[data-filter]");
  if (!pill) return;
  currentFilter = pill.dataset.filter;
  filterPillsEl.querySelectorAll(".cat-pill").forEach((el) => {
    el.classList.toggle("active", el === pill);
  });
  renderTasks();
});

searchInputEl.addEventListener("input", (event) => {
  currentSearch = event.target.value;
  fetchTasks();
});

document.getElementById("reset-filters-btn").addEventListener("click", () => {
  currentSearch = "";
  currentFilter = "all";
  searchInputEl.value = "";
  filterPillsEl.querySelectorAll(".cat-pill").forEach((el) => {
    el.classList.toggle("active", el.dataset.filter === "all");
  });
  fetchTasks();
});

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.target));
});

refreshBtnEl.addEventListener("click", fetchTasks);
document.getElementById("open-add-modal-btn").addEventListener("click", openCreateModal);
document.getElementById("close-modal-btn").addEventListener("click", closeModal);
modalEl.addEventListener("click", (event) => {
  if (event.target === modalEl) closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !modalEl.hidden) closeModal();
});

taskFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = formIdEl.value.trim();
  const payload = {
    title: formTitleEl.value.trim(),
    due_date: formDateEl.value || null,
    due_time: formDateEl.value ? formTimeEl.value || null : null,
    priority: Number(formPriorityEl.value)
  };

  try {
    if (id) {
      await request(`${API_URL}/${encodeURIComponent(id)}`, "PATCH", payload);
    } else {
      await request(API_URL, "POST", payload);
    }
    closeModal();
    showToast(id ? "Tâche mise à jour" : "Tâche ajoutée");
    await fetchTasks();
  } catch (err) {
    showToast(`Erreur : ${err.message}`);
  }
});

deleteBtnEl.addEventListener("click", async () => {
  const id = formIdEl.value.trim();
  if (!id) return;

  try {
    await request(`${API_URL}/${encodeURIComponent(id)}`, "DELETE");
    closeModal();
    showToast("Tâche supprimée");
    await fetchTasks();
  } catch (err) {
    showToast(`Erreur : ${err.message}`);
  }
});

fetchTasks();
