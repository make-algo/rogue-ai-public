// La sala de la portada: los sprites son los del juego. Tú eres la señal; tocar un robot es quedarte con su cuerpo.
(() => {
const room = document.getElementById('room'), cv = document.getElementById('stage'), cx = cv.getContext('2d', { alpha: false });
const h1 = room.querySelector('h1'), l1 = h1.querySelector('.l1'), l2 = h1.querySelector('.l2');
const exit = room.querySelector('.exit'), botsEl = document.getElementById('bots'), say = document.getElementById('say');
const calm = matchMedia('(prefers-reduced-motion: reduce)'), touch = matchMedia('(hover: none)');
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const KINDS = {
  perro:         { word: 'dog', trait: 'Tackle breaks shields', speed: 330, stride: 62, idle: 1 },
  humanoide:     { word: 'humanoid', trait: 'Rifle bursts', speed: 230, stride: 66, idle: 1, gun: 1 },
  dron:          { word: 'drone', trait: 'Flies over pits and lasers', speed: 270, stride: 14, spin: 1, gun: 1 },
  torreta:       { word: 'turret', trait: 'Armored cannon, cannot move', speed: 0, stride: 1, gun: 2 },
  mantenimiento: { word: 'cleaning bot', trait: 'Weak. Find a better body', speed: 290, stride: 40, gun: 1 },
  toro:          { word: 'cargo bull', trait: 'Charge breaks shields', speed: 250, stride: 1 },
};
// Sitio de cada uno en el suelo, de 0 a 1: ancho y estrecho
const WIDE = { perro: [.50, .74], humanoide: [.665, .60], dron: [.80, .34], torreta: [.92, .70], mantenimiento: [.33, .88], toro: [.775, .86] };
const TALL = { perro: [.27, .60], humanoide: [.57, .56], dron: [.84, .50], torreta: [.83, .84], mantenimiento: [.20, .88], toro: [.52, .86] };

const NEXT = ['perro', 'torreta', 'humanoide', 'toro', 'dron', 'mantenimiento'];   // orden cuando nadie toca nada

let atlas, img = {}, W = 0, H = 0, D = 1, S = 1, fl = {}, ground, head, light, lx;
let hy = 0, hh = 0, hg;
let bots = [], me = null, sig = { x: 0, y: 0, a: 0 }, aim = null, bolts = [], shots = [], sparks = [], marks = [], rings = [];
let top = 2, slow = 0;   // si el equipo no llega, se baja la resolución
let word = 'AI', shown = 'AI', decode = 0, traitT = 0, last = 0, now = 0, running = false, seen = true, mine = false, nextAuto = 0;

const f = (sheet, k) => atlas[sheet].f[k];
function put(c, sheet, k, x, y, o = {}) {
  const r = f(sheet, k); if (!r || !img[sheet]) return;
  const s = S * (o.s || 1);
  c.save(); c.translate(x, y);
  if (o.r) c.rotate(o.r);
  c.scale(o.fx ? -s : s, o.sy ? s * o.sy : s);
  if (o.a != null) c.globalAlpha = o.a;
  if (o.add) c.globalCompositeOperation = 'lighter';
  c.drawImage(img[sheet], r[0], r[1], r[2], r[3], -r[6], -r[7], r[4], r[5]);
  c.restore();
}
// Los efectos son blancos: se guardan ya teñidos
const dyed = {};
function dye(k, col) {
  const id = k + col; if (dyed[id]) return dyed[id];
  const r = f('fx', k), c = document.createElement('canvas'); c.width = r[2]; c.height = r[3];
  const g = c.getContext('2d'); g.drawImage(img.fx, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, r[2], r[3]);
  return dyed[id] = c;
}
function glow(k, col, x, y, w, h, a, r) {
  if (!img.fx || a <= 0) return;
  cx.save(); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = Math.min(1, a); cx.translate(x, y); if (r) cx.rotate(r);
  cx.drawImage(dye(k, col), -w / 2, -h / 2, w, h); cx.restore();
}

const layer = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * D); c.height = Math.ceil(h * D); const g = c.getContext('2d'); g.scale(D, D); return [c, g]; };

