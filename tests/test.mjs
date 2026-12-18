// Semua test aplikasi Jelajah Negara dalam satu file: logika fitur
// (kerangka awal + Fitur 2/4/7) dan test case Tugas Besar (slide 154-155).
// Dijalankan lewat `npm test`. Semua test memakai fixture lokal
// (tests/fixtures/countries.json) atau mock, jadi tidak butuh API key
// dan tidak memanggil API live.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDetailUrl,
  buildListUrl,
  fetchJson,
  getApiKey,
  hasRealKey,
  normalizeCountry,
  parseDetailResponse,
  parseListResponse,
} from '../js/api.js';
import {
  computeStats,
  flagImageUrl,
  formatNumber,
  sortCountries,
} from '../js/utils.js';
import { listHtml, paginationHtml } from '../js/feature-list.js';
import {
  filterBarHtml,
  filterCountriesByRegion,
  applyFilterAndSort,
  REGIONS,
  SORT_OPTIONS,
} from '../js/feature-filter.js';
import { detailHtml } from '../js/feature-detail.js';
import {
  loadFavorites,
  saveFavorites,
  statsHtml,
  toggleFavorite,
} from '../js/feature-favorites.js';
import { coordinatesFor, COUNTRY_COORDINATES } from '../js/country-coordinates.js';
import { centroid, phiForLocation } from '../js/feature-globe.js';
import {
  favoriteCountries,
  favoritesToCsv,
  buildShareHash,
  buildShareUrl,
  parseSharedFavorites,
} from '../js/feature-export.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/countries.json', import.meta.url), 'utf-8'),
);

const tests = [];
function test(name, fn) {
  tests.push([name, fn]);
}

// =====================================================================
// Bagian 1: logika fitur
// =====================================================================

// --- Parsing + normalisasi (data fixture asli) ---
test('parseListResponse fixture: 9 negara + meta total 254', () => {
  const { countries, meta } = parseListResponse(fixture.list_response);
  assert.equal(countries.length, 9);
  assert.equal(meta.total, 254);
});

test('parseDetailResponse Indonesia: nama, ibu kota, kode, populasi', () => {
  const c = parseDetailResponse(fixture.detail_idn_response);
  assert.equal(c.name, 'Indonesia');
  assert.equal(c.capital, 'Jakarta');
  assert.equal(c.alpha3, 'IDN');
  assert.equal(c.region, 'Asia');
  assert.equal(c.population, 290125073);
});

test('normalizeCountry record kosong: default aman, bukan undefined', () => {
  const c = normalizeCountry({});
  assert.equal(c.name, 'Tanpa nama');
  assert.equal(c.population, 0);
  assert.deepEqual(c.languages, []);
  assert.equal(c.detailKey, '');
});

test('parseListResponse bentuk salah: throw', () => {
  assert.throws(() => parseListResponse({}), /Format respons/);
});

// --- URL builder ---
test('buildListUrl memuat q, region, limit, offset', () => {
  const url = buildListUrl({ q: 'indo', region: 'Asia', limit: 25, offset: 0 });
  assert.match(url, /q=indo/);
  assert.match(url, /region=Asia/);
  assert.match(url, /limit=25/);
  assert.match(url, /response_fields=/);
});

test('buildListUrl memuat subregion (untuk filter Asia Tenggara dkk.)', () => {
  const url = buildListUrl({ region: 'Asia', subregion: 'South-Eastern Asia', limit: 25, offset: 0 });
  assert.match(url, /region=Asia/);
  assert.match(url, /subregion=South-Eastern\+Asia/); // URLSearchParams mengode spasi jadi '+'
});

test('buildDetailUrl kode alpha-3 vs nama', () => {
  assert.match(buildDetailUrl('IDN'), /codes\.alpha_3\/IDN/);
  assert.match(buildDetailUrl('Indonesia'), /names\.common\/Indonesia/);
});

// --- Utilitas ---
test('formatNumber id-ID: 290125073 -> 290.125.073', () => {
  assert.equal(formatNumber(290125073), '290.125.073');
});

test('flagImageUrl: url_png, fallback CDN, kosong', () => {
  assert.equal(flagImageUrl({ flagPng: 'https://x/y.png', alpha2: 'ID' }), 'https://x/y.png');
  assert.equal(
    flagImageUrl({ flagPng: '', alpha2: 'ID' }),
    'https://flags.restcountries.com/v5/w320/id.png',
  );
  assert.equal(flagImageUrl({ flagPng: '', alpha2: '' }), '');
});

