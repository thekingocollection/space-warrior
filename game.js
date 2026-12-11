'use strict';
(() => {
const $ = i => document.getElementById(i), cv = $('c'), cx = cv.getContext('2d');
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
const save = { hi: +store('sw_hi') || 0, snd: store('sw_snd') !== '0', unl: Math.min(5, Math.max(1, +store('sw_unl') || 1)) };
const TOUCH = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
let W = 0, H = 0, neb = null, stars = [], state = 'menu', P = null, G = null, selLv = 1, drag = null, fireHeld = false, last = 0;
const keys = {};

/* ---------- canvas + galaxy ---------- */
function resize() {
  const d = Math.min(devicePixelRatio || 1, 1.5);
  W = innerWidth; H = innerHeight;
  cv.width = W * d | 0; cv.height = H * d | 0; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  cx.setTransform(d, 0, 0, d, 0, 0);
  neb = document.createElement('canvas'); neb.width = W; neb.height = H;
  const n = neb.getContext('2d');
  [['#4a0f8a', .25, .25], ['#0a4a8a', .8, .55], ['#8a0f5a', .45, .9]].forEach(([c, x, y]) => {
    const g = n.createRadialGradient(W * x, H * y, 0, W * x, H * y, Math.max(W, H) * .55);
    g.addColorStop(0, c + '99'); g.addColorStop(1, c + '00'); n.fillStyle = g; n.fillRect(0, 0, W, H);
  });
  if (!stars.length) for (let i = 0; i < 140; i++) stars.push({ x: Math.random(), y: Math.random(), z: rnd(.2, 1), p: rnd(0, TAU) });
  if (P) { P.x = clamp(P.x, 20, W - 20); P.y = clamp(P.y, H * .45, H - 40); }
}
function drawBG(dt, t) {
  cx.fillStyle = '#05010f'; cx.fillRect(0, 0, W, H);
  cx.globalAlpha = .75 + Math.sin(t * .4) * .25; cx.drawImage(neb, 0, 0, W, H); cx.globalAlpha = 1;
  cx.fillStyle = '#fff';
  for (const s of stars) {
    s.y += s.z * dt * .25; if (s.y > 1) { s.y = 0; s.x = Math.random(); }
    cx.globalAlpha = s.z * (.6 + Math.sin(t * 3 + s.p) * .4);
    const sz = s.z * 2.2; cx.fillRect(s.x * W, s.y * H, sz, sz * (1 + s.z * 2 * (state === 'play')));
  }
  cx.globalAlpha = 1;
}

/* ---------- audio (synthesised, no files) ---------- */
let ac = null, nb = null;
function A() { if (!save.snd) return null; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; } catch (e) { return null; } }
function tone(type, f1, f2, d, v) {
  const a = A(); if (!a) return; const n = a.currentTime, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f1, n); o.frequency.exponentialRampToValueAtTime(f2, n + d);
  g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.001, n + d);
  o.connect(g).connect(a.destination); o.start(n); o.stop(n + d + .02);
}
function noise(d, v) {
  const a = A(); if (!a) return;
  if (!nb) { nb = a.createBuffer(1, a.sampleRate * .8 | 0, a.sampleRate); const c = nb.getChannelData(0); for (let i = 0; i < c.length; i++) c[i] = Math.random() * 2 - 1; }
  const n = a.currentTime, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = nb; f.type = 'lowpass'; f.frequency.setValueAtTime(1400, n); f.frequency.exponentialRampToValueAtTime(80, n + d);
  g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.001, n + d);
  s.connect(f).connect(g).connect(a.destination); s.start(n); s.stop(n + d);
}
const SFX = {
  shoot: () => tone('square', 1100, 380, .07, .03), hit: () => tone('triangle', 260, 90, .08, .08),
  boom: () => noise(.45, .35), big: () => noise(1.3, .6), pow: () => tone('sine', 500, 1500, .25, .1),
  hurt: () => tone('sawtooth', 400, 60, .5, .14), click: () => tone('sine', 700, 950, .05, .05),
  lvl: () => { tone('square', 440, 880, .18, .05); setTimeout(() => tone('square', 660, 1320, .25, .05), 150); }
};

