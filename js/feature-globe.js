// Globe interaktif — adaptasi vanilla komponen FlagGlobe (cobe + bendera).
// Proyek ini vanilla JS (bukan React/shadcn/Tailwind/TS), jadi komponen React
// tidak bisa ditempel langsung. Logika intinya (proyeksi bendera ke permukaan
// bola, drag, auto-rotate) diterjemahkan ke vanilla; cobe sendiri adalah
// pustaka framework-agnostic (js/vendor/cobe.mjs, v2.0.1, ESM).
//
// Perilaku (sesuai permintaan desain halaman utama):
// - Bendera tiap negara menempel di permukaan globe (koordinat di
//   js/country-coordinates.js, gambar bendera dari API / Flag CDN).
// - Kursor diarahkan ke bendera -> globe berhenti berputar & callback
//   onHover dipanggil (aplikasi menampilkan card kecil mengambang).
// - Klik bendera -> callback onSelect (aplikasi membuka halaman detail).
// - Region/subregion dipilih -> setMarkers hanya menampilkan negara region
//   itu, rotateTo memutar globe hingga wilayah itu menghadap penonton
//   (highlight).
//
// API:
//   createFlagGlobe(container, { onSelect, onHover, onHoverEnd })
//     -> { setMarkers(markers), rotateTo([lat, lng]), setZoom(z), getZoom(), destroy() }
// - Zoom (wheel / tombol +,- / keyboard +,-,0): skala cobe (update scale)
//   + proyeksi bendera ikut membesar, jadi bendera yang bertumpuk
//   terpisah dan bisa dilihat. Zoom 1x-4x, berpusat di tengah globe.
//   Ukuran bendera SENGAJA TETAP saat zoom (seperti pin di peta) supaya
//   zoom benar-benar memisahkan bendera yang menumpuk.
//   markers: [{ code, detailKey, name, capital, population, region,
//               subregion, flagPng, location: [lat, lng] }]

import createGlobe from './vendor/cobe.mjs';

const GLOBE_RADIUS = 0.8;
const DRAG_FRICTION = 0.92;
const KEY_STEP = 0.025;
const RELEASE_GRACE_MS = 80;
const TEXTURE_RETRY_MS = [150, 600, 1500];
const DEFAULT_THETA = 0.3;
const DEFAULT_ALTITUDE = 0.125;
const ZOOM_MIN = 1;
const ZOOM_MAX = 4;
const ZOOM_BUTTON_STEP = 0.5;

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function toCartesian([lat, lng]) {
  const la = (lat * Math.PI) / 180;
  const lo = (lng * Math.PI) / 180 - Math.PI;
  const c = Math.cos(la);
  return [-c * Math.cos(lo), Math.sin(la), c * Math.sin(lo)];
}

// Rotasi yang sama dengan yang diterapkan cobe di GPU, supaya bendera DOM
// tetap menempel di peta.
function project([x, y, z], phi, theta, altitude, scale = 1) {
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  const radius = GLOBE_RADIUS * scale * (1 + altitude);
  const sx = (cp * x + sp * z) * radius;
  const sy = (sp * st * x + ct * y - cp * st * z) * radius;
  const depth = -sp * ct * x + st * y + cp * ct * z;
  return { x: (sx + 1) / 2, y: (1 - sy) / 2, depth, rim: Math.hypot(sx, sy) - GLOBE_RADIUS * scale };
}

function flagOpacity(depth, rim) {
  if (depth >= 0) {
    const t = clamp01(depth / 0.35);
    return 0.35 + 0.65 * t * t * (3 - 2 * t);
  }
  const exposed = Math.max(clamp01(rim / 0.03), clamp01(1 + depth * 6));
  return 0.35 * exposed * clamp01(1 + depth * 2.5);
}

