const canvas = document.querySelector('#game');
const ctx = canvas.getContext('2d');
const status = document.querySelector('#status');
const W = 1280;
const H = 720;
const WORLD = { w: 2400, h: 1800 };
const TAU = Math.PI * 2;
const keys = new Set();
const pointer = { x: 0, y: 0, down: false };
const query = new URLSearchParams(location.search);
const seeded = Number(query.get('seed')) || 271828;
const shot = query.get('shot');
let frame = 0;
let last = performance.now();
let elapsed = 0;
let mode = shot ? 'play' : 'title';
let message = 'Explore the valley and restore the beacon.';
let routeHintEnabled = true;
const ROUTE_HINT_NEAR_DISTANCE = 220;

function rng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6D2B79F5) | 0;
    let t = Math.imul(value ^ value >>> 15, 1 | value);
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const random = rng(seeded);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;

const player = { x: 430, y: 1180, angle: -0.3, speed: 250, energy: 100, shards: 0, pulse: 0, pulseCooldown: 0, trail: [] };
const beacon = { x: 2020, y: 340, active: false, glow: 0 };
const shards = [];
const trees = [];
const rocks = [];
const ruins = [];
const wisps = [];
const motes = [];

function createWorld() {
  for (let i = 0; i < 100; i++) {
    const x = 80 + random() * (WORLD.w - 160);
    const y = 100 + random() * (WORLD.h - 200);
    if (Math.hypot(x - player.x, y - player.y) < 180) continue;
    trees.push({ x, y, scale: 0.75 + random() * 0.65, hue: random() > 0.5 ? '#1e7562' : '#246a5e' });
  }
  for (let i = 0; i < 32; i++) rocks.push({ x: 80 + random() * 2240, y: 100 + random() * 1600, r: 8 + random() * 18 });
  for (let i = 0; i < 6; i++) ruins.push({ x: 300 + random() * 1800, y: 180 + random() * 1380, w: 80 + random() * 90, h: 45 + random() * 55, rot: random() * 0.5 - 0.25 });
  const shardSpots = [[690, 850], [1010, 480], [1470, 1060], [1820, 600], [1130, 1380], [360, 430], [1840, 1320], [720, 1480]];
  shardSpots.forEach((spot, index) => shards.push({ x: spot[0], y: spot[1], taken: false, phase: index * 0.7 }));
  for (let i = 0; i < 9; i++) wisps.push({ x: 380 + random() * 1900, y: 200 + random() * 1350, homeX: 0, homeY: 0, phase: random() * TAU, stunned: 0, alive: true });
  for (let i = 0; i < 40; i++) motes.push({ x: random() * WORLD.w, y: random() * WORLD.h, drift: random() * TAU, size: 1 + random() * 2 });
  wisps.forEach(w => { w.homeX = w.x; w.homeY = w.y; });
}
createWorld();

function reset() {
  player.x = 430; player.y = 1180; player.angle = -0.3; player.energy = 100; player.shards = 0; player.pulse = 0; player.pulseCooldown = 0; player.trail.length = 0;
  shards.forEach(s => { s.taken = false; });
  wisps.forEach(w => { w.alive = true; w.stunned = 0; w.x = w.homeX; w.y = w.homeY; });
  beacon.active = false; beacon.glow = 0; message = 'Explore the valley and restore the beacon.';
}

function camera() {
  return { x: clamp(player.x - W * 0.5, 0, WORLD.w - W), y: clamp(player.y - H * 0.53, 0, WORLD.h - H) };
}
function worldPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = W / rect.width;
  const scaleY = H / rect.height;
  const cam = camera();
  return { x: event.clientX * scaleX + cam.x, y: event.clientY * scaleY + cam.y };
}
function moveInput() {
  let x = 0; let y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}
