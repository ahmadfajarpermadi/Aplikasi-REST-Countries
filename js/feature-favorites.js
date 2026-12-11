// Fitur 4 — Favorit (localStorage) + Statistik ringkas.
// Dikerjakan oleh: Ahmad Fajar Permadi (ahmadfajarpermadi)
// Branch: feature/favorit-statistik
//
// - Favorit disimpan sebagai daftar detailKey (alpha-3, atau nama bila tidak
//   ada kode) di localStorage, kunci STORAGE_KEY di bawah.
// - Statistik: total negara, jumlah ditampilkan, jumlah favorit, dan negara
//   terpadat dari katalog penuh (lihat utils.js: computeStats).
// - Fungsi di bawah ini adalah kontrak antarmuka. Jangan ubah nama fungsinya.

import { escapeHtml, formatNumber } from './utils.js';

export const STORAGE_KEY = 'jelajah-negara-favorit-v1';

// localStorage tidak ada di Node (saat tes) — semua akses dijaga agar
// fungsi tetap murni dan bisa diuji tanpa DOM.
function readStorage() {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStorage(value) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Penyimpanan penuh / diblokir: favorit tetap hidup di memori sesi ini.
  }
}

export function loadFavorites() {
  const raw = readStorage();
  if (!raw) return new Set();
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((k) => typeof k === 'string' && k.length > 0));
  } catch {
    return new Set();
  }
}

export function saveFavorites(favorites) {
  const list = favorites instanceof Set ? [...favorites] : [];
  writeStorage(JSON.stringify(list));
}

export function toggleFavorite(favorites, key) {
  const next = favorites instanceof Set ? new Set(favorites) : new Set();
  if (typeof key !== 'string' || key.length === 0) return next;
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function statsHtml(stats, demoMode, populationScope = 'Dunia') {
  const total = stats && typeof stats.total === 'number' ? formatNumber(stats.total) : '0';
  const loaded = stats && typeof stats.loaded === 'number' ? formatNumber(stats.loaded) : '0';
  const favoriteCount =
    stats && typeof stats.favoriteCount === 'number' ? formatNumber(stats.favoriteCount) : '0';
  const most = stats && stats.mostPopulous;
  const mostText = most
    ? `${escapeHtml(most.name)} (${formatNumber(most.population)} jiwa)`
    : '-';
  const demoBadge = demoMode ? ' <span class="demo-badge">Mode Demo</span>' : '';
  return `<div class="stats" role="status" aria-label="Statistik negara">
    <span>Total negara: <strong>${total}</strong></span>
    <span>Ditampilkan: <strong>${loaded}</strong></span>
    <span>Favorit: <strong>${favoriteCount}</strong></span>
    <span>Terpadat: <strong>${mostText}</strong> <span class="muted">(${escapeHtml(populationScope)})</span></span>${demoBadge}
  </div>`;
}