function layout(keep) {
  const b = room.getBoundingClientRect();
  W = b.width; H = b.height; D = Math.min(2, devicePixelRatio || 1, Math.sqrt(6e6 / (W * H)), top);
  S = W < 760 ? .74 : clamp(Math.min(innerWidth / 1280, innerHeight / 800), .8, 1.45);   // el mismo --u de site.css
  cv.width = W * D; cv.height = H * D;
  const wall = W < 760 ? 92 : 132 * S;
  fl = { x: 0, y: wall, w: W, h: exit.offsetTop - wall - 50 * S, f: exit.offsetTop - wall - 70 * S, b: exit.offsetTop };
  const homes = W < 760 ? TALL : WIDE;
  for (const r of bots) {
    const [hx, hy] = homes[r.kind];
    r.hx = fl.x + hx * fl.w; r.hy = fl.y + hy * fl.h;
    if (!keep) { r.x = r.hx; r.y = r.hy; r.tx = r.hx; r.ty = r.hy; }
  }
  sig.x = W * (W < 760 ? .5 : .30); sig.y = fl.y + fl.h * (W < 760 ? .44 : .78);
  const m = l1.getBoundingClientRect(); textR = m.right - b.left;
  paintGround(); paintHead(shown);
  light = document.createElement('canvas'); light.width = Math.ceil(W / 8); light.height = Math.ceil(H / 8); lx = light.getContext('2d');
}

let seed = 7; const sr = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function paintGround() {
  let g; [ground, g] = layer(W, H); seed = 7;
  g.fillStyle = '#04060c'; g.fillRect(0, 0, W, H);
  const T = 240 * S;
  for (let y = fl.y - T * .3; y < fl.b; y += T) for (let x = -T * .2; x < W; x += T) {
    const v = sr(), k = v < .16 && x > 0 ? 'chapa' + (sr() * 4 | 0) : 'losa' + (sr() * 8 | 0);
    put(g, 'floor', k, x, y);
  }
  for (let i = 0; i < W * fl.h / 90000; i++) put(g, 'fx', sr() < .5 ? 'mancha0' : 'mancha1', sr() * W, fl.y + sr() * fl.h, { a: .22, s: .8 + sr(), r: sr() * 6 });
  // sombra que echa el muro de arriba
  const sh = g.createLinearGradient(0, fl.y, 0, fl.y + 90 * S); sh.addColorStop(0, 'rgba(0,2,8,.8)'); sh.addColorStop(1, 'rgba(0,2,8,0)');
  g.fillStyle = sh; g.fillRect(0, fl.y, W, 90 * S);
  let i = 0;
  for (let x = 0; x < W + 240 * S; x += 240 * S) put(g, 'props', 'norte' + [4, 1, 0, 3, 2][i++ % 5], x + 0, fl.y);
  // muro de abajo: cierra la sala contra lo negro
  g.fillStyle = '#04060c'; g.fillRect(0, fl.b - 4, W, H);
  i = 0;
  for (let x = 0; x < W + 120 * S; x += 120 * S) put(g, 'props', 'muro_h' + [2, 0, 1, 3, 2, 1][i++ % 6], x, fl.b);
  for (const o of furniture()) put(g, 'props', o.k, o.x, o.y);
  // los muros no cambian: se quedan ya a media luz y con sus lámparas. El suelo se ilumina en cada fotograma
  g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgb(112,122,164)';
  g.fillRect(0, 0, W, fl.y); g.fillRect(0, fl.y + fl.f, W, H);
  g.globalCompositeOperation = 'source-over'; i = 0;
  g.save(); g.beginPath(); g.rect(0, 0, W, H);   // las lámparas del muro no brillan a través de los muebles
  for (const o of furniture()) { const r = f('props', o.k); g.rect(o.x - r[6] * S, o.y - r[7] * S, r[4] * S, r[5] * S); }
  g.clip('evenodd');
  for (let x = 0; x < W + 240 * S; x += 240 * S) put(g, 'props', `norte${[4, 1, 0, 3, 2][i++ % 5]}_g`, x, fl.y, { add: 1, a: .9 });
  g.restore(); i = 0;
  for (let x = 0; x < W + 120 * S; x += 120 * S) put(g, 'props', `muro_h${[2, 0, 1, 3, 2, 1][i++ % 6]}_g`, x, fl.b, { add: 1, a: .9 });
}

