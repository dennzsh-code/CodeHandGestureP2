// Engine efek Canvas 2D: sprite di-render sekali (offscreen), partikel di-pool dengan batas jumlah.
const TAU = Math.PI * 2, R = (a, b) => a + Math.random() * (b - a), P = a => a[Math.random() * a.length | 0];
const mk = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); return c; };

const HEART = ['#ff3b6b', '#ff6fa5', '#ff2d55', '#ff9ec0', '#c86bff'].map(col => mk(96, 96, g => {
  g.translate(48, 40); g.beginPath(); g.moveTo(0, -12);
  g.bezierCurveTo(-8, -30, -38, -22, -38, 2); g.bezierCurveTo(-38, 24, -12, 34, 0, 46);
  g.bezierCurveTo(12, 34, 38, 24, 38, 2); g.bezierCurveTo(38, -22, 8, -30, 0, -12); g.closePath();
  const r = g.createLinearGradient(-30, -25, 30, 40);
  r.addColorStop(0, '#fff'); r.addColorStop(.25, col); r.addColorStop(1, col);
  g.shadowColor = col; g.shadowBlur = 12; g.fillStyle = r; g.fill();
}));
const GLOW = [45, 190, 320].map(h => mk(64, 64, g => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, `hsla(${h},100%,88%,1)`); r.addColorStop(.3, `hsla(${h},100%,60%,.5)`); r.addColorStop(1, `hsla(${h},100%,50%,0)`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
}));
const BAL = ['#ff4d6d', '#ffc93c', '#2ec4b6', '#4cc9f0', '#b388ff', '#ff9f1c'].map(col => mk(80, 100, g => {
  g.fillStyle = col; g.beginPath(); g.ellipse(40, 40, 30, 38, 0, 0, TAU); g.fill();
  const r = g.createRadialGradient(28, 26, 3, 40, 42, 42);
  r.addColorStop(0, 'rgba(255,255,255,.7)'); r.addColorStop(.3, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(0,0,0,.35)');
  g.fillStyle = r; g.fill();
  g.fillStyle = col; g.beginPath(); g.moveTo(40, 78); g.lineTo(33, 88); g.lineTo(47, 88); g.fill();
}));
const CONF = ['#ff4d6d', '#ffd23f', '#3bceac', '#4cc9f0', '#b388ff', '#ff9f1c', '#ffffff'];
const CON = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
// hapus elemen mati dengan swap-remove (tanpa alokasi array baru)
const sweep = (a, f) => { for (let i = a.length - 1; i >= 0; i--) if (f(a[i]) === false) { a[i] = a[a.length - 1]; a.pop(); } };

export class Effects {
  constructor(cv) {
    Object.assign(this, { cv, ctx: cv.getContext('2d'), hearts: [], conf: [], bal: [], sp: [], rk: [], drops: [], pul: [],
      hands: [], act: null, tm: {}, cd: {}, t: 0, la: 0, ra: 0, ga: 0, skel: true, sfx() {} });
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    const dpr = Math.min(devicePixelRatio || 1, innerWidth < 800 ? 1.5 : 2);
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = this.W * dpr; this.cv.height = this.H * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  busy() {
    return !!this.act || this.hands.length > 0 || this.la + this.ra + this.ga > .01 ||
      this.hearts.length + this.conf.length + this.bal.length + this.sp.length + this.rk.length + this.drops.length + this.pul.length > 0;
  }
  clear() { for (const k of ['hearts', 'conf', 'bal', 'sp', 'rk', 'drops', 'pul']) this[k].length = 0; this.tm = {}; }
  // dipanggil tiap frame; trigger awal punya cooldown 1.2 dtk agar tidak spam saat gesture bergetar
  set(hands, act) {
    this.hands = hands;
    if (act !== this.act) {
      this.act = act; this.tm = {};
      if (act && this.t - (this.cd[act] ?? -9) > 1.2) { this.cd[act] = this.t; this.trig(act); }
    }
  }
  cen() {
    const h = this.hands; if (!h.length) return { x: this.W / 2, y: this.H / 2 };
    let x = 0, y = 0; for (const L of h) { x += L[9].x; y += L[9].y; }
    return { x: x / h.length, y: y / h.length };
  }
  trig(g) {
    const c = this.cen(), W = this.W;
    if (g === 'heart') { this.pul.push({ x: c.x, y: c.y, l: 0 }); for (let i = 0; i < 10; i++) this.heart(c.x + R(-60, 60), c.y + R(-40, 40)); this.sfx('heart'); }
    else if (g === 'thumbsup2') { for (let i = 0; i < 3; i++) this.rocket(); this.sfx('whoosh'); }
    else if (g === 'peace') { this.burst(c.x, c.y); this.sfx('pop'); }
    else if (g === 'raised') { for (let i = 0; i < 7; i++) this.balloon(R(0, W)); this.sfx('chime'); }
    else if (g === 'rock') this.sfx('laser');
    else if (g === 'open') { for (let i = 0; i < 24; i++) this.dust(c.x, c.y); this.sfx('chime'); }
    else if (g === 'thumbsdown') this.sfx('rain');
  }
  heart(x, y) { this.hearts.push({ x, y, vx: R(-40, 40), vy: -R(80, 170), s: R(22, 52), rot: R(-.4, .4), ph: R(0, TAU), l: 0, m: R(2.2, 3.6), spr: P(HEART) }); }
  piece(x, y, vx, vy) { return { x, y, vx, vy, w: R(7, 13), h: R(4, 8), r: R(0, TAU), vr: R(-8, 8), f: R(0, TAU), col: P(CONF), l: 0, m: R(3, 5) }; }
  burst(x, y) { for (let i = 0; i < 70 && this.conf.length < 450; i++) { const a = -Math.PI / 2 + R(-.9, .9), v = R(500, 1050); this.conf.push(this.piece(x, y, Math.cos(a) * v, Math.sin(a) * v)); } }
  balloon(x) { this.bal.push({ x, y: this.H + 80, vy: -R(70, 150), ph: R(0, TAU), k: R(.8, 1.4), spr: P(BAL), l: 0 }); }
  rocket() { const { W, H } = this; this.rk.push({ x: R(.15 * W, .85 * W), y: H, vx: R(-40, 40), vy: -H * R(1.1, 1.5), ty: R(.15 * H, .45 * H), hue: R(0, 360) }); }
  boom(x, y, hue) {
    const n = this.sp.length > 450 ? 30 : 80, ring = Math.random() < .4;
    this.sfx('boom');
    for (let i = 0; i < n; i++) {
      const a = TAU * i / n + R(-.05, .05), v = ring ? R(260, 300) : R(80, 360);
      this.sp.push({ k: 0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0, m: R(.9, 1.6), col: `hsl(${(hue + R(-18, 18)) | 0},100%,${R(55, 75) | 0}%)`, z: R(1.5, 3) });
    }
    this.sp.push({ k: 1, x, y, vx: 0, vy: 0, l: 0, m: .35, h: Math.random() * 3 | 0, z: 260 });
  }
  dust(x, y) { if (this.sp.length < 650) this.sp.push({ k: 1, x: x + R(-90, 90), y: y + R(-90, 90), vx: R(-20, 20), vy: -R(20, 80), l: 0, m: R(1, 1.8), h: Math.random() * 3 | 0, z: R(20, 60) }); }
  spark(x, y, hue) { if (this.sp.length < 650) this.sp.push({ k: 0, x, y, vx: R(-150, 150), vy: R(-150, 150), l: 0, m: R(.3, .6), col: `hsl(${hue},100%,70%)`, z: R(1.5, 2.5) }); }

  step(dt) {
    const { act, W, H } = this;
    this.t += dt;
    const ease = (k, v) => this[k] += (v - this[k]) * Math.min(1, dt * 5);
    ease('la', act === 'rock' ? 1 : 0); ease('ra', act === 'thumbsdown' ? 1 : 0); ease('ga', act === 'open' ? 1 : 0);
    const ev = (k, s, f) => { if ((this.tm[k] = (this.tm[k] ?? 0) - dt) <= 0) { this.tm[k] = s; f(); } };
    const c = this.cen();
    if (act === 'heart') ev('h', .07, () => this.hearts.length < 140 && this.heart(c.x + R(-90, 90), c.y + R(-40, 60)));
    else if (act === 'thumbsup2') ev('f', .6, () => this.rk.length < 6 && this.rocket());
    else if (act === 'peace') ev('c', .08, () => { for (let i = 0; i < 7 && this.conf.length < 450; i++) this.conf.push(this.piece(R(0, W), -12, R(-60, 60), R(60, 160))); });
    else if (act === 'raised') ev('b', .28, () => this.bal.length < 28 && this.balloon(R(0, W)));
    else if (act === 'rock') ev('s', .03, () => { for (const L of this.hands) for (const [i, h] of [[8, 0], [20, 230], [4, 125]]) this.spark(L[i].x, L[i].y, h); });
    else if (act === 'open') ev('d', .05, () => { for (const L of this.hands) this.dust(L[9].x, L[9].y); });
    else if (act === 'thumbsdown') {
      ev('r', .7, () => this.sfx('rain'));
      if (this.drops.length < 600) for (let i = Math.ceil(dt * W * .35); i--;) this.drops.push({ x: R(-60, W + 60), y: -30, v: R(900, 1500), n: R(14, 30) });
    }
    sweep(this.hearts, p => { p.l += dt; p.x += (p.vx + Math.sin(p.ph + p.l * 3) * 30) * dt; p.y += p.vy * dt; return p.l < p.m; });
    sweep(this.pul, p => (p.l += dt) < 1.2);
    sweep(this.conf, p => { p.l += dt; p.vy += 420 * dt; p.vx *= 1 - 1.5 * dt; p.vy *= 1 - 1.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; p.f += 7 * dt; return p.l < p.m && p.y < H + 20; });
    sweep(this.bal, p => { p.l += dt; p.y += p.vy * dt; p.x += Math.sin(p.l * 1.5 + p.ph) * 25 * dt; return p.y > -160; });
    sweep(this.drops, p => { p.y += p.v * dt; p.x += p.v * .15 * dt; return p.y < H + 30; });
    sweep(this.rk, p => {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (Math.random() < .7 && this.sp.length < 650) this.sp.push({ k: 0, x: p.x, y: p.y, vx: R(-20, 20), vy: R(20, 60), l: 0, m: .5, col: `hsl(${p.hue | 0},100%,75%)`, z: 2 });
      if (p.y <= p.ty) { this.boom(p.x, p.y, p.hue); return false; }
    });
    sweep(this.sp, p => { p.l += dt; if (p.k === 0) { const k = 1 - 1.2 * dt; p.vx *= k; p.vy = p.vy * k + 200 * dt; } p.x += p.vx * dt; p.y += p.vy * dt; return p.l < p.m; });
  }

  draw() {
    const g = this.ctx, { W, H, t } = this;
    g.clearRect(0, 0, W, H);
    if (this.ra > .01) { g.fillStyle = `rgba(30,60,130,${.22 * this.ra})`; g.fillRect(0, 0, W, H); }
    if (this.drops.length) {
      g.strokeStyle = 'rgba(180,215,255,.55)'; g.lineWidth = 1.6; g.beginPath();
      for (const p of this.drops) { g.moveTo(p.x, p.y); g.lineTo(p.x - p.n * .15, p.y - p.n); }
      g.stroke();
    }
    for (const p of this.bal) {
      const k = p.k, s = Math.sin(p.l * 1.5 + p.ph);
      g.save(); g.translate(p.x, p.y); g.rotate(s * .12);
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 48 * k); g.quadraticCurveTo(-s * 18 * k, 88 * k, s * 8 * k, 125 * k); g.stroke();
      g.drawImage(p.spr, -40 * k, -40 * k, 80 * k, 100 * k); g.restore();
    }
    for (const p of this.hearts) {
      g.globalAlpha = Math.max(0, Math.min(1, p.l * 6, (p.m - p.l) * 1.5));
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot + Math.sin(p.ph + p.l * 3) * .2); g.drawImage(p.spr, -p.s / 2, -p.s / 2, p.s, p.s); g.restore();
    }
    for (const p of this.pul) { const e = p.l / 1.2, s = 100 + (1 - (1 - e) ** 3) * 280; g.globalAlpha = 1 - e; g.drawImage(HEART[0], p.x - s / 2, p.y - s / 2, s, s); }
    for (const p of this.conf) {
      g.globalAlpha = Math.max(0, Math.min(1, (p.m - p.l) * 2)); g.fillStyle = p.col;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.cos(p.f)); g.restore();
    }
    // lapisan additif (cahaya, percikan, laser)
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (const p of this.sp) {
      if (p.k === 0) { g.globalAlpha = 1 - p.l / p.m; g.strokeStyle = p.col; g.lineWidth = p.z; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * .04, p.y - p.vy * .04); g.stroke(); }
      else { g.globalAlpha = Math.sin(Math.PI * p.l / p.m); g.drawImage(GLOW[p.h], p.x - p.z / 2, p.y - p.z / 2, p.z, p.z); }
    }
    g.globalAlpha = 1; g.fillStyle = '#fff';
    for (const p of this.rk) { g.beginPath(); g.arc(p.x, p.y, 3, 0, TAU); g.fill(); }
    if (this.ga > .01) for (const L of this.hands) {
      const s = 240 + Math.sin(t * 3) * 30, { x, y } = L[9];
      g.globalAlpha = this.ga * .9; g.drawImage(GLOW[0], x - s / 2, y - s / 2, s, s);
      g.globalAlpha = this.ga * .4; g.drawImage(GLOW[1], x - s * .8, y - s * .8, s * 1.6, s * 1.6);
    }
    if (this.la > .01) {
      const len = Math.hypot(W, H); g.globalAlpha = this.la;
      for (const L of this.hands) for (const [a, b, hue] of [[5, 8, 0], [17, 20, 230], [2, 4, 125]]) {
        const A = L[a], B = L[b], ang = Math.atan2(B.y - A.y, B.x - A.x) + Math.sin(t * 7 + hue) * .05;
        const ex = B.x + Math.cos(ang) * len, ey = B.y + Math.sin(ang) * len;
        for (const [w, al, l] of [[18, .16, 50], [8, .4, 60], [2.5, 1, 92]]) {
          g.strokeStyle = `hsla(${hue},100%,${l}%,${al})`; g.lineWidth = w; g.beginPath(); g.moveTo(B.x, B.y); g.lineTo(ex, ey); g.stroke();
        }
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    if (this.skel) for (const L of this.hands) {
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.beginPath();
      for (const [a, b] of CON) { g.moveTo(L[a].x, L[a].y); g.lineTo(L[b].x, L[b].y); }
      g.stroke(); g.fillStyle = '#22d3ee'; g.beginPath();
      for (const p of L) { g.moveTo(p.x + 3, p.y); g.arc(p.x, p.y, 3, 0, TAU); }
      g.fill();
    }
  }
}