/* ---------- data ---------- */
const LV = [null,
  { kills: 12, spawn: 1.3, spd: 1, types: ['scout'], ast: 0 },
  { kills: 15, spawn: 1.0, spd: 1.45, types: ['scout'], ast: .12 },
  { kills: 18, spawn: .95, spd: 1.5, types: ['scout', 'zig', 'tank'], ast: .15 },
  { kills: 20, spawn: 1.1, spd: 1.55, types: ['scout', 'zig', 'tank'], ast: 1.1 },
  { boss: 1, spawn: 2.8, spd: 1.5, types: ['scout', 'zig'], ast: .12 }];
const ET = {
  scout: { r: 16, hp: 1, v: 120, pts: 100, c: '#ff3d5a', fire: .25 },
  zig: { r: 15, hp: 1, v: 95, pts: 150, c: '#b04dff', fire: .3 },
  tank: { r: 22, hp: 4, v: 60, pts: 300, c: '#ff9a1f', fire: .7 }
};
const PU = { S: '#3df0ff', R: '#ffd23d', T: '#ff4fd8', L: '#3dff8a' };

/* ---------- game setup ---------- */
function newGame(lv) {
  P = { x: W / 2, y: H - 100, r: 12, inv: 2, shield: 0, rapid: 0, triple: 0, cd: 0, tilt: 0 };
  G = { score: 0, lives: 3, lv: 0, start: lv, kills: 0, t: 0, sp: 1, E: [], B: [], EB: [], A: [], U: [], X: [], T: [], boss: null, bossDelay: 0, banner: 0, bt: '', shake: 0, dead: 0, endT: 0, winT: 0 };
  drag = null; fireHeld = false;
  if (document.activeElement) document.activeElement.blur();
  startLevel(lv); state = 'play'; show(null);
}
function startLevel(n) {
  G.lv = n; G.kills = 0; G.t = 0; G.sp = 1.2; G.banner = 2.5; G.bt = n === 5 ? 'WARNING: BOSS' : 'LEVEL ' + n;
  if (n === 5) G.bossDelay = 2.5;
  if (n > save.unl) { save.unl = n; store('sw_unl', n); }
  SFX.lvl(); hud();
}
function hud() {
  if (!G) return;
  $('hScore').textContent = G.score; $('hLvl').textContent = G.lv;
  $('hLives').textContent = '♥'.repeat(Math.max(0, G.lives));
}

/* ---------- spawning ---------- */
function spawnEnemy(L) {
  const k = L.types[Math.random() * L.types.length | 0], t = ET[k], x = rnd(40, W - 40);
  G.E.push({ k, t, x, bx: clamp(x, 80, W - 80), y: -30, r: t.r, hp: t.hp + (G.lv >= 4 && k === 'tank' ? 2 : 0),
    vy: t.v * L.spd * (1 + G.t / 120), ph: rnd(0, TAU), fl: 0, ft: rnd(1, 3) });
}
function spawnAst() {
  const r = rnd(14, 38), pts = [];
  for (let i = 0; i < 9; i++) pts.push(r * rnd(.72, 1.05));
  G.A.push({ x: rnd(0, W), y: -r - 10, vx: rnd(-40, 40), vy: rnd(90, 210) * (G.lv === 4 ? 1.2 : 1), r, hp: Math.ceil(r / 12), rot: 0, vr: rnd(-1.5, 1.5), pts });
}
function spawnBoss() {
  const r = Math.min(72, W * .17);
  G.boss = { x: W / 2, y: -r * 2, r, hp: 150, max: 150, ph: 0, t: 2, fl: 0, n: 0 }; SFX.big(); G.shake = .3;
}
function eshot(x, y, ang, s, c) { G.EB.push({ x, y, vx: Math.cos(ang) * s, vy: Math.sin(ang) * s, r: 5, c }); }
function fire() {
  const s = -720;
  G.B.push({ x: P.x, y: P.y - 22, vx: 0, vy: s, r: 4 });
  if (P.triple) { G.B.push({ x: P.x - 10, y: P.y - 14, vx: -170, vy: s, r: 4 }, { x: P.x + 10, y: P.y - 14, vx: 170, vy: s, r: 4 }); }
  SFX.shoot();
}

/* ---------- effects ---------- */
function explode(x, y, c, n) {
  if (G.X.length > 380) n = n / 3 | 0;
  for (let i = 0; i < n; i++) { const a = rnd(0, TAU), s = rnd(40, 280); G.X.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(.3, .8), max: .8, c, s: rnd(1.5, 3.5) }); }
  G.X.push({ x, y, ring: 1, life: .35, max: .35, c, s: n });
}
function popText(x, y, s, c) { G.T.push({ x, y, s, c, life: 1 }); }
function drop(x, y, ch) {
  if (Math.random() > ch) return;
  const r = Math.random(), k = r < .3 ? 'S' : r < .6 ? 'R' : r < .92 ? 'T' : 'L';
  G.U.push({ x, y, k, r: 13, ph: 0 });
}

