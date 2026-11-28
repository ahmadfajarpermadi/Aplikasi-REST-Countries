// Bootstrap aplikasi: Jelajah Negara — REST Client
// Mengintegrasikan Fitur 2 (Filter Region & Sorting), Fitur 3 (Halaman
// Detail), Fitur 4 (Favorit + Statistik) dan Globe interaktif (halaman utama).
import {
  fetchCountryList,
  fetchCountryDetail,
  fetchAllCountries,
  hasRealKey,
  isDemoMode,
} from './api.js';
import { filterBarHtml, filterCountriesByRegion, sortCountries } from './feature-filter.js';
import { detailHtml } from './feature-detail.js';
import { loadFavorites, saveFavorites, toggleFavorite, statsHtml } from './feature-favorites.js';
import { createFlagGlobe, centroid } from './feature-globe.js';
import { REGION_CENTERS } from './country-coordinates.js';
import { flagImageUrl, formatNumber, escapeHtml, computeStats } from './utils.js';

const view = document.getElementById('view');
const statusEl = document.getElementById('status');
const globeSection = document.getElementById('globe-section');
const globeEl = document.getElementById('globe');
const globeCard = document.getElementById('globe-card');

const state = {
  viewMode: 'list', // 'list' atau 'detail'
  selectedCountry: null,
  region: '',
  subregion: '',
  sort: 'nama-az',
  limit: 24,
  offset: 0,
  loading: false,
  countries: [],
  meta: { total: 0, count: 0, limit: 24, offset: 0, more: false },
  favorites: loadFavorites(),
  favOnly: false,
};

// Daftar lengkap (untuk globe, subregion, dan tampilan favorit saja).
// Diambil sekali lalu di-cache di api.js; null sampai berhasil dimuat.
let allCountries = null;
let globe = null;
let globeReady = false;

function setupNoticeHtml() {
  return `
  <section class="notice">
    <h2>API key belum diisi</h2>
    <p>Aplikasi ini memakai REST Countries API v5 yang butuh API key.</p>
    <ol>
      <li>Daftar gratis di <a href="https://restcountries.com/">restcountries.com</a> dan salin API key dari halaman API Keys.</li>
      <li>Di halaman API Keys, tambahkan <code>localhost</code> ke daftar hostname yang diizinkan.</li>
      <li>Salin <code>js/config.example.js</code> menjadi <code>js/config.js</code> lalu isi key Anda di sana.</li>
      <li>Muat ulang halaman ini.</li>
    </ol>
    <p>Atau coba dulu tanpa key: <a href="?demo=1">mode demo (data contoh 10 negara)</a>.</p>
  </section>`;
}

// --- Globe ---------------------------------------------------------------
// Marker globe dari satu objek negara (hanya yang punya koordinat).
function globeMarkerFor(c) {
  if (!c || !c.alpha2) return null;
  return {
    code: c.alpha2,
    detailKey: c.detailKey || c.alpha3 || c.name,
    name: c.name,
    capital: c.capital || '',
    population: c.population || 0,
    region: c.region || '',
    subregion: c.subregion || '',
    flagPng: flagImageUrl(c),
    location: null, // diisi dari tabel koordinat di bawah
  };
}

// Bangun marker globe dari daftar lengkap, disaring region/subregion aktif.
async function refreshGlobeMarkers() {
  if (!globe || !allCountries) return;
  const { COUNTRY_COORDINATES } = await import('./country-coordinates.js');
  let list = allCountries;
  if (state.region) list = filterCountriesByRegion(list, state.region);
  if (state.subregion) list = list.filter((c) => c.subregion === state.subregion);
  const markers = [];
  for (const c of list) {
    const m = globeMarkerFor(c);
    if (!m) continue;
    const loc = COUNTRY_COORDINATES[m.code.toUpperCase()];
    if (!loc) continue;
    m.location = loc;
    markers.push(m);
  }
  globe.setMarkers(markers);
  // Highlight: putar globe hingga wilayah terpilih menghadap penonton.
  const target = state.subregion || state.region ? markerCentroid(markers) : null;
  if (target) globe.rotateTo(target);
}

function markerCentroid(markers) {
  if (!markers.length) return null;
  const center = centroid(markers.map((m) => m.location));
  if (center) return center;
  const region = state.region;
  return region && REGION_CENTERS[region] ? REGION_CENTERS[region] : null;
}