function paintHead(t) {
  const r1 = l1.getBoundingClientRect(), r2 = l2.getBoundingClientRect(), top0 = room.getBoundingClientRect().top;
  hy = Math.floor(r1.top - top0 - 6); hh = Math.ceil(r2.bottom - r1.top + 12);
  let g; if (!head || head.width !== Math.ceil(W * D) || head.height !== Math.ceil(hh * D)) [head, hg] = layer(W, hh); g = hg;
  g.setTransform(D, 0, 0, D, 0, -hy * D); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, hy, W, hh);
  const cs = getComputedStyle(h1), base = room.getBoundingClientRect();
  g.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  if ('letterSpacing' in g) g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
  const line = (el, s, col) => {
    const r = el.getBoundingClientRect(), m = g.measureText(s), a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent;
    g.fillStyle = col; g.fillText(s, r.left - base.left, r.top - base.top + (r.height - a - d) / 2 + a);
  };
  line(l1, 'YOU ARE THE', '#f1f4fa'); line(l2, t.toUpperCase() + '.', '#ff6a1f');
  // pintura gastada: las juntas y la suciedad del suelo se ven a través
  g.globalCompositeOperation = 'source-atop'; g.globalAlpha = .16; g.drawImage(ground, 0, 0, W, H);
  g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1;
  const T = 240 * S; g.fillStyle = 'rgba(0,0,0,.38)';
  for (let x = -T * .2; x < W; x += T / 4) g.fillRect(x - .7, fl.y, 1.4, fl.h);
  for (let y = fl.y - T * .3; y < fl.b; y += T / 4) g.fillRect(0, y - .7, W, 1.4);
}

function boot() {
  for (const kind of Object.keys(KINDS)) {
    const b = document.createElement('button'); b.type = 'button';
    b.setAttribute('aria-label', `Take over the ${KINDS[kind].word}`); b.setAttribute('aria-pressed', 'false');
    botsEl.append(b);
    const r = { kind, el: b, ...KINDS[kind], x: 0, y: 0, a: rnd(0, TAU), cyc: 0, mv: 0, wait: rnd(.5, 3), hit: 0, off: 0 };
    b.addEventListener('click', e => { e.stopPropagation(); mine = true; take(r, true); });
    bots.push(r);
  }
}

function take(r, said) {
  if (r === me) return;
  const from = me || sig; bolts.push({ x0: from.x, y0: from.y - 14 * S, to: r, t: 0 });
  if (me) { me.off = 1.4; me.el.setAttribute('aria-pressed', 'false'); me.tx = me.hx; me.ty = me.hy; me.wait = 1.6; }
  me = r; r.el.setAttribute('aria-pressed', 'true'); aim = null;
  rings.push({ x: r.x, y: r.y, t: 0, r });
  word = r.word; decode = calm.matches ? 0 : .42; traitT = 3.2; nextAuto = now + 4.6;
  if (calm.matches || !running) { shown = word; paintHead(shown); draw(0); }
  if (said) say.textContent = `You are the ${r.word}. ${r.trait}.`;
}

function fire(tx, ty) {
  if (!me || !me.gun) return;
  const y0 = me.y - 16 * S, a = Math.atan2(ty - y0, tx - me.x); me.a = a;
  const n = me.kind === 'torreta' ? 1 : 3;
  for (let i = 0; i < n; i++) shots.push({ x: me.x + Math.cos(a) * 40 * S, y: y0 + Math.sin(a) * 40 * S, a: a + rnd(-.04, .04), d: i * .07, big: me.gun === 2, flash: .08 });
}

