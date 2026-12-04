const DEFAULT_STOCK_API =
  window.location.protocol === "file:"
    ? "http://localhost:3010/api/stock"
    : window.location.port === "3010"
      ? "/api/stock"
      : `${window.location.protocol}//${window.location.hostname}:3010/api/stock`;

const STOCK_API_URL =
  new URLSearchParams(window.location.search).get("api") || DEFAULT_STOCK_API;

let currentSearch = "";
let itemsCache = [];
let toastTimer = null;

const stockListEl = document.getElementById("stock-list");
const searchInputEl = document.getElementById("search-input");
const refreshBtnEl = document.getElementById("refresh-btn");

const modalEl = document.getElementById("stock-modal");
const modalTitleEl = document.getElementById("modal-title");
const stockFormEl = document.getElementById("stock-form");
const formIdEl = document.getElementById("form-item-id");
const formNameEl = document.getElementById("form-name");
const formQuantiteEl = document.getElementById("form-quantite");
const formDurationEl = document.getElementById("form-duration");
const deleteBtnEl = document.getElementById("delete-item-btn");
const toastEl = document.getElementById("toast");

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

function formatDuration(value) {
  const num = Number(value) || 0;
  return Number.isInteger(num) ? `${num}` : num.toFixed(1);
}

function renderHeroAndDetails(data) {
  const summary = data.summary || {
    totalProducts: 0,
    totalUnits: 0,
    totalDuration: 0,
    lowStockCount: 0
  };

  document.getElementById("hero-total-units").textContent = summary.totalUnits;
  document.getElementById("hero-value").textContent =
    `${summary.totalProducts} produits · Durée totale : ${formatDuration(summary.totalDuration)} h`;
  document.getElementById("hero-meta").textContent =
    `Stock faible (<= 3) : ${summary.lowStockCount} · sleep-survive.db`;

  const barsEl = document.getElementById("stock-bars");
  const items = data.items || [];
  const maxQty = Math.max(...items.map((item) => item.quantite), 1);

  barsEl.innerHTML = items.length === 0
    ? `<p class="forecast-sub">Aucun article à afficher.</p>`
    : items
        .map((item) => {
          const pct = Math.max((item.quantite / maxQty) * 100, item.quantite > 0 ? 6 : 0);
          return `
            <div class="bar-row">
              <span class="bar-day">${escapeHtml(item.name)}</span>
              <div class="bar-track" aria-hidden="true">
                <div class="bar-fill" style="width: ${pct.toFixed(1)}%;"></div>
              </div>
              <span class="bar-values">${item.quantite} u.</span>
            </div>
          `;
        })
        .join("");

  const detailsGrid = document.getElementById("details-grid");
  const detailItems = [
    { label: "Total unités", value: `${summary.totalUnits}` },
    { label: "Références", value: `${summary.totalProducts}` },
    { label: "Durée totale", value: `${formatDuration(summary.totalDuration)} h` },
    { label: "Alertes (<= 3)", value: `${summary.lowStockCount}` },
    { label: "Base SQLite", value: "sleep-survive.db (table stock)" },
    { label: "Endpoint API", value: STOCK_API_URL }
  ];

  detailsGrid.innerHTML = detailItems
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

function renderItems(items) {
  if (items.length === 0) {
    stockListEl.innerHTML = `
      <li class="empty-state">
        Aucun article ne correspond à votre recherche.
      </li>`;
    return;
  }

  stockListEl.innerHTML = "";
  for (const item of items) {
    const isLow = item.quantite <= 3;
    const initials = escapeHtml(item.name.slice(0, 2).toUpperCase());
    const statusLabel = item.quantite === 0 ? "Rupture" : isLow ? "Stock faible" : "En stock";

    const li = document.createElement("li");
    li.className = `forecast-item${isLow ? " low-alert" : ""}`;
    li.innerHTML = `
      <div class="forecast-left">
        <div class="day-circle">${initials}</div>
        <div class="forecast-text">
          <button class="item-title-btn" type="button" data-action="edit" data-id="${escapeHtml(item.id)}" title="Modifier cet article">
            ${escapeHtml(item.name)}
          </button>
          <span class="forecast-sub">${formatDuration(item.duration)}h/u · Total ${formatDuration(item.total_duration)}h · ${statusLabel}</span>
        </div>
      </div>
      <div class="stock-controls">
        <button class="qty-btn minus" type="button" data-action="dec" data-id="${escapeHtml(item.id)}" ${item.quantite <= 0 ? "disabled" : ""} aria-label="Retirer 1">−</button>
        <input class="qty-input" type="number" min="0" value="${item.quantite}" data-id="${escapeHtml(item.id)}" aria-label="Quantité pour ${escapeHtml(item.name)}" />
        <button class="qty-btn plus" type="button" data-action="inc" data-id="${escapeHtml(item.id)}" aria-label="Ajouter 1">+</button>
      </div>
    `;
    stockListEl.appendChild(li);
  }
}

async function fetchStocks() {
  refreshBtnEl.classList.add("loading");
  const url = new URL(STOCK_API_URL, window.location.origin);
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
    renderItems(itemsCache);
    renderHeroAndDetails(data);
  } catch (err) {
    document.getElementById("hero-total-units").textContent = "--";
    document.getElementById("hero-value").textContent = "Backend inaccessible";
    document.getElementById("hero-meta").textContent = `Lancez "node server.js" (${err.message})`;
    stockListEl.innerHTML = `
      <li class="empty-state">
        Impossible de joindre <strong>${escapeHtml(STOCK_API_URL)}</strong>.
      </li>`;
  } finally {
    refreshBtnEl.classList.remove("loading");
  }
}

