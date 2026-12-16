// Bootstrap aplikasi: Jelajah Negara — REST Client
// Mengintegrasikan Fitur 2 (Filter Region & Sorting), Fitur 3 (Halaman
// Detail), Fitur 4 (Favorit + Statistik), Globe interaktif, Explorer, dan Bandingkan 2 Negara.
//
// Tampilan memakai routing hash:
//   #/            -> Beranda: HANYA globe (bersih).
//   #/daftar      -> Daftar negara: kartu + filter & sorting + statistik + tombol bandingkan.
//   #/jelajah     -> Explorer negara.
//   #/detail/KEY  -> Detail negara: halaman sendiri.
//   #/bandingkan  -> Perbandingan 2 negara berdampingan.
//   #/daftar?fav=IDN,JPN -> Daftar favorit dari tautan berbagi (Fitur 7).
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
import {
  favoriteCountries,
  favoritesToCsv,
  buildShareUrl,
  parseSharedFavorites,
} from './feature-export.js';
import { createFlagGlobe, centroid } from './feature-globe.js';
import { compareHtml, matchCountry } from './feature-compare.js';
import { REGION_CENTERS } from './country-coordinates.js';
import { explorerHtml, bindExplorer } from './feature-explorer.js';
import { flagImageUrl, formatNumber, escapeHtml, computeStats } from './utils.js';

const statusEl = document.getElementById('status');
const globeSection = document.getElementById('globe-section');
const listSection = document.getElementById('list-section');
const detailSection = document.getElementById('detail-section');
const explorerSection = document.getElementById('explorer-section');
const explorerView = document.getElementById('explorer-view');
const globeEl = document.getElementById('globe');
const globeCard = document.getElementById('globe-card');
const globeFilterSlot = document.getElementById('globe-filter-slot');
const listFilterSlot = document.getElementById('list-filter-slot');
const listView = document.getElementById('list-view');
const detailView = document.getElementById('detail-view');
const navGlobe = document.getElementById('nav-globe');
const navList = document.getElementById('nav-list');
const navExplorer = document.getElementById('nav-explorer');

const state = {
  viewMode: 'globe', // 'globe' | 'list' | 'explorer' | 'detail' | 'compare'
  previousView: 'list', // view asal sebelum masuk detail (untuk tombol kembali)
  selectedCountry: null,
  compareKeyA: '',
  compareKeyB: '',
  compareCountryA: null,
  compareCountryB: null,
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

let allCountries = null;
let allCountriesPromise = null;
let allCountriesError = '';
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

// --- View (routing hash) -------------------------------------------------
function showView(view) {
  state.viewMode = view;
  if (globeSection) globeSection.hidden = view !== 'globe';
  if (listSection) listSection.hidden = view !== 'list';
  if (detailSection) detailSection.hidden = view !== 'detail' && view !== 'compare';
  if (explorerSection) explorerSection.hidden = view !== 'explorer';
  if (navGlobe) {
    navGlobe.classList.toggle('is-active', view === 'globe');
    if (view === 'globe') navGlobe.setAttribute('aria-current', 'page');
    else navGlobe.removeAttribute('aria-current');
  }
  if (navList) {
    navList.classList.toggle('is-active', view === 'list');
    if (view === 'list') navList.setAttribute('aria-current', 'page');
    else navList.removeAttribute('aria-current');
  }
  if (navExplorer) {
    navExplorer.classList.toggle('is-active', view === 'explorer');
    if (view === 'explorer') navExplorer.setAttribute('aria-current', 'page');
    else navExplorer.removeAttribute('aria-current');
  }
  if (view === 'list') {
    if (state.countries.length > 0) renderUI();
    else loadData();
  } else if (view === 'compare') {
    renderFilterControls();
    renderCompareUI();
  } else if (view === 'explorer') {
    renderFilterControls();
    renderExplorer();
  } else {
    renderFilterControls();
  }
  window.scrollTo({ top: 0 });
}

function routeFromHash() {
  const hash = window.location.hash;
  if (hash.startsWith('#/detail/')) {
    const key = decodeURIComponent(hash.replace('#/detail/', ''));
    if (key) loadDetail(key);
    else showView('globe');
  } else if (hash === '#/bandingkan') {
    openCompareView();
  } else if (hash === '#/daftar' || hash.startsWith('#/daftar?fav=')) {
    const shared = parseSharedFavorites(hash);
    if (shared.length) {
      // Fitur 7: favorit dari tautan berbagi digabung ke favorit lokal,
      // lalu daftar langsung disaring ke favorit saja.
      state.favorites = new Set([...state.favorites, ...shared]);
      saveFavorites(state.favorites);
      state.favOnly = true;
      state.offset = 0;
      loadData();
    }
    showView('list');
  } else if (hash === '#/jelajah') {
    showView('explorer');
  } else {
    showView('globe');
  }
}

function renderExplorer() {
  if (!explorerView) return;
  if (allCountriesError) {
    explorerView.innerHTML = `<div class="explorer-empty">Gagal memuat data negara: ${escapeHtml(allCountriesError)}</div>`;
    return;
  }
  if (!Array.isArray(allCountries)) {
    explorerView.innerHTML = '<div class="explorer-empty">Memuat data negara…</div>';
    return;
  }
  explorerView.innerHTML = explorerHtml();
  bindExplorer(explorerView, allCountries, goToDetail);
}

function populationScope() {
  if (!Array.isArray(allCountries)) return null;
  let countries = allCountries;
  if (state.region) countries = filterCountriesByRegion(countries, state.region);
  if (state.subregion) countries = countries.filter((country) => country.subregion === state.subregion);
  if (state.favOnly) countries = countries.filter((country) => state.favorites.has(country.detailKey));
  return countries;
}

// --- Globe ---------------------------------------------------------------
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
    location: null,
  };
}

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
      if (marker && marker.detailKey) goToDetail(marker.detailKey);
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