test('sortCountries: nama A-Z dan populasi terbanyak', () => {
  const { countries } = parseListResponse(fixture.list_response);
  const byName = sortCountries(countries, 'nama-az');
  assert.equal(byName[0].name, 'Abkhazia');
  const byPop = sortCountries(countries, 'populasi-desc');
  assert.equal(byPop[0].name, 'Algeria');
});

test('computeStats: total, dimuat, favorit', () => {
  const { countries, meta } = parseListResponse(fixture.list_response);
  const s = computeStats(meta, countries, new Set());
  assert.equal(s.total, 254);
  assert.equal(s.loaded, 9);
  assert.equal(s.favoriteCount, 0);
  assert.equal(s.mostPopulous.name, 'Algeria');
});

// --- Fitur 1: Daftar, pencarian & pagination sudah jadi ---
// (Dulu test ini menegaskan penanda TODO; Fitur 1 kini terimplementasi di
// js/feature-list.js, jadi test diperbarui. Test lanjutan Fitur 1 ada di
// Bagian 2 file ini.)
test('Fitur 1: listHtml merender daftar negara (bukan TODO)', () => {
  const { countries } = parseListResponse(fixture.list_response);
  const html = listHtml(countries, new Set());
  assert.doesNotMatch(html, /TODO Fitur 1/);
  assert.match(html, /Afghanistan/);
  assert.match(html, /Cari negara/);
});

test('Fitur 3: detailHtml merender halaman detail (bukan TODO)', () => {
  const html = detailHtml(
    {
      name: 'Indonesia',
      officialName: 'Republik Indonesia',
      alpha2: 'ID',
      alpha3: 'IDN',
      detailKey: 'IDN',
      capital: 'Jakarta',
      capitals: ['Jakarta'],
      population: 290125073,
      areaKm: 1904569,
      region: 'Asia',
      subregion: 'South-Eastern Asia',
      languages: [{ name: 'Bahasa Indonesia', nativeName: 'Bahasa Indonesia' }],
      currencies: [{ code: 'IDR', name: 'Rupiah', symbol: 'Rp' }],
      borders: ['MYS'],
      timezones: ['UTC+07:00'],
      continents: ['Asia'],
      callingCodes: ['+62'],
      flagPng: '',
      emoji: '🇮🇩',
    },
    false,
  );
  assert.match(html, /Indonesia/);
  assert.match(html, /Jakarta/);
  assert.match(html, /290\.125\.073/);
  assert.match(html, /Tambah ke Favorit/);
  assert.doesNotMatch(html, /TODO Fitur 3/);
});

// --- Fitur 2: Filter Region & Sorting (Johannes Rivano) ---
test('Fitur 2: konstanta region & sort options lengkap', () => {
  assert.ok(REGIONS.includes('Asia'));
  assert.ok(REGIONS.includes('Europe'));
  assert.ok(REGIONS.includes('Africa'));
  assert.ok(REGIONS.includes('Americas'));
  assert.ok(REGIONS.includes('Oceania'));
  assert.ok(REGIONS.includes('Antarctic'));
  assert.equal(SORT_OPTIONS.length, 4);
});

test('Fitur 2: filterBarHtml menghasilkan select region dan select sorting lengkap', () => {
  const html = filterBarHtml();
  assert.ok(html.includes('id="filter-region"'));
  assert.ok(html.includes('id="sort-select"'));
  assert.ok(html.includes('Semua Region'));
  for (const reg of REGIONS) {
    assert.ok(html.includes(`value="${reg}"`));
  }
  for (const opt of SORT_OPTIONS) {
    assert.ok(html.includes(`value="${opt.value}"`));
  }
});

test('Fitur 2: filterBarHtml menandai opsi terpilih sesuai state & menampilkan reset', () => {
  const html = filterBarHtml({ region: 'Asia', sort: 'populasi-desc' });
  assert.ok(html.includes('value="Asia" selected'));
  assert.ok(html.includes('value="populasi-desc" selected'));
  assert.ok(html.includes('id="filter-reset-btn"'));
});

