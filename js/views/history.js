// S3 履歴(T18): 器具/登録種目セレクタ、日付降順、重量×回数×セット、前回比↑→↓－。編集・削除は recordRow(T17)。
import { h } from '../ui.js';
import { localDateStr } from '../util.js';
import * as L from '../logic.js';
import { exportStatusText } from '../exporter.js';
import { recordRow } from './recordrow.js';

export function segment(active) {
  return h('div', { class: 'seg' },
    h('a', { href: '#/history', 'aria-current': String(active === 'history') }, '履歴'),
    h('a', { href: '#/settings', 'aria-current': String(active === 'settings') }, '設定'),
  );
}

// 器具別/部位別の切り替え(FR-13)
function viewSwitch(active) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': '表示の切り替え', 'data-view-switch': '1' },
    h('a', { href: '#/history', 'aria-current': String(active === 'equipment') }, '器具別'),
    h('a', { href: '#/history?view=part', 'aria-current': String(active === 'part') }, '部位別'));
}

// 部位別(FR-13): 部位ごとの最終実施日 + 期間内の記録を部位の見出しの下に新しい順で表示
function renderByPart(container, { store, route }) {
  const state = store.getState();
  const today = localDateStr();
  const periodKey = L.HISTORY_PERIODS.some((p) => p.key === route.query.period) ? route.query.period : L.DEFAULT_PERIOD;
  const res = L.historyByPart(state, today, periodKey);
  const root = h('section', { 'data-view': 'history-part' }, h('h2', {}, '履歴'), viewSwitch('part'));
  root.append(h('div', { class: 'seg', role: 'group', 'aria-label': '期間', 'data-period-switch': '1' },
    L.HISTORY_PERIODS.map((p) => h('a', { href: `#/history?view=part&period=${p.key}`, 'aria-current': String(p.key === periodKey) }, p.label))));
  root.append(h('div', { class: 'card', 'data-part-summary': '1' }, h('h3', {}, '部位ごとの最後に実施した日'),
    h('ul', { class: 'plain' }, res.summary.map((s) => h('li', { class: 'row', 'data-part': s.tag },
      h('span', { class: 'name grow' }, s.tag), h('span', { 'data-last': s.tag }, s.text, s.lastDate ? h('span', { class: 'muted' }, ` (${s.lastDate})`) : null))))));
  if (!state.records.length) root.append(h('p', { 'data-empty-history': '1' }, '記録はまだありません'));
  else if (!res.total) root.append(h('p', { 'data-empty-history': '1' }, 'この期間の記録はありません'));
  for (const sec of res.sections) {
    root.append(h('h3', { 'data-section': sec.tag }, sec.tag));
    if (!sec.rows.length) root.append(h('p', { class: 'muted' }, '記録なし'));
    else root.append(h('ul', { class: 'plain rec-list' }, sec.rows.map((x) => recordRow(x.record, { store, from: 'history', showDate: true }))));
  }
  root.append(h('p', { class: 'muted' }, '複数の部位にまたがる器具は、各部位に表示します。前回比は「器具別」で確認できます。'),
    h('p', { class: 'muted', 'data-export-note': '1' }, exportStatusText(state)));
  container.append(segment('history'), root);
}

export function render(container, { store, route }) {
  if (route.query.view === 'part') { renderByPart(container, { store, route }); return; }
  const state = store.getState();
  const tracks = L.historyTracks(state);
  // 既定: 最新の記録があるtrack(なければ先頭)
  let sel = tracks.find((t) => t.key === route.query.eq) || null;
  if (!sel) {
    const newest = state.records.slice().sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : (a.date < b.date ? 1 : -1)))[0];
    sel = (newest && tracks.find((t) => t.key === L.trackKey(newest.equipmentId, newest.exerciseId))) || tracks[0];
  }
  const select = h('select', { 'aria-label': '器具・種目を選ぶ', 'data-history-select': '1' },
    tracks.map((t) => h('option', { value: t.key, selected: t.key === sel.key }, t.label)));
  select.addEventListener('change', () => { location.hash = `#/history?eq=${encodeURIComponent(select.value)}`; });

  const rows = L.historyRows(state, sel.equipmentId, sel.exerciseId);
  const root = h('section', { 'data-view': 'history' },
    h('h2', {}, '履歴'),
    viewSwitch('equipment'),
    h('div', { class: 'field' }, h('label', {}, '器具・種目'), select),
    h('p', { class: 'muted' }, '前回比: ↑ 増加 / → 同じ / ↓ 減少 / － 前回なし(重量で比較。シットアップは重量がなければ回数、ルームランナーは時間)'),
  );
  if (!rows.length) root.append(h('p', { 'data-empty-history': '1' }, 'この器具の記録はまだありません'));
  else root.append(h('ul', { class: 'plain rec-list', 'data-history-list': '1' }, rows.map((x) => recordRow(x.record, { store, from: 'history', showName: false, trend: x.trend }))));
  root.append(h('p', { class: 'muted', 'data-export-note': '1' }, exportStatusText(state)));
  container.append(segment('history'), root);
}