function loadAllCountries() {
  if (allCountriesPromise) return allCountriesPromise;
  allCountriesPromise = fetchAllCountries()
    .then((list) => {
      allCountries = list;
      allCountriesError = '';
      refreshGlobeMarkers();
      renderFilterControls();
      if (state.viewMode === 'compare') renderCompareUI();
      if (state.viewMode === 'explorer') renderExplorer();
      if (state.viewMode === 'list') renderUI();
      return list;
    })
    .catch((err) => {
      allCountriesPromise = null;
      allCountries = null;
      allCountriesError = 'Periksa koneksi atau API key, lalu muat ulang halaman.';
      if (state.viewMode === 'explorer') renderExplorer();
      if (state.viewMode === 'list') renderUI();
      throw err;
    });
  return allCountriesPromise;
}

// --- Filter & sorting (Fitur 2) ------------------------------------------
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

function renderFilterControls() {
  if (state.viewMode === 'detail' || state.viewMode === 'compare' || state.viewMode === 'explorer') {
    if (globeFilterSlot) globeFilterSlot.innerHTML = '';
    if (listFilterSlot) listFilterSlot.innerHTML = '';
    return;
  }
  const target = state.viewMode === 'globe' ? globeFilterSlot : listFilterSlot;
  const other = state.viewMode === 'globe' ? listFilterSlot : globeFilterSlot;
  if (other) other.innerHTML = '';
  if (!target) return;
  const subHtml = subregionSelectHtml();
  target.innerHTML = filterBarHtml(state) + (subHtml ? `<div class="filter-bar filter-bar--sub">${subHtml}</div>` : '');
  attachFilterEvents();
}

function attachFilterEvents() {
  const regionSelect = document.getElementById('filter-region');
  const subregionSelect = document.getElementById('filter-subregion');
  const sortSelect = document.getElementById('sort-select');
  const resetBtn = document.getElementById('filter-reset-btn');

  if (regionSelect) {
    regionSelect.addEventListener('change', (e) => {
      state.region = e.target.value;
      state.subregion = '';
      state.offset = 0;
      refreshGlobeMarkers();
      renderFilterControls();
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
      renderFilterControls();
      loadData();
    });
  }
}