function initGlobe() {
  if (globe || !globeEl) return;
  globe = createFlagGlobe(globeEl, {
    onSelect: (marker) => {
      hideGlobeCard();
      if (marker && marker.detailKey) openCountryDetail(marker.detailKey);
    },
    onHover: (marker, flagEl) => showGlobeCard(marker, flagEl),
    onHoverEnd: () => hideGlobeCard(),
  });
  globeReady = true;
  refreshGlobeMarkers();
}

function showGlobeCard(marker, flagEl) {
  if (!globeCard || !globeSection || !marker) return;
  const isFav = state.favorites.has(marker.detailKey);
  const flagSrc = marker.flagPng
    ? `<img src="${escapeHtml(marker.flagPng)}" alt="" class="globe-card-flag">`
    : '';
  globeCard.innerHTML = `
    <div class="globe-card-head">
      ${flagSrc}
      <strong>${escapeHtml(marker.name)}</strong>
      <span class="globe-card-fav" aria-label="${isFav ? 'Favorit' : 'Bukan favorit'}">${isFav ? '★' : '☆'}</span>
    </div>
    <p class="globe-card-meta">Ibu kota: ${escapeHtml(marker.capital || '-')}</p>
    <p class="globe-card-meta">Populasi: ${formatNumber(marker.population)} jiwa</p>
    <p class="globe-card-meta">${escapeHtml(marker.region || '-')}${marker.subregion ? ` · ${escapeHtml(marker.subregion)}` : ''}</p>
    <p class="globe-card-hint">Klik bendera untuk melihat detail</p>
  `;
  globeCard.hidden = false;
  // Posisikan card di dekat bendera (relatif terhadap section).
  const sectionRect = globeSection.getBoundingClientRect();
  const flagRect = flagEl.getBoundingClientRect();
  const cardWidth = globeCard.offsetWidth || 220;
  const cardHeight = globeCard.offsetHeight || 120;
  let left = flagRect.left - sectionRect.left + flagRect.width / 2 + 12;
  let top = flagRect.top - sectionRect.top - cardHeight / 2;
  if (left + cardWidth > sectionRect.width) {
    left = flagRect.left - sectionRect.left - cardWidth - 12;
  }
  if (left < 0) left = 0;
  if (top < 0) top = 0;
  if (top + cardHeight > sectionRect.height) top = Math.max(0, sectionRect.height - cardHeight);
  globeCard.style.left = `${Math.round(left)}px`;
  globeCard.style.top = `${Math.round(top)}px`;
}

function hideGlobeCard() {
  if (globeCard) globeCard.hidden = true;
}

// Muat daftar lengkap sekali (dipakai globe, subregion, favorit saja).
// Gagal dimuat bukan fatal: globe tampil tanpa bendera, daftar tetap jalan.
function loadAllCountries() {
  fetchAllCountries()
    .then((list) => {
      allCountries = list;
      refreshGlobeMarkers();
      updateSubregionOptions();
    })
    .catch(() => {
      allCountries = [];
    });
}

// Subregion yang ada di region terpilih (dari daftar lengkap).
function subregionsForRegion(region) {
  if (!region || !allCountries) return [];
  const set = new Set();
  for (const c of allCountries) {
    if (c.region === region && c.subregion) set.add(c.subregion);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'id'));
}

function subregionSelectHtml() {
  if (!state.region) return '';
  const options = subregionsForRegion(state.region);
  const inner = allCountries === null
    ? '<option value="">Memuat subregion…</option>'
    : `<option value="">Semua subregion</option>${options
        .map(
          (s) =>
            `<option value="${escapeHtml(s)}" ${s === state.subregion ? 'selected' : ''}>${escapeHtml(s)}</option>`,
        )
        .join('')}`;
  return `
    <div class="filter-group">
      <label for="filter-subregion" class="filter-label">
        <span>Subregion:</span>
      </label>
      <select id="filter-subregion" name="subregion" class="filter-select" aria-label="Pilih Subregion" ${allCountries === null ? 'disabled' : ''}>
        ${inner}
      </select>
    </div>
  `;
}

// Perbarui isi select subregion di tempat (tanpa render ulang penuh).
function updateSubregionOptions() {
  const select = document.getElementById('filter-subregion');
  if (!select || !state.region) return;
  const options = subregionsForRegion(state.region);
  select.disabled = false;
  select.innerHTML =
    `<option value="">Semua subregion</option>${options
      .map(
        (s) =>
          `<option value="${escapeHtml(s)}" ${s === state.subregion ? 'selected' : ''}>${escapeHtml(s)}</option>`,
      )
      .join('')}`;
}

