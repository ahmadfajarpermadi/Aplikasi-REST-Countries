// Fitur 7 — Ekspor favorit + bagikan tautan.
// Dikerjakan oleh: Ahmad Fajar Permadi (ahmadfajarpermadi)
// Branch: feature/ekspor-favorit-bagikan
//
// - Ekspor: daftar negara favorit (Fitur 4) diunduh sebagai berkas CSV
//   yang bisa dibuka di Excel/Google Sheets.
// - Bagikan: tautan berisi daftar kunci favorit di hash URL
//   (#/daftar?fav=IDN,JPN). Penerima yang membuka tautan itu langsung
//   melihat daftar favorit yang sama (digabung ke favorit lokalnya).
// - Semua fungsi di sini murni (tanpa DOM) agar bisa diuji di Node;
//   unduhan berkas dan salin tautan ditangani app.js.

// Negara favorit dari katalog penuh, urut nama A-Z.
export function favoriteCountries(allCountries, favorites) {
  if (!Array.isArray(allCountries)) return [];
  const fav = favorites instanceof Set ? favorites : new Set();
  return allCountries
    .filter((c) => c && fav.has(c.detailKey))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'id'));
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  // Kutip sel yang mengandung koma, kutip ganda, atau baris baru (RFC 4180).
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const CSV_HEADER = [
  'nama',
  'nama_resmi',
  'kode_alpha3',
  'ibu_kota',
  'region',
  'subregion',
  'populasi',
  'bahasa',
  'mata_uang',
];

export function favoritesToCsv(countries) {
  const rows = (Array.isArray(countries) ? countries : []).map((c) => [
    c.name || '',
    c.officialName || '',
    c.alpha3 || c.detailKey || '',
    c.capital || '',
    c.region || '',
    c.subregion || '',
    typeof c.population === 'number' ? c.population : 0,
    (Array.isArray(c.languages) ? c.languages : []).map((l) => l.name).filter(Boolean).join('; '),
    (Array.isArray(c.currencies) ? c.currencies : [])
      .map((m) => (m.code ? `${m.code} (${m.name || m.code})` : m.name))
      .filter(Boolean)
      .join('; '),
  ]);
  return [CSV_HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// Hash tautan berbagi, mis. '#/daftar?fav=IDN,JPN'. Kunci diurutkan agar
// tautan yang sama selalu menghasilkan teks yang sama.
export function buildShareHash(favorites) {
  const keys = (favorites instanceof Set ? [...favorites] : [])
    .filter((k) => typeof k === 'string' && k.length > 0)
    .sort();
  if (!keys.length) return '#/daftar';
  return `#/daftar?fav=${keys.map(encodeURIComponent).join(',')}`;
}

export function buildShareUrl(baseUrl, favorites) {
  const base = String(baseUrl || '').split('#')[0];
  return base + buildShareHash(favorites);
}

// Baca daftar favorit dari hash tautan berbagi. Hash lain -> array kosong.
export function parseSharedFavorites(hash) {
  if (typeof hash !== 'string') return [];
  const match = hash.match(/^#\/daftar\?fav=([^&]+)$/);
  if (!match) return [];
  const keys = match[1]
    .split(',')
    .map((k) => {
      try {
        return decodeURIComponent(k).trim();
      } catch {
        return '';
      }
    })
    .filter((k) => k.length > 0);
  return [...new Set(keys)];
}