// Titik tengah sekumpulan koordinat (rata-rata vektor 3D, aman melewati
// garis tanggal). Dipakai untuk memusatkan globe ke satu region/subregion.
export function centroid(locations) {
  const vs = locations.filter(Boolean).map(toCartesian);
  if (!vs.length) return null;
  let x = 0;
  let y = 0;
  let z = 0;
  for (const [vx, vy, vz] of vs) {
    x += vx;
    y += vy;
    z += vz;
  }
  const len = Math.hypot(x, y, z) || 1;
  const nx = x / len;
  const ny = y / len;
  const nz = z / len;
  const lat = (Math.asin(Math.max(-1, Math.min(1, ny))) * 180) / Math.PI;
  let lng = (Math.atan2(nz, -nx) * 180) / Math.PI + 180;
  if (lng > 180) lng -= 360;
  return [lat, lng];
}

// Cari sudut putar (phi) yang membuat satu titik tepat di tengah globe.
// Pencarian numerik (kasar lalu diperhalus); murah karena hanya jalan saat
// region berubah, bukan tiap frame.
export function phiForLocation(location, theta = DEFAULT_THETA) {
  const vec = toCartesian(location);
  const score = (phi) => {
    const p = project(vec, phi, theta, 0);
    const d = Math.hypot(p.x - 0.5, p.y - 0.5);
    return p.depth < 0 ? d + 10 : d;
  };
  let bestPhi = 0;
  let bestScore = Infinity;
  for (let i = 0; i < 72; i++) {
    const phi = (i / 72) * Math.PI * 2;
    const s = score(phi);
    if (s < bestScore) {
      bestScore = s;
      bestPhi = phi;
    }
  }
  let step = (Math.PI * 2) / 72;
  for (let iter = 0; iter < 4; iter++) {
    for (let k = -2; k <= 2; k++) {
      const phi = bestPhi + k * step;
      const s = score(phi);
      if (s < bestScore) {
        bestScore = s;
        bestPhi = phi;
      }
    }
    step /= 4;
  }
  return bestPhi;
}