test('Fitur 2: filterCountriesByRegion memfilter daftar berdasarkan region', () => {
  const sample = [
    { name: 'Indonesia', region: 'Asia' },
    { name: 'Jepang', region: 'Asia' },
    { name: 'Jerman', region: 'Europe' },
  ];
  const asia = filterCountriesByRegion(sample, 'Asia');
  assert.equal(asia.length, 2);
  const europe = filterCountriesByRegion(sample, 'Europe');
  assert.equal(europe.length, 1);
  assert.equal(europe[0].name, 'Jerman');
  const all = filterCountriesByRegion(sample, '');
  assert.equal(all.length, 3);
});

test('Fitur 2: applyFilterAndSort memfilter dan mengurutkan secara berurutan', () => {
  const sample = [
    { name: 'Vietnam', region: 'Asia', population: 98000000 },
    { name: 'Indonesia', region: 'Asia', population: 275000000 },
    { name: 'Prancis', region: 'Europe', population: 67000000 },
  ];
  const res = applyFilterAndSort(sample, { region: 'Asia', sort: 'nama-az' });
  assert.equal(res.length, 2);
  assert.equal(res[0].name, 'Indonesia');
  assert.equal(res[1].name, 'Vietnam');

  const resPop = applyFilterAndSort(sample, { region: 'Asia', sort: 'populasi-desc' });
  assert.equal(resPop[0].name, 'Indonesia');
  assert.equal(resPop[1].name, 'Vietnam');
});

// --- Fitur 4: Favorit + Statistik (Ahmad Fajar Permadi) ---
test('Fitur 4: loadFavorites awal kosong (tanpa localStorage di Node)', () => {
  const fav = loadFavorites();
  assert.ok(fav instanceof Set);
  assert.equal(fav.size, 0);
});

test('Fitur 4: toggleFavorite menambah lalu menghapus, tanpa mengubah Set asal', () => {
  const fav = new Set(['IDN']);
  const added = toggleFavorite(fav, 'JPN');
  assert.equal(added.size, 2);
  assert.ok(added.has('IDN') && added.has('JPN'));
  assert.equal(fav.size, 1); // Set asal tidak berubah
  const removed = toggleFavorite(added, 'IDN');
  assert.equal(removed.size, 1);
  assert.ok(!removed.has('IDN') && removed.has('JPN'));
  assert.equal(toggleFavorite(fav, '').size, 1); // kunci kosong diabaikan
});

test('Fitur 4: saveFavorites tidak throw tanpa localStorage (Node)', () => {
  assert.doesNotThrow(() => saveFavorites(new Set(['IDN', 'JPN'])));
});

test('Fitur 4: statsHtml merender total, ditampilkan, favorit, terpadat', () => {
  const { countries, meta } = parseListResponse(fixture.list_response);
  const stats = computeStats(meta, countries, new Set(['IDN', 'JPN']));
  const html = statsHtml(stats, false);
  assert.match(html, /Total negara: <strong>254<\/strong>/);
  assert.match(html, /Ditampilkan: <strong>9<\/strong>/);
  assert.match(html, /Favorit: <strong>2<\/strong>/);
  assert.match(html, /Terpadat: <strong>Algeria/);
  assert.doesNotMatch(html, /TODO Fitur 4/);
  const demoHtml = statsHtml(stats, true);
  assert.match(demoHtml, /Mode Demo/);
});

// --- Globe: koordinat + matematika proyeksi ---
test('Globe: coordinatesFor mengembalikan koordinat & null untuk kode tak dikenal', () => {
  assert.deepEqual(coordinatesFor('ID'), [-6.2088, 106.8456]);
  assert.deepEqual(coordinatesFor('id'), [-6.2088, 106.8456]);
  assert.equal(coordinatesFor('XX'), null);
  assert.equal(coordinatesFor(''), null);
  assert.equal(Object.keys(COUNTRY_COORDINATES).length, 250);
});

test('Globe: centroid dua negara berada di antara keduanya', () => {
  const c = centroid([
    [-6.2088, 106.8456],
    [3.139, 101.6869],
  ]);
  assert.ok(c[0] > -6.21 && c[0] < 3.14);
  assert.ok(c[1] > 101.68 && c[1] < 106.85);
  assert.equal(centroid([]), null);
});

