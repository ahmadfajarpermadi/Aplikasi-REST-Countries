// Uji Tugas Besar (slide 154-155): 5 test case wajib + tambahan.
// Dijalankan lewat `npm test` bersama tests/test-logic.mjs.
// Semua test memakai fixture lokal (tests/fixtures/countries.json) atau mock,
// jadi tidak butuh API key dan tidak memanggil API live.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchJson,
  getApiKey,
  hasRealKey,
  normalizeCountry,
  parseListResponse,
} from '../js/api.js';
import { listHtml, paginationHtml } from '../js/feature-list.js';
import { filterCountriesByRegion } from '../js/feature-filter.js';
import { detailHtml } from '../js/feature-detail.js';
import { computeStats } from '../js/utils.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/countries.json', import.meta.url), 'utf-8'),
);

const tests = [];
function test(name, fn) {
  tests.push([name, fn]);
}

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
    'tests/test-logic.mjs',
    'tests/test-tugas-besar.mjs',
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