// --- Bandingkan 2 Negara (Fitur Compare) ---------------------------------
async function selectComparePair(keyA, keyB) {
  state.compareKeyA = keyA || '';
  state.compareKeyB = keyB || '';

  if (!keyA) state.compareCountryA = null;
  if (!keyB) state.compareCountryB = null;

  if (!keyA && !keyB) {
    renderCompareUI();
    return;
  }

  setStatus('Memuat data perbandingan negara…');
  try {
    const [detailA, detailB] = await Promise.all([
      keyA ? fetchCountryDetail(keyA) : Promise.resolve(null),
      keyB ? fetchCountryDetail(keyB) : Promise.resolve(null),
    ]);
    state.compareCountryA = detailA;
    state.compareCountryB = detailB;
    setStatus('');
    renderCompareUI();
  } catch (err) {
    setStatus(`Gagal memuat data negara: ${err.message}`, true);
  }
}

async function selectCompareCountry(slot, key) {
  if (slot === 'A') {
    await selectComparePair(key, state.compareKeyB);
  } else {
    await selectComparePair(state.compareKeyA, key);
  }
}

async function openCompareView() {
  if (!allCountries || allCountries.length <= 24) {
    setStatus('Memuat semua daftar negara untuk perbandingan…');
    try {
      allCountries = await loadAllCountries();
      setStatus('');
    } catch {
      allCountries = state.countries;
      setStatus('');
    }
  }

  const list = allCountries && allCountries.length > 0 ? allCountries : state.countries;
  if (!state.compareKeyA && !state.compareKeyB && list.length >= 2) {
    const first = matchCountry(list, ['IDN', 'ID'], ['Indonesia']) || list[0];
    const second =
      matchCountry(list, ['MYS', 'MY'], ['Malaysia']) ||
      list.find((c) => c !== first) ||
      list[1];
    const keyA = first.detailKey || first.alpha3 || first.name;
    const keyB = second.detailKey || second.alpha3 || second.name;
    showView('compare');
    await selectComparePair(keyA, keyB);
    return;
  }

  showView('compare');
}

function renderCompareUI() {
  if (!detailView) return;
  const list = allCountries && allCountries.length > 0 ? allCountries : state.countries;
  detailView.innerHTML = compareHtml(
    list,
    state.compareCountryA,
    state.compareCountryB,
    state.compareKeyA,
    state.compareKeyB,
  );

  const backBtn = document.getElementById('compare-back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.hash = '#/daftar';
    });
  }

  // Custom Searchable Picker (Negara 1 & Negara 2)
  const closeAllMenus = () => {
    detailView.querySelectorAll('.cmp-picker-menu').forEach((menu) => {
      menu.hidden = true;
    });
    detailView.querySelectorAll('.cmp-picker-trigger').forEach((btn) => {
      btn.setAttribute('aria-expanded', 'false');
    });
  };

  detailView.querySelectorAll('.cmp-picker-trigger').forEach((trigger) => {
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const slot = trigger.getAttribute('data-trigger-slot');
      const menu = document.getElementById(`cmp-menu-${slot}`);
      if (!menu) return;
      const willOpen = menu.hidden;
      closeAllMenus();
      if (willOpen) {
        menu.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        const searchInput = menu.querySelector('.cmp-picker-search');
        if (searchInput) {
          searchInput.value = '';
          menu.querySelectorAll('.cmp-opt-item').forEach((item) => {
            item.hidden = false;
          });
          searchInput.focus();
        }
      }
    });
  });

  detailView.querySelectorAll('.cmp-picker-menu').forEach((menu) => {
    menu.addEventListener('click', (e) => e.stopPropagation());
  });

  detailView.querySelectorAll('.cmp-picker-search').forEach((input) => {
    input.addEventListener('input', () => {
      const slot = input.getAttribute('data-search-slot');
      const q = input.value.trim().toLowerCase();
      const menu = document.getElementById(`cmp-menu-${slot}`);
      if (!menu) return;
      menu.querySelectorAll('.cmp-opt-item').forEach((item) => {
        const hay = item.getAttribute('data-search') || '';
        item.hidden = q !== '' && !hay.includes(q);
      });
    });
  });

  detailView.querySelectorAll('.cmp-opt-item').forEach((item) => {
    item.addEventListener('click', () => {
      const slot = item.getAttribute('data-slot');
      const key = item.getAttribute('data-key');
      closeAllMenus();
      selectCompareCountry(slot, key);
    });
  });

  document.addEventListener('click', closeAllMenus, { once: true });

  // Tombol Swap
  const swapBtn = document.getElementById('compare-swap-btn');
  if (swapBtn) {
    swapBtn.addEventListener('click', () => {
      [state.compareKeyA, state.compareKeyB] = [state.compareKeyB, state.compareKeyA];
      [state.compareCountryA, state.compareCountryB] = [state.compareCountryB, state.compareCountryA];
      renderCompareUI();
    });
  }

  // Tombol Reset
  const resetBtn = document.getElementById('compare-reset-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      selectComparePair('', '');
    });
  }

  // Tombol Acak
  const randomBtn = document.getElementById('compare-random-btn');
  if (randomBtn && list.length >= 2) {
    randomBtn.addEventListener('click', () => {
      const idxA = Math.floor(Math.random() * list.length);
      let idxB = Math.floor(Math.random() * list.length);
      while (idxB === idxA) idxB = Math.floor(Math.random() * list.length);
      const keyA = list[idxA].detailKey || list[idxA].alpha3 || list[idxA].name;
      const keyB = list[idxB].detailKey || list[idxB].alpha3 || list[idxB].name;
      selectComparePair(keyA, keyB);
    });
  }

  // Tombol Coba Cepat (Preset)
  detailView.querySelectorAll('.cmp-chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const keyA = btn.getAttribute('data-key-a');
      const keyB = btn.getAttribute('data-key-b');
      if (keyA && keyB) selectComparePair(keyA, keyB);
    });
  });
}

