// Moteur 2D pur (sans dépendance DOM) de Dédale emagresal of ze night
(function (global) {
  'use strict';

  const TILE = {
    EMPTY: 0,
    SOLID: 1,
    DESTRUCTIBLE: 2,
    DOOR: 3,
    EXIT: 4,
    O2: 5
  };

  const DOOR_SYMBOLS = ['☉', '☽', '⏳', '⚡', '◈'];

  const DOOR_EFFECTS = [
    { id: 'SCORE_UP', label: '+250 pts Oasis', kind: 'bonus' },
    { id: 'SCORE_DOWN', label: '-150 pts Mirage', kind: 'trap' },
    { id: 'INVERT_POINTS', label: 'Points inversés (10 s)', kind: 'trap' },
    { id: 'INVERT_CONTROLS', label: 'Commandes inversées (7 s)', kind: 'trap' },
    { id: 'JAM_CONTROLS', label: 'Perte de commandes (1,8 s)', kind: 'trap' },
    { id: 'ACCESSORY_TRIPLE', label: 'Accessoire : Tir Triple (12 s)', kind: 'bonus' },
    { id: 'ACCESSORY_PIERCE', label: 'Accessoire : Laser Perforant (12 s)', kind: 'bonus' },
    { id: 'ACCESSORY_RICOCHET', label: 'Accessoire : Laser Ricochet (12 s)', kind: 'bonus' },
    { id: 'ACCESSORY_SHIELD', label: 'Accessoire : Bouclier Sable', kind: 'bonus' },
    { id: 'SPEED_BOOST', label: 'Turbo Expédition (8 s)', kind: 'bonus' },
    { id: 'RADAR_REVEAL', label: 'Révélation du Dédale (12 s)', kind: 'bonus' },
    { id: 'TELEPORT', label: 'Téléportation Sectorielle', kind: 'teleport' },
    { id: 'SURPRISE_SOUND', label: 'Onde Sonore Désert ?', kind: 'surprise' },
    { id: 'O2_SURGE', label: '+25 % O₂ & Calme BPM', kind: 'bonus' },
    { id: 'TIME_WARP', label: '+10 s Chrono Expédition', kind: 'bonus' }
  ];

  const COLS = 21;
  const ROWS = 15;
  const TILE_SIZE = 40;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function createRng(seed) {
    if (typeof seed !== 'number') return Math.random;
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Génère un labyrinthe 2D garanti franchissable avec murs destructibles, portes et capsules O₂
  function generateMaze({ cols = COLS, rows = ROWS, rng = Math.random, mode = 'solo' } = {}) {
    const grid = Array.from({ length: rows }, () => Array(cols).fill(TILE.SOLID));
    const wallHp = Array.from({ length: rows }, () => Array(cols).fill(0));

    function carve(cx, cy) {
      grid[cy][cx] = TILE.EMPTY;
      const dirs = [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2]
      ];
      for (let i = dirs.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
      }
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx > 0 && nx < cols - 1 && ny > 0 && ny < rows - 1 && grid[ny][nx] === TILE.SOLID) {
          grid[cy + dy / 2][cx + dx / 2] = TILE.EMPTY;
          carve(nx, ny);
        }
      }
    }

    carve(1, 1);

    // Ouvrir quelques boucles et poser des murs destructibles (raccourcis tactiques)
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        if (grid[y][x] === TILE.SOLID) {
          const horiz = grid[y][x - 1] === TILE.EMPTY && grid[y][x + 1] === TILE.EMPTY;
          const vert = grid[y - 1][x] === TILE.EMPTY && grid[y + 1][x] === TILE.EMPTY;
          if ((horiz || vert) && rng() < 0.34) {
            grid[y][x] = TILE.DESTRUCTIBLE;
            wallHp[y][x] = 2;
          }
        }
      }
    }

    // Dégager la zone de départ et la sortie
    grid[1][1] = TILE.EMPTY;
    grid[1][2] = TILE.EMPTY;
    grid[2][1] = TILE.EMPTY;
    grid[rows - 2][cols - 2] = TILE.EXIT;
    grid[rows - 2][cols - 3] = TILE.EMPTY;
    grid[rows - 3][cols - 2] = TILE.EMPTY;

    // Collecter les cellules vides candidates pour portes & capsules O₂
    const candidates = [];
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        if (grid[y][x] !== TILE.EMPTY) continue;
        if ((x <= 2 && y <= 2) || (x >= cols - 3 && y >= rows - 3)) continue;
        candidates.push({ x, y });
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const doorCount = mode === 'chaos' ? 12 : 9;
    const doors = [];
    for (let i = 0; i < Math.min(doorCount, candidates.length); i++) {
      const cell = candidates[i];
      grid[cell.y][cell.x] = TILE.DOOR;
      const eff = DOOR_EFFECTS[Math.floor(rng() * DOOR_EFFECTS.length)];
      const delayed = rng() < 0.35 ? DOOR_EFFECTS[Math.floor(rng() * DOOR_EFFECTS.length)] : null;
      doors.push({
        id: `door-${i}`,
        x: cell.x,
        y: cell.y,
        symbol: DOOR_SYMBOLS[i % DOOR_SYMBOLS.length],
        mystery: rng() < 0.42,
        effect: eff,
        secondaryEffect: delayed,
        cooldown: 0,
        shiftTimer: 7 + rng() * 6
      });
    }

    // Capsules O₂
    const o2Start = doors.length;
    const o2Count = 5;
    for (let i = o2Start; i < Math.min(o2Start + o2Count, candidates.length); i++) {
      const cell = candidates[i];
      grid[cell.y][cell.x] = TILE.O2;
    }

    return { grid, wallHp, doors, cols, rows };
  }

  // Vérifie par BFS qu'il existe un chemin praticable du départ à la sortie
  function hasPathToExit(grid, startX = 1, startY = 1) {
    const rows = grid.length;
    const cols = grid[0].length;
    const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
    const queue = [[startX, startY]];
    visited[startY][startX] = true;

    while (queue.length > 0) {
      const [x, y] = queue.shift();
      if (grid[y][x] === TILE.EXIT) return true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && !visited[ny][nx]) {
          const t = grid[ny][nx];
          if (t === TILE.EMPTY || t === TILE.DOOR || t === TILE.EXIT || t === TILE.O2) {
            visited[ny][nx] = true;
            queue.push([nx, ny]);
          }
        }
      }
    }
    return false;
  }

  function createPlayer(id, x, y, pseudo) {
    return {
      id,
      pseudo,
      x: (x + 0.5) * TILE_SIZE,
      y: (y + 0.5) * TILE_SIZE,
      radius: 12,
      angle: 0,
      speed: 175,
      score: 0,
      clicks: 0,
      shotsFired: 0,
      shotsHit: 0,
      doorsPassed: 0,
      wallsDestroyed: 0,
      botsEliminated: 0,
      combosTriggered: 0,
      o2: 100,
      bpm: 72,
      bpmHistory: Array(30).fill(72),
      bpmTick: 0,
      fireCooldown: 0,
      shield: false,
      effects: {
        invertControls: 0,
        jamControls: 0,
        invertPoints: 0,
        tripleShot: 0,
        pierceShot: 0,
        ricochetShot: 0,
        speedBoost: 0,
        radarReveal: 0
      },
      sequence: [],
      hitFlash: 0
    };
  }

  class DedaleEngine {
    constructor(options = {}) {
      this.mode = options.mode || 'solo';
      this.pseudo = options.pseudo || 'Nomade-01';
      this.rng = createRng(options.seed);
      this.onSound = typeof options.onSound === 'function' ? options.onSound : () => {};
      this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {};
      this.reset({ mode: this.mode, pseudo: this.pseudo, seed: options.seed });
    }

    reset({ mode = this.mode, pseudo = this.pseudo, seed } = {}) {
      this.mode = mode;
      this.pseudo = (pseudo || 'Nomade-01').trim().slice(0, 20) || 'Nomade-01';
      if (typeof seed === 'number') {
        this.rng = createRng(seed);
      }

      const maze = generateMaze({ cols: COLS, rows: ROWS, rng: this.rng, mode: this.mode });
      this.grid = maze.grid;
      this.wallHp = maze.wallHp;
      this.doors = maze.doors;
      this.cols = maze.cols;
      this.rows = maze.rows;

      this.status = 'running'; // 'running' | 'paused' | 'won' | 'lost'
      this.outcomeReason = '';
      this.maxTime = this.mode === 'chaos' ? 105 : 120;
      this.timeLeft = this.maxTime;
      this.elapsed = 0;
      this.day = 1;
      this.winnerId = null;

      this.players = [createPlayer('p1', 1, 1, this.pseudo)];
      if (this.mode === 'duo' || this.mode === 'online') {
        this.players.push(createPlayer('p2', 1, ROWS - 2, this.mode === 'duo' ? 'Nomade-02' : 'Allié-02'));
        this.grid[ROWS - 2][1] = TILE.EMPTY;
        this.grid[ROWS - 2][2] = TILE.EMPTY;
        this.grid[ROWS - 3][1] = TILE.EMPTY;
      }

      this.lasers = [];
      this.sparks = [];
      this.delayedEvents = [];
      this.events = [];
      this.bots = [];
      this.spawnInitialBots();
      this.logEvent(`Expédition lancée en mode ${this.mode.toUpperCase()} — 125 jours à survivre.`);
    }

    spawnInitialBots() {
      if (this.mode === 'duo') return; // En Duo, duel direct + portes
      const count = this.mode === 'chaos' ? 5 : 3;
      const spots = [];
      for (let y = 3; y < this.rows - 2; y++) {
        for (let x = 5; x < this.cols - 2; x++) {
          if (this.grid[y][x] === TILE.EMPTY) {
            spots.push({ x, y });
          }
        }
      }
      for (let i = 0; i < count && spots.length > 0; i++) {
        const idx = Math.floor(this.rng() * spots.length);
        const s = spots.splice(idx, 1)[0];
        this.bots.push({
          id: `bot-${i}`,
          x: (s.x + 0.5) * TILE_SIZE,
          y: (s.y + 0.5) * TILE_SIZE,
          radius: 12,
          vx: 0,
          vy: 0,
          dirTimer: 0,
          fireTimer: 1.2 + this.rng() * 1.5,
          hp: 2,
          speed: this.mode === 'chaos' ? 105 : 82
        });
      }
    }

    logEvent(text) {
      this.events.unshift({ time: this.elapsed.toFixed(1), text });
      if (this.events.length > 25) this.events.pop();
      this.onEvent(text);
    }

    addScore(player, delta) {
      const actual = player.effects.invertPoints > 0 ? -delta : delta;
      player.score = Math.max(-9999, player.score + actual);
      return actual;
    }

    bumpBpm(player, delta) {
      player.bpm = clamp(Math.round(player.bpm + delta), 58, 178);
    }

    // Déplacement sécurisé contre les murs pleins & destructibles
    isTileSolid(tx, ty) {
      if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return true;
      const t = this.grid[ty][tx];
      return t === TILE.SOLID || t === TILE.DESTRUCTIBLE;
    }

    canOccupy(x, y, radius) {
      const minX = Math.floor((x - radius) / TILE_SIZE);
      const maxX = Math.floor((x + radius) / TILE_SIZE);
      const minY = Math.floor((y - radius) / TILE_SIZE);
      const maxY = Math.floor((y + radius) / TILE_SIZE);
      for (let ty = minY; ty <= maxY; ty++) {
        for (let tx = minX; tx <= maxX; tx++) {
          if (this.isTileSolid(tx, ty)) return false;
        }
      }
      return true;
    }

    moveEntity(entity, dx, dy) {
      if (dx !== 0 && this.canOccupy(entity.x + dx, entity.y, entity.radius)) {
        entity.x += dx;
      }
      if (dy !== 0 && this.canOccupy(entity.x, entity.y + dy, entity.radius)) {
        entity.y += dy;
      }
    }

    fireLaser(playerIndex = 0, targetAngle = null) {
      if (this.status !== 'running') return false;
      const p = this.players[playerIndex];
      if (!p || p.fireCooldown > 0) return false;

      p.clicks += 1;
      p.shotsFired += 1;
      p.fireCooldown = 0.24;
      this.bumpBpm(p, 2.5);

      const angle = targetAngle !== null ? targetAngle : p.angle;
      p.angle = angle;

      const angles = p.effects.tripleShot > 0 ? [angle - 0.18, angle, angle + 0.18] : [angle];
      const kind = p.effects.pierceShot > 0 ? 'pierce' : p.effects.ricochetShot > 0 ? 'ricochet' : p.effects.tripleShot > 0 ? 'triple' : 'standard';

      for (const a of angles) {
        this.lasers.push({
          ownerId: p.id,
          isBot: false,
          x: p.x + Math.cos(a) * 16,
          y: p.y + Math.sin(a) * 16,
          vx: Math.cos(a) * 440,
          vy: Math.sin(a) * 440,
          bouncesLeft: p.effects.ricochetShot > 0 ? 3 : 0,
          pierce: p.effects.pierceShot > 0,
          life: 1.6
        });
      }

      this.onSound('laser', kind);
      return true;
    }

    step(dt, inputs = []) {
      if (this.status !== 'running') return;
      const safeDt = clamp(dt, 0, 0.1);

      this.elapsed += safeDt;
      this.timeLeft = Math.max(0, this.timeLeft - safeDt);

      // Progression des 125 jours dans le désert
      const ratio = clamp(this.elapsed / this.maxTime, 0, 1);
      const doorsBonus = Math.min(35, (this.players[0]?.doorsPassed || 0) * 3);
      this.day = clamp(1 + Math.floor(ratio * 90) + doorsBonus, 1, 125);

      if (this.timeLeft <= 0) {
        this.finishGame('lost', 'Temps écoulé dans le désert des 125 jours.');
        return;
      }

      // Mise à jour des portes (mutation d'effet dans le temps)
      const shiftInterval = this.mode === 'chaos' ? 7 : 12;
      for (const door of this.doors) {
        if (door.cooldown > 0) {
          door.cooldown = Math.max(0, door.cooldown - safeDt);
        }
        door.shiftTimer -= safeDt;
        if (door.shiftTimer <= 0) {
          door.shiftTimer = shiftInterval + this.rng() * 4;
          door.effect = DOOR_EFFECTS[Math.floor(this.rng() * DOOR_EFFECTS.length)];
        }
      }

      // Événements différés déclenchés par les portes multi-effets
      for (let i = this.delayedEvents.length - 1; i >= 0; i--) {
        const ev = this.delayedEvents[i];
        ev.delay -= safeDt;
        if (ev.delay <= 0) {
          this.delayedEvents.splice(i, 1);
          const targetPlayer = this.players.find(pl => pl.id === ev.playerId);
          if (targetPlayer) {
            this.applyDoorEffect(targetPlayer, ev.effect, true);
          }
        }
      }

      // Mise à jour des joueurs
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        const inp = inputs[i] || {};
        this.updatePlayer(p, inp, safeDt, i);
      }

      // Mise à jour des bots
      this.updateBots(safeDt);

      // Mise à jour des tirs laser
      this.updateLasers(safeDt);

      // Étincelles visuelles
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        this.sparks[i].life -= safeDt;
        if (this.sparks[i].life <= 0) this.sparks.splice(i, 1);
      }
    }

    updatePlayer(p, inp, dt, playerIndex) {
      if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - dt);
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);

      for (const key of Object.keys(p.effects)) {
        if (p.effects[key] > 0) {
          p.effects[key] = Math.max(0, p.effects[key] - dt);
        }
      }

      let mx = inp.dx || 0;
      let my = inp.dy || 0;
      if (p.effects.jamControls > 0) {
        mx = 0;
        my = 0;
      } else if (p.effects.invertControls > 0) {
        mx = -mx;
        my = -my;
      }

      const len = Math.hypot(mx, my);
      if (len > 0) {
        mx /= len;
        my /= len;
        if (inp.aimAngle === undefined || inp.aimAngle === null) {
          p.angle = Math.atan2(my, mx);
        }
        const spd = p.effects.speedBoost > 0 ? p.speed * 1.55 : p.speed;
        this.moveEntity(p, mx * spd * dt, my * spd * dt);
      }

      if (typeof inp.aimAngle === 'number') {
        p.angle = inp.aimAngle;
      }

      if (inp.fire) {
        this.fireLaser(playerIndex, inp.aimAngle ?? null);
      }

      // Déplétion O₂ (plus rapide si BPM élevé ou mode Chaos)
      const stressDrain = p.bpm > 125 ? 0.55 : 0;
      const baseDrain = this.mode === 'chaos' ? 1.85 : 1.25;
      p.o2 = clamp(p.o2 - (baseDrain + stressDrain) * dt, 0, 100);
      if (p.o2 <= 0) {
        this.finishGame('lost', `${p.pseudo} n’a plus d’O₂ dans le désert !`);
        return;
      }

      // Modèle physiologique du rythme cardiaque (BPM)
      const targetBpm =
        72 +
        (len > 0 ? 14 : 0) +
        (p.o2 < 30 ? 28 : 0) +
        (p.effects.invertControls > 0 || p.effects.jamControls > 0 ? 22 : 0) +
        this.bots.length * 3;
      p.bpm += (targetBpm - p.bpm) * Math.min(1, dt * 1.3);
      p.bpm = clamp(p.bpm, 58, 178);

      p.bpmTick += dt;
      if (p.bpmTick >= 1.1) {
        p.bpmTick = 0;
        p.bpmHistory.push(Math.round(p.bpm));
        if (p.bpmHistory.length > 30) p.bpmHistory.shift();
        if (p.bpm > 128) this.onSound('heartbeat');
        if (p.o2 < 25) this.onSound('lowO2');
      }

      // Interaction avec la case sous le joueur
      const tx = Math.floor(p.x / TILE_SIZE);
      const ty = Math.floor(p.y / TILE_SIZE);
      if (tx >= 0 && ty >= 0 && tx < this.cols && ty < this.rows) {
        const cell = this.grid[ty][tx];
        if (cell === TILE.EXIT) {
          this.day = 125;
          const timeBonus = Math.round(this.timeLeft * 12);
          const o2Bonus = Math.round(p.o2 * 5);
          this.addScore(p, 500 + timeBonus + o2Bonus);
          this.winnerId = p.id;
          this.finishGame('won', `${p.pseudo} a trouvé la sortie au Jour 125 ! (+${500 + timeBonus + o2Bonus} pts)`);
          return;
        }
        if (cell === TILE.O2) {
          this.grid[ty][tx] = TILE.EMPTY;
          p.o2 = clamp(p.o2 + 22, 0, 100);
          this.bumpBpm(p, -10);
          const pts = this.addScore(p, 50);
          this.onSound('door', 'bonus');
          this.logEvent(`${p.pseudo} récupère une capsule O₂ (+22 % O₂, ${pts >= 0 ? '+' : ''}${pts} pts).`);
        }
        if (cell === TILE.DOOR) {
          const door = this.doors.find(d => d.x === tx && d.y === ty);
          if (door && door.cooldown <= 0) {
            this.triggerDoor(p, door);
          }
        }
      }
    }

    triggerDoor(player, door) {
      door.cooldown = 4.0;
      player.doorsPassed += 1;
      player.sequence.push(door.symbol);
      if (player.sequence.length > 3) player.sequence.shift();

      this.applyDoorEffect(player, door.effect, false);

      // Effet secondaire retardé ("plusieurs effets dans le temps")
      if (door.secondaryEffect) {
        this.delayedEvents.push({
          playerId: player.id,
          effect: door.secondaryEffect,
          delay: 4.5
        });
        this.logEvent(`Porte ${door.mystery ? '?' : door.symbol} : un second effet se prépare dans 4,5 s…`);
      }

      this.checkDoorSequence(player);

      // La porte change d'effet après activation
      door.effect = DOOR_EFFECTS[Math.floor(this.rng() * DOOR_EFFECTS.length)];
    }

    applyDoorEffect(player, effect, isDelayed) {
      const prefix = isDelayed ? '[Écho porte] ' : '';
      switch (effect.id) {
        case 'SCORE_UP': {
          const pts = this.addScore(player, 250);
          this.onSound('door', 'bonus');
          this.logEvent(`${prefix}${player.pseudo} : ${effect.label} (${pts >= 0 ? '+' : ''}${pts} pts)`);
          break;
        }
        case 'SCORE_DOWN': {
          const pts = this.addScore(player, -150);
          this.bumpBpm(player, 10);
          this.onSound('door', 'trap');
          this.logEvent(`${prefix}${player.pseudo} : ${effect.label} (${pts >= 0 ? '+' : ''}${pts} pts)`);
          break;
        }
        case 'INVERT_POINTS':
          player.effects.invertPoints = 10;
          this.bumpBpm(player, 12);
          this.onSound('door', 'trap');
          this.logEvent(`${prefix}${player.pseudo} : Points inversés pendant 10 s !`);
          break;
        case 'INVERT_CONTROLS':
          player.effects.invertControls = 7;
          this.bumpBpm(player, 16);
          this.onSound('door', 'trap');
          this.logEvent(`${prefix}${player.pseudo} : Commandes inversées pendant 7 s !`);
          break;
        case 'JAM_CONTROLS':
          player.effects.jamControls = 1.8;
          this.bumpBpm(player, 18);
          this.onSound('door', 'trap');
          this.logEvent(`${prefix}${player.pseudo} : Tempête de sable — perte des commandes (1,8 s) !`);
          break;
        case 'ACCESSORY_TRIPLE':
          player.effects.tripleShot = 12;
          this.onSound('door', 'bonus');
          this.logEvent(`${prefix}${player.pseudo} obtient Tir Triple (12 s) !`);
          break;
        case 'ACCESSORY_PIERCE':
          player.effects.pierceShot = 12;
          this.onSound('door', 'bonus');
          this.logEvent(`${prefix}${player.pseudo} obtient Laser Perforant (12 s) !`);
          break;
        case 'ACCESSORY_RICOCHET':
          player.effects.ricochetShot = 12;
          this.onSound('door', 'bonus');
          this.logEvent(`${prefix}${player.pseudo} obtient Laser Ricochet (12 s) !`);
          break;
        case 'ACCESSORY_SHIELD':
          player.shield = true;
          this.onSound('door', 'bonus');
          this.logEvent(`${prefix}${player.pseudo} active le Bouclier Sable !`);
          break;
        case 'SPEED_BOOST':
          player.effects.speedBoost = 8;
          this.onSound('door', 'bonus');
          this.logEvent(`${prefix}${player.pseudo} : Turbo Expédition (8 s) !`);
          break;
        case 'RADAR_REVEAL':
          player.effects.radarReveal = 12;
          this.onSound('door', 'bonus');
          this.logEvent(`${prefix}${player.pseudo} révèle toutes les portes & murs destructibles !`);
          break;
        case 'TELEPORT': {
          const openCells = [];
          for (let y = 1; y < this.rows - 1; y++) {
            for (let x = 1; x < this.cols - 1; x++) {
              if (this.grid[y][x] === TILE.EMPTY) openCells.push({ x, y });
            }
          }
          if (openCells.length > 0) {
            const dest = openCells[Math.floor(this.rng() * openCells.length)];
            player.x = (dest.x + 0.5) * TILE_SIZE;
            player.y = (dest.y + 0.5) * TILE_SIZE;
          }
          this.bumpBpm(player, 10);
          this.onSound('door', 'teleport');
          this.logEvent(`${prefix}${player.pseudo} téléporté dans un autre secteur !`);
          break;
        }
        case 'SURPRISE_SOUND': {
          const bonus = this.rng() < 0.5 ? 120 : -60;
          const pts = this.addScore(player, bonus);
          this.onSound('door', 'surprise');
          this.logEvent(`${prefix}Son surprenant du désert ! (${pts >= 0 ? '+' : ''}${pts} pts)`);
          break;
        }
        case 'O2_SURGE':
          player.o2 = clamp(player.o2 + 25, 0, 100);
          this.bumpBpm(player, -14);
          this.onSound('door', 'bonus');
          this.logEvent(`${prefix}${player.pseudo} : +25 % O₂ et rythme cardiaque apaisé !`);
          break;
        case 'TIME_WARP':
          this.timeLeft = Math.min(this.maxTime + 30, this.timeLeft + 10);
          this.onSound('door', 'bonus');
          this.logEvent(`${prefix}${player.pseudo} gagne +10 s sur le chrono !`);
          break;
        default:
          break;
      }
    }

    checkDoorSequence(player) {
      if (player.sequence.length < 3) return null;
      const seq = player.sequence.join('');
      let comboName = null;

      if (seq === '☉☽⏳') {
        comboName = 'Éclipse du 125e Jour';
        this.addScore(player, 600);
        player.o2 = clamp(player.o2 + 30, 0, 100);
        this.timeLeft += 15;
      } else if (seq === '⚡◈☉') {
        comboName = 'Surcharge Laser Evolution';
        this.addScore(player, 500);
        player.effects.tripleShot = Math.max(player.effects.tripleShot, 15);
        player.effects.pierceShot = Math.max(player.effects.pierceShot, 15);
      } else if (player.sequence[0] === player.sequence[1] && player.sequence[1] === player.sequence[2]) {
        comboName = `Mirage Triple (${player.sequence[0]})`;
        this.addScore(player, 400);
        player.effects.radarReveal = Math.max(player.effects.radarReveal, 15);
      }

      if (comboName) {
        player.combosTriggered += 1;
        player.sequence = [];
        this.onSound('door', 'combo');
        this.logEvent(`COMBO SÉQUENCE : ${comboName} déclenché par ${player.pseudo} !`);
      }
      return comboName;
    }

    updateBots(dt) {
      for (const bot of this.bots) {
        bot.dirTimer -= dt;
        if (bot.dirTimer <= 0) {
          bot.dirTimer = 0.8 + this.rng() * 1.4;
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          const d = dirs[Math.floor(this.rng() * dirs.length)];
          bot.vx = d[0] * bot.speed;
          bot.vy = d[1] * bot.speed;
        }
        const prevX = bot.x;
        const prevY = bot.y;
        this.moveEntity(bot, bot.vx * dt, bot.vy * dt);
        if (Math.hypot(bot.x - prevX, bot.y - prevY) < 0.2) {
          bot.dirTimer = 0; // Bloqué : changer de direction au prochain pas
        }

        // Tir vers le joueur le plus proche
        bot.fireTimer -= dt;
        if (bot.fireTimer <= 0 && this.players.length > 0) {
          bot.fireTimer = this.mode === 'chaos' ? 1.5 : 2.3;
          const target = this.players[0];
          const dist = Math.hypot(target.x - bot.x, target.y - bot.y);
          if (dist < 320) {
            const a = Math.atan2(target.y - bot.y, target.x - bot.x);
            this.lasers.push({
              ownerId: bot.id,
              isBot: true,
              x: bot.x + Math.cos(a) * 16,
              y: bot.y + Math.sin(a) * 16,
              vx: Math.cos(a) * 260,
              vy: Math.sin(a) * 260,
              bouncesLeft: 0,
              pierce: false,
              life: 1.8
            });
          }
        }
      }
    }

    updateLasers(dt) {
      for (let i = this.lasers.length - 1; i >= 0; i--) {
        const l = this.lasers[i];
        l.life -= dt;
        if (l.life <= 0) {
          this.lasers.splice(i, 1);
          continue;
        }

        const nextX = l.x + l.vx * dt;
        const nextY = l.y + l.vy * dt;
        const tx = Math.floor(nextX / TILE_SIZE);
        const ty = Math.floor(nextY / TILE_SIZE);

        // Collision mur
        if (this.isTileSolid(tx, ty)) {
          const tileType = (tx >= 0 && ty >= 0 && tx < this.cols && ty < this.rows) ? this.grid[ty][tx] : TILE.SOLID;
          const owner = !l.isBot ? this.players.find(pl => pl.id === l.ownerId) : null;

          if (tileType === TILE.DESTRUCTIBLE) {
            if (owner) owner.shotsHit += 1;
            const dmg = l.pierce ? 2 : 1;
            this.wallHp[ty][tx] -= dmg;
            this.sparks.push({ x: nextX, y: nextY, life: 0.22 });

            if (this.wallHp[ty][tx] <= 0) {
              this.grid[ty][tx] = TILE.EMPTY;
              if (owner) {
                owner.wallsDestroyed += 1;
                const pts = this.addScore(owner, 40);
                this.logEvent(`${owner.pseudo} perce un raccourci (${pts >= 0 ? '+' : ''}${pts} pts).`);
              }
              this.onSound('wallBreak');
            } else {
              this.onSound('wallClang');
            }

            if (!l.pierce) {
              this.lasers.splice(i, 1);
              continue;
            }
          } else {
            // Mur indestructible
            if (l.bouncesLeft > 0) {
              const prevTx = Math.floor(l.x / TILE_SIZE);
              const prevTy = Math.floor(l.y / TILE_SIZE);
              const hitX = prevTx !== tx && this.isTileSolid(tx, prevTy);
              const hitY = prevTy !== ty && this.isTileSolid(prevTx, ty);
              if (hitX) l.vx = -l.vx;
              if (hitY) l.vy = -l.vy;
              if (!hitX && !hitY) {
                l.vx = -l.vx;
                l.vy = -l.vy;
              }
              l.bouncesLeft -= 1;
              this.onSound('wallClang');
            } else {
              if (owner) {
                this.addScore(owner, -20);
                this.timeLeft = Math.max(0, this.timeLeft - 1.5);
                this.onSound('wallClang');
              }
              this.sparks.push({ x: nextX, y: nextY, life: 0.18 });
              this.lasers.splice(i, 1);
              continue;
            }
          }
        }

        l.x += l.vx * dt;
        l.y += l.vy * dt;

        // Impact laser joueur -> bot
        if (!l.isBot) {
          let consumed = false;
          for (let bIdx = this.bots.length - 1; bIdx >= 0; bIdx--) {
            const bot = this.bots[bIdx];
            if (Math.hypot(l.x - bot.x, l.y - bot.y) <= bot.radius + 5) {
              const owner = this.players.find(pl => pl.id === l.ownerId);
              if (owner) owner.shotsHit += 1;
              bot.hp -= l.pierce ? 2 : 1;
              this.sparks.push({ x: bot.x, y: bot.y, life: 0.25 });
              this.onSound('botHit');

              if (bot.hp <= 0) {
                this.bots.splice(bIdx, 1);
                if (owner) {
                  owner.botsEliminated += 1;
                  owner.o2 = clamp(owner.o2 + 8, 0, 100);
                  const pts = this.addScore(owner, 180);
                  this.logEvent(`${owner.pseudo} neutralise un bot ! (${pts >= 0 ? '+' : ''}${pts} pts, +8 % O₂)`);
                }
              }
              if (!l.pierce) {
                consumed = true;
                break;
              }
            }
          }
          if (consumed) {
            this.lasers.splice(i, 1);
            continue;
          }

          // En Duo, le tir d'un joueur peut étourdir l'autre joueur (-50 pts / +100 pts)
          if (this.mode === 'duo') {
            for (const target of this.players) {
              if (target.id !== l.ownerId && Math.hypot(l.x - target.x, l.y - target.y) <= target.radius + 4) {
                const owner = this.players.find(pl => pl.id === l.ownerId);
                if (owner) {
                  owner.shotsHit += 1;
                  this.addScore(owner, 100);
                }
                this.damagePlayer(target, 6, 40);
                this.lasers.splice(i, 1);
                consumed = true;
                break;
              }
            }
            if (consumed) continue;
          }
        } else {
          // Impact laser bot -> joueur
          for (const target of this.players) {
            if (Math.hypot(l.x - target.x, l.y - target.y) <= target.radius + 4) {
              this.damagePlayer(target, 10, 60);
              this.lasers.splice(i, 1);
              break;
            }
          }
        }
      }
    }

    damagePlayer(player, o2Loss, scoreLoss) {
      if (player.shield) {
        player.shield = false;
        this.onSound('wallClang');
        this.logEvent(`Bouclier de ${player.pseudo} absorbe un tir laser !`);
        return;
      }
      player.hitFlash = 0.35;
      player.o2 = clamp(player.o2 - o2Loss, 0, 100);
      this.bumpBpm(player, 18);
      this.addScore(player, -scoreLoss);
      this.onSound('playerHit');
      this.logEvent(`${player.pseudo} touché ! -${o2Loss} % O₂, BPM ${Math.round(player.bpm)}`);
      if (player.o2 <= 0) {
        this.finishGame('lost', `${player.pseudo} a succombé au manque d’O₂.`);
      }
    }

    finishGame(status, reason) {
      this.status = status;
      this.outcomeReason = reason;
      this.logEvent(reason);
      this.onSound(status === 'won' ? 'victory' : 'gameover');
    }

    getSnapshot() {
      const p1 = this.players[0];
      return {
        mode: this.mode,
        status: this.status,
        outcomeReason: this.outcomeReason,
        timeLeft: Number(this.timeLeft.toFixed(1)),
        elapsed: Number(this.elapsed.toFixed(1)),
        day: this.day,
        cols: this.cols,
        rows: this.rows,
        grid: this.grid,
        wallHp: this.wallHp,
        doors: this.doors.map(d => ({
          id: d.id,
          x: d.x,
          y: d.y,
          symbol: d.symbol,
          mystery: d.mystery,
          cooldown: d.cooldown,
          effectLabel: d.effect.label
        })),
        players: this.players.map(p => ({
          id: p.id,
          pseudo: p.pseudo,
          x: p.x,
          y: p.y,
          angle: p.angle,
          score: p.score,
          clicks: p.clicks,
          shotsFired: p.shotsFired,
          shotsHit: p.shotsHit,
          doorsPassed: p.doorsPassed,
          wallsDestroyed: p.wallsDestroyed,
          botsEliminated: p.botsEliminated,
          combosTriggered: p.combosTriggered,
          o2: Number(p.o2.toFixed(1)),
          bpm: Math.round(p.bpm),
          bpmHistory: p.bpmHistory.slice(),
          shield: p.shield,
          effects: { ...p.effects },
          sequence: p.sequence.slice(),
          hitFlash: p.hitFlash
        })),
        bots: this.bots.map(b => ({ id: b.id, x: b.x, y: b.y })),
        lasers: this.lasers.map(l => ({ x: l.x, y: l.y, vx: l.vx, vy: l.vy, isBot: l.isBot })),
        sparks: this.sparks.slice(),
        events: this.events.slice(0, 12),
        summary: {
          pseudo: p1.pseudo,
          mode: this.mode,
          score: p1.score,
          doors: p1.doorsPassed,
          clicks: p1.clicks,
          day: this.day,
          o2: Math.round(p1.o2),
          bpm: Math.round(p1.bpm),
          time: Number(this.elapsed.toFixed(1)),
          won: this.status === 'won'
        }
      };
    }
  }

  global.DedaleEngine = {
    TILE,
    TILE_SIZE,
    COLS,
    ROWS,
    DOOR_SYMBOLS,
    DOOR_EFFECTS,
    generateMaze,
    hasPathToExit,
    DedaleEngine
  };
})(typeof window !== 'undefined' ? window : globalThis);