/* ---------- damage ---------- */
const hit = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y, r = a.r + b.r; return dx * dx + dy * dy < r * r; };
function addScore(v) { G.score += v; hud(); }
function killEnemy(e) {
  e.dead = 1; G.kills++; addScore(e.t.pts); popText(e.x, e.y, '+' + e.t.pts, e.t.c);
  explode(e.x, e.y, e.t.c, 22); SFX.boom(); drop(e.x, e.y, e.k === 'tank' ? .35 : .1);
  const L = LV[G.lv];
  if (!L.boss && G.kills >= L.kills && !G.dead) startLevel(G.lv + 1);
}
function hurt() {
  if (G.dead || P.inv > 0 || P.shield > 0) return;
  G.lives--; P.inv = 2.5; G.shake = .45; SFX.hurt(); explode(P.x, P.y, '#3df0ff', 36); G.EB.length = 0; hud();
  if (G.lives <= 0) { G.dead = 1; G.endT = 1.6; explode(P.x, P.y, '#ff4fd8', 50); SFX.big(); }
}
function bossHit(b) {
  b.hp--; b.fl = .06; addScore(10);
  if (b.hp <= 0) {
    G.boss = null; addScore(5000); popText(b.x, b.y, '+5000', '#ffd23d'); SFX.big(); G.shake = .6;
    for (let i = 0; i < 6; i++) explode(b.x + rnd(-b.r, b.r), b.y + rnd(-b.r / 2, b.r / 2), i % 2 ? '#ff4fd8' : '#ffd23d', 26);
    G.E.forEach(e => { e.dead = 1; explode(e.x, e.y, e.t.c, 10); }); G.EB.length = 0; G.winT = 2.8;
  } else if (b.hp % 4 === 0) SFX.hit();
}

