"use strict";
/* Canvas renderer: procedural peat, char-pine, mire and rail tiles; unit
   tokens with HP bars and status pips; blue move range, red attack range,
   a brass cursor, and floating combat text. No images anywhere. */
ET.render = (() => {
  const W = 768, H = 576;
  function layout(map) {
    const tile = Math.floor(Math.min(W / map.cols, H / map.rows));
    return { tile, ox: Math.floor((W - tile * map.cols) / 2), oy: Math.floor((H - tile * map.rows) / 2) };
  }
  function hash(x, y, salt) {
    let n = (x * 374761393 + y * 668265263 + (salt || 0) * 974634211) | 0;
    n = (n ^ (n >> 13)) | 0;
    n = Math.imul(n, 1274126177);
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  }
  function tileAt(map, px, py) {
    const { tile, ox, oy } = layout(map);
    const x = Math.floor((px - ox) / tile), y = Math.floor((py - oy) / tile);
    if (x < 0 || y < 0 || x >= map.cols || y >= map.rows) return null;
    return { x, y };
  }

  function drawTerrain(ctx, map, L, time) {
    const t = L.tile;
    ctx.fillStyle = "#191008";
    ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < map.rows; y++) {
      for (let x = 0; x < map.cols; x++) {
        const ch = map.grid[y][x];
        const terr = ET.TERRAIN[ch];
        const px = L.ox + x * t, py = L.oy + y * t;
        ctx.fillStyle = terr.tint;
        ctx.fillRect(px, py, t, t);
        /* deterministic peat speckle */
        for (let i = 0; i < 7; i++) {
          const sx = px + hash(x, y, i) * t, sy = py + hash(y, x, i + 9) * t;
          ctx.fillStyle = hash(x, y, i + 20) > 0.5 ? "rgba(0,0,0,.16)" : "rgba(255,240,200,.10)";
          ctx.fillRect(sx, sy, 3, 2);
        }
        if (ch === "F") drawPines(ctx, px, py, t, x, y);
        else if (ch === "~") drawMire(ctx, px, py, t, x, y, time);
        else if (ch === "=") drawRail(ctx, map, px, py, t, x, y);
        else if (ch === "^") drawRise(ctx, px, py, t);
        else if (ch === "*") drawFire(ctx, px, py, t, x, y, time);
        else if (ch === "#") drawBasalt(ctx, px, py, t, x, y);
        else if (ch === "T") drawTower(ctx, px, py, t, time);
        else if (ch === "X") drawGate(ctx, px, py, t, time);
        ctx.strokeStyle = "rgba(20,10,4,.35)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, t - 1, t - 1);
      }
    }
  }
  function drawPines(ctx, px, py, t, x, y) {
    for (let i = 0; i < 3; i++) {
      const cx = px + t * (0.28 + 0.24 * i) + (hash(x, y, i) - 0.5) * 6;
      const base = py + t * (0.82 - 0.1 * (i % 2));
      const hgt = t * (0.52 + hash(y, x, i) * 0.18);
      ctx.fillStyle = "#2c1c10";
      ctx.fillRect(cx - 2, base - 6, 4, 7);
      ctx.fillStyle = i % 2 ? "#274d26" : "#1f4023";
      ctx.beginPath();
      ctx.moveTo(cx, base - hgt);
      ctx.lineTo(cx - t * 0.17, base - 4);
      ctx.lineTo(cx + t * 0.17, base - 4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,150,60,.5)";
      ctx.beginPath(); ctx.arc(cx, base - hgt + 3, 2.2, 0, 7); ctx.fill();
    }
  }
  function drawMire(ctx, px, py, t, x, y, time) {
    ctx.strokeStyle = "rgba(190,230,240,.55)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + t * (0.28 + 0.24 * i);
      const off = Math.sin(time / 700 + x + i) * 3;
      ctx.beginPath();
      ctx.moveTo(px + 6 + off, wy);
      ctx.quadraticCurveTo(px + t / 2, wy - 5, px + t - 6 + off, wy);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(120,180,90,.7)";
    ctx.beginPath(); ctx.ellipse(px + t * 0.7, py + t * 0.72, 7, 3.4, 0.4, 0, 7); ctx.fill();
  }
  function drawRail(ctx, map, px, py, t, x, y) {
    const horiz = (x > 0 && map.grid[y][x - 1] === "=") || (x < map.cols - 1 && map.grid[y][x + 1] === "=");
    ctx.fillStyle = "#5d4c36";
    ctx.fillRect(px, py, t, t);
    ctx.fillStyle = "#3d2c1a";
    for (let i = 0; i < 4; i++) {
      if (horiz) ctx.fillRect(px + 4 + i * (t / 4), py + t * 0.24, 5, t * 0.52);
      else ctx.fillRect(px + t * 0.24, py + 4 + i * (t / 4), t * 0.52, 5);
    }
    ctx.strokeStyle = "#c8ccd2"; ctx.lineWidth = 3;
    for (const f of [0.36, 0.64]) {
      ctx.beginPath();
      if (horiz) { ctx.moveTo(px, py + t * f); ctx.lineTo(px + t, py + t * f); }
      else { ctx.moveTo(px + t * f, py); ctx.lineTo(px + t * f, py + t); }
      ctx.stroke();
    }
  }
  function drawRise(ctx, px, py, t) {
    ctx.strokeStyle = "rgba(60,36,16,.75)"; ctx.lineWidth = 3;
    for (let i = 0; i < 2; i++) {
      const yy = py + t * (0.66 - 0.24 * i);
      ctx.beginPath();
      ctx.moveTo(px + t * 0.2, yy);
      ctx.lineTo(px + t * 0.5, yy - t * 0.2);
      ctx.lineTo(px + t * 0.8, yy);
      ctx.stroke();
    }
  }
  function drawFire(ctx, px, py, t, x, y, time) {
    ctx.fillStyle = "rgba(40,14,4,.55)";
    ctx.fillRect(px, py, t, t);
    for (let i = 0; i < 4; i++) {
      const fx = px + t * (0.2 + 0.2 * i) + (hash(x, y, i) - 0.5) * 5;
      const flick = 0.75 + 0.25 * Math.sin(time / 130 + x * 3 + y * 5 + i * 2);
      const fh = t * 0.5 * flick;
      const grad = ctx.createLinearGradient(0, py + t, 0, py + t - fh);
      grad.addColorStop(0, "#ff5a10"); grad.addColorStop(0.6, "#ffb35c"); grad.addColorStop(1, "#fff3c4");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - 6, py + t - 4);
      ctx.quadraticCurveTo(fx, py + t - fh, fx + 6, py + t - 4);
      ctx.closePath(); ctx.fill();
    }
  }
  function drawBasalt(ctx, px, py, t, x, y) {
    ctx.fillStyle = "#332d28"; ctx.fillRect(px, py, t, t);
    for (let i = 0; i < 3; i++) {
      const cx = px + t * (0.3 + 0.22 * i), cy = py + t * (0.62 - 0.12 * (i % 2));
      const r = t * (0.2 + hash(x, y, i) * 0.08);
      ctx.fillStyle = i % 2 ? "#57504a" : "#463f39";
      ctx.beginPath();
      ctx.moveTo(cx - r, cy + r * 0.7); ctx.lineTo(cx - r * 0.4, cy - r);
      ctx.lineTo(cx + r * 0.6, cy - r * 0.8); ctx.lineTo(cx + r, cy + r * 0.7);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.stroke();
    }
  }
  function drawTower(ctx, px, py, t, time) {
    ctx.strokeStyle = "#3d2c1a"; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(px + t * 0.24, py + t * 0.95); ctx.lineTo(px + t * 0.44, py + t * 0.3);
    ctx.moveTo(px + t * 0.76, py + t * 0.95); ctx.lineTo(px + t * 0.56, py + t * 0.3);
    ctx.moveTo(px + t * 0.3, py + t * 0.68); ctx.lineTo(px + t * 0.7, py + t * 0.68);
    ctx.stroke();
    const glow = 0.6 + 0.4 * Math.sin(time / 320);
    ctx.fillStyle = `rgba(255,220,120,${glow})`;
    ctx.beginPath(); ctx.arc(px + t / 2, py + t * 0.22, t * 0.15, 0, 7); ctx.fill();
    ctx.strokeStyle = "#7a5a24"; ctx.lineWidth = 2;
    ctx.strokeRect(px + t * 0.35, py + t * 0.07, t * 0.3, t * 0.3);
  }
  function drawGate(ctx, px, py, t, time) {
    ctx.fillStyle = "#4a3a20";
    ctx.fillRect(px + t * 0.14, py + t * 0.16, 7, t * 0.78);
    ctx.fillRect(px + t * 0.78, py + t * 0.16, 7, t * 0.78);
    ctx.fillRect(px + t * 0.1, py + t * 0.1, t * 0.8, 8);
    const glow = 0.55 + 0.3 * Math.sin(time / 380);
    ctx.fillStyle = `rgba(255,225,150,${glow})`;
    ctx.fillRect(px + t * 0.3, py + t * 0.3, t * 0.4, t * 0.62);
    ctx.fillStyle = "#6a4a12";
    ctx.font = `bold ${Math.floor(t * 0.34)}px Georgia`;
    ctx.textAlign = "center";
    ctx.fillText("X", px + t / 2, py + t * 0.72);
  }

  function highlight(ctx, L, key, fill, stroke) {
    const [x, y] = key.split(",").map(Number);
    const px = L.ox + x * L.tile, py = L.oy + y * L.tile;
    ctx.fillStyle = fill;
    ctx.fillRect(px + 1, py + 1, L.tile - 2, L.tile - 2);
    if (stroke) {
      ctx.strokeStyle = stroke; ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, L.tile - 4, L.tile - 4);
    }
  }

  function drawUnit(ctx, u, L, time, state) {
    const t = L.tile;
    const ux = u.px !== undefined ? u.px : u.x;
    const uy = u.py !== undefined ? u.py : u.y;
    const cx = L.ox + (ux + 0.5) * t;
    const bob = u.acted ? 0 : Math.sin(time / 480 + u.x * 2 + u.y) * 1.6;
    const cy = L.oy + (uy + 0.54) * t + bob;
    const r = t * (u.boss ? 0.4 : 0.34);
    /* shadow */
    ctx.fillStyle = "rgba(0,0,0,.4)";
    ctx.beginPath(); ctx.ellipse(cx, L.oy + (uy + 0.88) * t, r * 0.95, r * 0.3, 0, 0, 7); ctx.fill();
    if (u.kind === "boiler") {
      ctx.fillStyle = "#6a7078";
      ctx.beginPath(); ctx.ellipse(cx, cy, r * 1.05, r * 0.9, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = "#c98a3d"; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = "#3d434b";
      ctx.fillRect(cx - r * 0.3, cy - r * 1.25, r * 0.6, r * 0.55);
      ctx.fillStyle = "rgba(255,255,255,.75)";
      const puff = (time / 900 + 0.3) % 1;
      ctx.beginPath(); ctx.arc(cx, cy - r * 1.35 - puff * 12, 4 + puff * 7, 0, 7); ctx.fill();
      ctx.fillStyle = "#ffb35c";
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.25, r * 0.3, 0, 7); ctx.fill();
    } else {
      /* cloak body */
      const body = u.acted ? "#6a625a" : u.color;
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.quadraticCurveTo(cx + r, cy - r * 0.2, cx + r * 0.82, cy + r * 0.95);
      ctx.lineTo(cx - r * 0.82, cy + r * 0.95);
      ctx.quadraticCurveTo(cx - r, cy - r * 0.2, cx, cy - r);
      ctx.fill();
      ctx.strokeStyle = u.side === "hero" ? "#ffe9bd" : "#2a0f08";
      ctx.lineWidth = 2.4; ctx.stroke();
      /* head */
      ctx.fillStyle = u.side === "hero" ? "#f2cf9e" : "#c9a58a";
      ctx.beginPath(); ctx.arc(cx, cy - r * 0.52, r * 0.42, 0, 7); ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 1.4; ctx.stroke();
      /* hat / hood band in unit colour */
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.arc(cx, cy - r * 0.62, r * 0.44, Math.PI, 0); ctx.fill();
      if (u.boss) {
        ctx.fillStyle = "#ffcf4d";
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.4, cy - r * 0.95); ctx.lineTo(cx - r * 0.2, cy - r * 1.3);
        ctx.lineTo(cx, cy - r * 1.0); ctx.lineTo(cx + r * 0.2, cy - r * 1.3);
        ctx.lineTo(cx + r * 0.4, cy - r * 0.95); ctx.closePath(); ctx.fill();
      }
      /* glyph */
      ctx.fillStyle = "#fff8ea";
      ctx.font = `bold ${Math.floor(t * 0.3)}px Georgia`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,.8)"; ctx.shadowBlur = 3;
      ctx.fillText(u.glyph, cx, cy + r * 0.42);
      ctx.shadowBlur = 0;
    }
    /* selection ring */
    if (state.selected === u) {
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, L.oy + (uy + 0.9) * t, r * 1.15, r * 0.38, 0, 0, 7); ctx.stroke();
    }
    /* status pips */
    let pip = 0;
    const pipAt = (label, bg) => {
      const px = cx - r + pip * 15, py = cy - r - 9;
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(px, py, 7, 0, 7); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "bold 9px Georgia";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(label, px, py + 0.5);
      pip++;
    };
    if (u.burn > 0) pipAt("B", "#e05a10");
    if (u.stun > 0) pipAt("S", "#7a5ae8");
    if (u.shield > 0) pipAt(String(u.shield), "#3a7ac2");
    /* HP bar */
    const bw = t * 0.82, bx = cx - bw / 2, by = L.oy + (uy + 0.9) * t;
    ctx.fillStyle = "rgba(0,0,0,.65)";
    ctx.fillRect(bx - 1, by - 1, bw + 2, 8);
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = frac > 0.35 ? (u.side === "hero" ? "#7fc24a" : "#e05a3a") : "#ffcf4d";
    ctx.fillRect(bx, by, bw * frac, 6);
    ctx.fillStyle = "#fff"; ctx.font = "bold 10px Georgia";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.shadowColor = "#000"; ctx.shadowBlur = 2;
    ctx.fillText(`${u.hp}`, cx, by + 3.5);
    ctx.shadowBlur = 0;
  }

  function draw(ctx, state, time) {
    const map = state.map;
    if (!map) { ctx.fillStyle = "#20150d"; ctx.fillRect(0, 0, W, H); return; }
    const L = layout(map);
    drawTerrain(ctx, map, L, time);
    if (state.moveTiles) for (const key of state.moveTiles.keys()) {
      if (state.selected && key === `${state.selected.x},${state.selected.y}`) continue;
      highlight(ctx, L, key, "rgba(70,150,255,.42)", "rgba(170,220,255,.85)");
    }
    if (state.attackTiles) for (const key of state.attackTiles) {
      highlight(ctx, L, key, "rgba(255,70,40,.45)", "rgba(255,170,140,.9)");
    }
    if (state.abilityTiles) for (const key of state.abilityTiles) {
      highlight(ctx, L, key, "rgba(190,110,255,.45)", "rgba(230,190,255,.9)");
    }
    /* objective pulse */
    if (state.objectiveTile) {
      const { x, y } = state.objectiveTile;
      const px = L.ox + x * L.tile, py = L.oy + y * L.tile;
      ctx.strokeStyle = `rgba(255,210,90,${0.6 + 0.4 * Math.sin(time / 260)})`;
      ctx.lineWidth = 3.5;
      ctx.strokeRect(px + 3, py + 3, L.tile - 6, L.tile - 6);
    }
    const units = [...state.units].filter((u) => u.hp > 0).sort((a, b) => a.y - b.y);
    for (const u of units) drawUnit(ctx, u, L, time, state);
    /* cursor */
    if (state.cursor) {
      const px = L.ox + state.cursor.x * L.tile, py = L.oy + state.cursor.y * L.tile;
      const c = L.tile * 0.26;
      ctx.strokeStyle = "#ffd27a"; ctx.lineWidth = 3.5;
      for (const [sx, sy, dx, dy] of [[0, 0, 1, 1], [1, 0, -1, 1], [0, 1, 1, -1], [1, 1, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(px + sx * L.tile + dx * 2, py + sy * L.tile + dy * c);
        ctx.lineTo(px + sx * L.tile + dx * 2, py + sy * L.tile + dy * 2);
        ctx.lineTo(px + sx * L.tile + dx * c, py + sy * L.tile + dy * 2);
        ctx.stroke();
      }
    }
    /* floating combat text */
    state.floaters = state.floaters.filter((f) => time - f.t0 < 1150);
    for (const f of state.floaters) {
      const age = (time - f.t0) / 1150;
      const fx = L.ox + (f.x + 0.5) * L.tile;
      const fy = L.oy + f.y * L.tile - age * 34;
      ctx.globalAlpha = 1 - age * age;
      ctx.fillStyle = f.color;
      ctx.font = `bold ${f.big ? 24 : 18}px Georgia`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.shadowColor = "#000"; ctx.shadowBlur = 4;
      ctx.fillText(f.text, fx, fy);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
  }
  return { draw, tileAt, layout };
})();