function pulse() {
  if (player.pulseCooldown > 0 || player.energy < 18 || mode !== 'play') return;
  player.energy -= 18; player.pulse = 1; player.pulseCooldown = 0.65;
  let cleared = 0;
  wisps.forEach(w => { if (w.alive && dist(player, w) < 150) { w.stunned = 3.5; w.alive = false; cleared += 1; } });
  message = cleared ? `Pulse cleared ${cleared} shadow${cleared > 1 ? 's' : ''}.` : 'A quiet pulse rolls across the grass.';
}
function update(dt) {
  elapsed += dt; frame += 1;
  if (mode !== 'play') return;
  const move = moveInput();
  const boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = boost && player.energy > 1 ? 350 : player.speed;
  if (boost && (move.x || move.y)) player.energy = Math.max(0, player.energy - 20 * dt);
  else player.energy = Math.min(100, player.energy + 12 * dt);
  if (move.x || move.y) { player.x += move.x * speed * dt; player.y += move.y * speed * dt; player.angle = Math.atan2(move.y, move.x); }
  player.x = clamp(player.x, 45, WORLD.w - 45); player.y = clamp(player.y, 45, WORLD.h - 45);
  player.pulseCooldown = Math.max(0, player.pulseCooldown - dt); player.pulse = Math.max(0, player.pulse - dt * 2.2);
  player.trail.push({ x: player.x, y: player.y, life: 1 }); if (player.trail.length > 14) player.trail.shift(); player.trail.forEach(p => p.life -= dt * 2.8);
  shards.forEach(shard => { if (!shard.taken && dist(player, shard) < 38) { shard.taken = true; player.shards += 1; message = `Lumen shard recovered — ${player.shards} of ${shards.length}.`; } });
  if (player.shards >= 5 && dist(player, beacon) < 105) { beacon.active = true; message = 'The beacon wakes. The valley remembers your name.'; }
  beacon.glow = beacon.active ? Math.min(1, beacon.glow + dt) : Math.max(0, beacon.glow - dt);
  wisps.forEach(w => { if (!w.alive) return; const d = dist(player, w); if (d < 300) { const angle = Math.atan2(player.y - w.y, player.x - w.x); w.x += Math.cos(angle) * 22 * dt; w.y += Math.sin(angle) * 22 * dt; } else { w.phase += dt; w.x = w.homeX + Math.cos(w.phase) * 30; w.y = w.homeY + Math.sin(w.phase * 0.8) * 24; } if (d < 42) { player.energy = Math.max(0, player.energy - 30 * dt); message = 'A shadow drains your light. Use Space to pulse.'; } });
  motes.forEach(m => { m.drift += dt * 0.4; m.x += Math.cos(m.drift) * dt * 2; m.y += Math.sin(m.drift * 0.7) * dt * 2; });
}

function roundedRect(x, y, w, h, r, fill, stroke) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); } }
function text(value, x, y, size, color, align = 'left', weight = 500) { ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(value, x, y); }
function glowCircle(x, y, radius, color, alpha = 1) { const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius); gradient.addColorStop(0, `${color}${Math.floor(alpha * 150).toString(16).padStart(2, '0')}`); gradient.addColorStop(1, `${color}00`); ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.fill(); }

