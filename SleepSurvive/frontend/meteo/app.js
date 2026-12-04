// ===== Configuration =====
// URL du backend (surchargeable via ?api=https://votre-backend/api/meteo)
const DEFAULT_BACKEND_URL =
  window.location.protocol === "file:"
    ? "http://localhost:3010/api/meteo"
    : window.location.port === "3010"
      ? "/api/meteo"
      : `${window.location.protocol}//${window.location.hostname}:3010/api/meteo`;

const BACKEND_API_URL =
  new URLSearchParams(window.location.search).get("api") || DEFAULT_BACKEND_URL;

// Position de secours (Paris) si la géolocalisation est refusée ou échoue
const FALLBACK_POSITION = { lat: 48.8566, lon: 2.3522, label: "Paris (par défaut)" };

const WMO_LABELS = {
  0: "Ciel dégagé",
  1: "Principalement dégagé",
  2: "Partiellement nuageux",
  3: "Couvert",
  45: "Brouillard",
  48: "Brouillard givrant",
  51: "Bruine légère",
  53: "Bruine modérée",
  55: "Bruine dense",
  61: "Pluie faible",
  63: "Pluie modérée",
  65: "Pluie forte",
  71: "Neige faible",
  73: "Neige modérée",
  75: "Neige forte",
  80: "Averses faibles",
  81: "Averses modérées",
  82: "Averses violentes",
  95: "Orage",
  96: "Orage avec grêle",
  99: "Orage violent"
};

// ===== Géolocalisation =====
function getPosition() {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) {
      resolve({ ...FALLBACK_POSITION, reason: "Géolocalisation non supportée" });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          label: "Ma position"
        }),
      (err) => {
        const reasons = {
          1: "Autorisation refusée",
          2: "Position indisponible",
          3: "Délai dépassé"
        };
        resolve({ ...FALLBACK_POSITION, reason: reasons[err.code] || err.message });
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 }
    );
  });
}

function buildApiUrl(lat, lon) {
  const url = new URL(BACKEND_API_URL, window.location.href);
  url.searchParams.set("lat", lat);
  url.searchParams.set("lon", lon);
  return url.toString();
}