function step(dt) {
  if (!mine && now > nextAuto) {
    take(bots.find(b => b.kind === NEXT[me ? (NEXT.indexOf(me.kind) + 1) % NEXT.length : 0]), false);
  }
  sig.a += dt * 5;
  for (const r of bots) {
    r.off = Math.max(0, r.off - dt); r.hit = Math.max(0, r.hit - dt * 4);
    let v = r.speed * S * (r === me ? 1 : .22), want = null;
    if (r === me) {
      if (aim) {
        const dx = aim.x - r.x, dy = aim.y - r.y, d = Math.hypot(dx, dy), stop = aim.walk ? 6 : 86 * S;
        want = Math.atan2(dy, dx);
        if (d < stop || d < 4) v = 0; else v *= clamp((d - stop) / (70 * S), .15, 1);
      } else if (!mine) {
        const t = now * .5; const ax = r.hx + Math.cos(t) * 70 * S, ay = r.hy + Math.sin(t * 2) * 26 * S;
        want = Math.atan2(ay - r.y, ax - r.x); v *= clamp(Math.hypot(ax - r.x, ay - r.y) / (60 * S), 0, .7);
      } else { v = 0; }
    } else if (r.off > 0) v = 0;
    else {
      r.wait -= dt;
      if (r.wait < 0) { r.wait = rnd(2, 5); r.tx = r.hx + rnd(-46, 46) * S; r.ty = r.hy + rnd(-26, 26) * S; }
      const dx = r.tx - r.x, dy = r.ty - r.y, d = Math.hypot(dx, dy);
      if (d < 5) { v = 0; if (me) { const q = Math.hypot(me.x - r.x, me.y - r.y); if (q < 330 * S || r.kind === 'torreta') want = Math.atan2(me.y - r.y, me.x - r.x); } }
      else want = Math.atan2(dy, dx);
    }
    if (want != null) { let q = ((want - r.a + Math.PI * 3) % TAU) - Math.PI; r.a += q * Math.min(1, dt * (r === me ? 12 : 5)); }
    r.mv = v;
    if (v > 0) { r.x += Math.cos(r.a) * v * dt; r.y += Math.sin(r.a) * v * dt; r.cyc += v * dt / (r.stride * S); }
    if (r.spin) r.cyc += dt * 14;
    for (const o of bots) if (o !== r) {
      const dx = r.x - o.x, dy = r.y - o.y, d = Math.hypot(dx, dy) || 1, m = 62 * S;
      if (d < m && r.speed) { r.x += dx / d * (m - d) * .3; r.y += dy / d * (m - d) * .3; }
    }
    r.x = clamp(r.x, 34 * S, W - 34 * S); r.y = clamp(r.y, fl.y + (W < 760 ? 40 : 128) * S, fl.y + fl.h - 6 * S);
    r.el.style.transform = `translate(${r.x}px,${r.y - 12 * S}px)`;
  }
  for (const s of shots) {
    if ((s.d -= dt) > 0) continue; s.flash -= dt;
    s.x += Math.cos(s.a) * 1150 * S * dt; s.y += Math.sin(s.a) * 1150 * S * dt;
    const hit = bots.find(r => r !== me && Math.hypot(r.x - s.x, r.y - 14 * S - s.y) < 28 * S);
    const out = s.x < 0 || s.x > W || s.y < fl.y - 20 * S || s.y > fl.y + fl.h + 16 * S;
    if (hit) { hit.hit = 1; hit.off = Math.max(hit.off, .5); }
    if (hit || out) {
      s.dead = 1;
      for (let i = 0; i < 7; i++) sparks.push({ x: s.x, y: s.y, a: s.a + Math.PI + rnd(-1.1, 1.1), v: rnd(120, 420), t: 0, l: rnd(.12, .32) });
      if (!hit) { marks.push({ x: s.x, y: s.y, r: rnd(0, 6) }); if (marks.length > 14) marks.shift(); }
    }
  }
  shots = shots.filter(s => !s.dead);
  for (const s of sparks) { s.t += dt; s.x += Math.cos(s.a) * s.v * S * dt; s.y += Math.sin(s.a) * s.v * S * dt; } sparks = sparks.filter(s => s.t < s.l);
  for (const b of bolts) b.t += dt; bolts = bolts.filter(b => b.t < .34);
  for (const r of rings) r.t += dt; rings = rings.filter(r => r.t < .6);
  traitT = Math.max(0, traitT - dt);
  if (decode > 0) {
    decode -= dt; const n = word.length, k = Math.floor((1 - Math.max(0, decode) / .42) * n);
    const s = decode <= 0 ? word : word.slice(0, k) + Array.from(word.slice(k), c => c === ' ' ? ' ' : 'ABCDEFHKLNRTX4790'[Math.random() * 17 | 0]).join('');
    if (s !== shown) { shown = s; paintHead(s); }
  }
}

