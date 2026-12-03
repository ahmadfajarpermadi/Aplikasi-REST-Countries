// Fitur 1 — Daftar negara, pencarian, dan pagination.
// Fungsi-fungsi ini menghasilkan markup saja agar bisa dipakai di browser
// maupun diuji di Node tanpa ketergantungan pada DOM.
import { escapeHtml, flagImageUrl, formatNumber } from './utils.js';

/**
 * Membuat kartu-kartu negara beserta kontrol pencarian.
 *
 * @param {Array<object>} countries Data negara yang akan ditampilkan.
 * @param {Set<string>|Array<string>} favorites Kumpulan detailKey negara favorit.
 * @param {{ query?: string }} options Nilai pencarian saat ini.
 * @returns {string} Markup daftar negara.
 */
export function listHtml(countries = [], favorites = new Set(), options = {}) {
  const list = Array.isArray(countries) ? countries : [];
  const favoriteKeys = favorites instanceof Set
    ? favorites
    : new Set(Array.isArray(favorites) ? favorites : []);
  const query = typeof options?.query === 'string' ? options.query : '';

  const cards = list.map((country) => {
    if (!country || typeof country !== 'object') return '';

    const name = country.name || 'Tanpa nama';
    const key = country.detailKey || country.alpha3 || name;
    const escapedKey = escapeHtml(key);
    const escapedName = escapeHtml(name);
    const flagUrl = flagImageUrl(country);
    const flag = flagUrl
      ? `<img class="card-flag" src="${escapeHtml(flagUrl)}" alt="Bendera ${escapedName}" loading="lazy">`
      : `<div class="card-flag card-flag--empty" aria-label="Bendera tidak tersedia">${escapeHtml(country.emoji || '🏳️')}</div>`;
    const isFavorite = favoriteKeys.has(key);

    return `
      <article class="card">
        <a class="card-link" href="#/detail/${encodeURIComponent(key)}" data-detail-key="${escapedKey}">
          ${flag}
          <div class="card-content">
            <h2>${escapedName}</h2>
            <p class="card-meta"><strong>Region:</strong> ${escapeHtml(country.region || '-')}</p>
            <p class="card-meta"><strong>Ibu kota:</strong> ${escapeHtml(country.capital || '-')}</p>
            <p class="card-meta"><strong>Populasi:</strong> ${formatNumber(country.population)} jiwa</p>
          </div>
        </a>
        <button type="button" class="card-fav-btn ${isFavorite ? 'is-fav' : ''}"
          data-fav-key="${escapedKey}" aria-pressed="${isFavorite}"
          title="${isFavorite ? 'Hapus dari favorit' : 'Tambah ke favorit'}">
          ${isFavorite ? '★ Favorit' : '☆ Favorit'}
        </button>
      </article>`;
  }).filter(Boolean).join('');

  return `
    <section class="country-list" aria-label="Daftar negara">
      <form class="country-search" role="search" data-search-form>
        <label for="country-search">Cari negara</label>
        <div class="country-search-controls">
          <input id="country-search" name="q" type="search" value="${escapeHtml(query)}"
            placeholder="Masukkan nama negara…" autocomplete="off">
          <button type="submit">Cari</button>
        </div>
      </form>
      ${list.length
        ? `<div class="grid">${cards}</div>`
        : '<p class="empty">Tidak ada negara yang ditemukan.</p>'}
    </section>`;
}

/**
 * Membuat kontrol pagination berbasis limit/offset API.
 * Tombol membawa data-page agar aplikasi pemanggil dapat menangani navigasi.
 *
 * @param {{ total?: number, more?: boolean }} meta Metadata hasil API.
 * @param {number} offset Jumlah item yang dilewati.
 * @param {number} limit Jumlah item per halaman.
 * @returns {string} Markup pagination, atau string kosong bila tidak perlu.
 */
export function paginationHtml(meta = {}, offset = 0, limit = 25) {
  const pageSize = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : 25;
  const startOffset = Number.isFinite(Number(offset)) && Number(offset) > 0 ? Math.floor(Number(offset)) : 0;
  const total = Number.isFinite(Number(meta?.total)) && Number(meta.total) >= 0
    ? Math.floor(Number(meta.total))
    : 0;
  const currentPage = Math.floor(startOffset / pageSize) + 1;
  const totalPages = Math.ceil(total / pageSize);
  const hasPrevious = startOffset > 0;
  const hasNext = total > 0 ? currentPage < totalPages : Boolean(meta?.more);

  if (!hasPrevious && !hasNext) return '';

  const pageButtons = totalPages > 1
    ? Array.from({ length: Math.min(totalPages, 5) }, (_, index) => {
        const page = Math.max(1, Math.min(totalPages - 4, currentPage - 2)) + index;
        if (page > totalPages) return '';
        const active = page === currentPage;
        return `<button type="button" class="page-btn${active ? ' is-active' : ''}"
          data-page="${page}"${active ? ' aria-current="page"' : ''}>${page}</button>`;
      }).join('')
    : '';
  const rangeStart = total > 0 ? startOffset + 1 : 0;
  const rangeEnd = total > 0 ? Math.min(startOffset + pageSize, total) : startOffset + pageSize;
  const summary = total > 0
    ? `Menampilkan <strong>${rangeStart}–${rangeEnd}</strong> dari <strong>${total}</strong> negara (halaman <strong>${currentPage}</strong>${totalPages ? ` dari <strong>${totalPages}</strong>` : ''})`
    : `Halaman <strong>${currentPage}</strong>`;

  return `
    <nav class="pagination" aria-label="Navigasi halaman negara">
      <p class="pagination-info">${summary}</p>
      <div class="pagination-controls">
        <button type="button" class="pagination-btn" id="pagination-prev"
          data-page="${currentPage - 1}"${hasPrevious ? '' : ' disabled'}>◀ Sebelumnya</button>
        <div class="pagination-pages">${pageButtons}</div>
        <button type="button" class="pagination-btn" id="pagination-next"
          data-page="${currentPage + 1}"${hasNext ? '' : ' disabled'}>Berikutnya ▶</button>
      </div>
    </nav>`;
}