test('Globe: phiForLocation memusatkan titik di tengah (sisi depan)', () => {
  const phi = phiForLocation([-6.2088, 106.8456]);
  assert.ok(Number.isFinite(phi));
  assert.ok(phi >= 0 && phi <= Math.PI * 2);
});


// --- Fitur 7: ekspor favorit + bagikan tautan ---
test('Fitur 7: favoriteCountries menyaring favorit dan mengurutkan nama', () => {
  const all = [
    { name: 'Jepang', detailKey: 'JPN' },
    { name: 'Indonesia', detailKey: 'IDN' },
    { name: 'Malaysia', detailKey: 'MYS' },
  ];
  const fav = favoriteCountries(all, new Set(['JPN', 'IDN']));
  assert.deepEqual(fav.map((c) => c.detailKey), ['IDN', 'JPN']);
  assert.deepEqual(favoriteCountries(null, new Set(['IDN'])), []);
  assert.deepEqual(favoriteCountries(all, null), []);
});

test('Fitur 7: favoritesToCsv header + baris + escape koma/kutip', () => {
  const csv = favoritesToCsv([
    {
      name: 'Indonesia',
      officialName: 'Republic of Indonesia',
      alpha3: 'IDN',
      detailKey: 'IDN',
      capital: 'Jakarta',
      region: 'Asia',
      subregion: 'South-eastern Asia',
      population: 290125073,
      languages: [{ name: 'Indonesian' }],
      currencies: [{ code: 'IDR', name: 'Indonesian rupiah' }],
    },
    { name: 'Negara, "Kutip"', detailKey: 'XXX', population: 10, languages: [], currencies: [] },
  ]);
  const lines = csv.trimEnd().split('\r\n');
  assert.equal(lines[0], 'nama,nama_resmi,kode_alpha3,ibu_kota,region,subregion,populasi,bahasa,mata_uang');
  assert.match(lines[1], /^Indonesia,Republic of Indonesia,IDN,Jakarta,Asia,South-eastern Asia,290125073,Indonesian,IDR \(Indonesian rupiah\)$/);
  assert.match(lines[2], /^"Negara, ""Kutip""",,XXX,,,,10,,$/);
  assert.equal(favoritesToCsv([]).trimEnd().split('\r\n').length, 1);
});

test('Fitur 7: buildShareHash/buildShareUrl urut dan kosong aman', () => {
  assert.equal(buildShareHash(new Set(['JPN', 'IDN'])), '#/daftar?fav=IDN,JPN');
  assert.equal(buildShareHash(new Set()), '#/daftar');
  assert.equal(
    buildShareUrl('https://contoh.github.io/app/#/daftar', new Set(['IDN'])),
    'https://contoh.github.io/app/#/daftar?fav=IDN',
  );
});

test('Fitur 7: parseSharedFavorites membaca hash berbagi saja', () => {
  assert.deepEqual(parseSharedFavorites('#/daftar?fav=IDN,JPN'), ['IDN', 'JPN']);
  assert.deepEqual(parseSharedFavorites('#/daftar?fav=IDN,IDN'), ['IDN']);
  assert.deepEqual(parseSharedFavorites('#/daftar'), []);
  assert.deepEqual(parseSharedFavorites('#/detail/IDN'), []);
  assert.deepEqual(parseSharedFavorites(''), []);
  assert.deepEqual(parseSharedFavorites(null), []);
});

// =====================================================================
// Bagian 2: Tugas Besar (slide 154-155): 5 test case wajib + tambahan
// =====================================================================

// --- Slide 154a: file exist -------------------------------------------
test('a. File exist: semua file inti proyek ada', () => {
  const files = [
    'index.html',
    'package.json',
    'js/app.js',
    'js/api.js',
    'js/utils.js',
    'js/feature-list.js',
    'js/feature-filter.js',
    'js/feature-detail.js',
    'js/feature-favorites.js',
    'js/feature-globe.js',
    'js/country-coordinates.js',
    'js/config.example.js',
    'tests/fixtures/countries.json',
  ];
  for (const f of files) {
    assert.ok(existsSync(join(root, f)), `file hilang: ${f}`);
  }
});

