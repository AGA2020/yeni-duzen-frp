// v4.60: BİRLİKLER sekmesi — krokideki jetonların listesi (sağ sekmeler).
// Satıra tıklamak jetonu krokide seçer ve küçük kartını açar; sekme kendiliğinden değişmez.
// Sis köprüde uygulanır (bridge/server/fog.mjs): görülmeyen düşman tarayıcıya hiç gelmez, burada da listelenmez.
import { $, escapeHtml } from './dom.js';
import { app } from './state.js';
import { resolveTacticalActors } from './tactical-svg.js';
import { groupUnits } from './token-layout.js';

function unitRowHtml(row, selectedId) {
  const bits = [];
  if (row.hp !== null && row.maxHp !== null) bits.push(`<span class="unit-hp">${row.hp}/${row.maxHp}</span>`);
  if (row.cover) bits.push(`<span title="${row.cover === 'full' ? 'Tam siper' : 'Yarım siper'}">🧱</span>`);
  if (row.distM !== null) bits.push(`<span class="unit-dist mono">~${row.distM} m</span>`);
  const cls = ['unit-row', row.id === selectedId ? 'is-selected' : '', row.alive ? '' : 'is-down', row.suspicious ? 'is-suspicious' : ''].filter(Boolean).join(' ');
  const name = `${escapeHtml(row.label)}${row.isMe ? ' <span class="badge amber">SEN</span>' : ''}${row.alive ? '' : ' <span class="unit-down">✖</span>'}`;
  return `<button type="button" class="${cls}" data-unit-id="${escapeHtml(row.id)}"><span class="unit-name">${name}</span><span class="unit-meta">${bits.join('')}</span></button>`;
}

export function buildUnitsHtml(tm, actors, selectedId) {
  if (!tm) return '<div class="unit-empty">Bu sahnede kroki yok.</div>';
  const { groups, ghosts } = groupUnits(actors, tm.lastSeen);
  if (!groups.length && !ghosts.length) return '<div class="unit-empty">Krokide jeton yok.</div>';
  const parts = groups.map((g) => `
    <section class="unit-group">
      <div class="unit-group-head mono"><span class="badge ${g.cls}">${escapeHtml(g.label)}</span><span>${g.rows.length}</span></div>
      ${g.rows.map((r) => unitRowHtml(r, selectedId)).join('')}
    </section>`);
  if (ghosts.length) {
    parts.push(`
    <section class="unit-group">
      <div class="unit-group-head mono"><span class="badge">🌫️ Son görülen</span><span>${ghosts.length}</span></div>
      ${ghosts.map((g) => `<div class="unit-row is-ghost"><span class="unit-name">${escapeHtml(g.label)}</span><span class="unit-meta mono">${g.turn ? `Tur ${g.turn}` : '?'}</span></div>`).join('')}
    </section>`);
  }
  return parts.join('');
}

/** Sekme düğmesi yalnız kroki varken görünür; kroki kalkınca açık sekme fısıltıya döner. */
export function renderUnitsPanel() {
  const tm = app.state?.tacticalMap || null;
  const btn = document.querySelector('.tab-btn[data-tab="units"]');
  btn?.classList.toggle('hidden', !tm);
  document.querySelector('.tabs-bar')?.classList.toggle('has-units', Boolean(tm));
  if (!tm && app.activeTab === 'units') {
    document.querySelector('.tab-btn[data-tab="whispers"]')?.click();
    return;
  }
  const list = $('unitsList');
  if (!list || app.activeTab !== 'units') return;
  list.innerHTML = buildUnitsHtml(tm, resolveTacticalActors(tm), app.selectedTacticalItem);
}