function body(r) {
  const L = r === me ? 'p' : 'e', n = atlas[r.kind].walk, H16 = ((Math.round(r.a / TAU * 16) % 16) + 16) % 16;
  const flip = H16 > 4 && H16 < 12, h = flip ? (8 - H16 + 16) % 16 : H16;
  let j = 0; const c = r.cyc - Math.floor(r.cyc);
  if (r.idle) { if (r.mv > 4) j = 1 + Math.min(n - 2, c * (n - 1) | 0); } else j = Math.min(n - 1, c * n | 0);
  return { p: `${L}${h}_${j}`, g: `g${h}_${j}`, flip };
}

function lamp(x, y, r, col, a) {
  const g = lx.createRadialGradient(x / 8, y / 8, 0, x / 8, y / 8, r / 8); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(.45, `rgba(${col},${a * .42})`); g.addColorStop(1, `rgba(${col},0)`);
  lx.fillStyle = g; lx.fillRect((x - r) / 8, (y - r) / 8, r / 4, r / 4);
}

function draw() {
  cx.setTransform(D, 0, 0, D, 0, 0); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
  cx.drawImage(ground, 0, 0, W, H);
  for (const m of marks) put(cx, 'fx', 'quemado0', m.x, m.y, { a: .7, s: .5, r: m.r });
  cx.drawImage(head, 0, hy, W, hh);
  // luz: se multiplica sobre todo lo pintado
  lx.globalCompositeOperation = 'source-over'; lx.fillStyle = 'rgb(96,104,142)'; lx.fillRect(0, 0, light.width, light.height); lx.globalCompositeOperation = 'lighter';
  const p = me || sig;
  lamp(p.x, p.y - 10 * S, 330 * S, '255,214,170', .95);
  for (const r of bots) if (r !== me) lamp(r.x, r.y - 10 * S, 130 * S, '150,190,255', r.off > 0 ? .1 : .42);
  for (let x = 120 * S, i = 0; x < W; x += 480 * S, i++) lamp(x, fl.y + 10 * S, 250 * S, '120,190,230', .32);
  for (const s of shots) if (s.d <= 0) lamp(s.x, s.y, 130 * S, '255,170,80', .8);
  for (const r of rings) lamp(r.x, r.y, 420 * S, '255,150,70', 1 - r.t / .6);
  cx.save(); cx.beginPath(); cx.rect(0, fl.y, W, fl.f); cx.clip(); cx.globalCompositeOperation = 'multiply'; cx.drawImage(light, 0, 0, light.width, light.height, 0, 0, light.width * 8, light.height * 8); cx.restore();
  cx.globalCompositeOperation = 'source-over';
  cx.globalAlpha = .7; cx.drawImage(head, 0, hy, W, hh); cx.globalAlpha = 1;
  for (const r of [...bots].sort((a, b) => a.y - b.y)) { const b = body(r); put(cx, r.kind, b.p, r.x, r.y, { fx: b.flip }); }
  // lo que brilla
  for (const o of furniture()) put(cx, 'props', o.k + '_g', o.x, o.y, { add: 1 });
  for (const r of bots) { if (r.off > 0 && r !== me) continue; const b = body(r); put(cx, r.kind, b.g, r.x, r.y, { fx: b.flip, add: 1 }); }
  if (!me) spark(sig.x, sig.y, 1);
  for (const r of bots) {
    if (r.hit > 0) glow('halo', '#bfe6ff', r.x, r.y - 12 * S, 150 * S, 150 * S, r.hit * .9);
    if (r !== me && !bolts.length) { const k = .34 + .16 * Math.sin(now * 3 + r.hx); glow('anillo1', '#ffc24d', r.x, r.y - 4 * S, 96 * S, 96 * S, k); }
  }
  for (const s of shots) if (s.d <= 0) { if (s.flash > 0) glow('halo', '#ffb060', s.x, s.y, 120 * S, 120 * S, .9); glow('bala', '#ffc58a', s.x, s.y, (s.big ? 150 : 96) * S, (s.big ? 30 : 17) * S, 1, s.a); }
  for (const s of sparks) glow('chispa', '#ffd9a0', s.x, s.y, 46 * S, 7 * S, 1 - s.t / s.l, s.a);
  for (const r of rings) { const k = r.t / .6; glow('onda', '#ff8a3d', r.r.x, r.r.y - 8 * S, (60 + 330 * k) * S, (60 + 330 * k) * S, 1 - k); }
  for (const b of bolts) bolt(b);
  if (me && traitT > 0) label(me, me.trait, clamp(traitT * 2, 0, 1));
  if (!mine && !bolts.length) { const n = me ? NEXT[(NEXT.indexOf(me.kind) + 1) % NEXT.length] : NEXT[0]; label(bots.find(b => b.kind === n), touch.matches ? 'Tap to steal' : 'Click to steal', 1, 1); }
}

