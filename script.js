import { classify, Stabilizer, GESTURES } from './gestures.js';
import { Effects } from './effects.js';

const $ = id => document.getElementById(id);
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const video = $('cam'), fx = new Effects($('fx')), stab = new Stabilizer();
let stream = null, lm = null, facing = 'user', mirror = true, running = false, hands = [], gest = null, soundOn = true;

/* ---------- UI ---------- */
$('panel').innerHTML = Object.entries(GESTURES).map(([k, v]) =>
  `<div class="chip" data-g="${k}" title="${v.how}"><b>${v.icon}</b><div><span>${v.name}</span><small>${v.how} → ${v.fx}</small></div></div>`).join('');
const setStatus = (t, s) => { $('status').textContent = t; $('status').dataset.s = s; };
function setGesture(g) {
  gest = g;
  $('gName').textContent = g ? `${GESTURES[g].icon} ${GESTURES[g].name} → ${GESTURES[g].fx}` : 'Menunggu gesture…';
  document.querySelectorAll('.chip').forEach(c => c.classList.toggle('act', c.dataset.g === g));
}
function fail(msg) { $('err').textContent = msg; $('splash').hidden = false; setStatus(msg, 'err'); }

/* ---------- Audio (Web Audio, disintesis, tanpa file) ---------- */
let ac = null, nb = null;
const A = () => { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; };
function tone(f, f2, dur, type, v, delay = 0) {
  const a = A(), t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + .02);
}
function noise(dur, v, f, type = 'lowpass') {
  const a = A(), t = a.currentTime;
  if (!nb) { nb = a.createBuffer(1, a.sampleRate, a.sampleRate); const x = nb.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1; }
  const s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
  s.buffer = nb; fl.type = type; fl.frequency.value = f;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(fl).connect(g).connect(a.destination); s.start(t, 0, dur);
}
const SFX = {
  heart: () => { tone(520, 880, .3, 'sine', .12); tone(780, 1170, .35, 'sine', .08, .08); },
  boom: () => { noise(.5, .4, 500); tone(120, 40, .4, 'sine', .25); },
  pop: () => { noise(.12, .3, 2500, 'highpass'); tone(400, 800, .1, 'triangle', .1); },
  laser: () => tone(1400, 200, .35, 'sawtooth', .07),
  chime: () => { tone(880, 880, .6, 'sine', .1); tone(1320, 1320, .8, 'sine', .07, .1); },
  whoosh: () => noise(.4, .25, 1200),
  rain: () => noise(.5, .15, 3000, 'highpass'),
};
fx.sfx = n => { if (soundOn) try { SFX[n]?.(); } catch { /* audio tidak tersedia */ } };

/* ---------- MediaPipe Hand Landmarker ---------- */
async function loadModel() {
  if (lm) return lm;
  const mp = await import(`${CDN}/vision_bundle.mjs`);
  const files = await mp.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
  const opts = delegate => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5 });
  try { lm = await mp.HandLandmarker.createFromOptions(files, opts('GPU')); }
  catch { lm = await mp.HandLandmarker.createFromOptions(files, opts('CPU')); }
  return lm;
}

/* ---------- Kamera ---------- */
async function startCam() {
  stopCam();
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return fail('Kamera butuh HTTPS atau localhost.');
  setStatus('Meminta izin kamera…', 'wait');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
  } catch (e) {
    return fail(e.name === 'NotAllowedError' ? 'Izin kamera ditolak. Aktifkan lewat pengaturan situs di browser.' : 'Kamera tidak ditemukan atau sedang dipakai aplikasi lain.');
  }
  mirror = (stream.getVideoTracks()[0].getSettings().facingMode || facing) !== 'environment';
  video.classList.toggle('mirror', mirror);
  video.srcObject = stream;
  try { await video.play(); } catch { /* autoplay dicegah, frame tetap jalan */ }
  $('splash').hidden = true; $('err').textContent = '';
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  $('bSwitch').disabled = cams.length < 2;
  running = true; $('bCam').classList.add('on');
  setStatus('Memuat model AI…', 'wait');
  try { await loadModel(); if (running) setStatus('Kamera aktif', 'ok'); }
  catch (e) { console.error(e); setStatus('Gagal memuat model, cek internet', 'err'); }
}
function stopCam() {
  stream?.getTracks().forEach(t => t.stop());
  stream = null; video.srcObject = null; running = false; hands = [];
  stab.reset(); setGesture(null); $('bCam').classList.remove('on'); setStatus('Kamera mati', 'off');
}

// landmark ternormalisasi → piksel layar (memperhitungkan object-fit: cover dan mirror)
function mapHands(r) {
  const vw = video.videoWidth, vh = video.videoHeight, W = fx.W, H = fx.H;
  const s = Math.max(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
  return r.landmarks.map(h => h.map(p => ({ x: (mirror ? 1 - p.x : p.x) * vw * s + ox, y: p.y * vh * s + oy })));
}

/* ---------- Loop utama (requestAnimationFrame) ---------- */
let last = performance.now(), lastDet = 0, vt = -1, fr = 0, dets = 0, fpsT = last, idle = false;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (t - last) / 1000); last = t;
  // deteksi hanya saat ada frame video baru, maksimal ~33x per detik
  if (running && lm && video.readyState >= 2 && video.currentTime !== vt && t - lastDet >= 30) {
    vt = video.currentTime; lastDet = t;
    try { hands = mapHands(lm.detectForVideo(video, t)); dets++; } catch (e) { console.error(e); hands = []; }
    const g = stab.update(classify(hands, fx.H));
    if (g !== gest) setGesture(g);
  }
  fx.set(hands, gest);
  if (fx.busy()) { fx.step(dt); fx.draw(); idle = false; }
  else if (!idle) { fx.draw(); idle = true; } // satu kali clear lalu hemat CPU
  fr++;
  if (t - fpsT >= 1000) { $('fps').textContent = `${fr} FPS · AI ${dets}`; fr = dets = 0; fpsT = t; }
}
requestAnimationFrame(loop);

/* ---------- Tombol ---------- */
$('bStart').onclick = () => { A(); startCam(); };
$('bCam').onclick = () => { A(); running ? stopCam() : startCam(); };
$('bSwitch').onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; if (running) startCam(); };
$('bSound').onclick = e => { soundOn = !soundOn; e.currentTarget.classList.toggle('on', soundOn); e.currentTarget.firstChild.textContent = soundOn ? '🔊' : '🔇'; if (soundOn) A(); };
$('bReset').onclick = () => fx.clear();
$('bFull').onclick = () => {
  const el = document.documentElement, fs = document.fullscreenElement || document.webkitFullscreenElement;
  try { fs ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : (el.requestFullscreen || el.webkitRequestFullscreen).call(el); } catch { /* tidak didukung */ }
};
addEventListener('pagehide', () => { stopCam(); lm?.close(); });
