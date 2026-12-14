// All drawing for Ember Banner: terrain tiles with icons, unit silhouettes, translucent
// range overlays that never hide the board, the turn-order strip, damage previews,
// combat log, legend, and the title / pause / victory / defeat screens.
import { BOARD, CANVAS, FONT, PALETTE, PANEL } from './config.js';
import { terrainAt } from './maps.js';
import { livingUnits } from './units.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_VICTORY = 'victory';
export const SCREEN_DEFEAT = 'defeat';

/** Pixel centre of a board tile. */
export function tileCenter(x, y) {
  return {
    px: BOARD.originX + x * BOARD.tile + BOARD.tile / 2,
    py: BOARD.originY + y * BOARD.tile + BOARD.tile / 2,
  };
}

/** Board tile under a canvas pixel, or null. */
export function tileAtPixel(px, py) {
  const x = Math.floor((px - BOARD.originX) / BOARD.tile);
  const y = Math.floor((py - BOARD.originY) / BOARD.tile);
  if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) return null;
  return { x, y };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPanel(ctx, x, y, w, h, title) {
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (title) {
    ctx.fillStyle = PALETTE.accent;
    ctx.font = `bold 17px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(title, x + 14, y + 9);
  }
}

function drawButton(ctx, buttons, button) {
  buttons.push(button);
  const { x, y, w, h, label, sub, enabled, active } = button;
  ctx.fillStyle = active ? '#7a5c14' : enabled ? '#39415a' : '#2a2f3d';
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = active ? PALETTE.accent : '#55608a';
  ctx.lineWidth = active ? 2.5 : 1.5;
  ctx.stroke();
  ctx.fillStyle = enabled ? PALETTE.text : PALETTE.muted;
  // shrink long labels (e.g. "Undo move") so text never spills past the button edge
  let labelPx = 16;
  ctx.font = `bold ${labelPx}px ${FONT}`;
  while (ctx.measureText(label).width > w - 10 && labelPx > 10) {
    labelPx -= 1;
    ctx.font = `bold ${labelPx}px ${FONT}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, sub ? y + h / 2 - 7 : y + h / 2);
  if (sub) {
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(sub, x + w / 2, y + h / 2 + 9);
  }
}

// ---------- terrain ----------