function drawWorld(cam) {
  ctx.fillStyle = '#102d36'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(-cam.x, -cam.y);
  ctx.fillStyle = '#173f3e'; ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  const water = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h); water.addColorStop(0, '#174a61'); water.addColorStop(0.5, '#15546a'); water.addColorStop(1, '#123d56');
  ctx.fillStyle = water; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(520, 0); ctx.bezierCurveTo(430, 280, 560, 470, 390, 730); ctx.bezierCurveTo(250, 940, 520, 1140, 280, 1800); ctx.lineTo(0, 1800); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1b4d43'; ctx.beginPath(); ctx.ellipse(1260, 850, 960, 750, -0.12, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(110,212,172,0.08)'; ctx.lineWidth = 2;
  for (let x = -200; x < WORLD.w + 200; x += 120) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 270, WORLD.h); ctx.stroke(); }
  for (let y = 0; y < WORLD.h; y += 120) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD.w, y + 180); ctx.stroke(); }
  ruins.forEach(r => { ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.rot); roundedRect(-r.w / 2, -r.h / 2, r.w, r.h, 8, '#5f6d67', '#93a48c'); ctx.fillStyle = '#40504c'; ctx.fillRect(-r.w / 2 + 12, -r.h / 2 + 10, r.w - 24, 7); ctx.fillStyle = '#34443f'; ctx.fillRect(-r.w / 2 + 14, 4, r.w * 0.42, 9); ctx.restore(); });
  rocks.forEach(r => { ctx.fillStyle = '#3d625d'; ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r * 1.4, r.r, -0.3, 0, TAU); ctx.fill(); ctx.fillStyle = '#58827a'; ctx.beginPath(); ctx.ellipse(r.x - 3, r.y - 3, r.r * .65, r.r * .38, -0.3, 0, TAU); ctx.fill(); });
  trees.forEach(t => { ctx.save(); ctx.translate(t.x, t.y); ctx.scale(t.scale, t.scale); ctx.fillStyle = '#173d35'; ctx.fillRect(-6, 12, 12, 40); ctx.fillStyle = t.hue; ctx.beginPath(); ctx.arc(0, -4, 31, 0, TAU); ctx.arc(-21, 13, 21, 0, TAU); ctx.arc(22, 14, 23, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(113,219,166,.28)'; ctx.beginPath(); ctx.arc(-9, -15, 9, 0, TAU); ctx.fill(); ctx.restore(); });
  motes.forEach(m => { ctx.fillStyle = 'rgba(144,239,194,.26)'; ctx.beginPath(); ctx.arc(m.x, m.y, m.size, 0, TAU); ctx.fill(); });
  shards.forEach(s => { if (s.taken) return; const bob = Math.sin(elapsed * 2 + s.phase) * 5; glowCircle(s.x, s.y + bob, 42, '#9effd0', .75); ctx.save(); ctx.translate(s.x, s.y + bob); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#b8ffe1'; ctx.shadowColor = '#67f2c1'; ctx.shadowBlur = 18; ctx.fillRect(-10, -10, 20, 20); ctx.restore(); });
  glowCircle(beacon.x, beacon.y, 130 + beacon.glow * 80, beacon.active ? '#ffdd91' : '#5ac3c1', .9); ctx.fillStyle = beacon.active ? '#ffe4a5' : '#6fcfc2'; ctx.fillRect(beacon.x - 8, beacon.y - 72, 16, 72); ctx.beginPath(); ctx.moveTo(beacon.x - 36, beacon.y - 72); ctx.lineTo(beacon.x + 36, beacon.y - 72); ctx.lineTo(beacon.x, beacon.y - 112); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#c7f8da'; ctx.lineWidth = 4; ctx.stroke();
  wisps.forEach(w => { if (!w.alive) return; const pulse = 1 + Math.sin(elapsed * 3 + w.phase) * .12; glowCircle(w.x, w.y, 48, '#b67bff', .55); ctx.fillStyle = '#c9a5ff'; ctx.beginPath(); ctx.arc(w.x, w.y, 13 * pulse, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff3ff'; ctx.beginPath(); ctx.arc(w.x - 4, w.y - 4, 4, 0, TAU); ctx.fill(); });
  player.trail.forEach(p => { if (p.life <= 0) return; ctx.fillStyle = `rgba(117,244,195,${p.life * .18})`; ctx.beginPath(); ctx.arc(p.x, p.y, 7 * p.life, 0, TAU); ctx.fill(); });
  ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(player.angle); glowCircle(0, 0, 70, '#83f5ca', .55); ctx.fillStyle = '#e7fff1'; ctx.beginPath(); ctx.moveTo(25, 0); ctx.lineTo(-17, -15); ctx.lineTo(-11, 0); ctx.lineTo(-17, 15); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#5ee7b7'; ctx.beginPath(); ctx.arc(-5, 0, 8, 0, TAU); ctx.fill(); ctx.restore();
  if (player.pulse > 0) { ctx.strokeStyle = `rgba(190,255,220,${player.pulse})`; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(player.x, player.y, (1 - player.pulse) * 150, 0, TAU); ctx.stroke(); }
  ctx.restore();
}
function drawMinimap(cam) {
  const x = W - 214; const y = 84; const mw = 178; const mh = 126; roundedRect(x - 10, y - 10, mw + 20, mh + 20, 14, 'rgba(5,18,27,.76)', 'rgba(159,239,204,.25)'); ctx.fillStyle = '#17433f'; ctx.fillRect(x, y, mw, mh); ctx.strokeStyle = 'rgba(136,228,195,.18)'; ctx.strokeRect(x, y, mw, mh); const sx = mw / WORLD.w; const sy = mh / WORLD.h; shards.forEach(s => { if (!s.taken) { ctx.fillStyle = '#baffdc'; ctx.fillRect(x + s.x * sx - 2, y + s.y * sy - 2, 4, 4); } }); ctx.fillStyle = beacon.active ? '#ffe2a3' : '#71d7c5'; ctx.beginPath(); ctx.arc(x + beacon.x * sx, y + beacon.y * sy, 4, 0, TAU); ctx.fill(); ctx.fillStyle = '#f5fff9'; ctx.beginPath(); ctx.arc(x + player.x * sx, y + player.y * sy, 4, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(245,255,249,.6)'; ctx.strokeRect(x + cam.x * sx, y + cam.y * sy, W * sx, H * sy); text('VALLEY MAP', x, y - 18, 12, '#a9d9ca', 'left', 700); }
function drawRouteHint() {
  if (!routeHintEnabled) return;
  const target = shards.filter(shard => !shard.taken).sort((a, b) => dist(player, a) - dist(player, b))[0];
  if (!target) return;
  const angle = Math.atan2(target.y - player.y, target.x - player.x);
  const distance = Math.round(dist(player, target));
  const x = 640; const y = 42;
  roundedRect(x - 108, y - 22, 216, 44, 12, 'rgba(6,20,29,.78)', 'rgba(137,238,197,.24)');
  const tint = distance < ROUTE_HINT_NEAR_DISTANCE ? '#ffdc98' : '#d7fbe7';
  text(`NEXT SHARD · ${distance}m`, x, y - 4, 12, tint, 'center', 700);
  ctx.save(); ctx.translate(x, y + 12); ctx.rotate(angle);
  ctx.fillStyle = distance < ROUTE_HINT_NEAR_DISTANCE ? '#ffdc98' : '#9effd0'; ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-10, -9); ctx.lineTo(-4, 0); ctx.lineTo(-10, 9); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawHud() {
  roundedRect(24, 22, 392, 84, 16, 'rgba(6,20,29,.78)', 'rgba(137,238,197,.2)'); text('LUMENFALL', 44, 52, 14, '#99e8c8', 'left', 800); text('ECHOES OF THE WILD', 44, 76, 19, '#f0fff8', 'left', 700); text(`${player.shards} / ${shards.length} shards`, 282, 52, 14, '#d7fbe7', 'left', 600); text(beacon.active ? 'BEACON ONLINE' : 'BEACON DORMANT', 282, 77, 12, beacon.active ? '#ffd98d' : '#9ab4ae', 'left', 700); roundedRect(44, 87, 142, 6, 3, '#204c46'); roundedRect(44, 87, 142 * (player.energy / 100), 6, 3, '#7af3bd');
  roundedRect(24, H - 58, 492, 36, 12, 'rgba(6,20,29,.76)', 'rgba(137,238,197,.16)'); text('WASD move   SHIFT sprint   SPACE light pulse   P pause', 42, H - 35, 13, '#b7d8ca', 'left', 600);
  roundedRect(550, H - 58, 706, 36, 12, 'rgba(6,20,29,.76)', 'rgba(137,238,197,.16)'); text(message, 572, H - 35, 13, '#e2fff0', 'left', 500); drawRouteHint(); drawMinimap(camera());
}
function panel(title, line1, line2, prompt, accent = '#a6f5cf') { ctx.fillStyle = 'rgba(3,12,19,.45)'; ctx.fillRect(0, 0, W, H); roundedRect(224, 126, 832, 468, 28, 'rgba(7,24,32,.94)', 'rgba(164,244,207,.3)'); ctx.fillStyle = 'rgba(117,238,194,.07)'; ctx.beginPath(); ctx.arc(640, 280, 230, 0, TAU); ctx.fill(); text('✦', 640, 245, 76, accent, 'center', 400); text(title, 640, 326, 46, '#f1fff8', 'center', 800); text(line1, 640, 372, 18, '#b6ddce', 'center', 500); text(line2, 640, 404, 18, '#b6ddce', 'center', 500); roundedRect(444, 470, 392, 56, 14, accent, null); text(prompt, 640, 506, 17, '#08201a', 'center', 800); text('A tiny world with a long memory', 640, 560, 13, '#6f9b8d', 'center', 500); }
function draw() { const cam = camera(); ctx.clearRect(0, 0, W, H); drawWorld(cam); if (mode === 'play') drawHud(); else if (mode === 'title') panel('Lumenfall', 'Collect five Lumen shards to wake the ancient beacon.', 'Explore ruins, outrun wisps, and leave a trail of light.', 'PRESS SPACE OR CLICK TO BEGIN'); else if (mode === 'paused') { drawHud(); panel('Paused', 'The valley is waiting beneath the evening sky.', 'Your progress is safe.', 'PRESS SPACE TO RESUME'); } else if (mode === 'victory') { drawHud(); panel('Beacon Restored', 'The valley glows again because you chose to explore.', `${player.shards} shards recovered • shadows dispersed`, 'PRESS SPACE TO EXPLORE AGAIN', '#ffdc98'); } }
function frameLoop(now) { const dt = Math.min(.05, (now - last) / 1000); last = now; update(dt); draw(); requestAnimationFrame(frameLoop); }

window.addEventListener('keydown', event => { keys.add(event.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault(); if (event.code === 'Space' && !event.repeat) { if (mode === 'title' || mode === 'victory') { reset(); mode = 'play'; status.textContent = 'Exploring Lumenfall.'; } else if (mode === 'paused') mode = 'play'; else pulse(); } if (event.code === 'KeyP' && !event.repeat) mode = mode === 'play' ? 'paused' : mode === 'paused' ? 'play' : mode; if (event.code === 'KeyG' && !event.repeat && mode === 'play') { routeHintEnabled = !routeHintEnabled; message = routeHintEnabled ? 'Route hint restored.' : 'Route hint hidden. Follow the valley by sight.'; } });
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', event => { pointer.down = true; Object.assign(pointer, worldPoint(event)); if (mode === 'title' || mode === 'victory') { reset(); mode = 'play'; } else pulse(); });
canvas.addEventListener('pointerup', () => { pointer.down = false; });

function stage(scene) { reset(); mode = 'play'; if (scene === 'start') mode = 'title'; if (scene === 'play') { player.x = 1240; player.y = 850; player.shards = 3; shards.slice(0, 3).forEach(s => s.taken = true); message = 'Follow the glowing trail to the northern beacon.'; } if (scene === 'end') { player.x = 1930; player.y = 465; player.shards = 6; shards.slice(0, 6).forEach(s => s.taken = true); beacon.active = true; beacon.glow = 1; wisps.slice(0, 5).forEach(w => w.alive = false); message = 'The beacon wakes. The valley remembers your name.'; } }
if (shot) stage(shot); else reset();
requestAnimationFrame(frameLoop);