/* ---------- update ---------- */
function update(dt) {
  const L = LV[G.lv]; G.t += dt; G.banner = Math.max(0, G.banner - dt); G.shake = Math.max(0, G.shake - dt);
  if (G.endT && (G.endT -= dt) <= 0) return endGame(false);
  if (G.winT && (G.winT -= dt) <= 0) return endGame(true);

  // player
  if (!G.dead) {
    const mx = (keys.arrowright || keys.d ? 1 : 0) - (keys.arrowleft || keys.a ? 1 : 0);
    const my = (keys.arrowdown || keys.s ? 1 : 0) - (keys.arrowup || keys.w ? 1 : 0);
    if (drag) { const dx = drag.tx - P.x, k = Math.min(1, dt * 18); P.x += dx * k; P.y += (drag.ty - P.y) * k; P.tilt = clamp(dx / 40, -1, 1); }
    else { P.x += mx * 400 * dt; P.y += my * 340 * dt; P.tilt += (mx - P.tilt) * Math.min(1, dt * 10); }
    P.x = clamp(P.x, 20, W - 20); P.y = clamp(P.y, H * .45, H - 40);
    P.cd -= dt; P.inv = Math.max(0, P.inv - dt); P.shield = Math.max(0, P.shield - dt); P.rapid = Math.max(0, P.rapid - dt); P.triple = Math.max(0, P.triple - dt);
    if ((keys[' '] || fireHeld) && P.cd <= 0) { fire(); P.cd = P.rapid ? .085 : .2; }
  }

  // spawning (difficulty rises with time inside each level)
  const ramp = 1 + G.t / 50;
  if (!G.winT && (!L.boss || G.boss)) { G.sp -= dt * ramp; if (G.sp <= 0) { spawnEnemy(L); G.sp = L.spawn * rnd(.7, 1.3); } }
  if (!G.winT && L.ast && Math.random() < L.ast * dt * ramp) spawnAst();
  if (L.boss && !G.boss && !G.winT && G.bossDelay > 0 && (G.bossDelay -= dt) <= 0) spawnBoss();

  // player lasers
  for (const b of G.B) {
    b.x += b.vx * dt; b.y += b.vy * dt; if (b.y < -20 || b.x < -20 || b.x > W + 20) { b.dead = 1; continue; }
    for (const e of G.E) if (!e.dead && hit(b, e)) { b.dead = 1; e.fl = .08; if (--e.hp <= 0) killEnemy(e); else SFX.hit(); break; }
    if (b.dead) continue;
    for (const a of G.A) if (!a.dead && hit(b, a)) {
      b.dead = 1; if (--a.hp <= 0) { a.dead = 1; addScore(50); explode(a.x, a.y, '#a89a8a', 16); SFX.boom(); drop(a.x, a.y, .08); } else SFX.hit(); break;
    }
    if (!b.dead && G.boss && hit(b, { x: G.boss.x, y: G.boss.y, r: G.boss.r * .8 })) { b.dead = 1; bossHit(G.boss); }
  }

  // enemies
  for (const e of G.E) {
    if (e.dead) continue;
    e.y += e.vy * dt; e.ph += dt * 2.6; e.fl = Math.max(0, e.fl - dt);
    if (e.k === 'zig') e.x = e.bx + Math.sin(e.ph) * 70; else if (e.k === 'tank') e.x = clamp(e.x + Math.sin(e.ph * .5) * 40 * dt, 30, W - 30);
    if ((e.ft -= dt) <= 0 && e.y > 0 && e.y < H * .7 && !G.dead) {
      e.ft = rnd(.6, 1.4) / (e.t.fire * (.6 + G.lv * .15));
      const ang = e.k === 'tank' ? Math.atan2(P.y - e.y, P.x - e.x) : Math.PI / 2;
      eshot(e.x, e.y + e.r, ang, 240 + G.lv * 20, '#ff3d5a');
    }
    if (e.y > H + 40) e.dead = 1;
    else if (!G.dead && hit(e, P)) { if (P.shield) killEnemy(e); else if (P.inv <= 0) { killEnemy(e); hurt(); } }
  }

  // asteroids
  for (const a of G.A) {
    a.x += a.vx * dt; a.y += a.vy * dt; a.rot += a.vr * dt;
    if (a.y > H + 50) a.dead = 1;
    else if (!G.dead && hit(a, P) && (P.shield || P.inv <= 0)) { a.dead = 1; explode(a.x, a.y, '#a89a8a', 14); SFX.boom(); hurt(); }
  }

  // boss
  const b = G.boss;
  if (b) {
    b.fl = Math.max(0, b.fl - dt);
    if (b.y < 130) b.y += 70 * dt;
    else {
      const rage = b.hp < b.max / 2; b.ph += dt * (rage ? .9 : .55);
      b.x = W / 2 + Math.sin(b.ph) * (W / 2 - b.r - 10);
      if ((b.t -= dt) <= 0 && !G.dead) {
        b.n++;
        if (b.n % 3 === 0) for (let i = -1; i <= 1; i++) eshot(b.x + i * b.r * .6, b.y + b.r * .5, Math.atan2(P.y - b.y, P.x - b.x), 310, '#ff4fd8');
        else { const c = rage ? 9 : 7; for (let i = 0; i < c; i++) eshot(b.x, b.y + b.r * .4, Math.PI / 2 + (i - (c - 1) / 2) * .22 + (b.n % 2 ? .11 : 0), rage ? 240 : 200, '#ffd23d'); }
        b.t = rage ? .75 : 1.15;
      }
    }
    if (!G.dead && hit({ x: b.x, y: b.y, r: b.r * .8 }, P)) hurt();
  }

  // enemy bullets
  for (const e of G.EB) {
    e.x += e.vx * dt; e.y += e.vy * dt;
    if (e.y > H + 20 || e.y < -40 || e.x < -20 || e.x > W + 20) e.dead = 1;
    else if (!G.dead && hit(e, P) && (P.shield || P.inv <= 0)) { e.dead = 1; if (P.shield) explode(e.x, e.y, '#3df0ff', 5); else hurt(); }
  }

  // power-ups
  for (const u of G.U) {
    u.y += 110 * dt; u.ph += dt * 4;
    if (u.y > H + 20) u.dead = 1;
    else if (!G.dead && hit({ x: u.x, y: u.y, r: u.r + 10 }, P)) {
      u.dead = 1; SFX.pow();
      if (u.k === 'S') { P.shield = 8; popText(u.x, u.y, 'SHIELD', PU.S); }
      else if (u.k === 'R') { P.rapid = 9; popText(u.x, u.y, 'RAPID FIRE', PU.R); }
      else if (u.k === 'T') { P.triple = 9; popText(u.x, u.y, 'TRIPLE SHOT', PU.T); }
      else { G.lives = Math.min(5, G.lives + 1); hud(); popText(u.x, u.y, '+1 LIFE', PU.L); }
    }
  }

  for (const p of G.X) { p.life -= dt; if (p.life <= 0) p.dead = 1; else if (!p.ring) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .97; p.vy *= .97; } }
  for (const t of G.T) { t.life -= dt; t.y -= 40 * dt; if (t.life <= 0) t.dead = 1; }
  [G.B, G.E, G.A, G.EB, G.U, G.X, G.T].forEach(sweep);
}
function sweep(a) { let j = 0; for (let i = 0; i < a.length; i++) if (!a[i].dead) a[j++] = a[i]; a.length = j; }

