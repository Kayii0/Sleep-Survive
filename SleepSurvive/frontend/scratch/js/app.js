// Contrôleur principal UI, Boucle 2D, Classements et Vue Visiteur
(function () {
  'use strict';

  const { DedaleEngine } = window.DedaleEngine;
  const { loadLeaderboard, saveScore, resetLeaderboard, sortLeaderboard, LiveSync } = window.DedaleStorage;
  const { renderArena, renderPlan } = window.DedaleRenderer;
  const audio = new window.DedaleAudio();

  // Date du jour (identique à date.js de Sleep & Survive)
  const dateEl = document.querySelector('time.date');
  if (dateEl) {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
    dateEl.textContent = fmt.format(now);
    dateEl.dateTime = now.toISOString().slice(0, 10);
  }

  // Éléments DOM
  const canvas = document.getElementById('game-canvas');
  const planCanvas = document.getElementById('plan-canvas');
  const spectatorCanvas = document.getElementById('spectator-canvas');
  const overlay = document.getElementById('game-overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayDesc = document.getElementById('overlay-desc');
  const overlayStats = document.getElementById('overlay-stats');
  const btnOverlayPlay = document.getElementById('btn-overlay-play');
  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnAudio = document.getElementById('btn-audio');
  const inputPseudo = document.getElementById('input-pseudo');
  const inputRoom = document.getElementById('input-room');

  let selectedMode = 'solo';
  let currentSort = 'score';
  let engine = null;
  let rafId = null;
  let lastFrameTime = 0;
  let scoreSavedForRun = false;
  let lastBroadcast = 0;

  // États clavier & souris
  const keys = new Set();
  const touchState = { dx: 0, dy: 0, fire: false };
  let mouseAimAngle = null;
  let mouseFireQueued = false;

  const liveSync = new LiveSync({
    room: inputRoom ? inputRoom.value : 'DESERT-125',
    onSnapshot: (snap) => updateSpectatorView(snap),
    onRemoteInput: (inp) => {
      if (engine && engine.mode === 'online' && engine.players[1]) {
        engine._remoteInput = inp;
      }
    },
    onStatus: (msg) => {
      const el = document.getElementById('spectator-status');
      if (el) el.textContent = msg;
    }
  });

  // Navigation par onglets
  const tabBtns = document.querySelectorAll('.tab-btn');
  const panels = document.querySelectorAll('.panneau');
  function switchTab(name) {
    tabBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    panels.forEach((p) => {
      p.hidden = p.dataset.panel !== name;
    });
    if (name === 'classement') renderLeaderboard();
    if (name === 'visiteur') {
      const latest = liveSync.readLatestSnapshot();
      if (latest) updateSpectatorView(latest);
    }
  }
  tabBtns.forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

  // Sélection du mode
  const modeBtns = document.querySelectorAll('[data-mode]');
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMode = btn.dataset.mode;
      modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  });

  // Audio toggle
  function toggleAudio() {
    const next = audio.setEnabled(!audio.enabled);
    btnAudio.setAttribute('aria-pressed', String(next));
    btnAudio.textContent = next ? 'Son : ON' : 'Son : OFF';
  }
  btnAudio.addEventListener('click', toggleAudio);

  // Lancement / Redémarrage
  function startNewRun() {
    audio.ensureContext();
    audio.startAmbient();
    scoreSavedForRun = false;

    engine = new DedaleEngine({
      mode: selectedMode,
      pseudo: inputPseudo.value,
      onSound: (type, arg) => {
        if (typeof audio[type] === 'function') audio[type](arg);
      }
    });

    overlay.hidden = true;
    btnPause.disabled = false;
    btnPause.textContent = 'Pause';
    document.getElementById('hud-mode-label').textContent = selectedMode.toUpperCase();

    lastFrameTime = performance.now();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
    syncAllViews();
  }

  btnStart.addEventListener('click', startNewRun);
  btnOverlayPlay.addEventListener('click', startNewRun);

  btnPause.addEventListener('click', () => {
    if (!engine || (engine.status !== 'running' && engine.status !== 'paused')) return;
    if (engine.status === 'running') {
      engine.status = 'paused';
      btnPause.textContent = 'Reprendre';
      audio.stopAmbient();
    } else {
      engine.status = 'running';
      btnPause.textContent = 'Pause';
      audio.startAmbient();
      lastFrameTime = performance.now();
    }
  });

  // Saisie clavier
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
      e.preventDefault();
    }
    if (k === 'm') {
      toggleAudio();
      return;
    }
    keys.add(k);
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase());
  });

  // Visée souris + tir au clic sur le canvas
  canvas.addEventListener('mousemove', (e) => {
    if (!engine || !engine.players[0]) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;
    const p1 = engine.players[0];
    mouseAimAngle = Math.atan2(my - p1.y, mx - p1.x);
  });

  canvas.addEventListener('mousedown', (e) => {
    if (!engine || engine.status !== 'running') return;
    audio.ensureContext();
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;
    const p1 = engine.players[0];
    mouseAimAngle = Math.atan2(my - p1.y, mx - p1.x);
    mouseFireQueued = true;
  });

  // Contrôles mobiles : Joystick analogique virtuel + bouton Tirer
  const mobileControls = document.getElementById('mobile-controls');
  const btnToggleMobile = document.getElementById('btn-toggle-mobile');
  const joystickBase = document.getElementById('mobile-joystick');
  const joystickKnob = document.getElementById('mobile-joystick-knob');
  const mobileFireBtn = document.getElementById('mobile-fire-btn');

  if (btnToggleMobile && mobileControls) {
    btnToggleMobile.addEventListener('click', () => {
      const visible = mobileControls.classList.toggle('force-visible');
      btnToggleMobile.setAttribute('aria-pressed', String(visible));
    });
  }

  if (joystickBase && joystickKnob) {
    let activePointerId = null;
    const maxRadius = 36;

    const resetJoystick = () => {
      activePointerId = null;
      touchState.dx = 0;
      touchState.dy = 0;
      joystickKnob.style.transform = 'translate(0px, 0px)';
    };

    const updateJoystick = (clientX, clientY) => {
      const rect = joystickBase.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let ox = clientX - cx;
      let oy = clientY - cy;
      const dist = Math.hypot(ox, oy);
      if (dist > maxRadius) {
        ox = (ox / dist) * maxRadius;
        oy = (oy / dist) * maxRadius;
      }
      joystickKnob.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`;

      const normX = ox / maxRadius;
      const normY = oy / maxRadius;
      if (Math.hypot(normX, normY) < 0.16) {
        touchState.dx = 0;
        touchState.dy = 0;
      } else {
        touchState.dx = normX;
        touchState.dy = normY;
        mouseAimAngle = Math.atan2(normY, normX);
      }
    };

    joystickBase.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.ensureContext();
      activePointerId = e.pointerId;
      if (joystickBase.setPointerCapture) {
        try { joystickBase.setPointerCapture(e.pointerId); } catch {}
      }
      updateJoystick(e.clientX, e.clientY);
    });

    joystickBase.addEventListener('pointermove', (e) => {
      if (activePointerId !== e.pointerId) return;
      e.preventDefault();
      updateJoystick(e.clientX, e.clientY);
    });

    joystickBase.addEventListener('pointerup', (e) => {
      if (activePointerId === e.pointerId) resetJoystick();
    });
    joystickBase.addEventListener('pointercancel', resetJoystick);
  }

  if (mobileFireBtn) {
    const startFire = (e) => {
      e.preventDefault();
      audio.ensureContext();
      touchState.fire = true;
      mobileFireBtn.classList.add('actif');
    };
    const stopFire = () => {
      touchState.fire = false;
      mobileFireBtn.classList.remove('actif');
    };
    mobileFireBtn.addEventListener('pointerdown', startFire);
    mobileFireBtn.addEventListener('pointerup', stopFire);
    mobileFireBtn.addEventListener('pointercancel', stopFire);
    mobileFireBtn.addEventListener('pointerleave', stopFire);
  }

  function collectInputs() {
    let dx1 = touchState.dx;
    let dy1 = touchState.dy;
    if (keys.has('q') || keys.has('a')) dx1 -= 1;
    if (keys.has('d')) dx1 += 1;
    if (keys.has('z') || keys.has('w')) dy1 -= 1;
    if (keys.has('s')) dy1 += 1;

    // En mode solo/chaos/online, les flèches contrôlent aussi J1
    if (selectedMode !== 'duo') {
      if (keys.has('arrowleft')) dx1 -= 1;
      if (keys.has('arrowright')) dx1 += 1;
      if (keys.has('arrowup')) dy1 -= 1;
      if (keys.has('arrowdown')) dy1 += 1;
    }

    const fire1 = keys.has(' ') || touchState.fire || mouseFireQueued;
    mouseFireQueued = false;

    const inp1 = { dx: dx1, dy: dy1, fire: fire1, aimAngle: mouseAimAngle };

    let dx2 = 0;
    let dy2 = 0;
    if (selectedMode === 'duo') {
      if (keys.has('arrowleft')) dx2 -= 1;
      if (keys.has('arrowright')) dx2 += 1;
      if (keys.has('arrowup')) dy2 -= 1;
      if (keys.has('arrowdown')) dy2 += 1;
    }
    const fire2 = selectedMode === 'duo' && (keys.has('enter') || keys.has('shift'));
    const inp2 = selectedMode === 'online' && engine?._remoteInput ? engine._remoteInput : { dx: dx2, dy: dy2, fire: fire2 };

    return [inp1, inp2];
  }

  function loop(now) {
    const dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;

    if (engine && engine.status === 'running') {
      const inputs = collectInputs();
      engine.step(dt, inputs);
      syncAllViews(now);

      if (engine.status === 'won' || engine.status === 'lost') {
        handleRunFinished();
      }
    }

    rafId = requestAnimationFrame(loop);
  }

  function syncAllViews(now = performance.now()) {
    if (!engine) return;
    const snap = engine.getSnapshot();
    renderArena(canvas, snap, now);
    renderPlan(planCanvas, snap);
    updateTelemetry(snap);

    if (now - lastBroadcast > 120) {
      lastBroadcast = now;
      liveSync.publishSnapshot(snap);
    }
  }

  function updateTelemetry(snap) {
    const p1 = snap.players[0];
    document.getElementById('hud-score').textContent = `SCORE : ${p1.score}`;
    document.getElementById('hud-timer').textContent = `CHRONO : ${snap.timeLeft.toFixed(1)} s`;
    document.getElementById('hud-day').textContent = `JOUR : ${snap.day} / 125`;
    document.getElementById('expedition-status').textContent =
      `Expédition Désert · ${snap.day} / 125 jours · O₂ ${Math.round(p1.o2)} % · ${p1.bpm} bpm`;

    // O₂
    const o2Val = Math.round(p1.o2);
    document.getElementById('stat-o2').textContent = o2Val;
    document.getElementById('o2-bar').style.width = `${o2Val}%`;
    document.getElementById('o2-state').textContent = o2Val <= 25 ? 'CRITIQUE' : o2Val <= 50 ? 'BAS' : 'NOMINAL';

    // BPM + courbe SVG
    document.getElementById('stat-bpm').textContent = p1.bpm;
    const minB = Math.min(...p1.bpmHistory);
    const maxB = Math.max(...p1.bpmHistory);
    document.getElementById('bpm-bounds').textContent = `Min ${minB} · Max ${maxB}`;
    const pts = p1.bpmHistory.map((v, i) => {
      const x = (i * 260) / Math.max(1, p1.bpmHistory.length - 1);
      const y = 48 - ((v - 55) / 125) * 42;
      return `${x.toFixed(1)},${Math.max(4, Math.min(50, y)).toFixed(1)}`;
    });
    document.getElementById('bpm-trace').setAttribute('points', pts.join(' '));

    // Compteurs
    document.getElementById('stat-clicks').textContent = p1.clicks;
    document.getElementById('stat-doors').textContent = p1.doorsPassed;
    document.getElementById('stat-walls').textContent = p1.wallsDestroyed;
    document.getElementById('stat-bots').textContent = p1.botsEliminated;
    const acc = p1.shotsFired > 0 ? Math.round((p1.shotsHit / p1.shotsFired) * 100) : 0;
    document.getElementById('stat-accuracy').textContent = `Précision ${acc} %`;

    // Effets actifs
    const effBox = document.getElementById('active-effects');
    const badges = [];
    if (p1.shield) badges.push('Bouclier Sable');
    if (p1.effects.tripleShot > 0) badges.push(`Tir Triple ${Math.ceil(p1.effects.tripleShot)}s`);
    if (p1.effects.pierceShot > 0) badges.push(`Perforant ${Math.ceil(p1.effects.pierceShot)}s`);
    if (p1.effects.ricochetShot > 0) badges.push(`Ricochet ${Math.ceil(p1.effects.ricochetShot)}s`);
    if (p1.effects.speedBoost > 0) badges.push(`Turbo ${Math.ceil(p1.effects.speedBoost)}s`);
    if (p1.effects.radarReveal > 0) badges.push(`Radar ${Math.ceil(p1.effects.radarReveal)}s`);
    if (p1.effects.invertControls > 0) badges.push(`⚠ Cmd Inversées ${Math.ceil(p1.effects.invertControls)}s`);
    if (p1.effects.jamControls > 0) badges.push(`⚠ Cmd Bloquées`);
    if (p1.effects.invertPoints > 0) badges.push(`⚠ Pts Inversés ${Math.ceil(p1.effects.invertPoints)}s`);
    if (badges.length === 0) badges.push('Laser Standard');
    effBox.innerHTML = badges.map((b) => `<span class="effet-badge">${b}</span>`).join('');

    // Séquence de portes
    const seqSlots = document.querySelectorAll('#door-sequence .sequence-slot');
    seqSlots.forEach((slot, i) => {
      slot.textContent = p1.sequence[i] || '—';
    });

    // Journal
    const logUl = document.getElementById('event-log');
    logUl.innerHTML = snap.events.slice(0, 8).map((ev) => `<li>[${ev.time}s] ${ev.text}</li>`).join('');
  }

  function handleRunFinished() {
    btnPause.disabled = true;
    audio.stopAmbient();
    const snap = engine.getSnapshot();

    if (!scoreSavedForRun) {
      scoreSavedForRun = true;
      saveScore(snap.summary);
      // Tentative asynchrone vers serveur optionnel si actif
      if (window.location.protocol.startsWith('http')) {
        fetch('/api/leaderboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(snap.summary)
        }).catch(() => {});
      }
    }

    overlayTitle.textContent = snap.status === 'won' ? 'Expédition Réussie · Jour 125 !' : 'Expédition Interrompue';
    overlayDesc.textContent = snap.outcomeReason;
    overlayStats.hidden = false;
    const p1 = snap.players[0];
    overlayStats.innerHTML = `
      <div class="overlay-stat">Score final<strong>${p1.score}</strong></div>
      <div class="overlay-stat">Portes / Combos<strong>${p1.doorsPassed} / ${p1.combosTriggered}</strong></div>
      <div class="overlay-stat">Clics / Murs cassés<strong>${p1.clicks} / ${p1.wallsDestroyed}</strong></div>
      <div class="overlay-stat">O₂ / BPM final<strong>${Math.round(p1.o2)} % · ${p1.bpm} bpm</strong></div>
    `;
    btnOverlayPlay.textContent = 'Rejouer une expédition';
    overlay.hidden = false;
  }

  // Classements
  function renderLeaderboard() {
    const records = sortLeaderboard(loadLeaderboard(), currentSort);
    const tbody = document.getElementById('leaderboard-body');
    tbody.innerHTML = records
      .slice(0, 20)
      .map(
        (r, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${r.pseudo}</strong></td>
        <td>${String(r.mode).toUpperCase()}</td>
        <td>${r.score}</td>
        <td>${r.doors}</td>
        <td>${r.clicks}</td>
        <td>${r.day} / 125</td>
        <td>${r.o2} % · ${r.bpm} bpm</td>
        <td>${Number(r.time).toFixed(1)} s</td>
        <td>${r.won ? 'Sortie' : 'Désert'}</td>
      </tr>`
      )
      .join('');
  }

  document.querySelectorAll('[data-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentSort = btn.dataset.sort;
      document.querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      renderLeaderboard();
    });
  });

  document.getElementById('btn-reset-scores').addEventListener('click', () => {
    resetLeaderboard();
    renderLeaderboard();
  });

  // Vue Visiteur
  function updateSpectatorView(snap) {
    if (!snap || !snap.players || !snap.players[0]) return;
    renderArena(spectatorCanvas, snap, performance.now());
    const p1 = snap.players[0];
    document.getElementById('spec-pseudo').textContent = p1.pseudo;
    document.getElementById('spec-mode').textContent = snap.mode.toUpperCase();
    document.getElementById('spec-score').textContent = `Score : ${p1.score} · Jour ${snap.day}/125`;
    document.getElementById('spec-o2').textContent = `${Math.round(p1.o2)} %`;
    document.getElementById('spec-bpm').textContent = `${p1.bpm} bpm`;
    document.getElementById('spec-clicks').textContent = p1.clicks;
    document.getElementById('spec-doors').textContent = p1.doorsPassed;
    document.getElementById('spec-log').innerHTML = snap.events
      .slice(0, 8)
      .map((ev) => `<li>[${ev.time}s] ${ev.text}</li>`)
      .join('');
  }

  if (inputRoom) {
    inputRoom.addEventListener('change', () => liveSync.setRoom(inputRoom.value));
  }

  document.getElementById('btn-copy-spectate').addEventListener('click', () => {
    const url = new URL(window.location.href);
    url.searchParams.set('spectate', '1');
    url.searchParams.set('room', inputRoom.value || 'DESERT-125');
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url.toString()).catch(() => {});
    }
    document.getElementById('spectator-status').textContent = `Lien visiteur prêt : ${url.toString()}`;
  });

  // Ouverture directe en mode visiteur via ?spectate=1
  const params = new URLSearchParams(window.location.search);
  if (params.get('room') && inputRoom) {
    inputRoom.value = params.get('room');
    liveSync.setRoom(inputRoom.value);
  }
  if (params.get('spectate') === '1') {
    switchTab('visiteur');
  }

  // Rendu initial du plateau en aperçu
  engine = new DedaleEngine({ mode: 'solo', pseudo: inputPseudo.value, seed: 125 });
  engine.status = 'paused';
  syncAllViews();
  renderLeaderboard();
})();