// --- Kartu negara (Fitur 4: tombol favorit) ------------------------------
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

// --- Detail (halaman sendiri) --------------------------------------------
function goToDetail(key) {
  if (!key) return;
  if (state.viewMode !== 'detail') state.previousView = state.viewMode;
  window.location.hash = `#/detail/${encodeURIComponent(key)}`;
}

async function loadDetail(key) {
  if (
    state.viewMode === 'detail' &&
    state.selectedCountry &&
    (state.selectedCountry.detailKey === key || state.selectedCountry.alpha3 === key)
  ) {
    showView('detail');
    return;
  }
  setStatus(`Memuat detail negara (${key})…`);
  try {
    const country = await fetchCountryDetail(key);
    state.selectedCountry = country;
    setStatus('');
    showView('detail');
    renderDetailUI();
  } catch (err) {
    setStatus(`Gagal memuat detail negara: ${err.message}`, true);
  }
}

function renderDetailUI() {
  if (!detailView) return;
  const isFav = state.selectedCountry
    ? state.favorites.has(state.selectedCountry.detailKey)
    : false;
  detailView.innerHTML = detailHtml(state.selectedCountry, isFav);

  const backBtn = document.getElementById('detail-back-btn');
  if (backBtn) {
    backBtn.textContent = state.previousView === 'globe'
      ? '← Kembali ke Globe'
      : '← Kembali ke Daftar Negara';
    backBtn.addEventListener('click', (e) => {
      e.preventDefault();
      state.selectedCountry = null;
      window.location.hash = state.previousView === 'globe' ? '#/' : '#/daftar';
    });
  }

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

  detailView.querySelectorAll('.border-link').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const key = link.getAttribute('data-detail-key');
      if (key) goToDetail(key);
    });
  });
}

