(function () {
  const { WEAPON_MODES, DOOR_GLYPHS } = window.DedaleConstants;
  const { GameSimulation } = window.DedaleSimulation;
  const audio = window.DesertAudio;

  // DOM Elements
  const canvas = document.getElementById('gameCanvas');
  const renderer = new window.DedaleRenderer(canvas);

  const pseudoInput = document.getElementById('pseudoInput');
  const pseudo2Input = document.getElementById('pseudo2Input');
  const botCountSelect = document.getElementById('botCountSelect');
  const botCountWrap = document.getElementById('botCountWrap');
  const launchGameBtn = document.getElementById('launchGameBtn');
  const toggleStormBtn = document.getElementById('toggleStormBtn');
  const toggleSoundBtn = document.getElementById('toggleSoundBtn');
  const toggleMusicBtn = document.getElementById('toggleMusicBtn');
  const toggleTouchBtn = document.getElementById('toggleTouchBtn');
  const toggleFocusBtn = document.getElementById('toggleFocusBtn');
  const arenaSection = document.getElementById('arenaSection');
  const touchControls = document.getElementById('touchControls');
  const touchJoystick = document.getElementById('touchJoystick');
  const joystickThumb = document.getElementById('joystickThumb');
  const touchFireBtn = document.getElementById('touchFireBtn');

  const modeTabs = document.getElementById('modeTabs');
  const local2pBar = document.getElementById('local2pBar');
  const onlineBar = document.getElementById('onlineBar');
  const spectateBar = document.getElementById('spectateBar');

  const createRoomBtn = document.getElementById('createRoomBtn');
  const joinCodeInput = document.getElementById('joinCodeInput');
  const joinRoomBtn = document.getElementById('joinRoomBtn');
  const onlineRoomInfo = document.getElementById('onlineRoomInfo');
  const startOnlineBtn = document.getElementById('startOnlineBtn');

  const spectateCodeInput = document.getElementById('spectateCodeInput');
  const spectateJoinBtn = document.getElementById('spectateJoinBtn');
  const spectateInfo = document.getElementById('spectateInfo');

  const hudTimer = document.getElementById('hudTimer');
  const hudScore = document.getElementById('hudScore');
  const hudDoors = document.getElementById('hudDoors');
  const hudClicks = document.getElementById('hudClicks');
  const hudMutation = document.getElementById('hudMutation');
  const hudSequence = document.getElementById('hudSequence');
  const effectsStrip = document.getElementById('effectsStrip');
  const currentRoomCodeEl = document.getElementById('currentRoomCode');
  const copySpectateLinkBtn = document.getElementById('copySpectateLinkBtn');

  const bioStatusPill = document.getElementById('bioStatusPill');
  const bioBpm = document.getElementById('bioBpm');
  const bioSpo2 = document.getElementById('bioSpo2');
  const bioFatigue = document.getElementById('bioFatigue');
  const bioPsycho = document.getElementById('bioPsycho');
  const hudWeapon = document.getElementById('hudWeapon');
  const eventLog = document.getElementById('eventLog');
  const liveRoomsList = document.getElementById('liveRoomsList');
  const refreshRoomsBtn = document.getElementById('refreshRoomsBtn');

  const lbTabs = document.getElementById('lbTabs');
  const lbTableBody = document.getElementById('lbTableBody');

  const reportModal = document.getElementById('reportModal');
  const reportTitle = document.getElementById('reportTitle');
  const reportBody = document.getElementById('reportBody');
  const closeReportBtn = document.getElementById('closeReportBtn');
  const reportCloseOkBtn = document.getElementById('reportCloseOkBtn');
  const reportReplayBtn = document.getElementById('reportReplayBtn');

  // App State
  let socket = null;
  let currentMode = 'solo'; // 'solo' | 'local2p' | 'online' | 'spectate'
  let localSim = null;
  let activeSnapshot = null;
  let focusPlayerId = 'p1';
  let activeRoomCode = null;
  let isOnlineHost = false;
  let stormActive = false;
  let currentLbKey = 'byScore';
  let latestLeaderboards = null;
  let lastFrameTime = performance.now();
  let lastRelayPush = 0;
  let lastOnlineInputPush = 0;
  let reportShownForRun = false;

  // Input Tracking
  const keys = new Set();
  const mouse = { x: 420, y: 270, down: false, clicksPending: 0 };
  let p2AimAngle = 0;
  let p2ClicksPending = 0;
  let aimSource = 'mouse'; // 'mouse' | 'touch'
  let touchAimAngle = 0;
  let touchShoot = false;
  let touchModePref = 'auto'; // 'auto' | 'on' | 'off'
  const joyState = { active: false, pointerId: null, x: 0, y: 0 };

  // ---- LocalStorage Fallback for Leaderboards (when opened without Node server) ----
  const LS_LB_KEY = 'dedale_sleep_survive_lb_v2';

  function readLocalEntries() {
    try {
      const raw = localStorage.getItem(LS_LB_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (_) {}
    return [];
  }

  function buildLocalLeaderboards(entries) {
    const top = (arr, cmp) => arr.slice().sort(cmp).slice(0, 15);
    return {
      byScore: top(entries, (a, b) => b.score - a.score || a.elapsedMs - b.elapsedMs),
      byDoors: top(entries, (a, b) => b.doorsCrossed - a.doorsCrossed || b.score - a.score),
      byClicks: top(entries, (a, b) => b.clicks - a.clicks || b.score - a.score),
      bySpeed: top(entries.filter((e) => e.extracted), (a, b) => a.elapsedMs - b.elapsedMs || b.score - a.score),
      byWalls: top(entries, (a, b) => b.wallsDestroyed - a.wallsDestroyed || b.score - a.score),
      byPsycho: top(entries, (a, b) => b.psychoScore - a.psychoScore || b.score - a.score)
    };
  }

  function saveLocalEntry(entry) {
    const entries = readLocalEntries();
    entries.push(entry);
    const trimmed = entries.slice(-100);
    try {
      localStorage.setItem(LS_LB_KEY, JSON.stringify(trimmed));
    } catch (_) {}
    latestLeaderboards = buildLocalLeaderboards(trimmed);
    renderLeaderboard();
  }

  // ---- Logging & Formatting ----
  function addLog(text, cls = '') {
    const li = document.createElement('li');
    if (cls) li.className = cls;
    li.textContent = text;
    eventLog.prepend(li);
    while (eventLog.children.length > 24) {
      eventLog.removeChild(eventLog.lastChild);
    }
  }

  function formatTime(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // ---- Mode Switching ----
  function setMode(mode) {
    currentMode = mode;
    modeTabs.querySelectorAll('.onglet-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    local2pBar.classList.toggle('hidden', mode !== 'local2p');
    onlineBar.classList.toggle('hidden', mode !== 'online');
    spectateBar.classList.toggle('hidden', mode !== 'spectate');
    botCountWrap.classList.toggle('hidden', mode === 'spectate');
    launchGameBtn.classList.toggle('hidden', mode === 'online' || mode === 'spectate');

    if (mode === 'online' || mode === 'spectate') {
      if (localSim) {
        localSim.status = 'finished';
        localSim = null;
      }
      if (!socket) {
        const msg = 'Serveur Node.js / Socket.IO non détecté (mode aperçu local). Lance "npm start" pour activer le multijoueur en ligne.';
        onlineRoomInfo.textContent = msg;
        spectateInfo.textContent = msg;
      }
    } else if (socket && activeRoomCode) {
      socket.emit('room:leave');
      activeRoomCode = null;
      isOnlineHost = false;
      currentRoomCodeEl.textContent = '—';
    }
  }

  modeTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.onglet-btn');
    if (!btn) return;
    btn.blur();
    setMode(btn.dataset.mode);
  });

  // ---- Environment & Audio Toggles ----
  toggleStormBtn.addEventListener('click', () => {
    stormActive = !stormActive;
    toggleStormBtn.textContent = stormActive ? 'Tempête : On' : 'Tempête : Off';
    toggleStormBtn.blur();
  });

  toggleSoundBtn.addEventListener('click', () => {
    audio.setMuted(!audio.muted);
    toggleSoundBtn.textContent = audio.muted ? 'Son : Muet' : 'Son : On';
    toggleSoundBtn.blur();
  });

  toggleMusicBtn.addEventListener('click', () => {
    audio.setMusicEnabled(!audio.musicEnabled);
    toggleMusicBtn.textContent = audio.musicEnabled ? 'Synthé : On' : 'Synthé : Off';
    toggleMusicBtn.blur();
  });

  if (toggleTouchBtn) {
    toggleTouchBtn.addEventListener('click', () => {
      touchModePref = touchModePref === 'auto' ? 'on' : touchModePref === 'on' ? 'off' : 'auto';
      touchControls.classList.toggle('force-visible', touchModePref === 'on');
      touchControls.classList.toggle('force-hidden', touchModePref === 'off');
      toggleTouchBtn.textContent =
        touchModePref === 'on' ? 'Tactile : On' : touchModePref === 'off' ? 'Tactile : Off' : 'Tactile : Auto';
      toggleTouchBtn.blur();
    });
  }

  if (toggleFocusBtn) {
    toggleFocusBtn.addEventListener('click', () => {
      const active = document.body.classList.toggle('arena-focus');
      toggleFocusBtn.textContent = active ? '✕ Quitter Focus' : '⛶ Mode Focus Mobile';
      toggleFocusBtn.blur();
      resizeCanvasForViewport();
    });
  }

  function resizeCanvasForViewport() {
    const isMobile = window.innerWidth <= 720;
    const targetW = isMobile ? 480 : 840;
    const targetH = isMobile ? 360 : 540;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      mouse.x = targetW / 2;
      mouse.y = targetH / 2;
    }
  }
  window.addEventListener('resize', resizeCanvasForViewport);

  // ---- Launch Solo / Local 2P ----
  function startLocalGame() {
    audio.init();
    audio.startMusic();
    reportShownForRun = false;
    reportModal.classList.add('hidden');

    const botCount = Number(botCountSelect.value) || 0;
    const pseudo1 = pseudoInput.value.trim() || 'Éclaireur-01';
    localSim = new GameSimulation({ mode: currentMode, botCount });
    localSim.addPlayer('p1', pseudo1, 0);
    focusPlayerId = 'p1';

    if (currentMode === 'local2p') {
      const pseudo2 = pseudo2Input.value.trim() || 'Binôme-02';
      localSim.addPlayer('p2', pseudo2, 1);
    }

    activeSnapshot = localSim.getSnapshot();
    addLog(`Test lancé (${currentMode === 'local2p' ? '2 Joueurs Local' : 'Solo vs Bots'}). Cap vers le sas OASIS !`);
    if (window.innerWidth <= 720 && arenaSection && arenaSection.scrollIntoView) {
      arenaSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    if (socket) {
      socket.emit('relay:register', { pseudo: pseudo1, mode: currentMode }, (res) => {
        if (res && res.ok) {
          activeRoomCode = res.roomCode;
          currentRoomCodeEl.textContent = res.roomCode;
        }
      });
    } else {
      currentRoomCodeEl.textContent = 'LOCAL';
    }
  }

  launchGameBtn.addEventListener('click', () => {
    launchGameBtn.blur();
    startLocalGame();
  });
  reportReplayBtn.addEventListener('click', () => {
    reportModal.classList.add('hidden');
    if (currentMode === 'online' && isOnlineHost && socket && activeRoomCode) {
      socket.emit('room:start', { roomCode: activeRoomCode });
    } else {
      if (currentMode === 'spectate') setMode('solo');
      startLocalGame();
    }
  });

  // ---- Online Socket.IO Room Controls (activated when Node server is present) ----
  function spectateRoom(code) {
    if (!socket) return;
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return;
    setMode('spectate');
    spectateCodeInput.value = clean;
    socket.emit('room:spectate', { roomCode: clean }, (res) => {
      if (res && res.ok) {
        localSim = null;
        activeRoomCode = res.roomCode;
        currentRoomCodeEl.textContent = res.roomCode;
        spectateInfo.textContent = `Vue Visiteur active sur ${res.roomCode}`;
        addLog(`Observation en direct de la salle ${res.roomCode}.`);
      } else {
        spectateInfo.textContent = (res && res.error) || 'Salle introuvable.';
      }
    });
  }

  function setupSocket(ioLib) {
    socket = ioLib();

    socket.on('room:lobby', (summary) => {
      if (currentMode === 'online' && summary.code === activeRoomCode) {
        onlineRoomInfo.textContent = `Salle ${summary.code} · Joueurs (${summary.playerCount}/4): ${summary.players.join(', ')} · Visiteurs: ${summary.spectatorCount}`;
      }
    });

    socket.on('room:started', () => {
      reportShownForRun = false;
      reportModal.classList.add('hidden');
      focusPlayerId = socket.id;
      addLog('Partie multijoueur démarrée !', 'combo');
    });

    socket.on('room:state', ({ snapshot, events }) => {
      if (localSim) return;
      activeSnapshot = snapshot;
      if (currentMode === 'online') {
        focusPlayerId = socket.id;
      } else if (currentMode === 'spectate' && snapshot.players && snapshot.players.length > 0) {
        focusPlayerId = snapshot.players[0].id;
      }
      handleIncomingEvents(events);
      if (snapshot.status === 'finished' && !reportShownForRun) {
        reportShownForRun = true;
        showEndReport(snapshot, currentMode !== 'spectate');
      }
    });

    socket.on('room:closed', ({ reason }) => {
      addLog(reason || 'Salle fermée.', 'danger');
      if (currentMode === 'spectate') {
        spectateInfo.textContent = reason || 'Partie terminée / fermée.';
      }
    });

    socket.on('rooms:list', renderLiveRooms);
    socket.on('leaderboards:updated', (data) => {
      latestLeaderboards = data;
      renderLeaderboard();
    });

    const urlParams = new URLSearchParams(window.location.search);
    const specParam = urlParams.get('spectate');
    if (specParam) {
      spectateRoom(specParam);
    }
  }

  createRoomBtn.addEventListener('click', () => {
    if (!socket) return;
    audio.init();
    const pseudo = pseudoInput.value.trim() || 'Agent-1';
    const botCount = Number(botCountSelect.value) || 0;
    socket.emit('room:create', { pseudo, botCount }, (res) => {
      if (res && res.ok) {
        localSim = null;
        activeRoomCode = res.roomCode;
        isOnlineHost = true;
        currentRoomCodeEl.textContent = res.roomCode;
        onlineRoomInfo.textContent = `Salle ${res.roomCode} créée (en attente)`;
        startOnlineBtn.classList.remove('hidden');
        addLog(`Salle En Ligne ${res.roomCode} ouverte.`);
      }
    });
  });

  joinRoomBtn.addEventListener('click', () => {
    if (!socket) return;
    audio.init();
    const code = joinCodeInput.value.trim().toUpperCase();
    const pseudo = pseudoInput.value.trim() || 'Agent-2';
    if (!code) return;
    socket.emit('room:join', { roomCode: code, pseudo }, (res) => {
      if (res && res.ok) {
        localSim = null;
        reportShownForRun = false;
        focusPlayerId = socket.id;
        activeRoomCode = res.roomCode;
        isOnlineHost = res.isHost;
        currentRoomCodeEl.textContent = res.roomCode;
        onlineRoomInfo.textContent = `Connecté à ${res.roomCode}`;
        startOnlineBtn.classList.toggle('hidden', !isOnlineHost);
        addLog(`Rejoint la salle ${res.roomCode}.`);
      } else {
        onlineRoomInfo.textContent = (res && res.error) || 'Erreur de connexion.';
      }
    });
  });

  startOnlineBtn.addEventListener('click', () => {
    if (!socket || !activeRoomCode) return;
    audio.init();
    audio.startMusic();
    reportShownForRun = false;
    socket.emit('room:start', { roomCode: activeRoomCode });
  });

  spectateJoinBtn.addEventListener('click', () => {
    spectateRoom(spectateCodeInput.value);
  });

  refreshRoomsBtn.addEventListener('click', () => {
    if (!window.location.protocol.startsWith('http')) {
      renderLiveRooms([]);
      return;
    }
    fetch('api/rooms')
      .then((r) => r.json())
      .then((d) => renderLiveRooms(d.rooms || []))
      .catch(() => renderLiveRooms([]));
  });

  function renderLiveRooms(rooms) {
    if (!rooms || rooms.length === 0) {
      liveRoomsList.innerHTML = '<p style="font:400 0.82rem var(--mono);">Aucune partie en ligne active pour le moment.</p>';
      return;
    }
    liveRoomsList.innerHTML = '';
    for (const r of rooms) {
      const div = document.createElement('div');
      div.className = 'salle-item';
      div.innerHTML = `
        <div>
          <strong>${escapeHtml(r.code)}</strong> <small>(${escapeHtml(r.type)})</small><br>
          <small>${escapeHtml(r.players.join(', '))} · ${r.spectatorCount} visiteur(s)</small>
        </div>
        <button class="btn-sable btn-petit" type="button">Observer</button>
      `;
      div.querySelector('button').onclick = () => {
        if (socket) {
          setMode('spectate');
          spectateCodeInput.value = r.code;
          spectateJoinBtn.click();
        }
      };
      liveRoomsList.appendChild(div);
    }
  }

  copySpectateLinkBtn.addEventListener('click', () => {
    copySpectateLinkBtn.blur();
    if (!socket || !activeRoomCode || activeRoomCode === 'LOCAL') {
      copySpectateLinkBtn.textContent = 'Serveur Node requis';
      setTimeout(() => (copySpectateLinkBtn.textContent = 'Copier lien visiteur'), 1800);
      return;
    }
    const base = window.location.href.split('?')[0];
    const url = `${base}?spectate=${activeRoomCode}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => {
          copySpectateLinkBtn.textContent = 'Lien copié !';
          setTimeout(() => (copySpectateLinkBtn.textContent = 'Copier lien visiteur'), 1800);
        })
        .catch(() => {});
    }
  });

  // ---- Input Listeners ----
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    const code = e.code;
    const gameRunning = (localSim && localSim.status === 'running') || (currentMode === 'online' && activeSnapshot && activeSnapshot.status === 'running');
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code) || (gameRunning && code === 'Enter')) {
      e.preventDefault();
    }
    if (!e.repeat) {
      if (code === 'Space') mouse.clicksPending += 1;
      if (code === 'Enter' || code === 'ControlRight' || code === 'ShiftRight') p2ClicksPending += 1;
    }
    keys.add(code);
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    mouse.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    aimSource = 'mouse';
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
      mouse.down = true;
      mouse.clicksPending += 1;
      aimSource = 'mouse';
      audio.init();
    }
  });

  window.addEventListener('mouseup', () => {
    mouse.down = false;
  });

  window.addEventListener('blur', () => {
    keys.clear();
    mouse.down = false;
    resetJoystick();
    touchShoot = false;
    if (touchFireBtn) touchFireBtn.classList.remove('appui');
  });

  // ---- Contrôles Tactiles : Joystick directionnel + Bouton Tirer ----
  function resetJoystick() {
    joyState.active = false;
    joyState.pointerId = null;
    joyState.x = 0;
    joyState.y = 0;
    if (joystickThumb) joystickThumb.style.transform = 'translate(0px, 0px)';
  }

  function updateJoystickFromPointer(e) {
    if (!touchJoystick) return;
    const base = touchJoystick.querySelector('.joystick-base');
    const rect = base ? base.getBoundingClientRect() : touchJoystick.getBoundingClientRect();
    const radius = rect.width > 0 ? rect.width / 2 : 54;
    const cx = rect.left + radius;
    const cy = rect.top + (rect.height > 0 ? rect.height / 2 : radius);
    const maxDist = Math.max(24, radius - 18);

    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxDist) {
      dx = (dx / dist) * maxDist;
      dy = (dy / dist) * maxDist;
    }

    if (joystickThumb) {
      joystickThumb.style.transform = `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`;
    }

    const nx = dx / maxDist;
    const ny = dy / maxDist;
    const mag = Math.hypot(nx, ny);
    if (mag > 0.14) {
      joyState.x = nx;
      joyState.y = ny;
      aimSource = 'touch';
      touchAimAngle = Math.atan2(ny, nx);
    } else {
      joyState.x = 0;
      joyState.y = 0;
    }
  }

  if (touchJoystick) {
    touchJoystick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.init();
      joyState.active = true;
      joyState.pointerId = e.pointerId;
      if (touchJoystick.setPointerCapture) {
        try { touchJoystick.setPointerCapture(e.pointerId); } catch (_) {}
      }
      updateJoystickFromPointer(e);
    });

    touchJoystick.addEventListener('pointermove', (e) => {
      if (!joyState.active || e.pointerId !== joyState.pointerId) return;
      e.preventDefault();
      updateJoystickFromPointer(e);
    });

    const endJoy = (e) => {
      if (e.pointerId !== joyState.pointerId) return;
      resetJoystick();
    };
    touchJoystick.addEventListener('pointerup', endJoy);
    touchJoystick.addEventListener('pointercancel', endJoy);
  }

  if (touchFireBtn) {
    touchFireBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.init();
      touchShoot = true;
      mouse.clicksPending += 1;
      touchFireBtn.classList.add('appui');
      if (touchFireBtn.setPointerCapture) {
        try { touchFireBtn.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });
    const endFire = () => {
      touchShoot = false;
      touchFireBtn.classList.remove('appui');
    };
    touchFireBtn.addEventListener('pointerup', endFire);
    touchFireBtn.addEventListener('pointercancel', endFire);
  }

  function gatherP1Input(player) {
    const up = keys.has('KeyW') || keys.has('KeyZ') || (currentMode !== 'local2p' && keys.has('ArrowUp'));
    const down = keys.has('KeyS') || (currentMode !== 'local2p' && keys.has('ArrowDown'));
    const left = keys.has('KeyA') || keys.has('KeyQ') || (currentMode !== 'local2p' && keys.has('ArrowLeft'));
    const right = keys.has('KeyD') || (currentMode !== 'local2p' && keys.has('ArrowRight'));
    const shoot = mouse.down || touchShoot || keys.has('Space');

    let aimAngle = touchAimAngle;
    if (aimSource !== 'touch' && player) {
      const worldMouseX = mouse.x + renderer.camX;
      const worldMouseY = mouse.y + renderer.camY;
      aimAngle = Math.atan2(worldMouseY - player.y, worldMouseX - player.x);
    }

    const clicksDelta = mouse.clicksPending;
    mouse.clicksPending = 0;
    return {
      up,
      down,
      left,
      right,
      moveX: joyState.x,
      moveY: joyState.y,
      shoot,
      aimAngle,
      clicksDelta
    };
  }

  function gatherP2Input() {
    const up = keys.has('ArrowUp');
    const down = keys.has('ArrowDown');
    const left = keys.has('ArrowLeft');
    const right = keys.has('ArrowRight');
    const shoot = keys.has('Enter') || keys.has('ControlRight') || keys.has('ShiftRight');

    const mx = (right ? 1 : 0) - (left ? 1 : 0);
    const my = (down ? 1 : 0) - (up ? 1 : 0);
    if (mx !== 0 || my !== 0) {
      p2AimAngle = Math.atan2(my, mx);
    }
    const clicksDelta = p2ClicksPending;
    p2ClicksPending = 0;
    return { up, down, left, right, shoot, aimAngle: p2AimAngle, clicksDelta };
  }

  // ---- Events & HUD Updates ----
  function handleIncomingEvents(events) {
    if (!events || events.length === 0) return;
    renderer.processEvents(events, audio);

    for (const ev of events) {
      if (ev.type === 'DOOR_TRIGGERED') {
        const cls = ev.category === 'negative' || ev.category === 'chaos' ? 'danger' : '';
        addLog(`Porte [${ev.glyph}] : ${ev.effectName} — ${ev.effectDesc}`, cls);
      } else if (ev.type === 'SEQUENCE_COMBO') {
        addLog(`SÉQUENCE ${ev.name} : ${ev.desc}`, 'combo');
      } else if (ev.type === 'DOORS_MUTATED') {
        addLog(`Mutation : ${ev.message}`);
      } else if (ev.type === 'STAGE_EFFECT') {
        addLog(`${ev.text}`, 'danger');
      } else if (ev.type === 'WALL_REINFORCED_HIT') {
        addLog(`Mur blindé touché (-1.5s & -15 pts)`, 'danger');
      }
    }
  }

  function updateHud(snapshot) {
    if (!snapshot) return;
    hudTimer.textContent = formatTime(snapshot.remainingMs);
    hudMutation.textContent = `${Math.ceil(snapshot.nextDoorMutationInMs / 1000)}s`;

    const p = snapshot.players.find((pl) => pl.id === focusPlayerId) || snapshot.players[0];
    if (!p) return;

    hudScore.textContent = p.score;
    hudDoors.textContent = p.doorsCrossed;
    hudClicks.textContent = p.clicks;

    const seqDisplay = [0, 1, 2].map((i) => {
      const gid = p.glyphHistory[i];
      if (!gid) return '—';
      const g = DOOR_GLYPHS.find((x) => x.id === gid);
      return g ? `${g.symbol}` : gid;
    });
    hudSequence.textContent = seqDisplay.join(' · ');

    const chips = [];
    if (p.invertControlsRemMs > 0) {
      chips.push(`<span class="puce-effet alerte">⇄ COMMANDES INVERSÉES (${Math.ceil(p.invertControlsRemMs / 1000)}s)</span>`);
    }
    if (p.invertPointsRemMs > 0) {
      chips.push(`<span class="puce-effet alerte">± POINTS INVERSÉS (${Math.ceil(p.invertPointsRemMs / 1000)}s)</span>`);
    }
    if (p.controlLossRemMs > 0) {
      chips.push(`<span class="puce-effet alerte">⚡ PERTE DES COMMANDES</span>`);
    }
    if (p.weaponMode !== 'STANDARD' && p.weaponRemMs > 0) {
      const wName = (WEAPON_MODES[p.weaponMode] && WEAPON_MODES[p.weaponMode].name) || p.weaponMode;
      chips.push(`<span class="puce-effet inverse">${wName} (${Math.ceil(p.weaponRemMs / 1000)}s)</span>`);
    }
    if (p.scannerRemMs > 0) {
      chips.push(`<span class="puce-effet inverse">⌖ SCANNER THERMIQUE (${Math.ceil(p.scannerRemMs / 1000)}s)</span>`);
    }
    if (p.shieldRemMs > 0) {
      chips.push(`<span class="puce-effet inverse">BOUCLIER (${Math.ceil(p.shieldRemMs / 1000)}s)</span>`);
    }

    if (snapshot.players.length > 1) {
      const scoresStr = snapshot.players.map((pl) => `${pl.pseudo}: ${pl.score}pts`).join(' · ');
      chips.unshift(`<span class="puce-effet">${escapeHtml(scoresStr)}</span>`);
    }

    if (chips.length === 0) {
      effectsStrip.innerHTML = `<span class="puce-effet">Aucun malus actif — Cap vers le sas OASIS.</span>`;
    } else {
      effectsStrip.innerHTML = chips.join('');
    }

    bioBpm.innerHTML = `${p.bpm} <small>BPM</small>`;
    bioSpo2.innerHTML = `${p.spo2}<small>%</small>`;
    bioFatigue.innerHTML = `${p.fatigue}<small>%</small>`;
    bioPsycho.innerHTML = `${p.psycho.overall}<small>/100</small>`;
    bioStatusPill.textContent = p.statusLabel;
    bioStatusPill.classList.toggle('alerte', p.statusLabel !== 'OPTIMAL');
    hudWeapon.textContent = (WEAPON_MODES[p.weaponMode] && WEAPON_MODES[p.weaponMode].name) || 'Laser Standard';
  }

  // ---- End of Run Report & Leaderboard Submit ----
  function submitRunToServer(pSnap, elapsedMs, mode) {
    const payload = {
      pseudo: pSnap.pseudo,
      mode,
      score: pSnap.score,
      doorsCrossed: pSnap.doorsCrossed,
      clicks: pSnap.clicks,
      shotsFired: pSnap.shotsFired,
      wallsDestroyed: pSnap.wallsDestroyed,
      botsTagged: pSnap.botsTagged,
      elapsedMs,
      extracted: pSnap.extracted,
      psychoScore: pSnap.psycho.overall,
      verdict: pSnap.psycho.verdict
    };

    if (!window.location.protocol.startsWith('http') || !socket) {
      saveLocalEntry(payload);
      return Promise.resolve();
    }

    return fetch('api/leaderboards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then((r) => {
        if (!r.ok) throw new Error('API indisponible');
        return r.json();
      })
      .then((data) => {
        if (data.leaderboards) {
          latestLeaderboards = data.leaderboards;
          renderLeaderboard();
        }
      })
      .catch(() => saveLocalEntry(payload));
  }

  function showEndReport(snapshot, shouldSubmitLocal = false) {
    const players = snapshot.players || [];
    const primary = players.find((pl) => pl.id === focusPlayerId) || players[0];
    if (!primary) return;

    if (shouldSubmitLocal && localSim) {
      players.forEach((pl) => submitRunToServer(pl, snapshot.elapsedMs, snapshot.mode));
    }

    reportTitle.textContent =
      snapshot.finishReason === 'extracted'
        ? `Extraction Oasis Réussie — ${primary.pseudo}`
        : `Fin du Chrono — ${primary.pseudo}`;

    const playersSummary =
      players.length > 1
        ? `<div class="guide-carte" style="margin-bottom:10px">
             <h3>Résultats Multijoueurs</h3>
             ${players
               .slice()
               .sort((a, b) => b.score - a.score)
               .map((pl, idx) => `<div>#${idx + 1} <strong>${escapeHtml(pl.pseudo)}</strong> : ${pl.score} pts · ${pl.doorsCrossed} portes · Psycho ${pl.psycho.overall}/100</div>`)
               .join('')}
           </div>`
        : '';

    reportBody.innerHTML = `
      ${playersSummary}
      <p><strong>Verdict Expédition 125 jours :</strong> ${escapeHtml(primary.psycho.verdict)}</p>
      <p style="margin-top:6px;">${escapeHtml(primary.psycho.summary)}</p>
      <div class="psycho-grille">
        <div class="psycho-case">Score final : <strong>${primary.score} pts</strong></div>
        <div class="psycho-case">Indice Psycho : <strong>${primary.psycho.overall} / 100</strong></div>
        <div class="psycho-case">Sang-froid (BPM ${primary.bpm}) : <strong>${primary.psycho.sangFroid}/100</strong></div>
        <div class="psycho-case">Adaptabilité : <strong>${primary.psycho.adaptabilite}/100</strong></div>
        <div class="psycho-case">Audace : <strong>${primary.psycho.audace}/100</strong></div>
        <div class="psycho-case">Précision Laser : <strong>${primary.psycho.precision}%</strong></div>
        <div class="psycho-case">Portes franchies : <strong>${primary.doorsCrossed}</strong></div>
        <div class="psycho-case">Clics / Murs : <strong>${primary.clicks} / ${primary.wallsDestroyed}</strong></div>
      </div>
    `;
    reportModal.classList.remove('hidden');
  }

  closeReportBtn.addEventListener('click', () => reportModal.classList.add('hidden'));
  reportCloseOkBtn.addEventListener('click', () => reportModal.classList.add('hidden'));

  // ---- Leaderboards ----
  function renderLeaderboard() {
    if (!latestLeaderboards) return;
    const rows = latestLeaderboards[currentLbKey] || [];
    if (rows.length === 0) {
      lbTableBody.innerHTML = '<tr><td colspan="10">Aucun joueur enregistré pour le moment. Termine une partie pour figurer au classement !</td></tr>';
      return;
    }
    lbTableBody.innerHTML = rows
      .map(
        (r, i) => `
      <tr>
        <td><strong>#${i + 1}</strong></td>
        <td><strong>${escapeHtml(r.pseudo)}</strong></td>
        <td>${escapeHtml(r.mode)}</td>
        <td><strong>${r.score}</strong></td>
        <td>${r.doorsCrossed}</td>
        <td>${r.clicks}</td>
        <td>${r.wallsDestroyed}</td>
        <td>${(r.elapsedMs / 1000).toFixed(1)}s ${r.extracted ? '✓' : ''}</td>
        <td><strong>${r.psychoScore}/100</strong></td>
        <td><small>${escapeHtml(r.verdict)}</small></td>
      </tr>`
      )
      .join('');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  lbTabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.onglet-btn');
    if (!tab) return;
    currentLbKey = tab.dataset.lb;
    lbTabs.querySelectorAll('.onglet-btn').forEach((t) => t.classList.toggle('active', t === tab));
    renderLeaderboard();
  });

  function loadLeaderboards() {
    if (!window.location.protocol.startsWith('http')) {
      latestLeaderboards = buildLocalLeaderboards(readLocalEntries());
      renderLeaderboard();
      return;
    }
    fetch('api/leaderboards')
      .then((r) => {
        if (!r.ok) throw new Error('API indisponible');
        return r.json();
      })
      .then((data) => {
        latestLeaderboards = data;
        renderLeaderboard();
      })
      .catch(() => {
        latestLeaderboards = buildLocalLeaderboards(readLocalEntries());
        renderLeaderboard();
      });
  }

  // ---- Main 60FPS Game Loop ----
  function frame(now) {
    const dtMs = Math.min(50, now - lastFrameTime);
    lastFrameTime = now;

    if (localSim && localSim.status === 'running') {
      const p1 = localSim.players.get('p1');
      localSim.setPlayerInput('p1', gatherP1Input(p1));
      if (currentMode === 'local2p') {
        localSim.setPlayerInput('p2', gatherP2Input());
      }
      localSim.step(dtMs);

      const events = localSim.consumeEvents();
      handleIncomingEvents(events);
      activeSnapshot = localSim.getSnapshot();

      if (socket && activeRoomCode && now - lastRelayPush > 55) {
        lastRelayPush = now;
        socket.emit('relay:state', { roomCode: activeRoomCode, snapshot: activeSnapshot, events });
      }

      if (localSim.status === 'finished' && !reportShownForRun) {
        reportShownForRun = true;
        if (socket && activeRoomCode) {
          socket.emit('relay:state', { roomCode: activeRoomCode, snapshot: activeSnapshot, events: [] });
        }
        showEndReport(activeSnapshot, true);
      }
    } else if (currentMode === 'online' && socket && activeRoomCode && activeSnapshot && activeSnapshot.status === 'running') {
      if (now - lastOnlineInputPush > 33) {
        lastOnlineInputPush = now;
        const me = activeSnapshot.players.find((p) => p.id === socket.id);
        socket.emit('player:input', { roomCode: activeRoomCode, input: gatherP1Input(me) });
      }
    }

    if (activeSnapshot) {
      updateHud(activeSnapshot);
      renderer.render(activeSnapshot, focusPlayerId, dtMs / 1000, stormActive);
    }

    requestAnimationFrame(frame);
  }

  function initOptionalSocketIO() {
    if (!window.location.protocol.startsWith('http')) return;
    const s = document.createElement('script');
    s.src = '/socket.io/socket.io.js';
    s.onload = () => {
      if (typeof window.io === 'function') setupSocket(window.io);
    };
    s.onerror = () => {};
    document.body.appendChild(s);
  }

  function initPreview() {
    resizeCanvasForViewport();
    const previewSim = new GameSimulation({ mode: 'solo', botCount: 4 });
    previewSim.addPlayer('p1', pseudoInput.value.trim() || 'Éclaireur-01', 0);
    activeSnapshot = previewSim.getSnapshot();
    updateHud(activeSnapshot);
    loadLeaderboards();
    initOptionalSocketIO();
    requestAnimationFrame(frame);
  }

  initPreview();
})();