// --- Slide 154b: valid syntax ------------------------------------------
test('b. Valid syntax: semua file JS lolos node --check', () => {
  const jsFiles = [
    'js/api.js',
    'js/utils.js',
    'js/feature-list.js',
    'js/feature-filter.js',
    'js/feature-detail.js',
    'js/feature-favorites.js',
    'js/app.js',
    'js/country-coordinates.js',
    'js/feature-globe.js',
    'tests/test.mjs',
  ];
  for (const f of jsFiles) {
    execFileSync(process.execPath, ['--check', join(root, f)], { stdio: 'pipe' });
  }
});

// --- Slide 154c: API Key tidak boleh kosong -----------------------------
test('c. API Key tidak boleh kosong: key dummy diterima, kosong/placeholder ditolak', () => {
  const savedWindow = globalThis.window;
  try {
    globalThis.window = { RESTCOUNTRIES_API_KEY: 'dummy-key-123' };
    assert.equal(getApiKey(), 'dummy-key-123');
    assert.equal(hasRealKey(), true);
    globalThis.window = { RESTCOUNTRIES_API_KEY: '' };
    assert.equal(hasRealKey(), false);
    globalThis.window = { RESTCOUNTRIES_API_KEY: 'ISI_API_KEY_ANDA_DI_SINI' };
    assert.equal(hasRealKey(), false);
    globalThis.window = { RESTCOUNTRIES_API_KEY: '   ' };
    assert.equal(hasRealKey(), false);
  } finally {
    if (savedWindow === undefined) delete globalThis.window;
    else globalThis.window = savedWindow;
  }
});

// --- Slide 154d: valid JSON response ------------------------------------
test('d. Valid JSON response: fixture ter-parse, JSON rusak ditolak', () => {
  const { countries, meta } = parseListResponse(fixture.list_response);
  assert.equal(countries.length, 9);
  assert.equal(meta.total, 254);
  assert.throws(() => parseListResponse({}), /Format respons/);
  assert.throws(() => parseListResponse({ data: {} }), /Format respons/);
  assert.throws(
    () => parseListResponse({ data: { objects: 'bukan-array' } }),
    /Format respons/,
  );
});

test('d. Valid JSON response: array kosong -> daftar kosong, total 0', () => {
  const { countries, meta } = parseListResponse({
    data: {
      objects: [],
      meta: { total: 0, count: 0, limit: 25, offset: 0, more: false },
    },
  });
  assert.deepEqual(countries, []);
  assert.equal(meta.total, 0);
});

// --- Slide 154e: Response Code harus 200 --------------------------------
test('e. Response Code 200: fetchJson memproses 200 dan menolak 401/404/429', async () => {
  const savedFetch = globalThis.fetch;
  try {
    const okBody = { data: { objects: [], meta: { total: 0 } } };
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => okBody,
    });
    assert.deepEqual(await fetchJson('https://contoh.test/x'), okBody);
    globalThis.fetch = async () => ({
      ok: false,
      status: 404,
      json: async () => ({}),
    });
    await assert.rejects(() => fetchJson('https://contoh.test/x'), /Tidak ditemukan \(404\)/);
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      json: async () => ({}),
    });
    await assert.rejects(() => fetchJson('https://contoh.test/x'), /API key tidak dikenal/);
    globalThis.fetch = async () => ({
      ok: false,
      status: 429,
      json: async () => ({}),
    });
    await assert.rejects(
      () => fetchJson('https://contoh.test/x'),
      /Terlalu banyak permintaan/,
    );
  } finally {
    globalThis.fetch = savedFetch;
  }
});

// --- Tambahan: Fitur 1 — daftar, pencarian, pagination -------------------
test('Fitur 1: listHtml merender kartu negara + form pencarian (bukan TODO)', () => {
  const { countries } = parseListResponse(fixture.list_response);
  const html = listHtml(countries, new Set());
  assert.doesNotMatch(html, /TODO Fitur 1/);
  assert.match(html, /Afghanistan/);
  assert.match(html, /Cari negara/);
  assert.match(html, /country-search/);
});

test('Fitur 1: listHtml daftar kosong -> pesan tidak ditemukan + form tetap ada', () => {
  const html = listHtml([], new Set());
  assert.match(html, /Tidak ada negara yang ditemukan/);
  assert.match(html, /Cari negara/);
});

test('Fitur 1: listHtml menampilkan nilai pencarian (query) di input', () => {
  const { countries } = parseListResponse(fixture.list_response);
  const html = listHtml(countries, new Set(), { query: 'indo' });
  assert.match(html, /value="indo"/);
});