let textR = 0;   // hasta dónde llega el titular
function furniture() {
  const y = fl.y;
  if (W < 760) return [];
  const out = [{ k: 'servidor', x: W - 150 * S, y: y + 84 * S }], free = W - 270 * S - textR;
  if (free > 250 * S) out.push({ k: 'rack1', x: W - 392 * S, y: y + 84 * S });
  if (free > 430 * S) out.push({ k: 'drum2', x: W - 596 * S, y: y + 62 * S });
  return out;
}

function spark(x, y, a) {
  glow('halo', '#ff8a3d', x, y, 190 * S, 190 * S, a); glow('plasma', '#fff1dc', x, y, 46 * S, 46 * S, a);
  cx.save(); cx.globalCompositeOperation = 'lighter'; cx.strokeStyle = '#ffb469'; cx.lineWidth = 2.4 * S; cx.lineCap = 'round'; cx.globalAlpha = a; cx.beginPath();
  for (let i = 0; i < 6; i++) { const q = i / 6 * TAU + Math.sin(sig.a + i * 2) * .35, m = (20 + 9 * Math.sin(sig.a * 1.7 + i * 3)) * S; cx.moveTo(x + Math.cos(q) * 8 * S, y + Math.sin(q) * 8 * S); cx.lineTo(x + Math.cos(q + .25) * m, y + Math.sin(q + .25) * m * .8); cx.lineTo(x + Math.cos(q) * m * 1.7, y + Math.sin(q) * m * 1.35); }
  cx.stroke(); cx.restore();
}

function bolt(b) {
  const k = b.t / .34, x1 = b.to.x, y1 = b.to.y - 14 * S, n = 9, len = Math.hypot(x1 - b.x0, y1 - b.y0);
  cx.save(); cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round'; cx.lineJoin = 'round';
  for (const [w, c] of [[9, 'rgba(255,110,40,.45)'], [3, '#ffd2a0']]) {
    cx.lineWidth = w * S; cx.strokeStyle = c; cx.globalAlpha = 1 - k * k; cx.beginPath(); cx.moveTo(b.x0, b.y0);
    const nx = -(y1 - b.y0) / (len || 1), ny = (x1 - b.x0) / (len || 1);
    for (let i = 1; i < n; i++) { const t = i / n, j = rnd(-1, 1) * Math.min(26 * S, len * .08); cx.lineTo(b.x0 + (x1 - b.x0) * t + nx * j, b.y0 + (y1 - b.y0) * t + ny * j); }
    cx.lineTo(x1, y1); cx.stroke();
  }
  cx.restore();
}