/* ---------- drawing ---------- */
function circle(x, y, r) { cx.beginPath(); cx.arc(x, y, r, 0, TAU); cx.fill(); }
function shape(pts) { cx.beginPath(); cx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) cx.lineTo(pts[i], pts[i + 1]); cx.closePath(); cx.fill(); cx.stroke(); }
function drawPlayer() {
  if (G.dead || (P.inv > 0 && !P.shield && (G.t * 16 | 0) % 2)) return;
  cx.save(); cx.translate(P.x, P.y); cx.rotate(P.tilt * .18);
  const f = rnd(10, 20);
  cx.fillStyle = 'rgba(255,140,40,.9)'; cx.beginPath(); cx.moveTo(-7, 14); cx.lineTo(0, 14 + f); cx.lineTo(7, 14); cx.fill();
  cx.fillStyle = 'rgba(61,240,255,.15)'; circle(0, 0, 30);
  cx.fillStyle = '#0b2a3a'; cx.strokeStyle = '#3df0ff'; cx.lineWidth = 2;
  shape([0, -26, 8, -4, 22, 10, 22, 17, 8, 12, 0, 18, -8, 12, -22, 17, -22, 10, -8, -4]);
  cx.fillStyle = '#ff4fd8'; cx.beginPath(); cx.ellipse(0, -4, 4, 8, 0, 0, TAU); cx.fill();
  if (P.shield) { cx.strokeStyle = `rgba(61,240,255,${P.shield < 2 ? (G.t * 10 | 0) % 2 * .8 : .55 + Math.sin(G.t * 8) * .25})`; cx.lineWidth = 3; cx.beginPath(); cx.arc(0, 0, 34, 0, TAU); cx.stroke(); }
  cx.restore();
}
function drawEnemy(e) {
  const r = e.r, c = e.fl ? '#ffffff' : e.t.c;
  cx.save(); cx.translate(e.x, e.y);
  cx.globalAlpha = .18; cx.fillStyle = e.t.c; circle(0, 0, r * 1.5); cx.globalAlpha = 1;
  cx.fillStyle = '#16051f'; cx.strokeStyle = c; cx.lineWidth = 2;
  if (e.k === 'scout') shape([0, r, r, -r * .6, 0, -r * .15, -r, -r * .6]);
  else if (e.k === 'zig') shape([0, r, r, 0, r * .45, -r, -r * .45, -r, -r, 0]);
  else { const p = []; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; p.push(Math.cos(a) * r, Math.sin(a) * r); } shape(p); }
  cx.fillStyle = c; circle(0, r * .1, r * .24); cx.restore();
}
function drawBoss(b) {
  const r = b.r, c = b.fl ? '#ffffff' : '#ff4fd8';
  cx.save(); cx.translate(b.x, b.y);
  cx.globalAlpha = .15; cx.fillStyle = '#ff4fd8'; circle(0, 0, r * 1.5); cx.globalAlpha = 1;
  cx.fillStyle = '#1a0626'; cx.strokeStyle = c; cx.lineWidth = 3;
  shape([0, r * .9, r * .5, r * .4, r * 1.25, r * .55, r, -r * .3, r * .4, -r * .65, -r * .4, -r * .65, -r, -r * .3, -r * 1.25, r * .55, -r * .5, r * .4]);
  cx.fillStyle = b.hp < b.max / 2 ? '#ff3d3d' : '#3df0ff'; circle(0, 0, r * .24 + Math.sin(G.t * 8) * 3);
  cx.restore();
}
function draw() {
  if (!G) return;
  cx.save();
  if (G.shake > 0) cx.translate(rnd(-10, 10) * G.shake, rnd(-10, 10) * G.shake);
  // asteroids
  cx.fillStyle = '#2a2230'; cx.strokeStyle = '#b8a898'; cx.lineWidth = 2;
  for (const a of G.A) { cx.save(); cx.translate(a.x, a.y); cx.rotate(a.rot); const p = []; a.pts.forEach((d, i) => { const t = i / a.pts.length * TAU; p.push(Math.cos(t) * d, Math.sin(t) * d); }); shape(p); cx.restore(); }
  // power-ups
  cx.font = '900 13px Orbitron, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
  for (const u of G.U) {
    const c = PU[u.k], s = 1 + Math.sin(u.ph) * .12;
    cx.globalAlpha = .25; cx.fillStyle = c; circle(u.x, u.y, u.r * 1.7 * s); cx.globalAlpha = 1;
    cx.strokeStyle = c; cx.lineWidth = 2.5; cx.beginPath(); cx.arc(u.x, u.y, u.r * s, 0, TAU); cx.stroke();
    cx.fillStyle = c; cx.fillText(u.k === 'L' ? '+' : u.k, u.x, u.y + 1);
  }
  G.E.forEach(drawEnemy);
  if (G.boss) drawBoss(G.boss);
  // player lasers (batched)
  cx.lineCap = 'round'; cx.beginPath();
  for (const b of G.B) { cx.moveTo(b.x, b.y); cx.lineTo(b.x - b.vx * .02, b.y + 16); }
  cx.strokeStyle = 'rgba(61,240,255,.35)'; cx.lineWidth = 8; cx.stroke(); cx.strokeStyle = '#eaffff'; cx.lineWidth = 2.5; cx.stroke();
  // enemy bullets
  for (const e of G.EB) { cx.globalAlpha = .35; cx.fillStyle = e.c; circle(e.x, e.y, e.r * 2.1); cx.globalAlpha = 1; cx.fillStyle = '#fff'; circle(e.x, e.y, e.r * .8); }
  drawPlayer();
  // particles
  cx.globalCompositeOperation = 'lighter';
  for (const p of G.X) {
    const k = p.life / p.max; cx.globalAlpha = k;
    if (p.ring) { cx.strokeStyle = p.c; cx.lineWidth = 3 * k; cx.beginPath(); cx.arc(p.x, p.y, (1 - k) * (20 + p.s * 2), 0, TAU); cx.stroke(); }
    else { cx.fillStyle = p.c; cx.fillRect(p.x, p.y, p.s, p.s); }
  }
  cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1;
  cx.font = '700 14px Orbitron, sans-serif';
  for (const t of G.T) { cx.globalAlpha = Math.min(1, t.life * 2); cx.fillStyle = t.c; cx.fillText(t.s, t.x, t.y); }
  cx.globalAlpha = 1; cx.restore();

  // overlays: progress / boss bar, power-up timers, banner
  const top = 62, L = LV[G.lv], bw = Math.min(320, W - 40), bx = (W - bw) / 2;
  cx.fillStyle = 'rgba(255,255,255,.12)'; cx.fillRect(bx, top, bw, 6);
  if (G.boss) { cx.fillStyle = G.boss.hp < G.boss.max / 2 ? '#ff3d3d' : '#ff4fd8'; cx.fillRect(bx, top, bw * G.boss.hp / G.boss.max, 6); }
  else if (!L.boss) { cx.fillStyle = '#3df0ff'; cx.fillRect(bx, top, bw * Math.min(1, G.kills / L.kills), 6); }
  cx.textAlign = 'left'; cx.font = '700 12px Orbitron, sans-serif'; let y = H - 24 - (TOUCH ? 0 : 0);
  [['shield', 'SHIELD', PU.S], ['rapid', 'RAPID', PU.R], ['triple', 'TRIPLE', PU.T]].forEach(([k, n, c]) => { if (P[k] > 0) { cx.fillStyle = c; cx.fillText(n + ' ' + Math.ceil(P[k]) + 's', 14, y); y -= 18; } });
  if (G.banner > 0 || G.winT) {
    cx.textAlign = 'center'; cx.globalAlpha = G.winT ? 1 : Math.min(1, G.banner);
    cx.font = `900 ${Math.min(52, W * .1)}px Orbitron, sans-serif`;
    cx.fillStyle = G.winT ? '#ffd23d' : G.lv === 5 ? '#ff3d5a' : '#3df0ff';
    cx.fillText(G.winT ? 'BOSS DESTROYED' : G.bt, W / 2, H * .4); cx.globalAlpha = 1;
  }
}