// --- Kartu negara (Fitur 4: tombol favorit) ---
function countryCardHtml(c) {
  const flagSrc = flagImageUrl(c);
  const flagEl = flagSrc
    ? `<img src="${escapeHtml(flagSrc)}" alt="Bendera ${escapeHtml(c.name)}" class="card-flag" loading="lazy">`
    : `<div class="card-flag card-flag--empty">${escapeHtml(c.emoji || '🏳️')}</div>`;

  const detailKey = escapeHtml(c.detailKey || c.alpha3 || c.name);
  const key = c.detailKey || c.alpha3 || c.name;
  const isFav = state.favorites.has(key);

  return `
    <article class="card">
      <a href="#/detail/${encodeURIComponent(c.detailKey || c.alpha3 || c.name)}" class="card-link" data-detail-key="${detailKey}">
        ${flagEl}
        <div class="card-content">
          <h3 style="margin: 0.6rem 0 0.3rem; font-size: 1.05rem;">${escapeHtml(c.name)}</h3>
          <p class="card-meta"><strong>Region:</strong> ${escapeHtml(c.region || '-')}</p>
          <p class="card-meta"><strong>Ibu kota:</strong> ${escapeHtml(c.capital || '-')}</p>
          <p class="card-meta"><strong>Populasi:</strong> ${formatNumber(c.population)} jiwa</p>
        </div>
      </a>
      <button type="button" class="card-fav-btn ${isFav ? 'is-fav' : ''}" data-fav-key="${detailKey}" aria-pressed="${isFav}" title="${isFav ? 'Hapus dari favorit' : 'Tambah ke favorit'}">${isFav ? '★ Favorit' : '☆ Favorit'}</button>
    </article>
  `;
}

function renderPaginationHtml(meta, offset, limit) {
  const total = meta && typeof meta.total === 'number' ? meta.total : 0;
  if (total <= limit) return '';

  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.ceil(total / limit);

  const startItem = offset + 1;
  const endItem = Math.min(offset + limit, total);

  const maxButtons = 5;
  let startPage = Math.max(1, currentPage - 2);
  let endPage = Math.min(totalPages, startPage + maxButtons - 1);
  if (endPage - startPage < maxButtons - 1) {
    startPage = Math.max(1, endPage - maxButtons + 1);
  }

  const pages = [];
  for (let i = startPage; i <= endPage; i++) {
    pages.push(i);
  }

  const prevDisabled = currentPage === 1 ? 'disabled' : '';
  const nextDisabled = currentPage === totalPages ? 'disabled' : '';

  const pageButtons = pages.map((p) => {
    const isActive = p === currentPage ? 'class="page-btn is-active" aria-current="page"' : 'class="page-btn"';
    return `<button type="button" ${isActive} data-page="${p}">${p}</button>`;
  }).join('');

  return `
    <nav class="pagination" aria-label="Navigasi Halaman Negara">
      <div class="pagination-info">
        Menampilkan <strong>${startItem}–${endItem}</strong> dari <strong>${total}</strong> negara
        (Halaman <strong>${currentPage}</strong> dari <strong>${totalPages}</strong>)
      </div>
      <div class="pagination-controls">
        <button type="button" class="pagination-btn" id="pagination-prev" data-page="${currentPage - 1}" ${prevDisabled} title="Halaman sebelumnya">
          ◀ Sebelumnya
        </button>
        <div class="pagination-pages">
          ${pageButtons}
        </div>
        <button type="button" class="pagination-btn" id="pagination-next" data-page="${currentPage + 1}" ${nextDisabled} title="Halaman berikutnya">
          Berikutnya ▶
        </button>
      </div>
    </nav>
  `;
}

function renderDetailUI() {
  const isFav = state.selectedCountry
    ? state.favorites.has(state.selectedCountry.detailKey)
    : false;
  view.innerHTML = detailHtml(state.selectedCountry, isFav);

  const backBtn = document.getElementById('detail-back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', (e) => {
      e.preventDefault();
      state.viewMode = 'list';
      state.selectedCountry = null;
      history.replaceState(null, '', window.location.pathname + window.location.search);
      if (state.countries.length > 0) {
        renderUI();
      } else {
        loadData();
      }
    });
  }

  // Tombol favorit di halaman detail (Fitur 4).
  const favBtn = document.getElementById('detail-fav-btn');
  if (favBtn && state.selectedCountry) {
    favBtn.addEventListener('click', () => {
      const key = state.selectedCountry.detailKey;
      state.favorites = toggleFavorite(state.favorites, key);
      saveFavorites(state.favorites);
      const nowFav = state.favorites.has(key);
      favBtn.classList.toggle('is-fav', nowFav);
      favBtn.textContent = nowFav ? '★ Tersimpan di Favorit' : '☆ Tambah ke Favorit';
    });
  }

  view.querySelectorAll('.border-link').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const key = link.getAttribute('data-detail-key');
      if (key) openCountryDetail(key);
    });
  });
}