async function patchStock(id, payload) {
  try {
    const res = await fetch(`${STOCK_API_URL}/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    const result = await res.json();
    showToast(`${result.item.name} : ${result.item.quantite} en stock`);
    await fetchStocks();
  } catch (err) {
    showToast(`Erreur : ${err.message}`);
  }
}

function openCreateModal() {
  formIdEl.value = "";
  modalTitleEl.textContent = "Nouvel article en stock";
  formNameEl.value = "";
  formQuantiteEl.value = "10";
  formDurationEl.value = "1";
  deleteBtnEl.hidden = true;
  modalEl.hidden = false;
  formNameEl.focus();
}

function openEditModal(item) {
  formIdEl.value = item.id;
  modalTitleEl.textContent = `Modifier : ${item.name}`;
  formNameEl.value = item.name;
  formQuantiteEl.value = String(item.quantite);
  formDurationEl.value = String(item.duration);
  deleteBtnEl.hidden = false;
  modalEl.hidden = false;
  formNameEl.focus();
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

stockListEl.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const id = btn.dataset.id;
  const action = btn.dataset.action;

  if (action === "inc") {
    patchStock(id, { delta: 1 });
  } else if (action === "dec") {
    patchStock(id, { delta: -1 });
  } else if (action === "edit") {
    const item = itemsCache.find((entry) => entry.id === id);
    if (item) openEditModal(item);
  }
});

stockListEl.addEventListener("change", (event) => {
  const input = event.target.closest(".qty-input");
  if (!input) return;
  const id = input.dataset.id;
  const quantite = Math.max(0, Math.floor(Number(input.value) || 0));
  patchStock(id, { quantite });
});

searchInputEl.addEventListener("input", (event) => {
  currentSearch = event.target.value;
  fetchStocks();
});

document.getElementById("reset-filters-btn").addEventListener("click", () => {
  currentSearch = "";
  searchInputEl.value = "";
  fetchStocks();
});

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.target));
});

document.getElementById("refresh-btn").addEventListener("click", fetchStocks);
document.getElementById("open-add-modal-btn").addEventListener("click", openCreateModal);
document.getElementById("close-modal-btn").addEventListener("click", closeModal);
modalEl.addEventListener("click", (event) => {
  if (event.target === modalEl) closeModal();
});

stockFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = formIdEl.value.trim();
  const payload = {
    name: formNameEl.value.trim(),
    quantite: Number(formQuantiteEl.value),
    duration: Number(formDurationEl.value)
  };

  try {
    const endpoint = id ? `${STOCK_API_URL}/${encodeURIComponent(id)}` : STOCK_API_URL;
    const method = id ? "PATCH" : "POST";
    const res = await fetch(endpoint, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    closeModal();
    showToast(id ? "Article mis à jour dans SQLite" : "Article ajouté dans SQLite");
    await fetchStocks();
  } catch (err) {
    showToast(`Erreur : ${err.message}`);
  }
});

deleteBtnEl.addEventListener("click", async () => {
  const id = formIdEl.value.trim();
  if (!id) return;

  try {
    const res = await fetch(`${STOCK_API_URL}/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    closeModal();
    showToast("Article supprimé de SQLite");
    await fetchStocks();
  } catch (err) {
    showToast(`Erreur : ${err.message}`);
  }
});

fetchStocks();