/* ---------- screens ---------- */
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === id));
  const playing = state === 'play' || state === 'paused';
  $('hud').classList.toggle('hide', !playing);
  $('bFire').classList.toggle('hide', !(TOUCH && state === 'play'));
}
function renderMenu() {
  $('mHi').textContent = save.hi;
  ['bSnd', 'bSnd2'].forEach(i => $(i).textContent = 'Sound: ' + (save.snd ? 'on' : 'off'));
  selLv = Math.min(selLv, save.unl);
  const box = $('lvSel'); box.innerHTML = '';
  for (let i = 1; i <= 5; i++) {
    const b = document.createElement('button'); b.textContent = i; b.disabled = i > save.unl;
    b.setAttribute('aria-label', 'Level ' + i + (i > save.unl ? ' locked' : ''));
    if (i === selLv) b.className = 'on';
    b.onclick = () => { selLv = i; SFX.click(); renderMenu(); };
    box.appendChild(b);
  }
}
function toMenu() { state = 'menu'; G = null; P = null; drag = null; fireHeld = false; renderMenu(); show('menu'); }
function pause() { if (state !== 'play') return; state = 'paused'; fireHeld = false; drag = null; show('pause'); }
function resume() { if (state !== 'paused') return; state = 'play'; show(null); }
function endGame(win) {
  state = 'over'; const best = G.score > save.hi;
  if (best) { save.hi = G.score; store('sw_hi', save.hi); }
  $('oTitle').textContent = win ? 'Victory!' : 'Game over';
  $('oScore').textContent = G.score; $('oBest').textContent = save.hi;
  $('oNew').classList.toggle('hide', !best); show('over');
}