function drawTerrainTile(ctx, terrain, x, y) {
  const px = BOARD.originX + x * BOARD.tile;
  const py = BOARD.originY + y * BOARD.tile;
  const t = BOARD.tile;
  const checker = (x + y) % 2 === 0;
  if (terrain === 'river') ctx.fillStyle = PALETTE.river;
  else if (terrain === 'bridge') ctx.fillStyle = PALETTE.bridge;
  else if (terrain === 'forest') ctx.fillStyle = PALETTE.forest;
  else if (terrain === 'high') ctx.fillStyle = PALETTE.high;
  else if (terrain === 'ember') ctx.fillStyle = PALETTE.ember;
  else ctx.fillStyle = checker ? PALETTE.plain : PALETTE.plainAlt;
  ctx.fillRect(px, py, t, t);
  ctx.strokeStyle = 'rgba(20,26,18,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, t - 1, t - 1);
  ctx.save();
  ctx.translate(px, py);
  if (terrain === 'forest') {
    ctx.fillStyle = '#1e3d24';
    for (const [tx, ty, s] of [[18, 30, 17], [40, 22, 20], [30, 46, 15]]) {
      ctx.beginPath();
      ctx.moveTo(tx, ty - s);
      ctx.lineTo(tx - s * 0.55, ty + s * 0.5);
      ctx.lineTo(tx + s * 0.55, ty + s * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(tx - 2, ty + s * 0.5, 4, 6);
    }
  } else if (terrain === 'high') {
    ctx.fillStyle = '#8a713a';
    ctx.beginPath();
    ctx.moveTo(31, 10);
    ctx.lineTo(50, 38);
    ctx.lineTo(12, 38);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath();
    ctx.moveTo(31, 10);
    ctx.lineTo(38, 22);
    ctx.lineTo(24, 22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6e5c2e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, 52);
    ctx.lineTo(31, 42);
    ctx.lineTo(48, 52);
    ctx.stroke();
  } else if (terrain === 'ember') {
    ctx.strokeStyle = '#ff7a2e';
    ctx.lineWidth = 2.5;
    for (const [cx, cy, r] of [[18, 20, 6], [42, 34, 8], [24, 46, 5]]) {
      ctx.beginPath();
      ctx.moveTo(cx - r, cy + r * 0.4);
      ctx.lineTo(cx - r * 0.2, cy - r * 0.5);
      ctx.lineTo(cx + r * 0.4, cy + r * 0.1);
      ctx.lineTo(cx + r, cy - r * 0.6);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffb03a';
    for (const [gx, gy] of [[18, 20], [42, 34], [24, 46], [50, 14]]) {
      ctx.beginPath();
      ctx.arc(gx, gy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrain === 'river') {
    ctx.strokeStyle = 'rgba(210,235,255,0.75)';
    ctx.lineWidth = 2.5;
    for (const oy of [18, 34, 50]) {
      ctx.beginPath();
      ctx.arc(16, oy, 7, Math.PI * 0.15, Math.PI * 0.85, true);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(38, oy, 7, Math.PI * 0.15, Math.PI * 0.85, true);
      ctx.stroke();
    }
  } else if (terrain === 'bridge') {
    ctx.strokeStyle = '#5f4526';
    ctx.lineWidth = 2.5;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(i * (t / 5), 4);
      ctx.lineTo(i * (t / 5), t - 4);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(2, 8); ctx.lineTo(t - 2, 8);
    ctx.moveTo(2, t - 8); ctx.lineTo(t - 2, t - 8);
    ctx.stroke();
  } else {
    const hash = ((x * 31 + y * 17) % 5) + 2;
    ctx.strokeStyle = 'rgba(40,70,30,0.5)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < hash; i++) {
      const gx = 10 + ((x * 13 + i * 11) % 42);
      const gy = 12 + ((y * 7 + i * 13) % 40);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 2, gy - 5);
      ctx.moveTo(gx + 3, gy);
      ctx.lineTo(gx + 4, gy - 6);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- unit silhouettes ----------

function drawUnitSilhouette(ctx, unit, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  const body = unit.color;
  const dark = unit.dark;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 17, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineJoin = 'round';
  if (unit.cls === 'lancer') {
    ctx.fillStyle = dark;
    ctx.fillRect(-3, -6, 6, 20); // legs
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-9, 12); ctx.lineTo(-7, -8); ctx.lineTo(7, -8); ctx.lineTo(9, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d9dee8'; // spear
    ctx.beginPath(); ctx.moveTo(12, -24); ctx.lineTo(9, -12); ctx.lineTo(15, -12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a5a2e'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(12, -12); ctx.lineTo(12, 14); ctx.stroke();
    ctx.fillStyle = '#f2c94c'; // shield
    ctx.beginPath(); ctx.moveTo(-16, -8); ctx.lineTo(-8, -8); ctx.lineTo(-8, 4); ctx.lineTo(-12, 10); ctx.lineTo(-16, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6d8a8'; ctx.beginPath(); ctx.arc(0, -13, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e5534b'; ctx.beginPath(); ctx.moveTo(-2, -19); ctx.lineTo(7, -16); ctx.lineTo(-2, -13); ctx.closePath(); ctx.fill(); // plume
  } else if (unit.cls === 'archer') {
    ctx.fillStyle = dark;
    ctx.fillRect(-3, -5, 6, 19);
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(-6, -8); ctx.lineTo(6, -8); ctx.lineTo(8, 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6e4a22'; ctx.lineWidth = 3; // bow
    ctx.beginPath(); ctx.arc(10, -2, 13, -Math.PI * 0.62, Math.PI * 0.62); ctx.stroke();
    ctx.strokeStyle = '#eef1f5'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(16.5, -13); ctx.lineTo(16.5, 9); ctx.stroke();
    ctx.strokeStyle = '#d9dee8'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(2, -2); ctx.lineTo(17, -2); ctx.stroke();
    ctx.fillStyle = '#f6d8a8'; ctx.beginPath(); ctx.arc(0, -13, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(0, -14, 6, Math.PI, Math.PI * 2); ctx.fill(); // hood
  } else if (unit.cls === 'warden') {
    ctx.fillStyle = dark;
    ctx.fillRect(-4, -5, 8, 19);
    ctx.fillStyle = body; // wide shield body
    ctx.beginPath(); ctx.moveTo(-13, -10); ctx.lineTo(13, -10); ctx.lineTo(11, 8); ctx.lineTo(0, 15); ctx.lineTo(-11, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2c94c'; // lantern
    ctx.beginPath(); ctx.arc(0, -1, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a5a17'; ctx.lineWidth = 1.5;
    ctx.strokeRect(-4, -7, 8, 12);
    ctx.fillStyle = '#f6d8a8'; ctx.beginPath(); ctx.arc(0, -15, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark; ctx.fillRect(-6, -21, 12, 4); // helm brim
  } else if (unit.cls === 'sapper') {
    ctx.fillStyle = dark;
    ctx.fillRect(-3, -4, 6, 18);
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(-6, -7); ctx.lineTo(6, -7); ctx.lineTo(8, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2b2f3a'; // bomb
    ctx.beginPath(); ctx.arc(12, 4, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = 2; // fuse spark
    ctx.beginPath(); ctx.moveTo(12, -4); ctx.quadraticCurveTo(16, -9, 19, -7); ctx.stroke();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(19, -7, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a5a17'; ctx.fillRect(-14, 2, 7, 9); // satchel
    ctx.fillStyle = '#f6d8a8'; ctx.beginPath(); ctx.arc(0, -12, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(0, -13, 6.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill(); // cap
  } else if (unit.cls === 'brute') {
    ctx.fillStyle = dark;
    ctx.fillRect(-8, -4, 16, 18);
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-14, 12); ctx.lineTo(-12, -8); ctx.lineTo(12, -8); ctx.lineTo(14, 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 3; // horns
    ctx.beginPath(); ctx.moveTo(-7, -16); ctx.quadraticCurveTo(-14, -20, -13, -11); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -16); ctx.quadraticCurveTo(14, -20, 13, -11); ctx.stroke();
    ctx.fillStyle = '#d9b48f'; ctx.beginPath(); ctx.arc(0, -12, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a3f4a'; ctx.fillRect(10, -2, 4, 14); // club
  } else if (unit.cls === 'slinger') {
    ctx.fillStyle = dark;
    ctx.fillRect(-3, -5, 6, 19);
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(-6, -8); ctx.lineTo(6, -8); ctx.lineTo(8, 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#4a3820'; ctx.lineWidth = 2; // sling loop
    ctx.beginPath(); ctx.arc(11, -14, 6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#8d93a3'; ctx.beginPath(); ctx.arc(11, -20, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9b48f'; ctx.beginPath(); ctx.arc(0, -13, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark; ctx.fillRect(-6, -19, 12, 3.5); // headband
  } else if (unit.cls === 'runner') {
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(-2, 14); ctx.lineTo(3, -2); ctx.lineTo(7, 12); ctx.lineTo(3, 14); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-7, 10); ctx.lineTo(-4, -9); ctx.lineTo(5, -9); ctx.lineTo(7, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e5534b'; // scarf
    ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(-16, -3); ctx.lineTo(-5, -1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d9b48f'; ctx.beginPath(); ctx.arc(1, -14, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9dee8'; ctx.fillRect(7, -4, 8, 2.5); // knife
  } else if (unit.cls === 'captain') {
    ctx.fillStyle = '#521827'; // cape
    ctx.beginPath(); ctx.moveTo(-10, -8); ctx.lineTo(-16, 14); ctx.lineTo(0, 10); ctx.lineTo(16, 14); ctx.lineTo(10, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark;
    ctx.fillRect(-4, -5, 8, 19);
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-11, 12); ctx.lineTo(-9, -9); ctx.lineTo(9, -9); ctx.lineTo(11, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d9b48f'; ctx.beginPath(); ctx.arc(0, -14, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2c94c'; // crown spikes
    for (const ox of [-6, -2, 2, 6]) {
      ctx.beginPath(); ctx.moveTo(ox - 2, -19); ctx.lineTo(ox, -26); ctx.lineTo(ox + 2, -19); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#d9dee8'; ctx.lineWidth = 2.5; // sword
    ctx.beginPath(); ctx.moveTo(12, -16); ctx.lineTo(14, 8); ctx.stroke();
  } else if (unit.cls === 'hexer') {
    ctx.fillStyle = dark; // long robe
    ctx.beginPath(); ctx.moveTo(-11, 15); ctx.lineTo(-7, -9); ctx.lineTo(7, -9); ctx.lineTo(11, 15); ctx.closePath(); ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(-5, -8); ctx.lineTo(5, -8); ctx.lineTo(8, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark; // pointed hood
    ctx.beginPath(); ctx.moveTo(-8, -11); ctx.lineTo(0, -26); ctx.lineTo(8, -11); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d9b48f'; ctx.beginPath(); ctx.arc(0, -12, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 2.5; // staff
    ctx.beginPath(); ctx.moveTo(13, -18); ctx.lineTo(13, 14); ctx.stroke();
    ctx.fillStyle = '#ff7ad9'; // hex orb
    ctx.beginPath(); ctx.arc(13, -21, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd2f2'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(13, -21, 8, 0, Math.PI * 2); ctx.stroke();
  } else if (unit.cls === 'bulwark') {
    ctx.fillStyle = dark;
    ctx.fillRect(-7, 2, 14, 13); // stubby legs behind the shield
    ctx.fillStyle = body; // the great shield IS the silhouette
    ctx.beginPath(); ctx.moveTo(-17, -16); ctx.lineTo(17, -16); ctx.lineTo(15, 6); ctx.lineTo(0, 16); ctx.lineTo(-15, 6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-17, -16); ctx.lineTo(17, -16); ctx.lineTo(15, 6); ctx.lineTo(0, 16); ctx.lineTo(-15, 6); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#9aa3b2'; // shield boss + rivets
    ctx.beginPath(); ctx.arc(0, -3, 5, 0, Math.PI * 2); ctx.fill();
    for (const [rx, ry] of [[-11, -12], [11, -12], [-11, 4], [11, 4]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#d9b48f'; ctx.beginPath(); ctx.arc(0, -20, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark; ctx.fillRect(-7, -26, 14, 5); // flat helm
    ctx.strokeStyle = '#d9dee8'; ctx.lineWidth = 2.5; // short spear over the rim
    ctx.beginPath(); ctx.moveTo(15, -22); ctx.lineTo(17, 2); ctx.stroke();
  }
  ctx.restore();
}

function drawUnitOnBoard(ctx, unit, view) {
  const { px, py } = tileCenter(unit.x, unit.y);
  const isSelected = view.selectedId === unit.id;
  const isCurrent = view.currentEnemyId === unit.id;
  const done = unit.side === 'player' && view.state.phase === 'player' && unit.hasMoved && unit.hasActed;
  // team base disc + ring: side reads at a glance even when shrunk
  ctx.fillStyle = unit.side === 'player' ? 'rgba(242,201,76,0.30)' : 'rgba(255,90,78,0.30)';
  ctx.beginPath();
  ctx.ellipse(px, py + 17, 20, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = unit.side === 'player' ? '#f2c94c' : '#ff5a4e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(px, py + 17, 20, 8.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  if (done) ctx.globalAlpha = 0.55;
  drawUnitSilhouette(ctx, unit, px, py, 1.18);
  ctx.restore();
  // letter badge
  ctx.fillStyle = unit.side === 'player' ? '#f2c94c' : '#ff5a4e';
  ctx.beginPath();
  ctx.arc(px + 21, py + 19, 11.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#171a21';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#171a21';
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(unit.letter, px + 21, py + 20);
  // HP bar
  const barW = 54;
  ctx.fillStyle = 'rgba(10,12,16,0.82)';
  ctx.fillRect(px - barW / 2, py - 36, barW, 12);
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#63d68a' : frac > 0.25 ? '#f2c94c' : '#ff5a4e';
  ctx.fillRect(px - barW / 2 + 1, py - 35, (barW - 2) * frac, 10);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText(`${unit.hp}`, px, py - 29.5);
  // status icons
  ctx.font = `bold 15px ${FONT}`;
  if (unit.shielded) {
    ctx.fillStyle = '#7ac2ff';
    ctx.fillText('⛨', px - 22, py - 22);
  }
  if (unit.rooted) {
    ctx.fillStyle = '#ffd94d';
    ctx.fillText('⚓', px - 22, py + 2);
  }
  if (unit.marked) {
    ctx.fillStyle = '#ff7ad9';
    ctx.fillText('◆', px + 22, py - 22);
  }
  if (unit.overwatch) {
    ctx.fillStyle = '#7ac2ff';
    ctx.fillText('◎', px - 22, py - 22);
  }
  if (done) {
    ctx.fillStyle = '#63d68a';
    ctx.fillText('✓', px + 22, py - 22);
  }
  if (isSelected || isCurrent) {
    const pulse = 2 + Math.sin(view.time * 6) * 1;
    ctx.strokeStyle = isSelected ? '#ffffff' : '#ff5a4e';
    ctx.lineWidth = pulse;
    roundRect(ctx, px - 29, py - 29, 58, 58, 8);
    ctx.stroke();
  }
}

// ---------- board + overlays ----------

function drawBoard(ctx, view) {
  const state = view.state;
  for (let y = 0; y < BOARD.rows; y++) {
    for (let x = 0; x < BOARD.cols; x++) drawTerrainTile(ctx, terrainAt(state.map, x, y), x, y);
  }
  // move range overlay (bold blue, cost number per tile; terrain still reads underneath)
  if (view.moveRange) {
    ctx.fillStyle = PALETTE.moveFill;
    for (const node of view.moveRange.values()) {
      if (node.cost === 0) continue;
      const px = BOARD.originX + node.x * BOARD.tile;
      const py = BOARD.originY + node.y * BOARD.tile;
      ctx.fillRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4);
      ctx.strokeStyle = PALETTE.moveEdge;
      ctx.lineWidth = 2.6;
      ctx.strokeRect(px + 2.5, py + 2.5, BOARD.tile - 5, BOARD.tile - 5);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(px + BOARD.tile / 2, py + BOARD.tile / 2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `bold 12px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#eaf4ff';
      ctx.fillText(`${node.cost}`, px + BOARD.tile - 5, py + BOARD.tile - 3);
      ctx.fillStyle = PALETTE.moveFill;
    }
  }
  // weapon-range brackets: every tile the selected keeper could strike from here
  const selected = state.units.find((u) => u.id === view.selectedId);
  if (selected?.alive && state.phase === 'player' && !selected.hasActed
    && (view.abilityMode === 'attack' || view.abilityMode === 'pin' || view.abilityMode === 'mark')) {
    ctx.strokeStyle = 'rgba(255,90,78,0.95)';
    ctx.lineWidth = 3;
    for (let ty = 0; ty < BOARD.rows; ty++) {
      for (let tx = 0; tx < BOARD.cols; tx++) {
        const distance = Math.abs(tx - selected.x) + Math.abs(ty - selected.y);
        if (distance < selected.rangeMin || distance > selected.rangeMax) continue;
        const px = BOARD.originX + tx * BOARD.tile;
        const py = BOARD.originY + ty * BOARD.tile;
        const arm = 11;
        ctx.beginPath();
        ctx.moveTo(px + 3, py + 3 + arm); ctx.lineTo(px + 3, py + 3); ctx.lineTo(px + 3 + arm, py + 3);
        ctx.moveTo(px + BOARD.tile - 3 - arm, py + 3); ctx.lineTo(px + BOARD.tile - 3, py + 3); ctx.lineTo(px + BOARD.tile - 3, py + 3 + arm);
        ctx.moveTo(px + BOARD.tile - 3, py + BOARD.tile - 3 - arm); ctx.lineTo(px + BOARD.tile - 3, py + BOARD.tile - 3); ctx.lineTo(px + BOARD.tile - 3 - arm, py + BOARD.tile - 3);
        ctx.moveTo(px + 3 + arm, py + BOARD.tile - 3); ctx.lineTo(px + 3, py + BOARD.tile - 3); ctx.lineTo(px + 3, py + BOARD.tile - 3 - arm);
        ctx.stroke();
      }
    }
  }
  // blast area preview
  if (view.abilityMode === 'blast' && view.hover) {
    ctx.fillStyle = 'rgba(255,120,60,0.4)';
    ctx.strokeStyle = '#ff7840';
    ctx.lineWidth = 2;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bx = view.hover.x + dx;
        const by = view.hover.y + dy;
        if (bx < 0 || by < 0 || bx >= BOARD.cols || by >= BOARD.rows) continue;
        const px = BOARD.originX + bx * BOARD.tile;
        const py = BOARD.originY + by * BOARD.tile;
        ctx.fillRect(px + 1, py + 1, BOARD.tile - 2, BOARD.tile - 2);
        ctx.strokeRect(px + 1, py + 1, BOARD.tile - 2, BOARD.tile - 2);
      }
    }
  }
  // attackable enemies: red outline ring (never a fill that hides the unit)
  for (const foe of view.attackTargets ?? []) {
    const px = BOARD.originX + foe.x * BOARD.tile;
    const py = BOARD.originY + foe.y * BOARD.tile;
    ctx.strokeStyle = PALETTE.attackEdge;
    ctx.lineWidth = 3.5;
    roundRect(ctx, px + 3, py + 3, BOARD.tile - 6, BOARD.tile - 6, 7);
    ctx.stroke();
  }
  // path preview with step costs
  if (view.hoverPath && view.hoverPath.length > 1) {
    ctx.strokeStyle = PALETTE.pathLine;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    view.hoverPath.forEach((step, i) => {
      const { px, py } = tileCenter(step.x, step.y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const step of view.hoverPath.slice(1)) {
      const { px, py } = tileCenter(step.x, step.y);
      ctx.fillStyle = '#171a21';
      ctx.beginPath();
      ctx.arc(px, py, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.pathLine;
      ctx.fillText(`${step.cost}`, px, py + 0.5);
    }
  }
  // enemy intent: bold dashed arrows from each raider to the keeper it will hunt
  if (view.intents && view.intents.size > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,90,78,0.9)';
    ctx.fillStyle = 'rgba(255,90,78,0.95)';
    ctx.lineWidth = 3.4;
    ctx.setLineDash([8, 5]);
    for (const [enemyId, targetId] of view.intents) {
      const enemy = state.units.find((u) => u.id === enemyId);
      const target = state.units.find((u) => u.id === targetId);
      if (!enemy?.alive || !target?.alive) continue;
      const a = tileCenter(enemy.x, enemy.y);
      const b = tileCenter(target.x, target.y);
      const angle = Math.atan2(b.py - a.py, b.px - a.px);
      const tipX = b.px - Math.cos(angle) * 26;
      const tipY = b.py - Math.sin(angle) * 26;
      ctx.beginPath();
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(b.px - Math.cos(angle) * 12, b.py - Math.sin(angle) * 12);
      ctx.lineTo(tipX - Math.cos(angle - 0.45) * 12, tipY - Math.sin(angle - 0.45) * 12);
      ctx.lineTo(tipX - Math.cos(angle + 0.45) * 12, tipY - Math.sin(angle + 0.45) * 12);
      ctx.closePath();
      ctx.fill();
      ctx.setLineDash([8, 5]);
    }
    ctx.restore();
  }
  // hover tile
  if (view.hover && state.phase === 'player') {
    const px = BOARD.originX + view.hover.x * BOARD.tile;
    const py = BOARD.originY + view.hover.y * BOARD.tile;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, BOARD.tile - 2, BOARD.tile - 2);
  }
  for (const unit of state.units) {
    if (unit.alive) drawUnitOnBoard(ctx, unit, view);
  }
  // intent markers over threatened keepers
  if (view.intents && view.intents.size > 0) {
    const threatened = new Set(view.intents.values());
    for (const unit of state.units) {
      if (!unit.alive || unit.side !== 'player' || !threatened.has(unit.id)) continue;
      const { px, py } = tileCenter(unit.x, unit.y);
      ctx.fillStyle = '#ff5a4e';
      ctx.beginPath();
      ctx.moveTo(px, py - 52);
      ctx.lineTo(px - 8, py - 64);
      ctx.lineTo(px + 8, py - 64);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 12px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', px, py - 58);
    }
  }
  // board frame
  ctx.strokeStyle = '#0d0f14';
  ctx.lineWidth = 3;
  ctx.strokeRect(BOARD.originX, BOARD.originY, BOARD.cols * BOARD.tile, BOARD.rows * BOARD.tile);
}

// ---------- header: turn order strip ----------

function turnOrderUnits(state) {
  const players = state.units.filter((u) => u.side === 'player');
  const enemies = state.units
    .filter((u) => u.side === 'enemy')
    .sort((a, b) => b.initiative - a.initiative || a.id - b.id);
  return [...players, ...enemies];
}

function drawHeader(ctx, view) {
  const state = view.state;
  ctx.fillStyle = PALETTE.header;
  ctx.fillRect(0, 0, CANVAS.width, 64);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 21px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('EMBER BANNER', 16, 20);
  ctx.font = `15px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`${state.map.name} · Round ${state.round}`, 16, 46);
  const phaseText = state.phase === 'player' ? 'YOUR TURN' : state.phase === 'enemy' ? 'ENEMY TURN' : '';
  ctx.fillStyle = state.phase === 'player' ? '#63d68a' : '#ff5a4e';
  ctx.font = `bold 20px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(phaseText, 330, 20);
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('Tab cycle · Space end turn · Esc menu · M mute', 330, 46);
  // turn-order strip: one chip per unit in activation order
  const order = turnOrderUnits(state);
  const chipW = 36;
  const startX = CANVAS.width - order.length * (chipW + 4) - 10;
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.textAlign = 'right';
  ctx.fillText('TURN ORDER →', startX - 8, 20);
  order.forEach((unit, i) => {
    const x = startX + i * (chipW + 4);
    const y = 8;
    const isCurrent = view.selectedId === unit.id || view.currentEnemyId === unit.id;
    const done = unit.side === 'player' && state.phase === 'player' && unit.hasMoved && unit.hasActed;
    ctx.save();
    if (!unit.alive) ctx.globalAlpha = 0.25;
    else if (done) ctx.globalAlpha = 0.55;
    ctx.fillStyle = unit.color;
    roundRect(ctx, x, y, chipW, 34, 6);
    ctx.fill();
    if (isCurrent) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = '#171a21';
    ctx.font = `bold 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(unit.letter, x + chipW / 2, y + 15);
    ctx.fillStyle = 'rgba(10,12,16,0.8)';
    ctx.fillRect(x + 3, y + 27, chipW - 6, 5);
    ctx.fillStyle = '#63d68a';
    ctx.fillRect(x + 3, y + 27, (chipW - 6) * Math.max(0, unit.hp / unit.maxHp), 5);
    ctx.restore();
    if (!unit.alive) {
      ctx.strokeStyle = '#ff5a4e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 4);
      ctx.lineTo(x + chipW - 4, y + 30);
      ctx.stroke();
    }
  });
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `12px ${FONT}`;
  ctx.textAlign = 'right';
  const foesLeft = livingUnits(state.units, 'enemy').length;
  ctx.fillText(`Raiders left: ${foesLeft} · Defeat them all to win`, CANVAS.width - 10, 52);
}

// ---------- right panel ----------

function drawSelectedUnitCard(ctx, view, buttons) {
  const x = PANEL.x;
  const y = 76;
  const w = PANEL.width;
  drawPanel(ctx, x, y, w, 162, 'SELECTED KEEPER');
  const unit = view.state.units.find((u) => u.id === view.selectedId);
  ctx.textBaseline = 'top';
  if (!unit || !unit.alive) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `16px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('Click a keeper (or press 1-4 / Tab) to command them.', x + 14, y + 44);
    ctx.fillText('Blue tiles: move range · Red rings: attackable foes', x + 14, y + 68);
    ctx.fillText('Red arrows: who each raider will hunt next.', x + 14, y + 92);
    return;
  }
  drawUnitSilhouette(ctx, unit, x + 48, y + 84, 1.5);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 22px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`${unit.name}`, x + 92, y + 36);
  ctx.font = `16px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`HP ${unit.hp}/${unit.maxHp} · Move ${unit.move} · Range ${unit.rangeMin}-${unit.rangeMax} · Dmg ${unit.damage}`, x + 92, y + 64);
  const status = [
    unit.hasMoved ? `moved ${unit.movedTiles} tiles` : 'can move',
    unit.hasActed ? 'acted' : 'can act',
    unit.shielded ? 'SHIELDED' : '',
    unit.rooted ? 'ROOTED' : '',
    unit.marked ? 'MARKED +2' : '',
    unit.overwatch ? 'OVERWATCH' : '',
  ].filter(Boolean).join(' · ');
  ctx.fillStyle = '#9fd8ff';
  ctx.fillText(status, x + 92, y + 88);
  ctx.fillStyle = PALETTE.accent;
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText(unit.abilityText, x + 92, y + 112);
  // action buttons
  const by = y + 128;
  const gap = 6;
  let bx = x + 12;
  const defs = [
    { id: 'mode-attack', label: 'Attack', enabled: !unit.hasActed, active: view.abilityMode === 'attack' },
  ];
  if (unit.cls === 'archer') {
    defs.push({ id: 'mode-pin', label: 'Pin', enabled: !unit.hasActed, active: view.abilityMode === 'pin' });
    defs.push({ id: 'mode-mark', label: 'Mark', enabled: !unit.hasActed, active: view.abilityMode === 'mark' });
  }
  if (unit.cls === 'warden') {
    defs.push({ id: 'mode-guard', label: 'Guard', enabled: !unit.hasActed, active: view.abilityMode === 'guard' });
    defs.push({ id: 'mode-mend', label: 'Mend', sub: `${unit.mendUses} left`, enabled: !unit.hasActed && unit.mendUses > 0, active: view.abilityMode === 'mend' });
    defs.push({ id: 'mode-overwatch', label: 'Overwatch', enabled: !unit.hasActed, active: unit.overwatch });
  }
  if (unit.cls === 'sapper') defs.push({ id: 'mode-blast', label: 'Blast', sub: `${unit.blastUses} left`, enabled: !unit.hasActed && unit.blastUses > 0, active: view.abilityMode === 'blast' });
  defs.push({ id: 'undo-move', label: 'Undo move', enabled: unit.hasMoved && !unit.hasActed, active: false });
  defs.push({ id: 'wait', label: 'Wait', enabled: !(unit.hasMoved && unit.hasActed), active: false });
  const bw = Math.min(76, Math.floor((w - 24 - (defs.length - 1) * gap) / defs.length));
  for (const def of defs) {
    drawButton(ctx, buttons, { ...def, x: bx, y: by, w: bw, h: 30 });
    bx += bw + gap;
  }
}

function drawPreviewCard(ctx, view, buttons) {
  const x = PANEL.x;
  const y = 246;
  const w = PANEL.width;
  drawPanel(ctx, x, y, w, 212, 'DAMAGE PREVIEW — before you commit');
  const preview = view.preview;
  ctx.textBaseline = 'top';
  if (!preview) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.textAlign = 'left';
    const lines = view.abilityMode === 'blast'
      ? [
        'BLAST: 3x3 area, 3 damage to everyone caught —',
        'friends included. Raiders are shoved 1 tile back:',
        'a blocked shove slams for +2, and a raider shoved',
        'onto ember ground scorches for 3 at phase end.',
        'Click a tile in range 1-2 to detonate.',
      ]
      : view.abilityMode === 'mark'
        ? [
          'MARK: paint a raider in range 2-3. It takes +2',
          'damage from every hit until its next phase —',
          'set up the Lancer’s Charge and the Sapper’s Blast.',
          'Click a red-ringed raider, then Confirm.',
        ]
        : [
          'Hover or click a red-ringed raider to see exactly',
          'what will happen: hit chance, damage, crit, every',
          'terrain modifier, and the counterattack you face.',
          'Click the raider again (or Confirm) to strike.',
        ];
    lines.forEach((line, i) => ctx.fillText(line, x + 14, y + 42 + i * 22));
    return;
  }
  const attacker = view.state.units.find((u) => u.id === preview.attackerId);
  const defender = view.state.units.find((u) => u.id === preview.defenderId);
  if (!attacker || !defender) return;
  const isPin = view.abilityMode === 'pin';
  const isMark = view.abilityMode === 'mark';
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 19px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(isPin ? `${attacker.name} pins ${defender.name}` : isMark ? `${attacker.name} marks ${defender.name}` : `${attacker.name} → ${defender.name}`, x + 14, y + 36);
  ctx.font = `15px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`Foe HP ${defender.hp}/${defender.maxHp} · distance ${preview.distance}`, x + 14, y + 62);
  ctx.fillStyle = preview.hit >= 75 ? '#63d68a' : preview.hit >= 55 ? '#f2c94c' : '#ff5a4e';
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText(`${preview.hit}%`, x + 14, y + 84);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 19px ${FONT}`;
  if (isPin) ctx.fillText('to root (no damage)', x + 110, y + 92);
  else if (isMark) ctx.fillText('to mark (+2 dmg taken)', x + 110, y + 92);
  else ctx.fillText(`hit · ${preview.dmgMin}-${preview.dmgMax} dmg · crit ${preview.crit}%`, x + 110, y + 92);
  ctx.font = `14px ${FONT}`;
  ctx.fillStyle = '#9fd8ff';
  const hitModifiers = preview.hitLines.slice(1);
  ctx.fillText(hitModifiers.length > 0 ? hitModifiers.join('  ·  ') : 'No hit modifiers — a clean shot.', x + 14, y + 120);
  ctx.fillStyle = '#ffd94d';
  const dmgNotes = [...preview.dmgLines];
  if (isMark) dmgNotes.push('Marked foes take +2 from every hit');
  if (defender.cls === 'hexer') dmgNotes.push('Hexer: its hits Mark your keepers');
  ctx.fillText(dmgNotes.length > 0 ? dmgNotes.join('  ·  ') : 'No damage modifiers.', x + 14, y + 139);
  ctx.fillStyle = '#ffb3ab';
  if (preview.counter && !isPin && !isMark) {
    ctx.fillText(`Counter: ${defender.name} strikes back ${preview.counter.dmgMin}-${preview.counter.dmgMax} dmg at ${preview.counter.hit}%`, x + 14, y + 158);
  } else {
    ctx.fillText(isPin ? 'Pinned foes cannot move next turn.' : isMark ? 'Mark lasts until the foe’s next phase.' : 'No counter — foe cannot reach you.', x + 14, y + 158);
  }
  drawButton(ctx, buttons, { id: 'confirm-attack', label: isPin ? 'Confirm Pin' : isMark ? 'Confirm Mark' : 'Confirm Attack', x: x + 14, y: y + 178, w: 170, h: 26, enabled: true, active: true });
  drawButton(ctx, buttons, { id: 'cancel-preview', label: 'Cancel', x: x + 194, y: y + 178, w: 110, h: 26, enabled: true, active: false });
}

function drawLogAndLegend(ctx, view) {
  const x = PANEL.x;
  drawPanel(ctx, x, 466, PANEL.width, 88, 'COMBAT LOG');
  ctx.font = `14px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const lines = view.state.log.slice(-4);
  lines.forEach((line, i) => {
    ctx.fillStyle = i === lines.length - 1 ? PALETTE.text : PALETTE.muted;
    let text = line;
    while (ctx.measureText(text).width > PANEL.width - 28 && text.length > 4) text = text.slice(0, -2);
    if (text !== line) text += '…';
    // 4 lines at 14px on a 14px step end at 553, inside the 466..554 panel.
    ctx.fillText(text, x + 14, 466 + 31 + i * 14);
  });
  drawPanel(ctx, x, 560, PANEL.width, 80, 'TERRAIN LEGEND');
  const entries = [
    ['high', 'High ground: +15% hit, +1 dmg from it'],
    ['forest', 'Pine forest: defender -20% to be hit · costs 2 move'],
    ['river', 'River: impassable — cross at a bridge'],
    ['bridge', 'Bridge: chokepoint — hold it, or be held'],
    ['ember', 'Ember ground: 3 dmg at end of phase — shove foes on!'],
  ];
  entries.forEach(([terrain, text], i) => {
    const ly = 560 + 27 + i * 10.5;
    ctx.fillStyle = terrain === 'high' ? PALETTE.high : terrain === 'forest' ? PALETTE.forest : terrain === 'river' ? PALETTE.river : terrain === 'ember' ? PALETTE.ember : PALETTE.bridge;
    ctx.fillRect(x + 14, ly + 1, 16, 10);
    ctx.strokeStyle = terrain === 'ember' ? '#ff7a2e' : 'rgba(0,0,0,0.4)';
    ctx.strokeRect(x + 14, ly + 1, 16, 10);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `12px ${FONT}`;
    ctx.fillText(text, x + 38, ly);
  });
}

function drawBottomBar(ctx, view, buttons) {
  const y = 644;
  ctx.fillStyle = PALETTE.header;
  ctx.fillRect(0, y, CANVAS.width, CANVAS.height - y);
  drawButton(ctx, buttons, {
    id: 'end-turn', label: 'END TURN', sub: 'Space',
    x: 16, y: y + 14, w: 190, h: 52,
    enabled: view.state.phase === 'player', active: view.state.phase === 'player',
  });
  drawButton(ctx, buttons, { id: 'open-menu', label: 'Menu', sub: 'Esc', x: 216, y: y + 14, w: 110, h: 52, enabled: true, active: false });
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 16px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(view.hint ?? '', 16, y + 76);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `14px ${FONT}`;
  ctx.fillText('Click keeper → click blue tile to move → click red-ringed foe → Confirm. Each keeper moves + acts once per turn, in any order.', 16, y + 100);
  ctx.fillText('Objective: defeat every ash raider. If all four keepers fall, the valley is lost.', 16, y + 122);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `14px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`Damage dealt ${view.state.stats.damageDealt} · taken ${view.state.stats.damageTaken}`, CANVAS.width - 16, y + 20);
  ctx.fillText(view.muted ? 'Sound: OFF (M)' : 'Sound: ON (M)', CANVAS.width - 16, y + 42);
}

function drawFloaters(ctx, view) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const floater of view.floaters) {
    const { px, py } = tileCenter(floater.x, floater.y);
    const rise = floater.age * 34;
    const alpha = Math.max(0, 1 - floater.age / 1.6);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `bold ${floater.big ? 24 : 19}px ${FONT}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,12,16,0.85)';
    const text = floater.text;
    ctx.strokeText(text, px, py - 44 - rise);
    ctx.fillStyle = floater.color;
    ctx.fillText(text, px, py - 44 - rise);
    ctx.restore();
  }
}

// ---------- full screens ----------

function drawTitleScreen(ctx, view, buttons) {
  ctx.fillStyle = '#141821';
  ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
  // decorative terraced valley bands
  const bands = ['#2c3a2e', '#3a4a33', '#55663c', '#7d9b5a', '#b3a06a'];
  bands.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 560 + i * 48, CANVAS.width, 48);
  });
  ctx.fillStyle = PALETTE.accent;
  ctx.font = `bold 64px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EMBER BANNER', CANVAS.width / 2, 110);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `20px ${FONT}`;
  ctx.fillText('Four lantern-keepers defend a terraced valley from the ash raiders.', CANVAS.width / 2, 158);
  // the four keepers on parade
  const keepers = [
    { cls: 'lancer', color: '#e8a33d', dark: '#8a5a17', name: 'Lancer', text: 'Charge +3 dmg' },
    { cls: 'archer', color: '#4fb286', dark: '#1f6b4a', name: 'Archer', text: 'Pin + Mark' },
    { cls: 'warden', color: '#5b8dd9', dark: '#2c4f86', name: 'Warden', text: 'Guard·Mend·Overwatch' },
    { cls: 'sapper', color: '#c96bd8', dark: '#74358a', name: 'Sapper', text: 'Blast + shove' },
  ];
  keepers.forEach((keeper, i) => {
    const x = 340 + i * 200;
    drawUnitSilhouette(ctx, keeper, x, 250, 2.2);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 19px ${FONT}`;
    ctx.fillText(keeper.name, x, 306);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText(keeper.text, x, 330);
  });
  drawPanel(ctx, 290, 360, 700, 150, 'HOW TO PLAY');
  ctx.fillStyle = PALETTE.text;
  ctx.font = `16px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const lines = [
    'Click a keeper, click a blue tile to move, click a red-ringed raider, read the',
    'damage preview, then Confirm. High ground, forest and embers change every',
    'fight — the preview explains each modifier, and misses say why. Red arrows',
    'show who each raider will hunt next. Clear all 3 maps to save the valley.',
    'Keys: 1-4 select · Tab cycle · Space end turn · Esc menu · M mute',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 310, 392 + i * 22));
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = PALETTE.accent;
  ctx.textAlign = 'center';
  ctx.fillText('3 maps · 10 unit kinds · 7 keeper skills · terrain that fights back', CANVAS.width / 2, 512);
  drawButton(ctx, buttons, { id: 'start-map-1', label: '▶  Map 1 · Lantern Ford', x: 440, y: 530, w: 400, h: 44, enabled: true, active: true });
  drawButton(ctx, buttons, {
    id: 'start-map-2', label: view.unlockedMaps >= 2 ? '▶  Map 2 · Twin Terraces' : '🔒 Map 2 — win Map 1 to unlock',
    x: 440, y: 582, w: 400, h: 44, enabled: view.unlockedMaps >= 2, active: false,
  });
  drawButton(ctx, buttons, {
    id: 'start-map-3', label: view.unlockedMaps >= 3 ? '▶  Map 3 · Ember Causeway' : '🔒 Map 3 — win Map 2 to unlock',
    x: 440, y: 634, w: 400, h: 44, enabled: view.unlockedMaps >= 3, active: false,
  });
}

function drawPauseMenu(ctx, buttons) {
  ctx.fillStyle = 'rgba(8,10,14,0.72)';
  ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
  drawPanel(ctx, 440, 250, 400, 280, 'PAUSED');
  drawButton(ctx, buttons, { id: 'resume', label: 'Resume', x: 490, y: 310, w: 300, h: 46, enabled: true, active: true });
  drawButton(ctx, buttons, { id: 'restart-map', label: 'Restart map', x: 490, y: 368, w: 300, h: 46, enabled: true, active: false });
  drawButton(ctx, buttons, { id: 'quit-title', label: 'Quit to title', x: 490, y: 426, w: 300, h: 46, enabled: true, active: false });
}

function drawEndPanel(ctx, view, buttons, won) {
  ctx.fillStyle = 'rgba(8,10,14,0.42)';
  ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
  drawPanel(ctx, 320, 124, 640, 486, won ? 'VICTORY — THE VALLEY HOLDS' : 'DEFEAT — THE LANTERNS FALL');
  const state = view.state;
  const standing = livingUnits(state.units, 'player').length;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  if (won) {
    ctx.font = `48px ${FONT}`;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < view.stars ? '#f2c94c' : '#39415a';
      ctx.fillText('★', CANVAS.width / 2 - 54 + i * 54, 176);
    }
  }
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 20px ${FONT}`;
  const rows = [
    `Turns used: ${state.round} · Keepers standing: ${standing} / 4`,
    `Damage dealt: ${state.stats.damageDealt} · Damage taken: ${state.stats.damageTaken}`,
    won && state.mapIndex === 0 ? 'Map 2 · Twin Terraces unlocked!' : '',
    won && state.mapIndex === 1 ? 'Map 3 · Ember Causeway unlocked!' : '',
    won && state.mapIndex === 2 ? 'All 3 maps cleared — the valley is safe. ★' : '',
  ].filter(Boolean);
  rows.forEach((row, i) => ctx.fillText(row, CANVAS.width / 2, 240 + i * 28));
  // keeper roster: who stands, with what skills
  const rosterY = 240 + rows.length * 28 + 26;
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText('YOUR LANTERN-KEEPERS', CANVAS.width / 2, rosterY);
  const keepers = state.units.filter((u) => u.side === 'player');
  keepers.forEach((keeper, i) => {
    const x = 440 + i * 135;
    ctx.save();
    if (!keeper.alive) ctx.globalAlpha = 0.35;
    drawUnitSilhouette(ctx, keeper, x, rosterY + 58, 1.7);
    ctx.restore();
    ctx.fillStyle = keeper.alive ? PALETTE.text : PALETTE.muted;
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText(keeper.name, x, rosterY + 96);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = keeper.alive ? '#9fd8ff' : '#ff5a4e';
    ctx.fillText(keeper.alive ? `HP ${keeper.hp}/${keeper.maxHp}` : 'Fallen', x, rosterY + 116);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `12px ${FONT}`;
    const shortSkill = { lancer: 'Charge', archer: 'Pin + Mark', warden: 'Guard·Mend·Watch', sapper: 'Blast + shove' }[keeper.cls] ?? keeper.ability;
    ctx.fillText(shortSkill, x, rosterY + 134);
  });
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText('3 maps · 10 unit kinds · 7 keeper skills · terrain that fights back', CANVAS.width / 2, rosterY + 160);
  if (won && state.mapIndex < 2) {
    drawButton(ctx, buttons, { id: 'next-map', label: `▶  Play ${state.mapIndex === 0 ? 'Map 2 · Twin Terraces' : 'Map 3 · Ember Causeway'}`, x: 440, y: 512, w: 400, h: 42, enabled: true, active: true });
  }
  drawButton(ctx, buttons, { id: 'restart-map', label: won ? 'Replay this map' : 'Retry this map', x: 440, y: 562, w: 190, h: 40, enabled: true, active: !won });
  drawButton(ctx, buttons, { id: 'quit-title', label: 'Title screen', x: 650, y: 562, w: 190, h: 40, enabled: true, active: false });
}

/**
 * Create the renderer bound to a canvas. draw(view) paints one frame and rebuilds
 * the button list the input layer hit-tests against.
 */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const buttons = [];
  function fitCanvas() {
    const scale = Math.min(window.innerWidth / CANVAS.width, window.innerHeight / CANVAS.height);
    canvas.width = CANVAS.width;
    canvas.height = CANVAS.height;
    canvas.style.width = `${Math.floor(CANVAS.width * scale)}px`;
    canvas.style.height = `${Math.floor(CANVAS.height * scale)}px`;
  }
  function draw(view) {
    buttons.length = 0;
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    if (view.screen === SCREEN_TITLE) {
      drawTitleScreen(ctx, view, buttons);
      return buttons;
    }
    drawBoard(ctx, view);
    drawHeader(ctx, view);
    drawSelectedUnitCard(ctx, view, buttons);
    drawPreviewCard(ctx, view, buttons);
    drawLogAndLegend(ctx, view);
    drawBottomBar(ctx, view, buttons);
    drawFloaters(ctx, view);
    if (view.screen === SCREEN_PAUSED) drawPauseMenu(ctx, buttons);
    if (view.screen === SCREEN_VICTORY) drawEndPanel(ctx, view, buttons, true);
    if (view.screen === SCREEN_DEFEAT) drawEndPanel(ctx, view, buttons, false);
    return buttons;
  }
  return { draw, fitCanvas, buttons };
}

/** The button under a canvas pixel, or null. */
export function buttonAtPixel(buttons, px, py) {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b;
  }
  return null;
}