// --- Daftar negara -------------------------------------------------------
function renderUI() {
  if (!listView) return;
  const sorted = sortCountries(state.countries, state.sort);
  const paginationHtmlContent = renderPaginationHtml(state.meta, state.offset, state.limit);
  const stats = computeStats(state.meta, state.countries, state.favorites, populationScope());
  const statsBar = statsHtml(stats, isDemoMode(), state.subregion || state.region || 'Dunia');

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

  listView.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.75rem;">
      <label class="fav-only">
        <input type="checkbox" id="fav-only" ${state.favOnly ? 'checked' : ''}>
        Tampilkan favorit saja
      </label>
      <span style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
        <button type="button" id="export-fav-btn" class="fav-btn" style="margin: 0; font-weight: 600;">
          ⬇ Ekspor Favorit (CSV)
        </button>
        <button type="button" id="share-fav-btn" class="fav-btn" style="margin: 0; font-weight: 600;">
          🔗 Bagikan Favorit
        </button>
        <a href="#/bandingkan" id="open-compare-btn" class="fav-btn" style="margin: 0; text-decoration: none; color: inherit; font-weight: 600;">
          ⚖️ Bandingkan 2 Negara
        </a>
      </span>
    </div>
    ${statsBar}
    ${infoBadge}
    ${cardsHtml}
    ${paginationHtmlContent}
  `;

  renderFilterControls();
  attachListEvents();
}

function attachListEvents() {
  const favOnlyBox = document.getElementById('fav-only');

  if (favOnlyBox) {
    favOnlyBox.addEventListener('change', (e) => {
      state.favOnly = e.target.checked;
      state.offset = 0;
      loadData();
    });
  }

  const exportBtn = document.getElementById('export-fav-btn');
  if (exportBtn) {
    exportBtn.addEventListener('click', async () => {
      if (!state.favorites.size) {
        setStatus('Belum ada negara favorit untuk diekspor. Tambahkan favorit lewat tombol ☆ dulu.', true);
        return;
      }
      try {
        const all = await fetchAllCountries();
        const csv = favoritesToCsv(favoriteCountries(all, state.favorites));
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'negara-favorit.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setStatus(`Berhasil mengekspor ${state.favorites.size} negara favorit ke negara-favorit.csv.`);
      } catch (err) {
        setStatus(`Gagal mengekspor favorit: ${err.message}`, true);
      }
    });
  }

  const shareBtn = document.getElementById('share-fav-btn');
  if (shareBtn) {
    shareBtn.addEventListener('click', async () => {
      if (!state.favorites.size) {
        setStatus('Belum ada negara favorit untuk dibagikan. Tambahkan favorit lewat tombol ☆ dulu.', true);
        return;
      }
      const url = buildShareUrl(window.location.href, state.favorites);
      try {
        await navigator.clipboard.writeText(url);
        setStatus('Tautan favorit tersalin. Kirim tautan itu ke temanmu untuk membagikan daftar favoritmu.');
      } catch {
        setStatus(`Salin tautan ini untuk membagikan favoritmu: ${url}`);
      }
    });
  }

  listView.querySelectorAll('.card-link').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const key = link.getAttribute('data-detail-key');
      if (key) goToDetail(key);
    });
  });

  const paginationControls = listView.querySelector('.pagination-controls');
  if (paginationControls) {
    paginationControls.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-page]');
      if (!btn || btn.disabled) return;

      const targetPage = Number(btn.getAttribute('data-page'));
      const currentPage = Math.floor(state.offset / state.limit) + 1;
      if (!targetPage || targetPage === currentPage) return;

      state.offset = (targetPage - 1) * state.limit;
      loadData();

      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
}

if (listView) {
  listView.addEventListener('click', (e) => {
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
    const statsBar = listView.querySelector('.stats');
    if (statsBar) {
      const stats = computeStats(state.meta, state.countries, state.favorites, populationScope());
      statsBar.outerHTML = statsHtml(stats, isDemoMode(), state.subregion || state.region || 'Dunia');
    }
  });
}

function setStatus(text, isError = false) {
  if (!statusEl) return;
  if (!text) {
    statusEl.textContent = '';
    statusEl.classList.remove('status--error');
    return;
  }
  if (state.viewMode === 'globe' && !isError) return;
  statusEl.textContent = text;
  statusEl.classList.toggle('status--error', isError);
}

async function loadData() {
  setStatus('Memuat data negara…');
  try {
    if (state.favOnly) {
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
    setStatus('');
    renderUI();
  } catch (err) {
    setStatus(`Gagal memuat data: ${err.message}`, true);
  }
}

window.addEventListener('hashchange', routeFromHash);

if (!hasRealKey() && !isDemoMode()) {
  allCountriesError = 'API key belum diisi. Isi js/config.js atau buka mode demo (?demo=1).';
  if (globeSection) globeSection.hidden = true;
  if (listView) listView.innerHTML = setupNoticeHtml();
  showView('list');
} else {
  initGlobe();
  loadAllCountries();
  routeFromHash();
  if (state.viewMode === 'globe') loadData();
}