/* ---------- input ---------- */
const BLOCK = [' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'];
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (BLOCK.includes(k) && state === 'play') e.preventDefault();
  if (k === 'escape' || k === 'p') { if (state === 'play') pause(); else if (state === 'paused') resume(); return; }
  keys[k] = 1;
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = 0; if (k === ' ' && state === 'play') e.preventDefault(); });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; fireHeld = false; pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

cv.addEventListener('pointerdown', e => {
  if (state !== 'play' || !P || G.dead) return;
  drag = { id: e.pointerId, ox: P.x - e.clientX, oy: P.y - e.clientY, tx: P.x, ty: P.y };
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
});
cv.addEventListener('pointermove', e => { if (drag && e.pointerId === drag.id) { drag.tx = e.clientX + drag.ox; drag.ty = e.clientY + drag.oy; } });
['pointerup', 'pointercancel'].forEach(t => cv.addEventListener(t, e => { if (drag && e.pointerId === drag.id) drag = null; }));

const fb = $('bFire');
fb.addEventListener('pointerdown', e => { e.preventDefault(); fireHeld = true; fb.classList.add('held'); try { fb.setPointerCapture(e.pointerId); } catch (_) {} A(); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => fb.addEventListener(t, () => { fireHeld = false; fb.classList.remove('held'); }));

document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

const on = (id, fn) => $(id).addEventListener('click', () => { SFX.click(); fn(); });
on('bPlay', () => newGame(selLv));
on('bHow', () => show('how'));
on('bBack', () => show('menu'));
const toggleSnd = () => { save.snd = !save.snd; store('sw_snd', save.snd ? '1' : '0'); renderMenu(); SFX.click(); };
$('bSnd').addEventListener('click', toggleSnd); $('bSnd2').addEventListener('click', toggleSnd);
on('bPause', pause); on('bResume', resume); on('bQuit', toMenu);
on('bRestart', () => newGame(G ? G.start : selLv)); on('bMenu', toMenu);

/* ---------- main loop ---------- */
function loop(ts) {
  const t = ts / 1000, dt = Math.min(.05, Math.max(0, t - last)); last = t;
  drawBG(state === 'paused' ? 0 : dt * (state === 'play' ? 1 : .35), t);
  if (state === 'play') { update(dt); if (state === 'play') draw(); }
  else if (state === 'paused') draw();
  requestAnimationFrame(loop);
}
addEventListener('resize', resize);
resize(); renderMenu(); show('menu');
requestAnimationFrame(ts => { last = ts / 1000; loop(ts); });
})();