function label(r, s, a, call) {
  const y = Math.max(fl.y + 22, r.y - 78 * S);
  cx.save(); cx.globalAlpha = a; cx.font = `600 ${W < 760 ? 15 : 17}px "Avenir Next","Segoe UI",system-ui,sans-serif`;
  const w = cx.measureText(s).width + 22, x = clamp(r.x - w / 2, 10, W - w - 10);
  cx.fillStyle = call ? '#ffc24d' : 'rgba(6,9,16,.88)'; cx.beginPath(); cx.roundRect(x, y - 20, w, 30, 5); cx.fill();
  cx.fillStyle = call ? '#140d02' : '#eef2f8'; cx.fillText(s, x + 11, y + 1); cx.restore();
}

function loop(t) {
  if (!running) return;
  const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; now += dt;
  step(dt); draw();
  slow = now > 1.5 && dt > .024 ? slow + 1 : Math.max(0, slow - .5);
  if (slow > 45 && top > 1) { top = Math.min(top, D) > 1.4 ? 1.35 : 1; slow = 0; layout(true); }
  requestAnimationFrame(loop);
}
function wake() {
  const go = seen && !document.hidden && !calm.matches && atlas;
  if (go && !running) { running = true; last = performance.now(); requestAnimationFrame(loop); } else if (!go) running = false;
}

const local = e => { const b = room.getBoundingClientRect(); return { x: e.clientX - b.left, y: clamp(e.clientY - b.top, fl.y, fl.y + fl.h) }; };
room.addEventListener('pointermove', e => { if (e.pointerType === 'touch' || !me || !mine) return; aim = local(e); });
room.addEventListener('click', e => {
  if (e.target.closest('a,button') || !atlas || calm.matches) return;
  const p = local(e); if (e.clientY - room.getBoundingClientRect().top > fl.b) return;
  if (touch.matches) { if (me && me.speed) { mine = true; aim = { ...p, walk: 1 }; } else fire(p.x, p.y); } else if (me) { mine = true; aim = p; fire(p.x, p.y); }
});

// Descomprimidas fuera del hilo principal, para que la página no dé un tirón al arrancar
const get = async (u, n = 3) => {
  try { const r = await fetch(u); if (!r.ok) throw r.status; return r; }
  catch (e) { if (n < 2) throw e; await new Promise(r => setTimeout(r, 900)); return get(u, n - 1); }
};
const pic = async n => { img[n] = await createImageBitmap(await (await get(`room/${n}.webp`)).blob()); };
get('room/atlas.json').then(r => r.json()).then(async j => {
  await Promise.all([...Object.keys(KINDS), 'props', 'fx', 'floor'].map(pic));
  atlas = j; boot(); layout(); room.classList.add('live'); nextAuto = 2.6;
  for (const r of bots) r.el.style.transform = `translate(${r.x}px,${r.y - 12 * S}px)`;
  draw(); wake();
  let w = innerWidth, h = innerHeight, q;
  addEventListener('resize', () => { clearTimeout(q); q = setTimeout(() => {
    if (innerWidth === w && touch.matches && Math.abs(innerHeight - h) < 140) return;   // la barra del navegador del móvil
    w = innerWidth; h = innerHeight; layout(); draw(); }, 120); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }).observe(room);
  document.addEventListener('visibilitychange', wake); calm.addEventListener('change', () => { wake(); draw(); });
}).catch(() => {});   // sin la sala queda el titular sobre negro, que también se entiende

// El vídeo arranca al llegar a él, sin sonido; quien quiera oírlo tiene los controles
const film = document.getElementById('film');
if (film && !calm.matches) new IntersectionObserver(([e]) => { if (e.isIntersecting) film.play().catch(() => {}); else film.pause(); }, { threshold: .35 }).observe(film);
})();
