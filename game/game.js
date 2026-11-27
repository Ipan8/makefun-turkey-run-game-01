/* Turkey Run — Escape Thanksgiving!
 * An original side-scrolling escape game, drawn entirely on canvas.
 * You are a turkey fleeing the farmer before Thanksgiving dinner:
 * jump fences, hay bales, pumpkins, the oven and the carving knife,
 * duck under low branches, grab corn, and reach the forest 2000 m away.
 * No network requests, no assets — all art and sound are generated here.
 */
'use strict';

(function () {
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var W = 960, H = 540, GROUND = 470;
  var ESCAPE_DISTANCE = 2000;      // metres to the forest
  var PX_PER_M = 20;               // 1 m of distance per 20 px scrolled
  var GRAVITY = 2400, JUMP_V = -820, DOUBLE_JUMP_V = -720;

  // ---- state -------------------------------------------------------------
  var state = 'title';             // title | playing | paused | caught | escaped
  var distance = 0, score = 0, cornCount = 0, goldenCount = 0;
  var lives = 3, best = 0, speed = 320, elapsed = 0;
  var farmerGap = 240;             // px between turkey and farmer; 0 = caught
  var shield = false, invincible = 0, shake = 0, flashDanger = 0;
  var obstacles = [], corns = [], leaves = [], pickups = [], feathers = [];
  var spawnGap = 560, nextLeafIn = 18, muted = false;
  var runCycle = 0, leafTimer = 0;

  var player = {
    x: 140, y: GROUND, vy: 0, w: 46, h: 76,
    jumping: false, jumps: 0, ducking: false
  };

  try { best = parseInt(localStorage.getItem('turkey-run-best') || '0', 10) || 0; }
  catch (e) { best = 0; }

  function saveBest() {
    if (score > best) {
      best = score;
      try { localStorage.setItem('turkey-run-best', String(best)); } catch (e) {}
    }
  }

  // ---- tiny synth (WebAudio, no files) -----------------------------------
  var audioCtx = null;
  function ac() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function beep(f0, f1, dur, type, vol) {
    if (muted) return;
    var c = ac(); if (!c) return;
    try {
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, c.currentTime);
      if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), c.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.12, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      o.connect(g); g.connect(c.destination);
      o.start(); o.stop(c.currentTime + dur);
    } catch (e) {}
  }
  function sfx(name) {
    if (name === 'jump') beep(280, 540, 0.16, 'square', 0.07);
    else if (name === 'double') beep(380, 720, 0.14, 'square', 0.07);
    else if (name === 'corn') beep(880, 1180, 0.09, 'sine', 0.10);
    else if (name === 'golden') { beep(990, 990, 0.08, 'sine', 0.10); setTimeout(function () { beep(1320, 1320, 0.12, 'sine', 0.10); }, 70); }
    else if (name === 'hit') beep(180, 60, 0.28, 'sawtooth', 0.14);
    else if (name === 'shield') beep(520, 780, 0.18, 'triangle', 0.10);
    else if (name === 'win') [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { beep(f, f, 0.22, 'triangle', 0.12); }, i * 130); });
    else if (name === 'caught') beep(420, 90, 0.6, 'sawtooth', 0.14);
  }

  // ---- helpers -----------------------------------------------------------
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function playerBox() {
    if (player.ducking && !player.jumping) return { x: player.x - 28, y: GROUND - 36, w: 56, h: 36 };
    return { x: player.x - 23, y: player.y - 76, w: 46, h: 76 };
  }
  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  // ---- spawning ----------------------------------------------------------
  var OBSTACLES = [
    { type: 'fence',   w: 46, h: 64,  weight: 0.22 },
    { type: 'hay',     w: 64, h: 58,  weight: 0.18 },
    { type: 'pumpkin', w: 44, h: 36,  weight: 0.16 },
    { type: 'oven',    w: 92, h: 100, weight: 0.14 },
    { type: 'knife',   w: 26, h: 118, weight: 0.12 },
    { type: 'branch',  w: 72, h: 70,  weight: 0.18 }   // duck under this one
  ];
  function pickObstacle() {
    var r = Math.random(), acc = 0;
    for (var i = 0; i < OBSTACLES.length; i++) {
      acc += OBSTACLES[i].weight;
      if (r <= acc) return OBSTACLES[i];
    }
    return OBSTACLES[0];
  }
  function spawnObstacle(x) {
    var o = pickObstacle();
    var box = { type: o.type, x: x, w: o.w, h: o.h, hit: false, passed: false };
    if (o.type === 'branch') { box.y = GROUND - 140; }       // hangs at head height
    else { box.y = GROUND - o.h; }
    obstacles.push(box);
  }
  function spawnCornRow(x) {
    var style = pick(['ground', 'ground', 'arc', 'high']);
    var n = 3 + Math.floor(Math.random() * 3);
    for (var i = 0; i < n; i++) {
      var cx = x + i * 44, cy = GROUND - 30;
      if (style === 'arc') cy = GROUND - 30 - Math.sin((i / (n - 1)) * Math.PI) * 110;
      if (style === 'high') cy = GROUND - 150;
      corns.push({ x: cx, y: cy, r: 12, golden: Math.random() < 0.14, taken: false, bob: Math.random() * 6.28 });
    }
  }
  function spawnLeaf(x) {
    pickups.push({ kind: 'leaf', x: x, y: GROUND - 150, r: 14, taken: false, bob: 0 });
  }

  // ---- flow --------------------------------------------------------------
  function reset() {
    distance = 0; score = 0; cornCount = 0; goldenCount = 0;
    lives = 3; speed = 320; elapsed = 0; farmerGap = 240;
    shield = false; invincible = 0; shake = 0; flashDanger = 0;
    obstacles = []; corns = []; leaves = []; pickups = []; feathers = [];
    spawnGap = 560; nextLeafIn = 18;
    player.y = GROUND; player.vy = 0; player.jumping = false; player.jumps = 0; player.ducking = false;
  }
  function startGame() {
    reset();
    state = 'playing';
    ac();
  }
  function endGame(kind) {
    state = kind; // 'caught' | 'escaped'
    if (kind === 'escaped') { score += 500; sfx('win'); }
    else { sfx('caught'); }
    saveBest();
  }
  function togglePause() {
    if (state === 'playing') state = 'paused';
    else if (state === 'paused') state = 'playing';
  }

  function doJump() {
    if (state !== 'playing') return;
    if (!player.jumping) {
      player.vy = JUMP_V; player.jumping = true; player.jumps = 1; sfx('jump');
    } else if (player.jumps < 2) {
      player.vy = DOUBLE_JUMP_V; player.jumps = 2; sfx('double');
    }
  }
  function setDuck(on) {
    if (state === 'playing') player.ducking = on;
  }

  function hitObstacle(o) {
    if (invincible > 0) return;
    o.hit = true;
    if (shield) {
      shield = false; invincible = 1.2; sfx('shield');
      burstFeathers(player.x, player.y - 40, 10, '#7ec850');
      return;
    }
    lives -= 1; invincible = 1.5; shake = 0.35; farmerGap -= 70; sfx('hit');
    burstFeathers(player.x, player.y - 40, 14, '#c96a2b');
    if (lives <= 0 || farmerGap <= 0) endGame('caught');
  }

  function burstFeathers(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      feathers.push({ x: x, y: y, vx: rand(-160, 60), vy: rand(-260, -40), life: rand(0.4, 0.9), t: 0, color: color, r: rand(3, 6) });
    }
  }

  // ---- update ------------------------------------------------------------
  function update(dt) {
    elapsed += dt;
    speed = Math.min(720, 320 + distance * 0.28);
    var dx = speed * dt;
    distance += dx / PX_PER_M;
    score = Math.floor(distance) + cornCount * 10 + goldenCount * 25;
    runCycle += dt * (6 + speed / 90);

    // farmer: creeps back when you run clean, lunges on every stumble
    farmerGap = Math.min(240, farmerGap + 9 * dt);
    if (farmerGap < 110) flashDanger += dt;

    // gravity + landing
    if (player.jumping) {
      player.vy += GRAVITY * dt;
      player.y += player.vy * dt;
      if (player.y >= GROUND) {
        player.y = GROUND; player.vy = 0; player.jumping = false; player.jumps = 0;
      }
    }
    if (invincible > 0) invincible -= dt;
    if (shake > 0) shake -= dt;

    // spawn obstacles ahead
    var lastX = obstacles.length ? obstacles[obstacles.length - 1].x : W;
    if (lastX < W - spawnGap) {
      spawnGap = rand(430, 720) - Math.min(120, speed * 0.12);
      spawnObstacle(W + 60);
      if (Math.random() < 0.55) spawnCornRow(W + 200 + Math.random() * 120);
    }
    nextLeafIn -= dt;
    if (nextLeafIn <= 0) { spawnLeaf(W + 80); nextLeafIn = rand(20, 30); }

    // move + collide obstacles
    var pb = playerBox();
    for (var i = obstacles.length - 1; i >= 0; i--) {
      var o = obstacles[i];
      o.x -= dx;
      if (o.x + o.w < -40) { obstacles.splice(i, 1); continue; }
      if (!o.hit && !o.passed && o.x + o.w < player.x - 30) o.passed = true;
      if (!o.hit && overlaps(pb, o)) hitObstacle(o);
      if (state !== 'playing') return;
    }

    // corn
    for (var j = corns.length - 1; j >= 0; j--) {
      var c = corns[j];
      c.x -= dx; c.bob += dt * 5;
      if (c.x < -30) { corns.splice(j, 1); continue; }
      if (!c.taken) {
        var cy = c.y + Math.sin(c.bob) * 3;
        var ddx = (player.x - c.x), ddy = ((player.y - 44) - cy);
        if (ddx * ddx + ddy * ddy < (c.r + 26) * (c.r + 26)) {
          c.taken = true;
          if (c.golden) { goldenCount++; sfx('golden'); }
          else { cornCount++; sfx('corn'); }
          burstFeathers(c.x, cy, 5, '#ffd94d');
        }
      }
      if (c.taken) corns.splice(j, 1);
    }

    // shield leaves
    for (var k = pickups.length - 1; k >= 0; k--) {
      var p = pickups[k];
      p.x -= dx; p.bob += dt * 4;
      if (p.x < -30) { pickups.splice(k, 1); continue; }
      var pdy = (player.y - 44) - (p.y + Math.sin(p.bob) * 4);
      var pdx = player.x - p.x;
      if (pdx * pdx + pdy * pdy < 34 * 34) {
        shield = true; sfx('shield');
        burstFeathers(p.x, p.y, 8, '#7ec850');
        pickups.splice(k, 1);
      }
    }

    // ambient falling leaves
    leafTimer -= dt;
    if (leafTimer <= 0) {
      leafTimer = 0.28;
      leaves.push({ x: rand(0, W), y: -12, vy: rand(26, 60), vx: rand(-24, 24), rot: rand(0, 6.28), vr: rand(-1.5, 1.5), color: pick(['#e07840', '#d9a441', '#b8542f', '#c96a2b']), size: rand(5, 9) });
    }
    for (var m = leaves.length - 1; m >= 0; m--) {
      var L = leaves[m];
      L.y += L.vy * dt; L.x += (L.vx + Math.sin(elapsed * 2 + L.rot) * 18) * dt; L.rot += L.vr * dt;
      if (L.y > H + 12) leaves.splice(m, 1);
    }
    for (var f = feathers.length - 1; f >= 0; f--) {
      var F = feathers[f];
      F.t += dt; F.x += F.vx * dt; F.y += F.vy * dt; F.vy += 500 * dt;
      if (F.t >= F.life) feathers.splice(f, 1);
    }

    // escape!
    if (distance >= ESCAPE_DISTANCE) endGame('escaped');
  }

  // ---- drawing -----------------------------------------------------------
  var scrollPx = 0;
  function drawBackground() {
    scrollPx = distance * PX_PER_M;
    // sunset sky
    var sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, '#f7b267'); sky.addColorStop(0.55, '#f4845f'); sky.addColorStop(1, '#e76f51');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, GROUND + 2);
    // sun
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath(); ctx.arc(800, 96, 44, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255, 217, 122, 0.35)';
    ctx.beginPath(); ctx.arc(800, 96, 62, 0, 6.29); ctx.fill();
    // clouds (slow parallax)
    ctx.fillStyle = 'rgba(255, 240, 214, 0.85)';
    for (var i = 0; i < 3; i++) {
      var cx = ((i * 360 + 120 - scrollPx * 0.08) % (W + 260) + W + 260) % (W + 260) - 130;
      var cy = 56 + i * 34;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 52, 15, 0, 0, 6.29); ctx.ellipse(cx + 34, cy + 5, 36, 12, 0, 0, 6.29);
      ctx.fill();
    }
    // distant hills
    ctx.fillStyle = '#c96a4a';
    ctx.beginPath(); ctx.moveTo(0, GROUND);
    for (var hx = 0; hx <= W; hx += 20) ctx.lineTo(hx, GROUND - 46 - Math.sin((hx + scrollPx * 0.25) * 0.006) * 26);
    ctx.lineTo(W, GROUND); ctx.closePath(); ctx.fill();
    // barn (mid parallax)
    var bx = ((520 - scrollPx * 0.5) % (W + 500) + W + 500) % (W + 500) - 250;
    ctx.fillStyle = '#8e3b2f'; ctx.fillRect(bx, GROUND - 128, 150, 128);
    ctx.fillStyle = '#6e2b22';
    ctx.beginPath(); ctx.moveTo(bx - 12, GROUND - 128); ctx.lineTo(bx + 75, GROUND - 178); ctx.lineTo(bx + 162, GROUND - 128); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f5e6c8'; ctx.fillRect(bx + 58, GROUND - 78, 34, 78);
    ctx.strokeStyle = '#5a1f18'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(bx + 58, GROUND - 44); ctx.lineTo(bx + 92, GROUND - 44); ctx.moveTo(bx + 75, GROUND - 78); ctx.lineTo(bx + 75, GROUND); ctx.stroke();
    // trees (near parallax)
    for (var t = 0; t < 4; t++) {
      var tx = ((t * 300 + 60 - scrollPx * 0.6) % (W + 200) + W + 200) % (W + 200) - 100;
      ctx.fillStyle = '#6b4423'; ctx.fillRect(tx - 6, GROUND - 92, 12, 92);
      ctx.fillStyle = ['#d95f2b', '#e07840', '#c74e24'][t % 3];
      ctx.beginPath(); ctx.arc(tx, GROUND - 108, 42, 0, 6.29); ctx.arc(tx - 28, GROUND - 84, 28, 0, 6.29); ctx.arc(tx + 28, GROUND - 84, 28, 0, 6.29); ctx.fill();
    }
    // ground
    var gnd = ctx.createLinearGradient(0, GROUND, 0, H);
    gnd.addColorStop(0, '#9c7a3c'); gnd.addColorStop(0.12, '#7a5c2e'); gnd.addColorStop(1, '#5d4522');
    ctx.fillStyle = gnd; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#8a6d2f'; ctx.fillRect(0, GROUND, W, 5);
    // fence posts + pumpkins scrolling on the ground
    ctx.fillStyle = '#6b4423';
    for (var fx = 0; fx < W + 80; fx += 80) {
      var px = ((fx - scrollPx) % (W + 80) + W + 80) % (W + 80) - 40;
      ctx.fillRect(px, GROUND + 26, 10, 26);
    }
    ctx.fillStyle = '#8a6d2f'; ctx.fillRect(0, GROUND + 34, W, 4);
    for (var pk = 0; pk < 3; pk++) {
      var kx = ((pk * 380 + 200 - scrollPx) % (W + 160) + W + 160) % (W + 160) - 80;
      drawPumpkinShape(kx, GROUND + 62, 15);
    }
    // falling leaves
    for (var li = 0; li < leaves.length; li++) {
      var L = leaves[li];
      ctx.save(); ctx.translate(L.x, L.y); ctx.rotate(L.rot);
      ctx.fillStyle = L.color; ctx.fillRect(-L.size / 2, -L.size / 4, L.size, L.size / 2);
      ctx.restore();
    }
  }

  function drawPumpkinShape(x, y, r) {
    ctx.fillStyle = '#e07840';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.82, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#b8542f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - r * 0.4, y - r * 0.7); ctx.quadraticCurveTo(x - r * 0.5, y, x - r * 0.4, y + r * 0.7); ctx.moveTo(x + r * 0.4, y - r * 0.7); ctx.quadraticCurveTo(x + r * 0.5, y, x + r * 0.4, y + r * 0.7); ctx.stroke();
    ctx.fillStyle = '#4e7a2e'; ctx.fillRect(x - 2, y - r - 4, 4, 7);
  }

  function drawTurkey(x, feetY, opts) {
    opts = opts || {};
    var bob = opts.bob || 0;
    var duck = !!opts.duck;
    var legSwing = Math.sin(runCycle) * (opts.running ? 10 : 0);
    ctx.save();
    ctx.translate(x, feetY + bob);
    if (duck) ctx.scale(1.15, 0.62);
    // tail feathers (fan)
    var tailCols = ['#d95f2b', '#e07840', '#d9a441', '#b8542f', '#c96a2b'];
    for (var i = -2; i <= 2; i++) {
      ctx.save();
      ctx.translate(-26, -46); ctx.rotate(i * 0.42 - 0.5);
      ctx.fillStyle = tailCols[i + 2];
      ctx.beginPath(); ctx.ellipse(0, -20, 9, 24, 0, 0, 6.29); ctx.fill();
      ctx.restore();
    }
    // legs
    ctx.strokeStyle = '#e8912d'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    if (opts.running) {
      ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(-6 + legSwing, 0); ctx.moveTo(6, -12); ctx.lineTo(6 - legSwing, 0); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(-8, 0); ctx.moveTo(6, -12); ctx.lineTo(8, 0); ctx.stroke();
    }
    // body
    ctx.fillStyle = '#8b5a2b';
    ctx.beginPath(); ctx.ellipse(0, -38, 30, 26, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#a9743f';
    ctx.beginPath(); ctx.ellipse(4, -30, 20, 16, 0, 0, 6.29); ctx.fill();
    // wing (flaps while running)
    var flap = opts.running ? Math.sin(runCycle * 1.6) * 5 : 0;
    ctx.fillStyle = '#6e4520';
    ctx.beginPath(); ctx.ellipse(-4, -40 + flap, 16, 10, -0.3, 0, 6.29); ctx.fill();
    // neck + head
    ctx.fillStyle = '#8b5a2b';
    ctx.beginPath(); ctx.ellipse(24, -56, 9, 16, 0.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#a9743f';
    ctx.beginPath(); ctx.arc(28, -70, 13, 0, 6.29); ctx.fill();
    // beak + wattle + eye
    ctx.fillStyle = '#f2a541';
    ctx.beginPath(); ctx.moveTo(38, -72); ctx.lineTo(50, -68); ctx.lineTo(38, -64); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d23b2e';
    ctx.beginPath(); ctx.ellipse(34, -58, 4, 7, 0.3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#1d1d1d';
    ctx.beginPath(); ctx.arc(31, -73, 2.6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(32, -74, 1, 0, 6.29); ctx.fill();
    ctx.restore();
  }

  function drawFarmer() {
    var fx = player.x - farmerGap - 70;
    if (fx < -110) return;
    var fy = GROUND;
    var swing = Math.sin(runCycle * 1.2) * 12;
    ctx.save();
    ctx.translate(fx, fy);
    // legs (overalls)
    ctx.strokeStyle = '#2e4a7a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-8, -34); ctx.lineTo(-8 + swing, 0); ctx.moveTo(8, -34); ctx.lineTo(8 - swing, 0); ctx.stroke();
    // body: shirt + overalls
    ctx.fillStyle = '#c0392b'; ctx.fillRect(-18, -72, 36, 42);
    ctx.fillStyle = '#2e4a7a'; ctx.fillRect(-16, -56, 32, 28);
    // head + straw hat
    ctx.fillStyle = '#e8b98a';
    ctx.beginPath(); ctx.arc(2, -84, 13, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#d9a441';
    ctx.beginPath(); ctx.ellipse(2, -92, 22, 6, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(2, -96, 12, 7, 0, 0, 6.29); ctx.fill();
    // angry eyes + moustache
    ctx.strokeStyle = '#1d1d1d'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-6, -88); ctx.lineTo(0, -86); ctx.moveTo(10, -88); ctx.lineTo(4, -86); ctx.stroke();
    ctx.fillStyle = '#5a3a1a'; ctx.fillRect(-4, -78, 14, 3);
    // pitchfork
    ctx.strokeStyle = '#8a6d2f'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(20, -70); ctx.lineTo(30, -116); ctx.stroke();
    ctx.strokeStyle = '#cfd6dd'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(26, -116); ctx.lineTo(24, -128); ctx.moveTo(30, -116); ctx.lineTo(30, -130); ctx.moveTo(34, -116); ctx.lineTo(36, -128);
    ctx.stroke();
    ctx.restore();
  }

  function drawObstacle(o) {
    ctx.save();
    if (o.type === 'fence') {
      ctx.fillStyle = '#7a5230';
      ctx.fillRect(o.x, o.y + 8, o.w, 7); ctx.fillRect(o.x, o.y + 34, o.w, 7);
      ctx.fillStyle = '#8a6d2f';
      for (var i = 0; i < 3; i++) ctx.fillRect(o.x + 4 + i * 16, o.y, 9, o.h);
    } else if (o.type === 'hay') {
      ctx.fillStyle = '#d9a441';
      ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2, 0, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#b5852f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2 - 8, o.h / 2 - 8, 0, 0, 6.29); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(o.x + 8, o.y + 14); ctx.lineTo(o.x + o.w - 8, o.y + 14); ctx.moveTo(o.x + 8, o.y + o.h - 14); ctx.lineTo(o.x + o.w - 8, o.y + o.h - 14); ctx.stroke();
    } else if (o.type === 'pumpkin') {
      drawPumpkinShape(o.x + o.w / 2, o.y + o.h / 2 + 4, 21);
    } else if (o.type === 'oven') {
      // the dreaded Thanksgiving oven
      ctx.fillStyle = '#3a3a3f'; ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = '#232327'; ctx.fillRect(o.x + 10, o.y + 30, o.w - 20, 52);
      ctx.fillStyle = '#ff7a2d';
      ctx.beginPath(); ctx.moveTo(o.x + 18, o.y + 74); ctx.quadraticCurveTo(o.x + 30, o.y + 40, o.x + 46, o.y + 74); ctx.quadraticCurveTo(o.x + 62, o.y + 44, o.x + 74, o.y + 74); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#55555c'; ctx.fillRect(o.x + o.w - 26, o.y - 16, 18, 18);
      ctx.fillStyle = '#cfd6dd';
      for (var k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(o.x + 18 + k * 20, o.y + 14, 5, 0, 6.29); ctx.fill(); }
      ctx.fillStyle = '#ffd94d'; ctx.font = 'bold 13px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('HOT!', o.x + o.w / 2, o.y + 96);
    } else if (o.type === 'knife') {
      // carving knife stuck in a stump
      ctx.fillStyle = '#6b4423'; ctx.fillRect(o.x - 6, GROUND - 26, o.w + 12, 26);
      ctx.fillStyle = '#cfd6dd';
      ctx.beginPath(); ctx.moveTo(o.x + 3, o.y + 26); ctx.lineTo(o.x + o.w / 2, o.y); ctx.lineTo(o.x + o.w - 3, o.y + 26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#4a2400'; ctx.fillRect(o.x + 4, o.y + 26, o.w - 8, 16);
    } else if (o.type === 'branch') {
      ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(o.x + o.w / 2, 0); ctx.lineTo(o.x + o.w / 2, o.y + 18); ctx.stroke();
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(o.x - 6, o.y + 26); ctx.lineTo(o.x + o.w + 6, o.y + 18); ctx.stroke();
      ctx.fillStyle = '#c74e24';
      for (var l = 0; l < 5; l++) {
        ctx.beginPath(); ctx.ellipse(o.x + 6 + l * 15, o.y + 34 + (l % 2) * 8, 8, 5, 0.4, 0, 6.29); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawCorn(c) {
    var cy = c.y + Math.sin(c.bob) * 3;
    ctx.save();
    ctx.translate(c.x, cy);
    ctx.fillStyle = c.golden ? '#ffd94d' : '#f2c230';
    ctx.beginPath(); ctx.ellipse(0, 0, 8, 13, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = c.golden ? '#fff3b0' : '#ffe27a';
    for (var i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(i * 4, -4, 2.2, 0, 6.29); ctx.fill(); }
    ctx.fillStyle = '#4e7a2e';
    ctx.beginPath(); ctx.moveTo(-8, 8); ctx.lineTo(-13, 16); ctx.lineTo(-4, 12); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(13, 16); ctx.lineTo(4, 12); ctx.closePath(); ctx.fill();
    if (c.golden) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath(); ctx.arc(-10, -12, 2, 0, 6.29); ctx.arc(10, -14, 1.6, 0, 6.29); ctx.fill();
    }
    ctx.restore();
  }

  function drawLeafPickup(p) {
    var y = p.y + Math.sin(p.bob) * 4;
    ctx.save();
    ctx.translate(p.x, y);
    ctx.fillStyle = '#7ec850';
    ctx.beginPath();
    for (var i = 0; i < 5; i++) {
      var a = -Math.PI / 2 + i * (Math.PI * 2 / 5);
      var a2 = a + Math.PI / 5;
      ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a2) * 6, Math.sin(a2) * 6);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function heart(x, y, filled) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(1, 1);
    ctx.fillStyle = filled ? '#e63946' : 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.bezierCurveTo(-11, -2, -7, -11, 0, -5);
    ctx.bezierCurveTo(7, -11, 11, -2, 0, 7);
    ctx.fill();
    ctx.restore();
  }

  function drawHUD() {
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(43, 26, 14, 0.55)';
    ctx.fillRect(0, 0, W, 46);
    ctx.fillStyle = '#ffe9b8'; ctx.font = 'bold 20px Trebuchet MS, sans-serif';
    ctx.fillText('SCORE ' + score, 14, 12);
    ctx.fillText(Math.floor(distance) + ' m', 210, 12);
    ctx.fillStyle = '#ffd94d';
    ctx.fillText('\u{1F33D} ' + cornCount, 350, 12);
    if (shield) { ctx.fillStyle = '#7ec850'; ctx.fillText('SHIELD', 470, 12); }
    ctx.fillStyle = '#ffe9b8';
    ctx.fillText('BEST ' + best, 620, 12);
    for (var i = 0; i < 3; i++) heart(790 + i * 30, 22, i < lives);
    // farmer danger bar
    var bw = 200, frac = clamp(farmerGap / 240, 0, 1);
    ctx.fillStyle = 'rgba(43, 26, 14, 0.55)'; ctx.fillRect(14, H - 34, bw + 86, 24);
    ctx.fillStyle = '#ffe9b8'; ctx.font = 'bold 13px Trebuchet MS, sans-serif';
    ctx.fillText('FARMER', 20, H - 28);
    ctx.fillStyle = '#4a2400'; ctx.fillRect(86, H - 29, bw, 12);
    ctx.fillStyle = frac > 0.45 ? '#7ec850' : (frac > 0.2 ? '#f2a541' : '#e63946');
    ctx.fillRect(86, H - 29, bw * frac, 12);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.strokeRect(86, H - 29, bw, 12);
    if (farmerGap < 110 && state === 'playing') {
      ctx.fillStyle = (Math.floor(flashDanger * 6) % 2 === 0) ? '#ff5a3c' : '#ffd94d';
      ctx.font = 'bold 22px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText("HE'S RIGHT BEHIND YOU!", W / 2, 62);
    }
    ctx.restore();
  }

  function panelBox(y, h) {
    ctx.fillStyle = 'rgba(43, 26, 14, 0.82)';
    ctx.beginPath(); ctx.roundRect(150, y, W - 300, h, 18); ctx.fill();
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(150, y, W - 300, h, 18); ctx.stroke();
  }

  function drawTitle() {
    ctx.fillStyle = 'rgba(43, 26, 14, 0.45)'; ctx.fillRect(0, 0, W, H);
    panelBox(66, 352);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347'; ctx.font = 'bold 52px Trebuchet MS, sans-serif';
    ctx.fillText('TURKEY RUN', W / 2, 118);
    ctx.fillStyle = '#ffd94d'; ctx.font = 'bold 24px Trebuchet MS, sans-serif';
    ctx.fillText('Escape Thanksgiving!', W / 2, 178);
    ctx.fillStyle = '#f5e6c8'; ctx.font = '17px Trebuchet MS, sans-serif';
    ctx.fillText('The farmer wants you for dinner. Run for the forest, 2000 m away.', W / 2, 222);
    ctx.fillText('Jump the oven and the carving knife. Duck the low branches.', W / 2, 248);
    ctx.fillText('Grab corn for points — golden corn is worth 25.', W / 2, 274);
    ctx.fillStyle = '#ffe9b8'; ctx.font = 'bold 17px Trebuchet MS, sans-serif';
    ctx.fillText('SPACE / tap to jump (x2 = double jump)  •  DOWN to duck  •  P to pause', W / 2, 312);
    ctx.fillStyle = (Math.floor(elapsed * 2) % 2 === 0) ? '#ffd94d' : '#f5e6c8';
    ctx.font = 'bold 22px Trebuchet MS, sans-serif';
    ctx.fillText('Press SPACE or click to start', W / 2, 352);
    if (best > 0) {
      ctx.fillStyle = '#e8c98f'; ctx.font = '16px Trebuchet MS, sans-serif';
      ctx.fillText('Best score: ' + best, W / 2, 388);
    }
    ctx.restore();
  }

  function drawEnd(escaped) {
    ctx.fillStyle = escaped ? 'rgba(30, 60, 20, 0.55)' : 'rgba(43, 10, 10, 0.6)';
    ctx.fillRect(0, 0, W, H);
    panelBox(70, 346);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = escaped ? '#7ec850' : '#ff6b57';
    ctx.font = 'bold 52px Trebuchet MS, sans-serif';
    ctx.fillText(escaped ? 'ESCAPED!' : 'CAUGHT!', W / 2, 126);
    ctx.fillStyle = '#f5e6c8'; ctx.font = '18px Trebuchet MS, sans-serif';
    ctx.fillText(escaped
      ? 'You made it to the forest. This Thanksgiving you are the guest, not the dinner!'
      : 'The farmer got you... Thanksgiving dinner it is. The flock will remember you.', W / 2, 190);
    ctx.fillStyle = '#ffe9b8'; ctx.font = 'bold 22px Trebuchet MS, sans-serif';
    ctx.fillText('Score: ' + score + '    Distance: ' + Math.floor(distance) + ' m    Corn: ' + cornCount, W / 2, 240);
    ctx.fillStyle = '#e8c98f'; ctx.font = '17px Trebuchet MS, sans-serif';
    ctx.fillText('Best score: ' + best + (escaped ? '   (+500 escape bonus included)' : ''), W / 2, 276);
    ctx.fillStyle = '#ffd94d'; ctx.font = 'bold 20px Trebuchet MS, sans-serif';
    ctx.fillText('Press R or click to run again', W / 2, 330);
    ctx.fillStyle = '#e8c98f'; ctx.font = '15px Trebuchet MS, sans-serif';
    ctx.fillText('Tip: time your jumps late for the oven — and duck the branches, never jump them.', W / 2, 366);
    ctx.restore();
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(43, 26, 14, 0.6)'; ctx.fillRect(0, 0, W, H);
    panelBox(180, 140);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347'; ctx.font = 'bold 40px Trebuchet MS, sans-serif';
    ctx.fillText('PAUSED', W / 2, 222);
    ctx.fillStyle = '#f5e6c8'; ctx.font = '17px Trebuchet MS, sans-serif';
    ctx.fillText('Press P or click to keep running.', W / 2, 276);
    ctx.restore();
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate(rand(-4, 4) * shake * 10, rand(-3, 3) * shake * 10);
    drawBackground();
    for (var i = 0; i < obstacles.length; i++) drawObstacle(obstacles[i]);
    for (var j = 0; j < corns.length; j++) if (!corns[j].taken) drawCorn(corns[j]);
    for (var k = 0; k < pickups.length; k++) drawLeafPickup(pickups[k]);
    drawFarmer();
    // turkey (blink while invincible)
    var blink = invincible > 0 && Math.floor(elapsed * 14) % 2 === 0;
    if (!blink) {
      drawTurkey(player.x, player.y, {
        duck: player.ducking && !player.jumping,
        running: state === 'playing',
        bob: player.jumping ? 0 : Math.abs(Math.sin(runCycle)) * -3
      });
    }
    if (shield) {
      ctx.strokeStyle = 'rgba(126, 200, 80, 0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(player.x, player.y - 40, 48, 0, 6.29); ctx.stroke();
    }
    for (var f = 0; f < feathers.length; f++) {
      var F = feathers[f];
      ctx.globalAlpha = 1 - F.t / F.life;
      ctx.fillStyle = F.color;
      ctx.beginPath(); ctx.arc(F.x, F.y, F.r, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (state !== 'title') drawHUD();
    if (state === 'title') drawTitle();
    else if (state === 'paused') drawPaused();
    else if (state === 'caught') drawEnd(false);
    else if (state === 'escaped') drawEnd(true);
  }

  // ---- main loop ---------------------------------------------------------
  var last = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    // elapsed is the wall clock for UI blink + leaf sway, so it runs in every state;
    // gameplay timers live inside update(), which only runs while playing.
    elapsed += dt;
    if (state === 'playing') update(dt);
    draw();
  }

  // ---- screenshot presets (real renders of this code, via ?shot=) --------
  function applyShot() {
    var shot = null;
    try { shot = new URLSearchParams(location.search).get('shot'); } catch (e) {}
    if (!shot) return;
    if (shot === 'play') {
      startGame();
      distance = 412; cornCount = 12; goldenCount = 1; lives = 3; speed = 460;
      obstacles = [
        { type: 'fence', x: 640, y: GROUND - 64, w: 46, h: 64, hit: false, passed: false },
        { type: 'knife', x: 860, y: GROUND - 118, w: 26, h: 118, hit: false, passed: false }
      ];
      corns = [
        { x: 480, y: GROUND - 30, r: 12, golden: false, taken: false, bob: 0 },
        { x: 524, y: GROUND - 30, r: 12, golden: false, taken: false, bob: 1 },
        { x: 568, y: GROUND - 30, r: 12, golden: true, taken: false, bob: 2 }
      ];
    } else if (shot === 'caught') {
      reset();
      distance = 812; cornCount = 9; goldenCount = 0; lives = 0; farmerGap = 0;
      score = Math.floor(distance) + cornCount * 10;
      state = 'caught';
    } else if (shot === 'escaped') {
      reset();
      distance = 2000; cornCount = 31; goldenCount = 3; lives = 2;
      score = Math.floor(distance) + cornCount * 10 + goldenCount * 25 + 500;
      state = 'escaped';
    }
  }

  // ---- input -------------------------------------------------------------
  document.addEventListener('keydown', function (e) {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown') e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (state === 'title' || state === 'caught' || state === 'escaped') startGame();
      else doJump();
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') setDuck(true);
    else if (e.code === 'KeyP') togglePause();
    else if (e.code === 'KeyR') { if (state !== 'title') startGame(); }
    else if (e.code === 'KeyM') toggleMute();
    else if (e.code === 'Enter') { if (state !== 'playing') startGame(); }
  });
  document.addEventListener('keyup', function (e) {
    if (e.code === 'ArrowDown' || e.code === 'KeyS') setDuck(false);
  });
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    if (state === 'title' || state === 'caught' || state === 'escaped') startGame();
    else if (state === 'paused') togglePause();
    else doJump();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') togglePause();
  });

  // touch: swipe down = duck
  var touchY = null;
  canvas.addEventListener('touchstart', function (e) { touchY = e.touches[0].clientY; }, { passive: true });
  canvas.addEventListener('touchend', function (e) {
    if (touchY === null) return;
    var dy = e.changedTouches[0].clientY - touchY;
    if (dy > 40) { setDuck(true); setTimeout(function () { setDuck(false); }, 450); }
    touchY = null;
  }, { passive: true });

  function toggleMute() {
    muted = !muted;
    var b = document.getElementById('btn-mute');
    if (b) b.textContent = muted ? 'Sound: Off (M)' : 'Sound: On (M)';
  }

  function wireButton(id, fn) {
    var b = document.getElementById(id);
    if (b) b.addEventListener('click', fn);
  }
  wireButton('btn-start', function () { if (state === 'playing') startGame(); else if (state !== 'paused') startGame(); else togglePause(); });
  wireButton('btn-jump', function () { if (state === 'title' || state === 'caught' || state === 'escaped') startGame(); else doJump(); });
  wireButton('btn-duck', function () { setDuck(true); setTimeout(function () { setDuck(false); }, 450); });
  wireButton('btn-pause', togglePause);
  wireButton('btn-mute', toggleMute);

  applyShot();
  requestAnimationFrame(frame);
})();
