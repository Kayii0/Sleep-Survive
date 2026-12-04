(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./constants'), require('./mazeGenerator'));
  } else {
    root.DedaleSimulation = factory(root.DedaleConstants, root.DedaleMazeGenerator);
  }
})(typeof self !== 'undefined' ? self : this, function (C, MazeGen) {
  const {
    TILE,
    CELL_SIZE,
    GAME_DURATION_MS,
    DOOR_GLYPHS,
    DOOR_EFFECTS,
    DOOR_SEQUENCES,
    WEAPON_MODES
  } = C;

  const PLAYER_RADIUS = 13;
  const BOT_RADIUS = 13;
  const BASE_SPEED = 185;
  const BOT_SPEED = 118;

  class GameSimulation {
    constructor(options = {}) {
      this.mode = options.mode || 'solo'; // 'solo' | 'local2p' | 'online'
      this.botCount = typeof options.botCount === 'number' ? options.botCount : 4;
      this.seed = options.seed || Math.floor(Math.random() * 1e9);
      this.maze = MazeGen.generateMaze(this.seed);
      this.durationMs = options.durationMs || GAME_DURATION_MS;

      this.elapsedMs = 0;
      this.remainingMs = this.durationMs;
      this.nextDoorMutationMs = 12000;
      this.status = 'running'; // 'waiting' | 'running' | 'finished'
      this.finishReason = null; // 'extracted' | 'timeout' | 'manual'

      this.players = new Map();
      this.bots = [];
      this.lasers = [];
      this.events = []; // Transient events emitted for audio/VFX
      this.nextLaserId = 1;
      this.lastStormPulseMs = 0;

      if (this.botCount > 0) {
        this._spawnBots(this.botCount);
      }
    }

    _cellCenter(col, row) {
      return {
        x: (col + 0.5) * CELL_SIZE,
        y: (row + 0.5) * CELL_SIZE
      };
    }

    _spawnBots(count) {
      const spawns = this.maze.botSpawns;
      for (let i = 0; i < count; i++) {
        const sp = spawns[i % spawns.length] || { col: 15, row: 9 };
        const pos = this._cellCenter(sp.col, sp.row);
        const dirs = [
          { x: 1, y: 0 },
          { x: -1, y: 0 },
          { x: 0, y: 1 },
          { x: 0, y: -1 }
        ];
        const d = dirs[i % dirs.length];
        this.bots.push({
          id: `bot_${i + 1}`,
          name: `Drone-S${i + 1}`,
          x: pos.x,
          y: pos.y,
          vx: d.x * BOT_SPEED,
          vy: d.y * BOT_SPEED,
          aimAngle: Math.atan2(d.y, d.x),
          hp: 2,
          alive: true,
          respawnAtMs: 0,
          stunnedUntilMs: 0,
          lastShotMs: 0,
          spawnCol: sp.col,
          spawnRow: sp.row
        });
      }
    }

    addPlayer(id, pseudo, slotIndex = 0) {
      const sp = slotIndex % 2 === 0 ? this.maze.spawn1 : this.maze.spawn2;
      const pos = this._cellCenter(sp.col, sp.row);
      const colors = ['#e5c85c', '#5ce5b8', '#ff9e44', '#d48cff'];
      const player = {
        id,
        pseudo: (pseudo || `Agent-${slotIndex + 1}`).slice(0, 18),
        slot: slotIndex,
        color: colors[slotIndex % colors.length],
        x: pos.x,
        y: pos.y,
        aimAngle: 0,
        score: 0,
        doorsCrossed: 0,
        wallsDestroyed: 0,
        botsTagged: 0,
        hitsTaken: 0,
        shotsFired: 0,
        shotsHit: 0,
        clicks: 0,
        invertedScoreGained: 0,
        sequencesTriggered: 0,
        extracted: false,
        extractTimeMs: null,

        // Status timers (relative to elapsedMs)
        weaponMode: 'STANDARD',
        weaponUntilMs: 0,
        invertControlsUntilMs: 0,
        invertPointsUntilMs: 0,
        controlLossUntilMs: 0,
        speedBoostUntilMs: 0,
        shieldUntilMs: 0,
        scannerUntilMs: 0,
        lastShotMs: -1000,
        multiStages: [], // [{ atMs, type }]

        // Door glyph sequence
        glyphHistory: [],
        lastDoorId: null,
        lastDoorAtMs: -5000,

        // Biometrics (Sleep & Survive expedition telemetry)
        bpm: 74,
        spo2: 98,
        fatigue: 8, // 0-100
        injuredUntilMs: 0,
        statusLabel: 'OPTIMAL',

        // Latest input state
        input: { up: false, down: false, left: false, right: false, moveX: 0, moveY: 0, shoot: false, aimAngle: 0 }
      };
      this.players.set(id, player);
      return player;
    }

    removePlayer(id) {
      this.players.delete(id);
    }

    setPlayerInput(id, input) {
      const p = this.players.get(id);
      if (!p) return;
      p.input.up = !!input.up;
      p.input.down = !!input.down;
      p.input.left = !!input.left;
      p.input.right = !!input.right;
      p.input.moveX =
        typeof input.moveX === 'number' && Number.isFinite(input.moveX)
          ? Math.max(-1, Math.min(1, input.moveX))
          : 0;
      p.input.moveY =
        typeof input.moveY === 'number' && Number.isFinite(input.moveY)
          ? Math.max(-1, Math.min(1, input.moveY))
          : 0;
      p.input.shoot = !!input.shoot;
      if (typeof input.aimAngle === 'number' && Number.isFinite(input.aimAngle)) {
        p.input.aimAngle = input.aimAngle;
        p.aimAngle = input.aimAngle;
      }
      if (typeof input.clicksDelta === 'number' && input.clicksDelta > 0) {
        p.clicks += Math.min(20, Math.floor(input.clicksDelta));
      }
    }

    _pushEvent(type, data) {
      this.events.push({ type, atMs: this.elapsedMs, ...data });
    }

    consumeEvents() {
      const ev = this.events;
      this.events = [];
      return ev;
    }

    _isSolidTile(col, row) {
      if (row < 0 || row >= this.maze.rows || col < 0 || col >= this.maze.cols) return true;
      const t = this.maze.grid[row][col];
      return t === TILE.WALL_SOLID || t === TILE.WALL_DESTRUCTIBLE || t === TILE.WALL_REINFORCED;
    }

    _moveEntityWithCollision(entity, dx, dy, radius) {
      // Axis-separated collision for smooth wall sliding
      const tryX = entity.x + dx;
      if (!this._collidesWithWalls(tryX, entity.y, radius)) {
        entity.x = tryX;
      }
      const tryY = entity.y + dy;
      if (!this._collidesWithWalls(entity.x, tryY, radius)) {
        entity.y = tryY;
      }
    }

    _collidesWithWalls(cx, cy, radius) {
      const minCol = Math.floor((cx - radius) / CELL_SIZE);
      const maxCol = Math.floor((cx + radius) / CELL_SIZE);
      const minRow = Math.floor((cy - radius) / CELL_SIZE);
      const maxRow = Math.floor((cy + radius) / CELL_SIZE);

      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          if (!this._isSolidTile(c, r)) continue;
          const rx = c * CELL_SIZE;
          const ry = r * CELL_SIZE;
          const closestX = Math.max(rx, Math.min(cx, rx + CELL_SIZE));
          const closestY = Math.max(ry, Math.min(cy, ry + CELL_SIZE));
          const distSq = (cx - closestX) ** 2 + (cy - closestY) ** 2;
          if (distSq < radius * radius) return true;
        }
      }
      return false;
    }

    _addScore(player, delta, reason) {
      const inverted = this.elapsedMs < player.invertPointsUntilMs;
      const actualDelta = inverted ? -delta : delta;
      player.score += actualDelta;
      if (this.elapsedMs < player.invertControlsUntilMs && actualDelta > 0) {
        player.invertedScoreGained += actualDelta;
      }
      this._pushEvent('SCORE_POPUP', {
        playerId: player.id,
        x: player.x,
        y: player.y - 18,
        delta: actualDelta,
        inverted,
        reason
      });
    }

    _mutateDoors() {
      const effectKeys = Object.keys(DOOR_EFFECTS);
      for (const door of this.maze.doors) {
        door.effectId = effectKeys[Math.floor(Math.random() * effectKeys.length)];
        // Some doors flip mystery visibility on mutation
        if (Math.random() < 0.35) {
          door.mystery = !door.mystery;
        }
        door.cooldownUntil = 0;
      }
      this._pushEvent('DOORS_MUTATED', {
        message: 'Mutation du labyrinthe : les effets des portes ont changé !'
      });
    }

    _triggerDoor(player, door) {
      if (this.elapsedMs < door.cooldownUntil) return;
      if (player.lastDoorId === door.id && this.elapsedMs - player.lastDoorAtMs < 4500) return;

      player.lastDoorId = door.id;
      player.lastDoorAtMs = this.elapsedMs;
      door.cooldownUntil = this.elapsedMs + 5500;
      door.triggerCount += 1;
      player.doorsCrossed += 1;

      const effectId = door.effectId;
      const effect = DOOR_EFFECTS[effectId];

      // Reveal mystery door briefly when triggered
      door.mystery = false;

      // Update glyph sequence
      player.glyphHistory.push(door.glyph);
      if (player.glyphHistory.length > 3) player.glyphHistory.shift();

      this._pushEvent('DOOR_TRIGGERED', {
        playerId: player.id,
        doorId: door.id,
        effectId,
        effectName: effect.name,
        effectDesc: effect.desc,
        category: effect.category,
        glyph: door.glyph,
        x: door.x || (door.col + 0.5) * CELL_SIZE,
        y: door.y || (door.row + 0.5) * CELL_SIZE
      });

      // Apply immediate or timed effect
      switch (effectId) {
        case 'POINTS_SURGE':
          this._addScore(player, 200, 'Coffre Solaire');
          break;
        case 'POINTS_DRAIN':
          this._addScore(player, -120, 'Taxe Tempête');
          player.bpm = Math.min(175, player.bpm + 12);
          break;
        case 'INVERT_CONTROLS':
          player.invertControlsUntilMs = this.elapsedMs + 8000;
          player.bpm = Math.min(175, player.bpm + 18);
          this._addScore(player, 75, 'Désorientation');
          break;
        case 'INVERT_POINTS':
          player.invertPointsUntilMs = this.elapsedMs + 10000;
          player.bpm = Math.min(175, player.bpm + 14);
          break;
        case 'CONTROL_LOSS':
          player.controlLossUntilMs = this.elapsedMs + 2500;
          player.speedBoostUntilMs = this.elapsedMs + 6500;
          player.bpm = Math.min(180, player.bpm + 22);
          player.spo2 = Math.max(85, player.spo2 - 5);
          break;
        case 'MULTI_STAGE_STORM':
          // Multi-temps : Phase 1 immédiate, Phase 2 à +4s, Phase 3 à +8s
          player.speedBoostUntilMs = this.elapsedMs + 4000;
          this._addScore(player, 100, 'Déphasage P1');
          player.multiStages.push(
            { atMs: this.elapsedMs + 4000, stage: 'INVERT' },
            { atMs: this.elapsedMs + 8000, stage: 'SHIELD' }
          );
          break;
        case 'TELEPORT': {
          const candidates = this.maze.doors.filter((d) => d.id !== door.id);
          if (candidates.length > 0) {
            const target = candidates[Math.floor(Math.random() * candidates.length)];
            const pos = this._cellCenter(target.col, target.row);
            player.x = pos.x;
            player.y = pos.y;
            player.lastDoorId = target.id;
            player.lastDoorAtMs = this.elapsedMs;
            this._addScore(player, 90, 'Téléportation');
            this._pushEvent('TELEPORT_FX', { playerId: player.id, x: pos.x, y: pos.y });
          }
          break;
        }
        case 'WEAPON_TRIPLE':
          player.weaponMode = 'TRIPLE';
          player.weaponUntilMs = this.elapsedMs + 14000;
          this._addScore(player, 60, 'Triple Laser');
          break;
        case 'WEAPON_RICOCHET':
          player.weaponMode = 'RICOCHET';
          player.weaponUntilMs = this.elapsedMs + 14000;
          this._addScore(player, 60, 'Laser Ricochet');
          break;
        case 'WEAPON_SOLAR':
          player.weaponMode = 'SOLAR';
          player.weaponUntilMs = this.elapsedMs + 12000;
          this._addScore(player, 80, 'Rayon Solaire');
          break;
        case 'THERMAL_SCANNER':
          player.scannerUntilMs = this.elapsedMs + 15000;
          this._addScore(player, 70, 'Scanner Thermique');
          break;
        case 'SURPRISE_SOUND':
          this._addScore(player, 50, 'Signal Psyché');
          this._mutateDoors();
          break;
        case 'TIME_WARP_PLUS':
          this.remainingMs = Math.min(this.durationMs + 30000, this.remainingMs + 12000);
          player.spo2 = Math.min(100, player.spo2 + 6);
          player.bpm = Math.max(68, player.bpm - 14);
          this._addScore(player, 80, '+12s Oxygène');
          break;
        case 'TIME_WARP_MINUS':
          this.remainingMs = Math.max(1000, this.remainingMs - 8000);
          player.bpm = Math.min(175, player.bpm + 16);
          break;
      }

      // Check 3-door sequence combos
      if (player.glyphHistory.length === 3) {
        const match = DOOR_SEQUENCES.find(
          (seq) =>
            seq.sequence[0] === player.glyphHistory[0] &&
            seq.sequence[1] === player.glyphHistory[1] &&
            seq.sequence[2] === player.glyphHistory[2]
        );
        if (match) {
          player.sequencesTriggered += 1;
          player.glyphHistory = [];
          this._addScore(player, match.bonusPoints, match.name);
          if (match.bonusTimeMs) this.remainingMs += match.bonusTimeMs;
          if (match.grantWeapon) {
            player.weaponMode = match.grantWeapon;
            player.weaponUntilMs = this.elapsedMs + 16000;
          }
          if (match.purgeNegatives) {
            player.invertControlsUntilMs = 0;
            player.invertPointsUntilMs = 0;
            player.controlLossUntilMs = 0;
            player.spo2 = 99;
            player.bpm = 74;
          }
          if (match.grantShieldMs) {
            player.shieldUntilMs = this.elapsedMs + match.grantShieldMs;
          }
          if (match.grantScannerMs) {
            player.scannerUntilMs = this.elapsedMs + match.grantScannerMs;
            player.spo2 = 100;
            player.shieldUntilMs = Math.max(player.shieldUntilMs, this.elapsedMs + 8000);
          }
          if (match.shockwave) {
            this._triggerShockwave(player);
          }
          this._pushEvent('SEQUENCE_COMBO', {
            playerId: player.id,
            comboId: match.id,
            name: match.name,
            desc: match.desc
          });
        }
      }
    }

    _triggerShockwave(player) {
      const pCol = Math.floor(player.x / CELL_SIZE);
      const pRow = Math.floor(player.y / CELL_SIZE);
      for (let r = Math.max(1, pRow - 3); r <= Math.min(this.maze.rows - 2, pRow + 3); r++) {
        for (let c = Math.max(1, pCol - 3); c <= Math.min(this.maze.cols - 2, pCol + 3); c++) {
          if (this.maze.grid[r][c] === TILE.WALL_DESTRUCTIBLE) {
            this.maze.grid[r][c] = TILE.FLOOR;
            delete this.maze.wallHp[`${r},${c}`];
            player.wallsDestroyed += 1;
            this._pushEvent('WALL_DESTROYED', { col: c, row: r });
          }
        }
      }
      for (const bot of this.bots) {
        bot.stunnedUntilMs = this.elapsedMs + 5000;
      }
    }

    _fireWeapon(ownerId, ownerType, x, y, aimAngle, weaponKey) {
      const mode = WEAPON_MODES[weaponKey] || WEAPON_MODES.STANDARD;
      const half = (mode.count - 1) / 2;
      for (let i = 0; i < mode.count; i++) {
        const angle = aimAngle + (i - half) * mode.spread;
        const spawnDist = 14;
        const sx = x + Math.cos(angle) * spawnDist;
        const sy = y + Math.sin(angle) * spawnDist;
        const sCol = Math.floor(sx / CELL_SIZE);
        const sRow = Math.floor(sy / CELL_SIZE);
        const blocked = this._isSolidTile(sCol, sRow);
        this.lasers.push({
          id: this.nextLaserId++,
          ownerId,
          ownerType, // 'player' | 'bot'
          x: blocked ? x : sx,
          y: blocked ? y : sy,
          vx: Math.cos(angle) * mode.speed,
          vy: Math.sin(angle) * mode.speed,
          color: ownerType === 'bot' ? '#ff5252' : mode.color,
          bouncesLeft: mode.bounces,
          damage: mode.damage,
          pierce: mode.pierce,
          hitIds: new Set(),
          lifeMs: 1800
        });
      }
    }

    _hasLineOfSight(x1, y1, x2, y2) {
      const dist = Math.hypot(x2 - x1, y2 - y1);
      const steps = Math.ceil(dist / 16);
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        const c = Math.floor(px / CELL_SIZE);
        const r = Math.floor(py / CELL_SIZE);
        if (this._isSolidTile(c, r)) return false;
      }
      return true;
    }

    step(dtMs) {
      if (this.status !== 'running') return;
      const dt = Math.min(0.05, dtMs / 1000);
      this.elapsedMs += dtMs;
      this.remainingMs = Math.max(0, this.remainingMs - dtMs);

      if (this.remainingMs <= 0) {
        this.status = 'finished';
        this.finishReason = 'timeout';
        this._pushEvent('GAME_FINISHED', { reason: 'timeout' });
        return;
      }

      // Dynamic door mutation
      if (this.elapsedMs >= this.nextDoorMutationMs) {
        this.nextDoorMutationMs += 12000;
        this._mutateDoors();
      }

      // 1. Update players
      for (const player of this.players.values()) {
        this._updatePlayer(player, dt);
      }

      // 2. Update bots
      for (const bot of this.bots) {
        this._updateBot(bot, dt);
      }

      // 3. Update lasers
      this._updateLasers(dt, dtMs);
    }

    _updatePlayer(player, dt) {
      // Expire weapon
      if (player.weaponMode !== 'STANDARD' && this.elapsedMs >= player.weaponUntilMs) {
        player.weaponMode = 'STANDARD';
      }

      // Process multi-stage door effects
      if (player.multiStages.length > 0) {
        const remaining = [];
        for (const st of player.multiStages) {
          if (this.elapsedMs >= st.atMs) {
            if (st.stage === 'INVERT') {
              player.invertControlsUntilMs = this.elapsedMs + 4000;
              this._pushEvent('STAGE_EFFECT', {
                playerId: player.id,
                text: 'Déphasage P2 : Commandes inversées !'
              });
            } else if (st.stage === 'SHIELD') {
              player.shieldUntilMs = this.elapsedMs + 5000;
              this._pushEvent('STAGE_EFFECT', {
                playerId: player.id,
                text: 'Déphasage P3 : Bouclier activé !'
              });
            }
          } else {
            remaining.push(st);
          }
        }
        player.multiStages = remaining;
      }

      // Compute movement vector (digital keys or analog touch joystick)
      let mx = (player.input.right ? 1 : 0) - (player.input.left ? 1 : 0);
      let my = (player.input.down ? 1 : 0) - (player.input.up ? 1 : 0);
      if (mx === 0 && my === 0 && (player.input.moveX !== 0 || player.input.moveY !== 0)) {
        mx = player.input.moveX;
        my = player.input.moveY;
      }

      if (this.elapsedMs < player.invertControlsUntilMs) {
        mx = -mx;
        my = -my;
      }

      // Control loss magnetic drift/jitter
      if (this.elapsedMs < player.controlLossUntilMs) {
        mx = Math.sin(this.elapsedMs * 0.015 + player.slot) * 0.85;
        my = Math.cos(this.elapsedMs * 0.012 + player.slot) * 0.85;
      }

      const len = Math.hypot(mx, my);
      if (len > 1) {
        mx /= len;
        my /= len;
      }

      const speedMul = this.elapsedMs < player.speedBoostUntilMs ? 1.42 : 1.0;
      this._moveEntityWithCollision(
        player,
        mx * BASE_SPEED * speedMul * dt,
        my * BASE_SPEED * speedMul * dt,
        PLAYER_RADIUS
      );

      // Firing
      const wMode = WEAPON_MODES[player.weaponMode] || WEAPON_MODES.STANDARD;
      if (player.input.shoot && this.elapsedMs - player.lastShotMs >= wMode.cooldownMs) {
        player.lastShotMs = this.elapsedMs;
        player.shotsFired += 1;
        this._fireWeapon(player.id, 'player', player.x, player.y, player.aimAngle, player.weaponMode);
        this._pushEvent('LASER_FIRED', {
          playerId: player.id,
          weapon: player.weaponMode,
          x: player.x,
          y: player.y
        });
      }

      // Check current tile (Doors & Exit)
      const col = Math.floor(player.x / CELL_SIZE);
      const row = Math.floor(player.y / CELL_SIZE);
      if (row >= 0 && row < this.maze.rows && col >= 0 && col < this.maze.cols) {
        const tile = this.maze.grid[row][col];
        if (tile === TILE.DOOR) {
          const door = this.maze.doors.find((d) => d.col === col && d.row === row);
          if (door) this._triggerDoor(player, door);
        } else if (tile === TILE.EXIT && !player.extracted) {
          player.extracted = true;
          player.extractTimeMs = this.elapsedMs;
          const timeBonus = Math.round((this.remainingMs / 1000) * 12);
          this._addScore(player, 350 + timeBonus, 'Extraction Oasis !');
          this.status = 'finished';
          this.finishReason = 'extracted';
          this._pushEvent('GAME_FINISHED', { reason: 'extracted', winnerId: player.id });
        }
      }

      // Biometrics decay/recovery
      const targetBpm =
        this.elapsedMs < player.injuredUntilMs
          ? 148
          : this.elapsedMs < player.invertControlsUntilMs || this.remainingMs < 25000
          ? 118
          : 76;
      player.bpm += (targetBpm - player.bpm) * Math.min(1, dt * 1.8);
      player.spo2 = Math.min(99, player.spo2 + dt * 0.4);
      player.fatigue = Math.min(100, Math.round((this.elapsedMs / this.durationMs) * 45 + player.hitsTaken * 9));

      if (this.elapsedMs < player.injuredUntilMs) {
        player.statusLabel = 'BLESSÉ (IMPACT)';
      } else if (this.elapsedMs < player.controlLossUntilMs) {
        player.statusLabel = 'PERTE COMMANDES';
      } else if (this.elapsedMs < player.invertControlsUntilMs) {
        player.statusLabel = 'DÉSORIENTÉ';
      } else if (player.bpm > 110) {
        player.statusLabel = 'STRESS ÉLEVÉ';
      } else {
        player.statusLabel = 'OPTIMAL';
      }
    }

    _updateBot(bot, dt) {
      if (!bot.alive) {
        if (this.elapsedMs >= bot.respawnAtMs) {
          const pos = this._cellCenter(bot.spawnCol, bot.spawnRow);
          bot.x = pos.x;
          bot.y = pos.y;
          bot.hp = 2;
          bot.alive = true;
        }
        return;
      }

      if (this.elapsedMs < bot.stunnedUntilMs) return;

      // Find nearest player
      let nearest = null;
      let nearestDist = Infinity;
      for (const p of this.players.values()) {
        const d = Math.hypot(p.x - bot.x, p.y - bot.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = p;
        }
      }

      // Move and bounce/turn when hitting wall
      const prevX = bot.x;
      const prevY = bot.y;
      this._moveEntityWithCollision(bot, bot.vx * dt, bot.vy * dt, BOT_RADIUS);
      const moved = Math.hypot(bot.x - prevX, bot.y - prevY);

      if (moved < 0.25 || Math.random() < 0.015) {
        const dirs = [
          { x: 1, y: 0 },
          { x: -1, y: 0 },
          { x: 0, y: 1 },
          { x: 0, y: -1 }
        ];
        // Slight bias toward nearest player
        if (nearest && Math.random() < 0.55) {
          const dx = nearest.x - bot.x;
          const dy = nearest.y - bot.y;
          if (Math.abs(dx) > Math.abs(dy)) {
            bot.vx = Math.sign(dx) * BOT_SPEED;
            bot.vy = 0;
          } else {
            bot.vx = 0;
            bot.vy = Math.sign(dy) * BOT_SPEED;
          }
        } else {
          const d = dirs[Math.floor(Math.random() * dirs.length)];
          bot.vx = d.x * BOT_SPEED;
          bot.vy = d.y * BOT_SPEED;
        }
      }

      // Aim & fire if line of sight
      if (nearest && nearestDist < 360 && this._hasLineOfSight(bot.x, bot.y, nearest.x, nearest.y)) {
        bot.aimAngle = Math.atan2(nearest.y - bot.y, nearest.x - bot.x);
        if (this.elapsedMs - bot.lastShotMs > 1350) {
          bot.lastShotMs = this.elapsedMs;
          this._fireWeapon(bot.id, 'bot', bot.x, bot.y, bot.aimAngle, 'STANDARD');
          this._pushEvent('BOT_FIRED', { x: bot.x, y: bot.y });
        }
      } else {
        bot.aimAngle = Math.atan2(bot.vy, bot.vx);
      }
    }

    _updateLasers(dt, dtMs) {
      const aliveLasers = [];
      for (const l of this.lasers) {
        l.lifeMs -= dtMs;
        if (l.lifeMs <= 0) continue;

        const nextX = l.x + l.vx * dt;
        const nextY = l.y + l.vy * dt;
        const col = Math.floor(nextX / CELL_SIZE);
        const row = Math.floor(nextY / CELL_SIZE);

        // Check wall hit
        if (this._isSolidTile(col, row)) {
          const tile =
            row >= 0 && row < this.maze.rows && col >= 0 && col < this.maze.cols
              ? this.maze.grid[row][col]
              : TILE.WALL_SOLID;

          if (tile === TILE.WALL_DESTRUCTIBLE && l.ownerType === 'player') {
            const key = `${row},${col}`;
            const newHp = (this.maze.wallHp[key] || 2) - l.damage;
            const owner = this.players.get(l.ownerId);
            if (newHp <= 0) {
              this.maze.grid[row][col] = TILE.FLOOR;
              delete this.maze.wallHp[key];
              if (owner) {
                owner.wallsDestroyed += 1;
                owner.shotsHit += 1;
                this._addScore(owner, 65, 'Raccourci ouvert !');
              }
              this._pushEvent('WALL_DESTROYED', { col, row, x: nextX, y: nextY });
            } else {
              this.maze.wallHp[key] = newHp;
              if (owner) owner.shotsHit += 1;
              this._pushEvent('WALL_CRACKED', { col, row, x: nextX, y: nextY });
            }
            if (!l.pierce) continue;
          } else if (tile === TILE.WALL_REINFORCED && l.ownerType === 'player') {
            // Indestructible wall penalty (only once per laser!)
            const owner = this.players.get(l.ownerId);
            if (owner) {
              this.remainingMs = Math.max(1000, this.remainingMs - 1500);
              this._addScore(owner, -15, 'Mur Blindé (-1.5s)');
            }
            this._pushEvent('WALL_REINFORCED_HIT', { col, row, x: nextX, y: nextY });
            if (l.bouncesLeft > 0) {
              const prevCol = Math.floor(l.x / CELL_SIZE);
              const prevRow = Math.floor(l.y / CELL_SIZE);
              if (prevCol !== col) l.vx = -l.vx;
              if (prevRow !== row) l.vy = -l.vy;
              if (prevCol === col && prevRow === row) {
                l.vx = -l.vx;
                l.vy = -l.vy;
              }
              l.bouncesLeft -= 1;
              aliveLasers.push(l);
            }
            continue;
          } else if (l.bouncesLeft > 0) {
            // Ricochet logic
            const prevCol = Math.floor(l.x / CELL_SIZE);
            const prevRow = Math.floor(l.y / CELL_SIZE);
            if (prevCol !== col) l.vx = -l.vx;
            if (prevRow !== row) l.vy = -l.vy;
            l.bouncesLeft -= 1;
            this._pushEvent('LASER_BOUNCE', { x: l.x, y: l.y });
            aliveLasers.push(l);
            continue;
          } else {
            this._pushEvent('LASER_SPARK', { x: l.x, y: l.y, color: l.color });
            continue;
          }
        }

        l.x = nextX;
        l.y = nextY;

        // Check bot hits (by player lasers)
        let consumed = false;
        if (l.ownerType === 'player') {
          for (const bot of this.bots) {
            if (!bot.alive || (l.hitIds && l.hitIds.has(bot.id))) continue;
            if (Math.hypot(bot.x - l.x, bot.y - l.y) < BOT_RADIUS + 5) {
              if (l.hitIds) l.hitIds.add(bot.id);
              bot.hp -= l.damage;
              const owner = this.players.get(l.ownerId);
              if (owner) owner.shotsHit += 1;
              if (bot.hp <= 0) {
                bot.alive = false;
                bot.respawnAtMs = this.elapsedMs + 7500;
                if (owner) {
                  owner.botsTagged += 1;
                  this._addScore(owner, 130, `${bot.name} neutralisé`);
                }
                this._pushEvent('BOT_ELIMINATED', { x: bot.x, y: bot.y, botId: bot.id });
              } else {
                this._pushEvent('BOT_HIT', { x: bot.x, y: bot.y, botId: bot.id });
              }
              if (!l.pierce) {
                consumed = true;
                break;
              }
            }
          }
        }
        if (consumed) continue;

        // Check player hits (by bots or other players)
        for (const p of this.players.values()) {
          if (p.id === l.ownerId || (l.hitIds && l.hitIds.has(p.id))) continue;
          if (Math.hypot(p.x - l.x, p.y - l.y) < PLAYER_RADIUS + 4) {
            if (l.hitIds) l.hitIds.add(p.id);
            if (this.elapsedMs < p.shieldUntilMs) {
              this._pushEvent('SHIELD_BLOCK', { playerId: p.id, x: p.x, y: p.y });
            } else {
              p.hitsTaken += 1;
              p.bpm = Math.min(182, p.bpm + 25);
              p.spo2 = Math.max(86, p.spo2 - 3);
              p.injuredUntilMs = this.elapsedMs + 3500;
              this._addScore(p, -50, 'Touché par laser');
              if (l.ownerType === 'player') {
                const attacker = this.players.get(l.ownerId);
                if (attacker) {
                  attacker.shotsHit += 1;
                  this._addScore(attacker, 100, `Touché ${p.pseudo}`);
                }
              }
              this._pushEvent('PLAYER_HIT', { playerId: p.id, x: p.x, y: p.y });
            }
            consumed = true;
            break;
          }
        }
        if (!consumed) aliveLasers.push(l);
      }
      this.lasers = aliveLasers;
    }

    computePsychoProfile(player) {
      const accuracy = player.shotsFired > 0 ? Math.min(100, Math.round((player.shotsHit / player.shotsFired) * 100)) : 50;
      const sangFroid = Math.max(15, Math.min(100, 95 - player.hitsTaken * 12 + (player.extracted ? 10 : 0)));
      const adaptabilite = Math.max(
        20,
        Math.min(100, 50 + player.doorsCrossed * 3 + player.sequencesTriggered * 18 + Math.round(player.invertedScoreGained / 40))
      );
      const audace = Math.max(15, Math.min(100, 35 + player.wallsDestroyed * 10 + player.botsTagged * 12 + player.doorsCrossed * 2));
      const overall = Math.round((sangFroid * 0.3 + adaptabilite * 0.3 + audace * 0.2 + accuracy * 0.2));

      let verdict = 'APTE — ÉCLAIREUR DÉSERTIQUE';
      let summary =
        'Excellente gestion du stress et des mirages sensoriels. Prêt pour les 125 jours d\'expédition.';
      if (overall >= 82) {
        verdict = 'APTE ÉLITE — COMMANDANT D\'EXPÉDITION';
        summary =
          'Sang-froid exceptionnel face aux commandes inversées et aux pièges du labyrinthe. Profil optimal pour survivre 125 jours en milieu hostile.';
      } else if (overall < 50) {
        verdict = 'RÉSERVE MÉDICALE — ENTRAÎNEMENT REQUIS';
        summary =
          'Sensibilité élevée aux perturbations magnétiques et pertes de repères. Renforcer la gestion du pouls avant le départ.';
      } else if (overall < 68) {
        verdict = 'APTE SOUS CONDITION — VIGILANCE MIRAGE';
        summary =
          'Bonnes réactions tactiques mais quelques hésitations sur les portes mystères. Maintenir l\'hydratation et le suivi SpO2.';
      }

      return {
        overall,
        sangFroid,
        adaptabilite,
        audace,
        precision: accuracy,
        verdict,
        summary
      };
    }

    getSnapshot() {
      return {
        mode: this.mode,
        status: this.status,
        finishReason: this.finishReason,
        elapsedMs: Math.round(this.elapsedMs),
        remainingMs: Math.round(this.remainingMs),
        nextDoorMutationInMs: Math.max(0, Math.round(this.nextDoorMutationMs - this.elapsedMs)),
        maze: {
          cols: this.maze.cols,
          rows: this.maze.rows,
          grid: this.maze.grid,
          wallHp: this.maze.wallHp,
          doors: this.maze.doors,
          exitCell: this.maze.exitCell
        },
        players: Array.from(this.players.values()).map((p) => ({
          id: p.id,
          pseudo: p.pseudo,
          slot: p.slot,
          color: p.color,
          x: Math.round(p.x * 10) / 10,
          y: Math.round(p.y * 10) / 10,
          aimAngle: p.aimAngle,
          score: p.score,
          doorsCrossed: p.doorsCrossed,
          wallsDestroyed: p.wallsDestroyed,
          botsTagged: p.botsTagged,
          hitsTaken: p.hitsTaken,
          shotsFired: p.shotsFired,
          shotsHit: p.shotsHit,
          clicks: p.clicks,
          sequencesTriggered: p.sequencesTriggered,
          extracted: p.extracted,
          weaponMode: p.weaponMode,
          weaponRemMs: Math.max(0, Math.round(p.weaponUntilMs - this.elapsedMs)),
          invertControlsRemMs: Math.max(0, Math.round(p.invertControlsUntilMs - this.elapsedMs)),
          invertPointsRemMs: Math.max(0, Math.round(p.invertPointsUntilMs - this.elapsedMs)),
          controlLossRemMs: Math.max(0, Math.round(p.controlLossUntilMs - this.elapsedMs)),
          shieldRemMs: Math.max(0, Math.round(p.shieldUntilMs - this.elapsedMs)),
          scannerRemMs: Math.max(0, Math.round(p.scannerUntilMs - this.elapsedMs)),
          glyphHistory: p.glyphHistory,
          bpm: Math.round(p.bpm),
          spo2: Math.round(p.spo2),
          fatigue: p.fatigue,
          statusLabel: p.statusLabel,
          psycho: this.computePsychoProfile(p)
        })),
        bots: this.bots.map((b) => ({
          id: b.id,
          name: b.name,
          x: Math.round(b.x * 10) / 10,
          y: Math.round(b.y * 10) / 10,
          aimAngle: b.aimAngle,
          alive: b.alive,
          stunned: this.elapsedMs < b.stunnedUntilMs
        })),
        lasers: this.lasers.map((l) => ({
          id: l.id,
          x: Math.round(l.x),
          y: Math.round(l.y),
          vx: l.vx,
          vy: l.vy,
          color: l.color,
          ownerType: l.ownerType
        }))
      };
    }
  }

  return { GameSimulation };
});