function renderUI() {
  if (globeSection) {
    globeSection.hidden = state.viewMode !== 'list';
  }
  if (state.viewMode === 'detail') {
    renderDetailUI();
    return;
  }

  const sorted = sortCountries(state.countries, state.sort);
  const filterHtml = filterBarHtml(state);
  const subregionHtml = subregionSelectHtml();
  const paginationHtmlContent = renderPaginationHtml(state.meta, state.offset, state.limit);
  const stats = computeStats(state.meta, state.countries, state.favorites);
  const statsBar = statsHtml(stats, isDemoMode());

  const total = state.meta && typeof state.meta.total === 'number' ? state.meta.total : sorted.length;
  const regionInfo = state.region
    ? `di region <strong>${escapeHtml(state.region)}</strong>${state.subregion ? ` (${escapeHtml(state.subregion)})` : ''}`
    : 'di semua region';

  const currentPage = Math.floor(state.offset / state.limit) + 1;
  const totalPages = Math.ceil(total / state.limit) || 1;

  const infoBadge = `
    <div class="filter-info-badge">
      <span>
        Total <strong>${total}</strong> negara ${regionInfo}
        ${total > state.limit ? `— Halaman <strong>${currentPage}/${totalPages}</strong>` : ''}
      </span>
      <span style="font-size: 0.85rem; color: #55606e;">${isDemoMode() ? 'Mode Demo' : 'Live API'}</span>
    </div>
  `;

  const cardsHtml = sorted.length > 0
    ? `<div class="grid">${sorted.map(countryCardHtml).join('')}</div>`
    : `<p class="empty">${state.favOnly ? 'Belum ada negara favorit. Tambahkan favorit lewat tombol ☆ di kartu atau halaman detail.' : 'Tidak ada negara yang ditemukan untuk filter ini.'}</p>`;

  view.innerHTML = `
    <div class="feature-badge" style="margin-bottom: 0.75rem; font-size: 0.85rem; color: #55606e;">
      <strong>Fitur Aktif:</strong> Filter Region &amp; Sorting + Halaman Detail Negara + Favorit &amp; Statistik + Globe (klik kartu negara untuk melihat detail)
    </div>
    ${filterHtml}
    ${subregionHtml ? `<div class="filter-bar filter-bar--sub">${subregionHtml}</div>` : ''}
    <label class="fav-only">
      <input type="checkbox" id="fav-only" ${state.favOnly ? 'checked' : ''}>
      Tampilkan favorit saja
    </label>
    ${statsBar}
    ${infoBadge}
    ${cardsHtml}
    ${paginationHtmlContent}
  `;

  attachEvents();
}

function attachEvents() {
  const regionSelect = document.getElementById('filter-region');
  const subregionSelect = document.getElementById('filter-subregion');
  const sortSelect = document.getElementById('sort-select');
  const resetBtn = document.getElementById('filter-reset-btn');
  const favOnlyBox = document.getElementById('fav-only');

  if (regionSelect) {
    regionSelect.addEventListener('change', (e) => {
      state.region = e.target.value;
      state.subregion = '';
      state.offset = 0;
      refreshGlobeMarkers();
      loadData();
    });
  }

  if (subregionSelect) {
    subregionSelect.addEventListener('change', (e) => {
      state.subregion = e.target.value;
      state.offset = 0;
      refreshGlobeMarkers();
      loadData();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      state.sort = e.target.value;
      renderUI();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      state.region = '';
      state.subregion = '';
      state.sort = 'nama-az';
      state.offset = 0;
      refreshGlobeMarkers();
      loadData();
    });
  }

  if (favOnlyBox) {
    favOnlyBox.addEventListener('change', (e) => {
      state.favOnly = e.target.checked;
      state.offset = 0;
      loadData();
    });
  }

  // Klik kartu negara untuk membuka halaman detail (Fitur 3)
  view.querySelectorAll('.card-link').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const key = link.getAttribute('data-detail-key');
      if (key) openCountryDetail(key);
    });
  });

  // Event listener tombol-tombol pagination
  const paginationControls = document.querySelector('.pagination-controls');
  if (paginationControls) {
    paginationControls.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-page]');
      if (!btn || btn.disabled) return;

      const targetPage = Number(btn.getAttribute('data-page'));
      const currentPage = Math.floor(state.offset / state.limit) + 1;
      if (!targetPage || targetPage === currentPage) return;

      state.offset = (targetPage - 1) * state.limit;
      loadData();

      const viewEl = document.getElementById('view');
      if (viewEl) {
        window.scrollTo({
          top: viewEl.getBoundingClientRect().top + window.scrollY - 20,
          behavior: 'smooth',
        });
      }
    });
  }
}

