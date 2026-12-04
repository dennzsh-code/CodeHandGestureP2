// Klasifikasi gesture dari 21 landmark MediaPipe (koordinat piksel layar, skala seragam).
// Semua aturan memakai jarak relatif terhadap ukuran telapak (s) sehingga stabil di jarak berapa pun.
export const GESTURES = {
  heart:      { icon: '🫶', name: 'Hati',            how: 'Dua tangan membentuk hati',        fx: 'Hati melayang' },
  thumbsup2:  { icon: '👍', name: 'Dua jempol',      how: 'Kedua jempol ke atas',             fx: 'Kembang api' },
  peace:      { icon: '✌️', name: 'Peace',           how: 'Telunjuk + tengah terbuka',        fx: 'Confetti' },
  raised:     { icon: '🙌', name: 'Tangan diangkat', how: 'Dua telapak terbuka di atas',      fx: 'Balon terbang' },
  rock:       { icon: '🤘', name: 'Rock',            how: 'Telunjuk + kelingking terbuka',    fx: 'Laser RGB' },
  open:       { icon: '🖐️', name: 'Telapak terbuka', how: 'Telapak terbuka setinggi dada',    fx: 'Cahaya' },
  thumbsdown: { icon: '👎', name: 'Jempol bawah',    how: 'Jempol mengarah ke bawah',         fx: 'Hujan' },
};

const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const TIP = [8, 12, 16, 20], PIP = [6, 10, 14, 18];

function analyze(L) {
  const w = L[0], s = d(w, L[9]) || 1;
  // jari lurus bila ujungnya lebih jauh dari pergelangan daripada sendi PIP (tidak peduli rotasi tangan)
  const e = TIP.map((t, i) => d(L[t], w) > d(L[PIP[i]], w) * 1.2);
  const n = e.filter(Boolean).length;
  const thumbOut = d(L[4], L[17]) > d(L[3], L[17]) * 1.05 && d(L[4], L[17]) > d(L[2], L[17]);
  const tx = L[4].x - L[2].x, ty = L[4].y - L[2].y, tl = Math.hypot(tx, ty) || 1;
  const fist = n === 0;
  return {
    L, s, e, n,
    up: L[12].y < w.y - 0.6 * s,
    tu: fist && thumbOut && ty / tl < -0.6,
    td: fist && thumbOut && ty / tl > 0.6,
    peace: e[0] && e[1] && !e[2] && !e[3] && d(L[8], L[12]) > 0.3 * s,
    rock: e[0] && e[3] && !e[1] && !e[2],
    open: n === 4 && d(L[4], L[5]) > 0.45 * s,
  };
}

// hs: array landmark (piksel) per tangan, H: tinggi layar. Mengembalikan kunci gesture atau null.
export function classify(hs, H) {
  const A = hs.map(analyze);
  if (A.length > 1) {
    const [a, b] = A, s = (a.s + b.s) / 2, l = a.L, r = b.L;
    const prayer = a.e[1] && b.e[1] && d(l[12], r[12]) < 0.6 * s; // telapak menyatu bukan hati
    const heart = d(l[8], r[8]) < 0.9 * s && d(l[4], r[4]) < 0.9 * s &&
      (l[4].y + r[4].y) / 2 > (l[8].y + r[8].y) / 2 + 0.15 * s;
    if (heart && !prayer) return 'heart';
    if (a.tu && b.tu) return 'thumbsup2';
    const up = h => h.n >= 3 && h.L[0].y < 0.6 * H && h.up;
    if (up(a) && up(b)) return 'raised';
  }
  if (A.some(h => h.peace)) return 'peace';
  if (A.some(h => h.rock)) return 'rock';
  if (A.some(h => h.td)) return 'thumbsdown';
  if (A.length && A.every(h => h.open)) return 'open';
  return null;
}

// Debounce: gesture baru harus konsisten `on` frame, hilangnya gesture butuh `off` frame (histeresis).
export class Stabilizer {
  constructor(on = 5, off = 8) { this.on = on; this.off = off; this.reset(); }
  reset() { this.cur = null; this.cand = null; this.n = 0; }
  update(g) {
    this.n = g === this.cand ? this.n + 1 : 1;
    this.cand = g;
    if (g !== this.cur && this.n >= (g ? this.on : this.off)) this.cur = g;
    return this.cur;
  }
}
