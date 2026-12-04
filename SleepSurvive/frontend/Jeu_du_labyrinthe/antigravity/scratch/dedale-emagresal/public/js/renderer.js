(function (root) {
  const { TILE, CELL_SIZE, DOOR_GLYPHS, DOOR_EFFECTS } = root.DedaleConstants;

  const SAND = '#d9c29a';
  const SAND_DARK = '#cbb184';
  const INK = '#000000';
  const ALERT = '#9e1c1c';

  class DedaleRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.particles = [];
      this.popups = [];
      this.camX = 0;
      this.camY = 0;
      this.screenShake = 0;
      this.dust = Array.from({ length: 42 }, () => ({
        x: Math.random() * 1200,
        y: Math.random() * 900,
        vx: 16 + Math.random() * 24,
        vy: 5 + Math.random() * 10,
        r: 1.5 + Math.random() * 2
      }));
    }

    addBurst(x, y, color = INK, count = 14) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 40 + Math.random() * 140;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.45 + Math.random() * 0.3,
          maxLife: 0.75,
          color,
          size: 2.5 + Math.random() * 3
        });
      }
    }

    addPopup(x, y, text, color = INK) {
      this.popups.push({
        x,
        y,
        text,
        color,
        life: 1.25,
        maxLife: 1.25
      });
    }

    triggerShake(amount = 6) {
      this.screenShake = Math.max(this.screenShake, amount);
    }

    processEvents(events, audio) {
      if (!events || events.length === 0) return;
      for (const ev of events) {
        switch (ev.type) {
          case 'LASER_FIRED':
            if (audio) audio.playLaser(ev.weapon);
            break;
          case 'WALL_DESTROYED': {
            const wx = ev.x || (ev.col + 0.5) * CELL_SIZE;
            const wy = ev.y || (ev.row + 0.5) * CELL_SIZE;
            this.addBurst(wx, wy, INK, 18);
            this.triggerShake(4);
            if (audio) audio.playWallDestroy();
            break;
          }
          case 'WALL_CRACKED':
            this.addBurst(ev.x, ev.y, INK, 6);
            break;
          case 'WALL_REINFORCED_HIT':
            this.addBurst(ev.x, ev.y, ALERT, 10);
            this.addPopup(ev.x, ev.y - 12, 'BLINDÉ -1.5s', ALERT);
            if (audio) audio.playWallClank();
            break;
          case 'LASER_SPARK':
            this.addBurst(ev.x, ev.y, INK, 5);
            break;
          case 'BOT_ELIMINATED':
            this.addBurst(ev.x, ev.y, ALERT, 20);
            this.triggerShake(5);
            if (audio) audio.playWallDestroy();
            break;
          case 'PLAYER_HIT':
            this.addBurst(ev.x, ev.y, ALERT, 16);
            this.triggerShake(8);
            if (audio) audio.playHit();
            break;
          case 'SHIELD_BLOCK':
            this.addBurst(ev.x, ev.y, INK, 12);
            this.addPopup(ev.x, ev.y - 18, 'BOUCLIER', INK);
            break;
          case 'DOOR_TRIGGERED':
            this.addBurst(ev.x, ev.y, INK, 16);
            this.addPopup(ev.x, ev.y - 14, ev.effectName, ev.category === 'negative' ? ALERT : INK);
            if (audio) {
              if (ev.effectId === 'SURPRISE_SOUND') audio.playSurpriseSound();
              else audio.playDoor(ev.category);
            }
            break;
          case 'TELEPORT_FX':
            this.addBurst(ev.x, ev.y, INK, 24);
            this.triggerShake(5);
            if (audio) audio.playTeleport();
            break;
          case 'SEQUENCE_COMBO':
            this.triggerShake(7);
            if (audio) audio.playSequenceCombo();
            break;
          case 'SCORE_POPUP': {
            const sign = ev.delta >= 0 ? '+' : '';
            this.addPopup(ev.x, ev.y, `${sign}${ev.delta}`, ev.delta >= 0 ? INK : ALERT);
            break;
          }
          case 'GAME_FINISHED':
            if (ev.reason === 'extracted' && audio) audio.playExtracted();
            break;
        }
      }
    }

    render(snapshot, focusPlayerId, dtSec = 0.016, stormActive = false) {
      if (!snapshot || !snapshot.maze) return;
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const { maze, players, bots, lasers, elapsedMs } = snapshot;

      const focusPlayer =
        players.find((p) => p.id === focusPlayerId) || players[0] || { x: 200, y: 200, scannerRemMs: 0 };
      const scannerOn = (focusPlayer.scannerRemMs || 0) > 0;

      const worldW = maze.cols * CELL_SIZE;
      const worldH = maze.rows * CELL_SIZE;
      const targetCamX = Math.max(0, Math.min(Math.max(0, worldW - w), focusPlayer.x - w / 2));
      const targetCamY = Math.max(0, Math.min(Math.max(0, worldH - h), focusPlayer.y - h / 2));
      this.camX += (targetCamX - this.camX) * Math.min(1, dtSec * 8);
      this.camY += (targetCamY - this.camY) * Math.min(1, dtSec * 8);

      let shakeX = 0;
      let shakeY = 0;
      if (this.screenShake > 0.1) {
        shakeX = (Math.random() - 0.5) * this.screenShake * 2;
        shakeY = (Math.random() - 0.5) * this.screenShake * 2;
        this.screenShake *= Math.pow(0.05, dtSec);
      } else {
        this.screenShake = 0;
      }

      // Fond sable
      ctx.fillStyle = SAND;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(-Math.round(this.camX - shakeX), -Math.round(this.camY - shakeY));

      // Grille tactique fine
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.09)';
      ctx.lineWidth = 1;
      for (let c = 0; c <= maze.cols; c++) {
        ctx.beginPath();
        ctx.moveTo(c * CELL_SIZE, 0);
        ctx.lineTo(c * CELL_SIZE, worldH);
        ctx.stroke();
      }
      for (let r = 0; r <= maze.rows; r++) {
        ctx.beginPath();
        ctx.moveTo(0, r * CELL_SIZE);
        ctx.lineTo(worldW, r * CELL_SIZE);
        ctx.stroke();
      }

      // Tuiles du dédale
      for (let r = 0; r < maze.rows; r++) {
        for (let c = 0; c < maze.cols; c++) {
          const tile = maze.grid[r][c];
          const x = c * CELL_SIZE;
          const y = r * CELL_SIZE;

          if (tile === TILE.WALL_SOLID) {
            ctx.fillStyle = INK;
            ctx.fillRect(x, y, CELL_SIZE, CELL_SIZE);
            ctx.strokeStyle = 'rgba(217, 194, 154, 0.22)';
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 2.5, y + 2.5, CELL_SIZE - 5, CELL_SIZE - 5);
          } else if (tile === TILE.WALL_DESTRUCTIBLE) {
            ctx.fillStyle = scannerOn ? '#b89b6a' : SAND_DARK;
            ctx.fillRect(x + 2, y + 2, CELL_SIZE - 4, CELL_SIZE - 4);
            ctx.strokeStyle = INK;
            ctx.lineWidth = scannerOn ? 3 : 2;
            ctx.strokeRect(x + 2, y + 2, CELL_SIZE - 4, CELL_SIZE - 4);
            // Fissures noires nettes
            ctx.beginPath();
            ctx.moveTo(x + 10, y + 8);
            ctx.lineTo(x + 22, y + 24);
            ctx.lineTo(x + 36, y + 16);
            ctx.moveTo(x + 22, y + 24);
            ctx.lineTo(x + 18, y + 40);
            ctx.stroke();
            if (scannerOn) {
              ctx.fillStyle = INK;
              ctx.font = 'bold 8px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText('CIBLE', x + CELL_SIZE / 2, y + CELL_SIZE - 6);
            }
          } else if (tile === TILE.WALL_REINFORCED) {
            ctx.fillStyle = INK;
            ctx.fillRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2);
            ctx.strokeStyle = scannerOn ? ALERT : SAND;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + 10, y + 10);
            ctx.lineTo(x + CELL_SIZE - 10, y + CELL_SIZE - 10);
            ctx.moveTo(x + CELL_SIZE - 10, y + 10);
            ctx.lineTo(x + 10, y + CELL_SIZE - 10);
            ctx.stroke();
          } else if (tile === TILE.EXIT) {
            const pulse = 0.72 + 0.28 * Math.sin(elapsedMs * 0.006);
            ctx.fillStyle = INK;
            ctx.fillRect(x + 4, y + 4, CELL_SIZE - 8, CELL_SIZE - 8);
            ctx.strokeStyle = SAND;
            ctx.lineWidth = 2;
            ctx.strokeRect(
              x + CELL_SIZE / 2 - 15 * pulse,
              y + CELL_SIZE / 2 - 15 * pulse,
              30 * pulse,
              30 * pulse
            );
            ctx.fillStyle = SAND;
            ctx.font = 'bold 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('OASIS', x + CELL_SIZE / 2, y + CELL_SIZE / 2);
          }
        }
      }

      // Portes
      for (const door of maze.doors) {
        const cx = (door.col + 0.5) * CELL_SIZE;
        const cy = (door.row + 0.5) * CELL_SIZE;
        const onCooldown = elapsedMs < door.cooldownUntil;
        const hidden = door.mystery && !scannerOn;
        const glyphObj = DOOR_GLYPHS.find((g) => g.id === door.glyph) || DOOR_GLYPHS[0];
        const eff = DOOR_EFFECTS[door.effectId];

        ctx.save();
        if (onCooldown) {
          ctx.fillStyle = SAND_DARK;
          ctx.fillRect(door.col * CELL_SIZE + 5, door.row * CELL_SIZE + 5, CELL_SIZE - 10, CELL_SIZE - 10);
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(door.col * CELL_SIZE + 5, door.row * CELL_SIZE + 5, CELL_SIZE - 10, CELL_SIZE - 10);
          ctx.setLineDash([]);
          ctx.fillStyle = INK;
          ctx.font = 'bold 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('·', cx, cy);
        } else {
          // Porte active en bloc noir inversé (signature Sleep & Survive)
          ctx.fillStyle = INK;
          ctx.fillRect(door.col * CELL_SIZE + 5, door.row * CELL_SIZE + 5, CELL_SIZE - 10, CELL_SIZE - 10);
          ctx.strokeStyle = SAND;
          ctx.lineWidth = 1.5;
          if (hidden) ctx.setLineDash([3, 3]);
          ctx.strokeRect(door.col * CELL_SIZE + 8, door.row * CELL_SIZE + 8, CELL_SIZE - 16, CELL_SIZE - 16);
          ctx.setLineDash([]);

          ctx.fillStyle = SAND;
          ctx.font = 'bold 15px "JetBrains Mono", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(hidden ? '?' : glyphObj.symbol, cx, cy - 3);

          if (!hidden && eff) {
            ctx.font = 'bold 8px "JetBrains Mono", monospace';
            ctx.fillText(eff.icon, cx, cy + 12);
          }
        }
        ctx.restore();
      }

      // Lasers
      for (const l of lasers) {
        const ang = Math.atan2(l.vy, l.vx);
        ctx.save();
        ctx.strokeStyle = l.ownerType === 'bot' ? ALERT : INK;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(l.x - Math.cos(ang) * 14, l.y - Math.sin(ang) * 14);
        ctx.lineTo(l.x + Math.cos(ang) * 7, l.y + Math.sin(ang) * 7);
        ctx.stroke();
        ctx.restore();
      }

      // Bots (Drones)
      for (const bot of bots) {
        if (!bot.alive) continue;
        ctx.save();
        ctx.translate(bot.x, bot.y);
        ctx.rotate(bot.aimAngle);
        ctx.fillStyle = bot.stunned ? SAND_DARK : ALERT;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const rad = 13;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.fillRect(6, -2, 11, 4);
        ctx.restore();

        ctx.fillStyle = ALERT;
        ctx.font = 'bold 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(bot.stunned ? 'ÉTOURDI' : bot.name, bot.x, bot.y - 18);
      }

      // Joueurs
      for (const p of players) {
        ctx.save();
        ctx.translate(p.x, p.y);

        if (p.shieldRemMs > 0) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(0, 0, 19, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (p.invertControlsRemMs > 0 || p.controlLossRemMs > 0) {
          ctx.strokeStyle = ALERT;
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, 22, elapsedMs * 0.005, elapsedMs * 0.005 + Math.PI * 1.5);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        ctx.rotate(p.aimAngle);
        const isFirst = p.slot % 2 === 0;
        ctx.fillStyle = isFirst ? INK : SAND;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(-11, -10);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-11, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Visière contrastée
        ctx.fillStyle = isFirst ? SAND : INK;
        ctx.fillRect(2, -3, 6, 6);
        ctx.restore();

        ctx.fillStyle = INK;
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(p.pseudo, p.x, p.y - 20);
      }

      // Particules
      const aliveParticles = [];
      for (const pt of this.particles) {
        pt.life -= dtSec;
        if (pt.life <= 0) continue;
        pt.x += pt.vx * dtSec;
        pt.y += pt.vy * dtSec;
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        aliveParticles.push(pt);
      }
      ctx.globalAlpha = 1;
      this.particles = aliveParticles;

      // Popups texte
      const alivePopups = [];
      for (const pop of this.popups) {
        pop.life -= dtSec;
        if (pop.life <= 0) continue;
        pop.y -= 26 * dtSec;
        ctx.globalAlpha = Math.min(1, pop.life / 0.5);
        ctx.fillStyle = pop.color;
        ctx.font = 'bold 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pop.text, pop.x, pop.y);
        alivePopups.push(pop);
      }
      ctx.globalAlpha = 1;
      this.popups = alivePopups;

      ctx.restore();

      // Grains de sable (tempête de sable)
      if (stormActive) {
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        for (const d of this.dust) {
          d.x = (d.x + d.vx * dtSec * 3.5) % w;
          d.y = (d.y + d.vy * dtSec * 3.5) % h;
          ctx.fillRect(d.x, d.y, d.r + 1, 2);
        }
        ctx.fillStyle = 'rgba(180, 145, 90, 0.24)';
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // Bordure d'alerte lors de désorientation
      if (focusPlayer.invertControlsRemMs > 0 || focusPlayer.controlLossRemMs > 0) {
        ctx.save();
        ctx.strokeStyle = ALERT;
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.restore();
      }

      // Minimap Sable & Noir
      this._renderMinimap(ctx, w, maze, players, bots, focusPlayer, scannerOn);
    }

    _renderMinimap(ctx, canvasW, maze, players, bots, focusPlayer, scannerOn) {
      const scale = canvasW < 600 ? 3 : 5;
      const mapW = maze.cols * scale;
      const mapH = maze.rows * scale;
      const ox = canvasW - mapW - 10;
      const oy = 10;

      ctx.save();
      ctx.fillStyle = SAND;
      ctx.fillRect(ox - 2, oy - 2, mapW + 4, mapH + 4);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.strokeRect(ox - 2, oy - 2, mapW + 4, mapH + 4);

      for (let r = 0; r < maze.rows; r++) {
        for (let c = 0; c < maze.cols; c++) {
          const t = maze.grid[r][c];
          if (t === TILE.WALL_SOLID || t === TILE.WALL_REINFORCED) {
            ctx.fillStyle = INK;
            ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
          } else if (t === TILE.WALL_DESTRUCTIBLE) {
            ctx.fillStyle = scannerOn ? ALERT : '#8c7753';
            ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
          } else if (t === TILE.DOOR) {
            ctx.fillStyle = '#5c4b2e';
            ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
          } else if (t === TILE.EXIT) {
            ctx.fillStyle = INK;
            ctx.fillRect(ox + c * scale - 1, oy + r * scale - 1, scale + 2, scale + 2);
          }
        }
      }

      for (const b of bots) {
        if (!b.alive) continue;
        ctx.fillStyle = ALERT;
        ctx.fillRect(ox + (b.x / CELL_SIZE) * scale - 1.5, oy + (b.y / CELL_SIZE) * scale - 1.5, 3, 3);
      }

      for (const p of players) {
        ctx.fillStyle = p.id === focusPlayer.id ? INK : '#5c4b2e';
        ctx.beginPath();
        ctx.arc(ox + (p.x / CELL_SIZE) * scale, oy + (p.y / CELL_SIZE) * scale, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  root.DedaleRenderer = DedaleRenderer;
})(window);