// Selisih sudut terpendek (agar animasi putar selalu mengambil jalan terdekat).
function angleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createFlagGlobe(container, options = {}) {
  const onSelect = typeof options.onSelect === 'function' ? options.onSelect : () => {};
  const onHover = typeof options.onHover === 'function' ? options.onHover : () => {};
  const onHoverEnd = typeof options.onHoverEnd === 'function' ? options.onHoverEnd : () => {};
  const autoRotate = options.autoRotate !== false;
  const rotationSpeed = typeof options.rotationSpeed === 'number' ? options.rotationSpeed : 0.12;
  const theta = typeof options.theta === 'number' ? options.theta : DEFAULT_THETA;
  const altitude = typeof options.altitude === 'number' ? options.altitude : DEFAULT_ALTITUDE;
  const initialPhi = typeof options.phi === 'number' ? options.phi : 0;

  container.classList.add('globe-root');
  container.setAttribute('role', 'region');
  container.setAttribute('aria-roledescription', 'globe');
  container.setAttribute('aria-label', 'Globe negara. Seret atau pakai tombol panah untuk memutar. Gulir atau tombol + / - untuk zoom.');
  container.tabIndex = 0;

  const canvasHost = document.createElement('div');
  canvasHost.className = 'globe-canvas-host';
  container.appendChild(canvasHost);

  const flagsLayer = document.createElement('div');
  flagsLayer.className = 'globe-flags';
  flagsLayer.setAttribute('aria-hidden', 'true');
  container.appendChild(flagsLayer);

  const fallback = document.createElement('div');
  fallback.className = 'globe-fallback';
  fallback.hidden = true;
  fallback.textContent = 'Globe tidak tersedia di browser ini (WebGL tidak aktif).';
  container.appendChild(fallback);

  // --- Zoom: tombol + / - / reset + label persentase ---
  const zoomBar = document.createElement('div');
  zoomBar.className = 'globe-zoom';
  zoomBar.setAttribute('role', 'group');
  zoomBar.setAttribute('aria-label', 'Zoom globe');
  zoomBar.innerHTML = `
    <button type="button" class="globe-zoom-btn" data-zoom="out" aria-label="Perkecil globe">−</button>
    <button type="button" class="globe-zoom-label" data-zoom="reset" aria-label="Reset zoom ke 100%">100%</button>
    <button type="button" class="globe-zoom-btn" data-zoom="in" aria-label="Perbesar globe">+</button>
  `;
  container.appendChild(zoomBar);
  const zoomLabel = zoomBar.querySelector('.globe-zoom-label');
  const zoomInBtn = zoomBar.querySelector('[data-zoom="in"]');
  const zoomOutBtn = zoomBar.querySelector('[data-zoom="out"]');

  function setZoom(z) {
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));
    if (next === live.zoom) return live.zoom;
    live.zoom = next;
    if (zoomLabel) zoomLabel.textContent = `${Math.round(next * 100)}%`;
    if (zoomInBtn) zoomInBtn.disabled = next >= ZOOM_MAX;
    if (zoomOutBtn) zoomOutBtn.disabled = next <= ZOOM_MIN;
    updateFlagSizes();
    kick();
    return next;
  }
  zoomBar.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-zoom]');
    if (!btn) return;
    const action = btn.getAttribute('data-zoom');
    if (action === 'in') setZoom(live.zoom + ZOOM_BUTTON_STEP);
    else if (action === 'out') setZoom(live.zoom - ZOOM_BUTTON_STEP);
    else if (action === 'reset') setZoom(1);
  });

  const live = {
    phi: initialPhi,
    theta,
    altitude,
    speed: rotationSpeed,
    auto: autoRotate,
    reducedMotion: false,
    onScreen: true,
    dragging: false,
    pointerId: -1,
    lastX: 0,
    lastMoveAt: 0,
    velocity: 0,
    size: 0,
    markers: [],
    hoverPaused: false,
    targetPhi: null,
    zoom: 1,
  };

  let globe = null;
  let glState = 'pending';
  let raf = 0;
  let last = 0;
  let renderedSize = 0;
  let disposed = false;
  const flagEls = [];
  const written = new WeakMap();

  const isMoving = () =>
    live.dragging ||
    Math.abs(live.velocity) > 1e-4 ||
    live.targetPhi !== null ||
    (live.auto && live.speed !== 0 && !live.reducedMotion && !live.hoverPaused);

  function kick() {
    if (!raf && !disposed) raf = requestAnimationFrame(frame);
  }

  function positionFlags() {
    const diameter = live.size;
    for (let i = 0; i < live.markers.length; i++) {
      const el = flagEls[i];
      const marker = live.markers[i];
      if (!el || !marker) continue;
      const point = project(marker.vector, live.phi, live.theta, live.altitude, live.zoom);
      const opacity = Math.round(flagOpacity(point.depth, point.rim) * 100) / 100;
      const behind = point.depth < 0;
      const zIndex = behind ? '1' : '2';
      const prev = written.get(el) || { opacity: -1, zIndex: '', filter: 'none' };
      const filter = behind ? 'brightness(0.82) saturate(0.6)' : '';
      if (opacity !== prev.opacity) el.style.opacity = String(opacity);
      if (zIndex !== prev.zIndex) el.style.zIndex = zIndex;
      if (filter !== prev.filter) el.style.filter = filter;
      written.set(el, { opacity, zIndex, filter });
      if (opacity === 0) continue;
      el.style.transform = `translate3d(${point.x * diameter}px, ${point.y * diameter}px, 0) translate(-50%, -50%)`;
    }
  }

  function frame(now) {
    raf = 0;
    if (disposed) return;
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    if (!live.dragging) {
      if (live.targetPhi !== null) {
        const d = angleDelta(live.phi, live.targetPhi);
        if (Math.abs(d) < 0.002) {
          live.phi = live.targetPhi;
          live.targetPhi = null;
          live.velocity = 0;
        } else {
          live.phi += d * Math.min(1, dt * 6);
        }
      } else if (Math.abs(live.velocity) > 1e-4) {
        const steps = dt * 60;
        live.phi += live.velocity * steps;
        live.velocity *= Math.pow(DRAG_FRICTION, steps);
      } else if (live.auto && !live.reducedMotion && !live.hoverPaused) {
        live.phi += live.speed * dt;
      }
    }
    if (globe) {
      if (live.size !== renderedSize) {
        renderedSize = live.size;
        globe.update({ phi: live.phi, theta: live.theta, width: live.size, height: live.size, scale: live.zoom });
      } else {
        globe.update({ phi: live.phi, theta: live.theta, scale: live.zoom });
      }
    }
    positionFlags();
    if (isMoving() && live.onScreen && !document.hidden) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  function measure() {
    const size = Math.floor(Math.min(container.clientWidth, container.clientHeight));
    if (size > 0 && size !== live.size) {
      live.size = size;
      kick();
    }
  }

  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(container);

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onMotion = () => {
    live.reducedMotion = motion.matches;
    kick();
  };
  onMotion();
  motion.addEventListener('change', onMotion);
  document.addEventListener('visibilitychange', kick);
  const io = new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    live.onScreen = entry ? entry.isIntersecting : true;
    kick();
  });
  io.observe(container);

  // --- Canvas + cobe (dibuat sekali ukuran terukur) ---
  let canvas = null;
  function initGlobe() {
    if (canvas || live.size <= 0) return;
    canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100%;height:100%;display:block';
    canvasHost.appendChild(canvas);
    globe = createGlobe(canvas, {
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      width: live.size,
      height: live.size,
      phi: live.phi,
      theta: live.theta,
      dark: 0,
      diffuse: 0.4,
      mapSamples: 16000,
      mapBrightness: 1.2,
      baseColor: [0.92, 0.94, 0.96],
      markerColor: [0.04, 0.37, 1],
      glowColor: [0.55, 0.65, 0.85],
      markers: [],
      markerElevation: 0,
    });
    const gl =
      canvas.getContext('webgl2') || canvas.getContext('webgl');
    glState = gl ? 'ready' : 'unavailable';
    if (!gl) {
      fallback.hidden = false;
      canvasHost.style.display = 'none';
    }
    canvasHost.classList.add('is-ready');
    kick();
    TEXTURE_RETRY_MS.forEach((ms) => window.setTimeout(() => kick(), ms));
    const onLost = (e) => {
      e.preventDefault();
      glState = 'unavailable';
      fallback.hidden = false;
    };
    const onRestored = () => {
      glState = 'ready';
      fallback.hidden = true;
      kick();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
  }

  // --- Bendera ---
  // Lebar bendera SENGAJA TETAP (tidak ikut zoom), seperti pin di peta.
  // Bila bendera ikut membesar secepat globe, jarak antar bendera memang
  // membesar tapi benderanya juga membesar dengan laju yang sama, jadi
  // bendera yang menumpuk (mis. Afrika Barat) tetap menumpuk meski sudah
  // di-zoom. Dengan ukuran tetap, zoom memperbesar jarak antar bendera
  // sementara benderanya tetap, sehingga yang menumpuk akhirnya terpisah.
  function flagSize() {
    const w = Math.max(12, Math.round(live.size * 0.04));
    return { width: w, height: Math.round((w * 2) / 3) };
  }
  function updateFlagSizes() {
    const { width, height } = flagSize();
    for (const el of flagEls) {
      const inner = el.firstChild;
      if (!inner) continue;
      inner.style.width = `${width}px`;
      inner.style.height = `${height}px`;
    }
  }
  function rebuildFlags() {
    flagsLayer.replaceChildren();
    flagEls.length = 0;
    const { width: flagWidth, height: flagHeight } = flagSize();
    live.markers.forEach((marker) => {
      const el = document.createElement('div');
      el.className = 'globe-flag';
      el.style.left = '0';
      el.style.top = '0';
      el.title = marker.name;
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', `Lihat detail ${marker.name}`);
      const inner = document.createElement('div');
      inner.className = 'globe-flag-inner';
      inner.style.width = `${flagWidth}px`;
      inner.style.height = `${flagHeight}px`;
      if (marker.flagPng) {
        const img = document.createElement('img');
        img.src = marker.flagPng;
        img.alt = `Bendera ${marker.name}`;
        img.draggable = false;
        inner.appendChild(img);
      } else {
        const span = document.createElement('span');
        span.className = 'globe-flag-code';
        span.textContent = marker.code;
        inner.appendChild(span);
      }
      el.appendChild(inner);
      el.addEventListener('mouseenter', () => {
        live.hoverPaused = true;
        kick();
        onHover(marker, el);
      });
      el.addEventListener('mouseleave', () => {
        live.hoverPaused = false;
        kick();
        onHoverEnd();
      });
      el.addEventListener('click', () => onSelect(marker));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(marker);
        }
      });
      flagsLayer.appendChild(el);
      flagEls.push(el);
    });
    container.setAttribute(
      'aria-label',
      `Globe dengan bendera ${live.markers.length} negara. Seret atau pakai tombol panah untuk memutar. Gulir atau tombol + / - untuk zoom.`,
    );
    kick();
  }

  // --- Interaksi: seret + keyboard + zoom ---
  // Gulir di atas globe = zoom (bukan scroll halaman), supaya bendera
  // yang bertumpuk bisa dipisah dan dilihat.
  container.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0015);
    setZoom(live.zoom * factor);
  }, { passive: false });

  canvasHost.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    live.dragging = true;
    live.targetPhi = null;
    live.pointerId = e.pointerId;
    live.lastX = e.clientX;
    live.lastMoveAt = performance.now();
    live.velocity = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
    kick();
  });
  canvasHost.addEventListener('pointermove', (e) => {
    if (!live.dragging || e.pointerId !== live.pointerId) return;
    const now = performance.now();
    const delta = ((e.clientX - live.lastX) / Math.max(live.size, 1)) * Math.PI;
    const elapsed = Math.max(now - live.lastMoveAt, 1);
    live.lastX = e.clientX;
    live.lastMoveAt = now;
    live.phi += delta;
    live.velocity = (delta / elapsed) * (1000 / 60);
  });
  const endDrag = (e) => {
    if (e && e.pointerId !== live.pointerId) return;
    if (live.reducedMotion || performance.now() - live.lastMoveAt > RELEASE_GRACE_MS) {
      live.velocity = 0;
    }
    live.dragging = false;
    live.pointerId = -1;
    kick();
  };
  canvasHost.addEventListener('pointerup', endDrag);
  canvasHost.addEventListener('pointercancel', () => {
    live.velocity = 0;
    endDrag();
  });
  canvasHost.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === live.pointerId) endDrag();
  });
  container.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft') {
      live.targetPhi = null;
      live.velocity = -KEY_STEP;
      kick();
    } else if (e.key === 'ArrowRight') {
      live.targetPhi = null;
      live.velocity = KEY_STEP;
      kick();
    } else if (e.key === '+' || e.key === '=') {
      setZoom(live.zoom + ZOOM_BUTTON_STEP);
    } else if (e.key === '-' || e.key === '_') {
      setZoom(live.zoom - ZOOM_BUTTON_STEP);
    } else if (e.key === '0') {
      setZoom(1);
    } else {
      return;
    }
    e.preventDefault();
  });

  measure();
  initGlobe();
  // Ukuran awal sering 0 sebelum layout selesai; coba lagi begitu terukur.
  const sizeWatcher = new ResizeObserver(() => {
    measure();
    initGlobe();
    if (live.size > 0) sizeWatcher.disconnect();
  });
  sizeWatcher.observe(container);

  return {
    // Ganti marker yang tampil (dedupe per kode, lewati yang tanpa koordinat).
    setMarkers(markers) {
      const seen = new Set();
      const placed = [];
      for (const m of markers || []) {
        const code = String(m.code || '').toUpperCase();
        if (!code || seen.has(code)) continue;
        const location = m.location;
        if (!location) continue;
        seen.add(code);
        placed.push({ ...m, code, vector: toCartesian(location) });
      }
      live.markers = placed;
      rebuildFlags();
    },
    // Zoom globe (1x-4x). Bendera tetap ukurannya & terpisah.
    setZoom(z) {
      return setZoom(z);
    },
    getZoom() {
      return live.zoom;
    },
    // Putar globe hingga satu titik menghadap penonton.
    rotateTo(location) {
      if (!location) return;
      live.targetPhi = phiForLocation(location, live.theta);
      live.velocity = 0;
      kick();
    },
    destroy() {
      disposed = true;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      sizeWatcher.disconnect();
      io.disconnect();
      motion.removeEventListener('change', onMotion);
      document.removeEventListener('visibilitychange', kick);
      if (globe) globe.destroy();
      container.replaceChildren();
      container.classList.remove('globe-root');
    },
  };
}
