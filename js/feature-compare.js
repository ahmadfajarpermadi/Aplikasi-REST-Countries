// Fitur Bandingkan 2 Negara (branch feature/bandingkan-negara)
// Dikerjakan oleh: Muhammad Dzulhilmi
import { escapeHtml, formatNumber, formatAreaKm, flagImageUrl } from './utils.js';

function formatList(items, formatter) {
  if (!Array.isArray(items) || items.length === 0) return '-';
  return items.map(formatter).join(', ');
}

function renderCountryOptions(countries, selectedKey) {
  const placeholder = '<option value="">-- Pilih Negara --</option>';
  const sorted = [...countries].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const options = sorted.map((c) => {
    const key = c.detailKey || c.alpha3 || c.name;
    const selected = key === selectedKey ? 'selected' : '';
    return `<option value="${escapeHtml(key)}" ${selected}>${escapeHtml(c.name)}</option>`;
  });
  return placeholder + options.join('');
}

function renderCompareColumn(country, label) {
  if (!country) {
    return `
      <div class="card" style="text-align: center; color: #55606e; padding: 2.5rem 1rem;">
        <p style="margin: 0;">Pilih <strong>${escapeHtml(label)}</strong> pada dropdown di atas untuk melihat perbandingan.</p>
      </div>
    `;
  }

  const flagSrc = flagImageUrl(country);
  const flagEl = flagSrc
    ? `<img src="${escapeHtml(flagSrc)}" alt="Bendera ${escapeHtml(country.name)}" class="card-flag" style="max-height: 160px; object-fit: cover;">`
    : `<div class="card-flag card-flag--empty">${escapeHtml(country.emoji || '🏳️')}</div>`;

  const capitals = Array.isArray(country.capitals) && country.capitals.length > 0
    ? escapeHtml(country.capitals.join(', '))
    : escapeHtml(country.capital || '-');

  const languages = formatList(country.languages, (l) => {
    const native = l.nativeName && l.nativeName !== l.name ? ` (${escapeHtml(l.nativeName)})` : '';
    return `${escapeHtml(l.name)}${native}`;
  });

  const currencies = formatList(country.currencies, (cur) => {
    const code = cur.code ? ` (${escapeHtml(cur.code)})` : '';
    const symbol = cur.symbol ? ` — ${escapeHtml(cur.symbol)}` : '';
    return `${escapeHtml(cur.name || cur.code)}${code}${symbol}`;
  });

  return `
    <article class="card">
      ${flagEl}
      <h3 style="margin: 0.75rem 0 0.2rem; font-size: 1.2rem;">${escapeHtml(country.name)}</h3>
      <p class="muted" style="margin: 0 0 0.8rem; font-size: 0.88rem;">${escapeHtml(country.officialName || country.region || '-')}</p>
      <table class="facts" style="margin: 0;">
        <tbody>
          <tr>
            <th>Populasi</th>
            <td><strong>${formatNumber(country.population)}</strong> jiwa</td>
          </tr>
          <tr>
            <th>Luas Wilayah</th>
            <td><strong>${formatAreaKm(country.areaKm)}</strong></td>
          </tr>
          <tr>
            <th>Ibu Kota</th>
            <td>${capitals}</td>
          </tr>
          <tr>
            <th>Bahasa</th>
            <td>${languages}</td>
          </tr>
          <tr>
            <th>Mata Uang</th>
            <td>${currencies}</td>
          </tr>
        </tbody>
      </table>
    </article>
  `;
}

function renderDiffHighlight(c1, c2) {
  if (!c1 || !c2) return '';

  const popDiff = Math.abs((c1.population || 0) - (c2.population || 0));
  const morePop = (c1.population || 0) >= (c2.population || 0) ? c1.name : c2.name;

  const areaDiff = Math.abs((c1.areaKm || 0) - (c2.areaKm || 0));
  const largerArea = (c1.areaKm || 0) >= (c2.areaKm || 0) ? c1.name : c2.name;

  return `
    <div class="stats" style="margin-top: 1rem; justify-content: space-between;">
      <span>📊 <strong>Populasi lebih besar:</strong> ${escapeHtml(morePop)} (selisih ${formatNumber(popDiff)} jiwa)</span>
      <span>🗺️ <strong>Wilayah lebih luas:</strong> ${escapeHtml(largerArea)} (selisih ${formatAreaKm(areaDiff)})</span>
    </div>
  `;
}

export function compareHtml(countries = [], countryA = null, countryB = null, keyA = '', keyB = '') {
  return `
    <section class="compare-view">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.8rem;">
        <a href="#/daftar" class="back" id="compare-back-btn" style="margin: 0;">← Kembali ke Daftar Negara</a>
        <span class="demo-badge">⚖️ Perbandingan 2 Negara</span>
      </div>

      <div class="filter-bar">
        <div class="filter-group" style="flex: 1 1 220px;">
          <label for="compare-select-a" class="filter-label">Negara 1:</label>
          <select id="compare-select-a" class="filter-select" style="width: 100%;">
            ${renderCountryOptions(countries, keyA)}
          </select>
        </div>

        <div class="filter-group" style="flex: 1 1 220px;">
          <label for="compare-select-b" class="filter-label">Negara 2:</label>
          <select id="compare-select-b" class="filter-select" style="width: 100%;">
            ${renderCountryOptions(countries, keyB)}
          </select>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 1rem;">
        ${renderCompareColumn(countryA, 'Negara 1')}
        ${renderCompareColumn(countryB, 'Negara 2')}
      </div>

      ${renderDiffHighlight(countryA, countryB)}
    </section>
  `;
}