test('Fitur 1: listHtml meng-escape HTML di nama negara (cegah XSS)', () => {
  const evil = [
    {
      name: '<script>alert(1)</script>',
      detailKey: 'XXX',
      region: 'Asia',
      capital: 'X',
      population: 1,
      alpha3: 'XXX',
      flagPng: '',
      emoji: '',
    },
  ];
  const html = listHtml(evil, new Set());
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;/);
});

test('Fitur 1: listHtml menandai negara favorit', () => {
  const { countries } = parseListResponse(fixture.list_response);
  const html = listHtml(countries, new Set(['AFG']));
  assert.match(html, /is-fav/);
  assert.match(html, /★ Favorit/);
});

test('Fitur 1: paginationHtml menghitung halaman dari total (254/25 = 11 halaman)', () => {
  const html = paginationHtml({ total: 254, more: true }, 0, 25);
  assert.match(html, /halaman <strong>1<\/strong> dari <strong>11<\/strong>/);
  assert.match(html, /Berikutnya/);
  assert.match(html, /id="pagination-prev"[^>]*disabled/);
});

test('Fitur 1: paginationHtml halaman 2 punya tombol Sebelumnya aktif', () => {
  const html = paginationHtml({ total: 254, more: true }, 25, 25);
  assert.match(html, /halaman <strong>2<\/strong> dari <strong>11<\/strong>/);
  assert.doesNotMatch(html, /id="pagination-prev"[^>]*disabled/);
});

test('Fitur 1: paginationHtml tanpa halaman lain -> string kosong', () => {
  assert.equal(paginationHtml({}, 0, 25), '');
  assert.equal(paginationHtml({ total: 10, more: false }, 0, 25), '');
});

// --- Tambahan: data, filter, detail, statistik --------------------------
test('Data: normalizeCountry field sebagian hilang -> default aman', () => {
  const c = normalizeCountry({ names: { common: 'Narnia' } });
  assert.equal(c.name, 'Narnia');
  assert.equal(c.capital, '');
  assert.equal(c.population, 0);
  assert.deepEqual(c.languages, []);
  assert.equal(c.detailKey, 'Narnia');
});

test('Fitur 2: filter region tidak dikenal -> daftar kosong', () => {
  const sample = [{ name: 'Indonesia', region: 'Asia' }];
  assert.deepEqual(filterCountriesByRegion(sample, 'Atlantis'), []);
});

test('Fitur 3: detailHtml meng-escape HTML di nama negara (cegah XSS)', () => {
  const evil = {
    name: '<script>alert(1)</script>',
    officialName: '',
    alpha2: '',
    alpha3: 'XXX',
    detailKey: 'XXX',
    capital: '',
    capitals: [],
    population: 0,
    areaKm: 0,
    region: '',
    subregion: '',
    languages: [],
    currencies: [],
    borders: [],
    timezones: [],
    continents: [],
    callingCodes: [],
    flagPng: '',
    emoji: '',
  };
  const html = detailHtml(evil, false);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;/);
});

test('Fitur 3: detail tanpa ibu kota/bahasa tetap render (default -)', () => {
  const minimal = {
    name: 'Narnia',
    officialName: '',
    alpha2: '',
    alpha3: 'NAR',
    detailKey: 'NAR',
    capital: '',
    capitals: [],
    population: 0,
    areaKm: 0,
    region: '',
    subregion: '',
    languages: [],
    currencies: [],
    borders: [],
    timezones: [],
    continents: [],
    callingCodes: [],
    flagPng: '',
    emoji: '',
  };
  const html = detailHtml(minimal, false);
  assert.match(html, /Narnia/);
  assert.doesNotMatch(html, /undefined/);
});

test('Fitur 4: computeStats menghitung favoriteCount', () => {
  const { countries, meta } = parseListResponse(fixture.list_response);
  const s = computeStats(meta, countries, new Set(['IDN', 'JPN']));
  assert.equal(s.favoriteCount, 2);
});

// --- Jalankan berurutan (mendukung test sync dan async) ------------------
let passed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    passed += 1;
    console.log(`  OK     ${name}`);
  } catch (err) {
    console.error(`  GAGAL  ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

console.log(`\nHasil: ${passed} lolos`);
