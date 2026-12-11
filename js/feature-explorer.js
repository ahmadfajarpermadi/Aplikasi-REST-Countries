import { escapeHtml, flagImageUrl } from './utils.js';

const norm = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();

export function explorerHtml() {
  return `<header class="explorer-heading"><p class="explorer-eyebrow">COUNTRY EXPLORER</p><h1>Jelajahi negara berdasarkan bahasa atau mata uang</h1><p>Pilih bahasa atau mata uang untuk melihat negara yang menggunakannya.</p></header>
    <div class="explorer-tabs" role="tablist" aria-label="Jenis pencarian">
      <button type="button" class="explorer-tab is-active" role="tab" aria-selected="true" data-kind="language">Bahasa</button>
      <button type="button" class="explorer-tab" role="tab" aria-selected="false" data-kind="currency">Mata uang</button>
    </div>
    <section class="explorer-search"><label id="explorer-label" for="explorer-input">Cari bahasa</label>
      <div class="explorer-input-wrap"><span aria-hidden="true">⌕</span><input id="explorer-input" type="search" placeholder="Search language..." autocomplete="off" aria-autocomplete="list" aria-controls="explorer-suggestions"><button type="button" id="explorer-clear" aria-label="Hapus pencarian" hidden>×</button></div>
      <div id="explorer-suggestions" class="explorer-suggestions" role="listbox" hidden></div>
    </section><div id="explorer-results" aria-live="polite"><div class="explorer-empty">Mulai dengan mencari bahasa atau mata uang.</div></div>`;
}

export function bindExplorer(root, countries, onCountry) {
  let kind = 'language'; let selected = null; let query = '';
  const input = root.querySelector('#explorer-input');
  const suggestions = root.querySelector('#explorer-suggestions');
  const results = root.querySelector('#explorer-results');
  const clear = root.querySelector('#explorer-clear');
  const options = () => {
    const map = new Map();
    for (const country of countries) for (const item of (kind === 'language' ? country.languages : country.currencies)) {
      const name = item.name || ''; const code = kind === 'currency' ? item.code : '';
      if (!name) continue;
      const id = norm(name + code);
      if (!map.has(id)) map.set(id, { name, code, symbol: item.symbol || '' });
    }
    return [...map.values()].sort((a,b) => a.name.localeCompare(b.name));
  };
  const matching = (country) => (kind === 'language' ? country.languages : country.currencies)
    .filter((item) => norm(item.name) === norm(selected.name) && (kind === 'language' || item.code === selected.code));
  const render = () => {
    clear.hidden = !input.value;
    const found = options().filter((item) => !query || norm(`${item.name} ${item.code} ${item.symbol}`).includes(norm(query))).slice(0, 8);
    suggestions.innerHTML = found.map((item, i) => `<button type="button" role="option" class="explorer-suggestion" data-index="${i}">${escapeHtml(item.name)}${item.code ? ` <span>${escapeHtml(item.code)}</span>` : ''}${item.symbol ? ` <span>${escapeHtml(item.symbol)}</span>` : ''}</button>`).join('');
    suggestions.hidden = !query || !found.length || Boolean(selected);
    suggestions._options = found;
    if (!selected) { results.innerHTML = `<div class="explorer-empty">${query ? 'Pilih salah satu rekomendasi untuk melihat negara.' : 'Mulai dengan mencari bahasa atau mata uang.'}</div>`; return; }
    const matched = countries.filter((country) => matching(country).length).sort((a,b) => a.name.localeCompare(b.name));
    const title = kind === 'language' ? selected.name : `${selected.name} (${selected.code})`;
    const currencyFallback = kind === 'currency' && selected.symbol ? ` · ${selected.symbol}` : '';
    results.innerHTML = `<div class="explorer-result-heading"><div><p class="explorer-eyebrow">HASIL PENCARIAN</p><h2>${kind === 'language' ? 'Negara yang menggunakan' : 'Negara dengan mata uang'} ${escapeHtml(title)}</h2></div><strong>${matched.length} ${matched.length === 1 ? 'Country' : 'Countries'} Found</strong></div>${matched.length ? `<div class="explorer-grid">${matched.map((country) => {
      const info = matching(country); const details = kind === 'language' ? info.map((item) => item.name).join(', ') : info.map((item) => `${item.name} (${item.code})${item.symbol ? ` · ${item.symbol}` : ''}`).join(', ');
      const flag = flagImageUrl(country);
      return `<button type="button" class="explorer-country" data-country="${escapeHtml(country.detailKey)}"><span class="explorer-flag">${flag ? `<img src="${escapeHtml(flag)}" alt="" loading="lazy">` : escapeHtml(country.emoji || '🌐')}</span><span class="explorer-country-copy"><strong>${escapeHtml(country.name)}</strong><span>${escapeHtml(country.alpha2 || country.alpha3 || 'Kode tidak tersedia')}</span><small>${escapeHtml(details + currencyFallback)}</small></span><span class="explorer-arrow" aria-hidden="true">↗</span></button>`;
    }).join('')}</div>` : '<div class="explorer-empty">Tidak ada negara yang cocok dengan pilihan ini.</div>'}`;
  };
  root.querySelector('.explorer-tabs').addEventListener('click', (event) => {
    const button = event.target.closest('[data-kind]'); if (!button) return;
    kind = button.dataset.kind; selected = null; query = ''; input.value = ''; input.placeholder = kind === 'language' ? 'Search language...' : 'Search currency...';
    root.querySelectorAll('.explorer-tab').forEach((tab) => { const active = tab === button; tab.classList.toggle('is-active', active); tab.setAttribute('aria-selected', String(active)); });
    root.querySelector('#explorer-label').textContent = kind === 'language' ? 'Cari bahasa' : 'Cari mata uang'; render();
  });
  input.addEventListener('input', () => { query = input.value; selected = null; render(); });
  input.addEventListener('keydown', (event) => { if (event.key === 'Escape') { input.value = ''; query = ''; selected = null; render(); } });
  suggestions.addEventListener('click', (event) => { const button = event.target.closest('[data-index]'); if (!button) return; selected = suggestions._options[Number(button.dataset.index)]; query = selected.name; input.value = kind === 'currency' ? `${selected.name} (${selected.code})` : selected.name; render(); });
  clear.addEventListener('click', () => { selected = null; query = ''; input.value = ''; input.focus(); render(); });
  results.addEventListener('click', (event) => { const card = event.target.closest('[data-country]'); if (card) onCountry(card.dataset.country); });
  render();
}
