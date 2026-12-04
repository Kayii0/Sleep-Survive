// Moteur de rendu Canvas 2D — esthétique sable (#d9c29a) et noir (#000000)
(function (global) {
  'use strict';

  const SAND = '#d9c29a';
  const INK = '#000000';

  function renderArena(canvas, snapshot, timeNow = 0) {
    if (!canvas || !snapshot) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { TILE, TILE_SIZE } = global.DedaleEngine;
    const w = snapshot.cols * TILE_SIZE;
    const h = snapshot.rows * TILE_SIZE;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    // Fond sable désert
    ctx.fillStyle = SAND;
    ctx.fillRect(0, 0, w, h);

    // Grille subtile du dédale
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= snapshot.cols; x++) {
      ctx.beginPath();
      ctx.moveTo(x * TILE_SIZE, 0);
      ctx.lineTo(x * TILE_SIZE, h);
      ctx.stroke();
    }
    for (let y = 0; y <= snapshot.rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * TILE_SIZE);
      ctx.lineTo(w, y * TILE_SIZE);
      ctx.stroke();
    }

    const p1 = snapshot.players[0];
    const radarActive = p1 && p1.effects && p1.effects.radarReveal > 0;

    // Tuiles du labyrinthe
    for (let y = 0; y < snapshot.rows; y++) {
      for (let x = 0; x < snapshot.cols; x++) {
        const cell = snapshot.grid[y][x];
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;

        if (cell === TILE.SOLID) {
          ctx.fillStyle = INK;
          ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.strokeStyle = SAND;
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        } else if (cell === TILE.DESTRUCTIBLE) {
          const hp = snapshot.wallHp?.[y]?.[x] ?? 2;
          ctx.fillStyle = hp === 1 ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.82)';
          ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          // Hachures / fissures de mur destructible
          ctx.strokeStyle = SAND;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + 6, py + 6);
          ctx.lineTo(px + TILE_SIZE - 6, py + TILE_SIZE - 6);
          ctx.moveTo(px + TILE_SIZE - 6, py + 6);
          ctx.lineTo(px + 6, py + TILE_SIZE - 6);
          ctx.stroke();

          if (radarActive) {
            ctx.strokeStyle = INK;
            ctx.lineWidth = 2;
            ctx.strokeRect(px, py, TILE_SIZE, TILE_SIZE);
          }
        } else if (cell === TILE.EXIT) {
          // Balise de sortie du 125e jour
          const pulse = 0.5 + 0.5 * Math.sin(timeNow * 0.006);
          ctx.fillStyle = INK;
          ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = SAND;
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 6 + pulse * 3, py + 6 + pulse * 3, TILE_SIZE - 12 - pulse * 6, TILE_SIZE - 12 - pulse * 6);
          ctx.fillStyle = SAND;
          ctx.font = 'bold 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('SORTIE', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
        } else if (cell === TILE.O2) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 9, py + 9, TILE_SIZE - 18, TILE_SIZE - 18);
          ctx.fillStyle = INK;
          ctx.font = 'bold 11px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('O₂', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
        }
      }
    }

    // Portes dynamiques
    for (const door of snapshot.doors) {
      const px = door.x * TILE_SIZE;
      const py = door.y * TILE_SIZE;
      const active = door.cooldown <= 0;

      ctx.save();
      ctx.fillStyle = active ? INK : 'rgba(0,0,0,0.22)';
      ctx.fillRect(px + 5, py + 5, TILE_SIZE - 10, TILE_SIZE - 10);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);

      ctx.fillStyle = active ? SAND : INK;
      ctx.font = 'bold 16px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = door.mystery && !radarActive ? '?' : door.symbol;
      ctx.fillText(label, px + TILE_SIZE / 2, py + TILE_SIZE / 2 + 1);
      ctx.restore();
    }

    // Bots sentinelles
    for (const bot of snapshot.bots) {
      ctx.save();
      ctx.translate(bot.x, bot.y);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(13, 0);
      ctx.lineTo(0, 13);
      ctx.lineTo(-13, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = SAND;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Tirs Laser
    for (const l of snapshot.lasers) {
      const a = Math.atan2(l.vy, l.vx);
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(a);
      ctx.strokeStyle = INK;
      ctx.lineWidth = l.isBot ? 2.5 : 4;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      if (!l.isBot) {
        ctx.strokeStyle = SAND;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(6, 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Étincelles
    for (const s of snapshot.sparks) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, (0.28 - s.life) * 35, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Joueurs
    snapshot.players.forEach((p, idx) => {
      ctx.save();
      ctx.translate(p.x, p.y);

      if (p.shield) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.rotate(p.angle);
      ctx.fillStyle = idx === 0 ? INK : SAND;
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

      // Flash quand touché
      if (p.hitFlash > 0) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Étiquette joueur
      ctx.fillStyle = INK;
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(idx === 0 ? 'J1' : 'J2', p.x, p.y - 18);
    });
  }

  function renderPlan(canvas, snapshot) {
    if (!canvas || !snapshot) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { TILE, TILE_SIZE } = global.DedaleEngine;
    const cw = canvas.width;
    const ch = canvas.height;
    const sx = cw / snapshot.cols;
    const sy = ch / snapshot.rows;

    ctx.fillStyle = SAND;
    ctx.fillRect(0, 0, cw, ch);

    for (let y = 0; y < snapshot.rows; y++) {
      for (let x = 0; x < snapshot.cols; x++) {
        const cell = snapshot.grid[y][x];
        if (cell === TILE.SOLID) {
          ctx.fillStyle = INK;
          ctx.fillRect(x * sx, y * sy, sx, sy);
        } else if (cell === TILE.DESTRUCTIBLE) {
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(x * sx + 1, y * sy + 1, sx - 2, sy - 2);
        } else if (cell === TILE.EXIT) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          ctx.strokeRect(x * sx + 1, y * sy + 1, sx - 2, sy - 2);
        }
      }
    }

    for (const b of snapshot.bots) {
      ctx.fillStyle = INK;
      ctx.fillRect((b.x / TILE_SIZE) * sx - 2, (b.y / TILE_SIZE) * sy - 2, 4, 4);
    }

    for (const p of snapshot.players) {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc((p.x / TILE_SIZE) * sx, (p.y / TILE_SIZE) * sy, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  global.DedaleRenderer = {
    renderArena,
    renderPlan
  };
})(typeof window !== 'undefined' ? window : globalThis);