// Toggle favorit dari tombol di kartu (delegasi sekali, di luar attachEvents
// agar tidak terpasang berulang tiap render).
view.addEventListener('click', (e) => {
  const btn = e.target.closest('.card-fav-btn');
  if (!btn) return;
  e.preventDefault();
  const key = btn.getAttribute('data-fav-key');
  if (!key) return;
  state.favorites = toggleFavorite(state.favorites, key);
  saveFavorites(state.favorites);
  const nowFav = state.favorites.has(key);
  btn.classList.toggle('is-fav', nowFav);
  btn.setAttribute('aria-pressed', String(nowFav));
  btn.title = nowFav ? 'Hapus dari favorit' : 'Tambah ke favorit';
  btn.textContent = nowFav ? '★ Favorit' : '☆ Favorit';
  // Perbarui angka favorit di bilah statistik tanpa render ulang penuh.
  const statsBar = view.querySelector('.stats');
  if (statsBar) {
    const stats = computeStats(state.meta, state.countries, state.favorites);
    statsBar.outerHTML = statsHtml(stats, isDemoMode());
  }
});

async function openCountryDetail(key) {
  statusEl.textContent = `Memuat detail negara (${key})…`;
  statusEl.classList.remove('status--error');
  try {
    const country = await fetchCountryDetail(key);
    state.viewMode = 'detail';
    state.selectedCountry = country;
    window.location.hash = `#/detail/${encodeURIComponent(key)}`;
    statusEl.textContent = '';
    renderDetailUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    statusEl.textContent = `Gagal memuat detail negara: ${err.message}`;
    statusEl.classList.add('status--error');
  }
}

async function loadData() {
  statusEl.textContent = 'Memuat data negara…';
  statusEl.classList.remove('status--error');
  try {
    if (state.favOnly) {
      // Favorit saja: ambil dari daftar lengkap (cache), saring region /
      // subregion di sisi klien, lalu paginasi di sisi klien.
      const all = await fetchAllCountries();
      let list = [...all].filter((c) => state.favorites.has(c.detailKey));
      if (state.region) list = filterCountriesByRegion(list, state.region);
      if (state.subregion) list = list.filter((c) => c.subregion === state.subregion);
      const total = list.length;
      const page = list.slice(state.offset, state.offset + state.limit);
      state.countries = page;
      state.meta = { total, count: page.length, limit: state.limit, offset: state.offset, more: state.offset + page.length < total };
    } else {
      const params = { limit: state.limit, offset: state.offset };
      if (state.region) params.region = state.region;
      if (state.subregion) params.subregion = state.subregion;
      const res = await fetchCountryList(params);
      state.countries = res.countries || [];
      state.meta = res.meta || { total: state.countries.length, count: state.countries.length, limit: state.limit, offset: state.offset };
    }
    statusEl.textContent = '';
    renderUI();
  } catch (err) {
    statusEl.textContent = `Gagal memuat data: ${err.message}`;
    statusEl.classList.add('status--error');
  }
}

window.addEventListener('hashchange', () => {
  const hash = window.location.hash;
  if (hash.startsWith('#/detail/')) {
    const key = decodeURIComponent(hash.replace('#/detail/', ''));
    if (key) openCountryDetail(key);
  } else if (state.viewMode === 'detail') {
    state.viewMode = 'list';
    state.selectedCountry = null;
    if (state.countries.length > 0) {
      renderUI();
    } else {
      loadData();
    }
  }
});

if (!hasRealKey() && !isDemoMode()) {
  if (globeSection) globeSection.hidden = true;
  view.innerHTML = setupNoticeHtml();
} else {
  initGlobe();
  loadAllCountries();
  const initialHash = window.location.hash;
  if (initialHash.startsWith('#/detail/')) {
    const key = decodeURIComponent(initialHash.replace('#/detail/', ''));
    openCountryDetail(key);
  } else {
    loadData();
  }
}