// ===== Icônes & formatage =====
function getWeatherIconSvg(code) {
  if (code === 0 || code === 1) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="4.5"></circle>
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"></path>
    </svg>`;
  }
  if (code >= 51 && code <= 82) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17.5 16H7a4 4 0 1 1 .8-7.92A5.5 5.5 0 0 1 18.5 10a3.5 3.5 0 0 1-1 6Z"></path>
      <path d="M9 19l-1 2M13 19l-1 2M17 19l-1 2"></path>
    </svg>`;
  }
  if (code >= 95) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17.5 15H7a4 4 0 1 1 .8-7.92A5.5 5.5 0 0 1 18.5 9a3.5 3.5 0 0 1-1 6Z"></path>
      <polyline points="13 14 10 19 14 19 11 23"></polyline>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <path d="M17.5 18H7a4.5 4.5 0 1 1 .9-8.91A5.5 5.5 0 0 1 18.5 11a3.5 3.5 0 0 1-1 7Z"></path>
  </svg>`;
}

function formatDayShort(isoDate) {
  const date = new Date(`${isoDate}T12:00:00`);
  return date.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "");
}

function formatDayFull(isoDate) {
  const date = new Date(`${isoDate}T12:00:00`);
  return date.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "short"
  });
}

function formatHour(isoDateTime) {
  const parts = String(isoDateTime).split("T");
  return parts[1] || isoDateTime;
}

function formatCoords(lat, lon) {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "O";
  return `${Math.abs(lat).toFixed(2)}°${ns}, ${Math.abs(lon).toFixed(2)}°${ew}`;
}

// ===== Rendu =====
function renderWeather(data, sourceLabel, positionLabel) {
  const { current, current_units, daily, daily_units } = data;
  const tempUnit = current_units?.temperature_2m || "°C";
  const windUnit = current_units?.wind_speed_10m || "km/h";
  const maxUnit = daily_units?.temperature_2m_max || "°C";
  const wmoCode = current.weather_code;
  const conditionText = WMO_LABELS[wmoCode] || `Code météo ${wmoCode}`;

  // En-tête & barre info
  document.getElementById("header-subtitle").textContent =
    `Météo · ${positionLabel} · ${data.timezone} (${data.timezone_abbreviation})`;
  document.getElementById("location-info").textContent =
    `${formatCoords(data.latitude, data.longitude)} · Alt. ${data.elevation} m`;
  document.getElementById("source-badge").textContent = sourceLabel;
  document.getElementById("tz-badge").textContent = data.timezone_abbreviation;

  // Carte principale
  document.getElementById("current-temp").textContent = current.temperature_2m;
  document.getElementById("current-temp-unit").textContent = tempUnit;
  document.getElementById("current-condition").textContent = `${conditionText} (WMO ${wmoCode})`;
  document.getElementById("current-meta").textContent =
    `Vent : ${current.wind_speed_10m} ${windUnit} · Relevé : ${formatHour(current.time)}`;
  document.getElementById("current-icon").innerHTML = getWeatherIconSvg(wmoCode);

  // Liste des jours
  const listEl = document.getElementById("forecast-list");
  listEl.innerHTML = "";

  daily.time.forEach((day, index) => {
    const tMin = daily.temperature_2m_min[index];
    const tMax = daily.temperature_2m_max[index];
    const spread = (tMax - tMin).toFixed(1);

    const li = document.createElement("li");
    li.className = `forecast-item${index === 0 ? " today" : ""}`;
    li.innerHTML = `
      <div class="forecast-left">
        <div class="day-circle">${formatDayShort(day)}</div>
        <div class="forecast-text">
          <span class="forecast-day">${formatDayFull(day)}</span>
          <span class="forecast-sub">Amplitude : ${spread} ${maxUnit}</span>
        </div>
      </div>
      <span class="temp-pill">${tMin}° / ${tMax}${maxUnit}</span>
    `;
    listEl.appendChild(li);
  });

  // Vue amplitudes semaine
  const barsEl = document.getElementById("temp-bars");
  barsEl.innerHTML = "";
  const globalMin = Math.min(...daily.temperature_2m_min);
  const globalMax = Math.max(...daily.temperature_2m_max);
  const totalRange = Math.max(globalMax - globalMin, 1);

  daily.time.forEach((day, index) => {
    const tMin = daily.temperature_2m_min[index];
    const tMax = daily.temperature_2m_max[index];
    const leftPct = ((tMin - globalMin) / totalRange) * 100;
    const widthPct = Math.max(((tMax - tMin) / totalRange) * 100, 8);

    const row = document.createElement("div");
    row.className = "bar-row";
    row.innerHTML = `
      <span class="bar-day">${formatDayShort(day)}</span>
      <div class="bar-track" aria-hidden="true">
        <div class="bar-fill" style="left: ${leftPct.toFixed(1)}%; width: ${widthPct.toFixed(1)}%;"></div>
      </div>
      <span class="bar-values">${tMin}° · ${tMax}°</span>
    `;
    barsEl.appendChild(row);
  });

  // Vue détails techniques
  const detailsGrid = document.getElementById("details-grid");
  const detailItems = [
    { label: "Position", value: positionLabel },
    { label: "Température", value: `${current.temperature_2m} ${tempUnit}` },
    { label: "Vent (10 m)", value: `${current.wind_speed_10m} ${windUnit}` },
    { label: "Code WMO", value: `${wmoCode} (${conditionText})` },
    { label: "Altitude", value: `${data.elevation} m` },
    { label: "Fuseau horaire", value: `${data.timezone}` },
    { label: "Intervalle", value: `${current.interval} s` },
    { label: "Latitude", value: `${data.latitude}` },
    { label: "Longitude", value: `${data.longitude}` },
    { label: "Endpoint API", value: BACKEND_API_URL }
  ];

  detailsGrid.innerHTML = detailItems
    .map(
      (item) => `
      <div class="detail-card">
        <span class="detail-label">${item.label}</span>
        <span class="detail-value">${item.value}</span>
      </div>`
    )
    .join("");

  // Vue JSON brut
  document.getElementById("json-output").textContent = JSON.stringify(data, null, 2);
}

function renderError(message) {
  document.getElementById("header-subtitle").textContent = "Backend inaccessible";
  document.getElementById("location-info").textContent = `Erreur sur ${BACKEND_API_URL}`;
  document.getElementById("source-badge").textContent = "Hors ligne";
  document.getElementById("current-temp").textContent = "--";
  document.getElementById("current-condition").textContent = "Impossible de joindre le backend";
  document.getElementById("current-meta").textContent = message;
  document.getElementById("forecast-list").innerHTML = "";
  document.getElementById("json-output").textContent = JSON.stringify(
    { error: message, endpoint: BACKEND_API_URL },
    null,
    2
  );
}

function setStatus(message) {
  document.getElementById("current-condition").textContent = message;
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

// ===== Chargement =====
async function loadWeather() {
  const refreshBtn = document.getElementById("refresh-btn");
  refreshBtn.classList.add("loading");

  try {
    setStatus("Localisation en cours…");
    const position = await getPosition();

    setStatus("Chargement de la météo…");
    const response = await fetch(buildApiUrl(position.lat, position.lon), {
      cache: "no-store"
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    const sourceHeader = response.headers.get("X-Weather-Source");
    const baseLabel = sourceHeader === "fallback" ? "Backend (secours)" : "Backend API";
    const sourceLabel = position.reason
      ? `${baseLabel} · ${position.reason}`
      : baseLabel;

    renderWeather(data, sourceLabel, position.label);
  } catch (error) {
    renderError(`Backend injoignable, lance "npm start" dans backend/ (${error.message})`);
  } finally {
    refreshBtn.classList.remove("loading");
  }
}

// ===== Événements =====
document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.target));
});

document.getElementById("toggle-details-btn").addEventListener("click", () => {
  switchView("view-details");
});

document.getElementById("refresh-btn").addEventListener("click", loadWeather);

loadWeather();