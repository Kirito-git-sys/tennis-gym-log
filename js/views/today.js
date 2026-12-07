// S1 今日(T16/T23): 今日の予定、器具17項目(部位タグ付き)、今日の記録、書き出し未実施日数。
import { h } from '../ui.js';
import { EQUIPMENT, repUnit } from '../master.js';
import { localDateStr, fmtNum } from '../util.js';
import { todaysPlan, planWeightView } from '../plan.js';
import { exportStatusText } from '../exporter.js';
import { recordRow } from './recordrow.js';

export function planItemText(it, eq, state) {
  const parts = [];
  const u = repUnit(eq);
  if (it.reps != null && it.sets != null) parts.push(`${it.reps}${u}×${it.sets}セット`);
  else if (it.reps != null) parts.push(`${it.reps}${u}`);
  else if (it.sets != null) parts.push(`${it.sets}セット`);
  if (eq.recordType === 'dur') {
    if (it.durationMin != null) parts.push(`${fmtNum(it.durationMin)}分`);
  } else {
    const w = planWeightView(state, it);
    if (w.show) parts.push(`${fmtNum(w.weightKg)}kg`);
    else if (w.text) parts.push(w.text);
  }
  return parts.join(' ');
}

export function render(container, { store }) {
  const state = store.getState();
  const today = localDateStr();
  const todays = state.records.filter((r) => r.date === today)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  const doneKeys = new Set(todays.map((r) => `${r.equipmentId}/${r.exerciseId || ''}`));
  const doneEq = new Set(todays.map((r) => r.equipmentId));

  const root = h('section', { 'data-view': 'today' });
  container.append(root);
  root.append(h('p', { class: 'muted export-note', 'data-export-note': '1' }, exportStatusText(state, today), ' ', h('a', { href: '#/settings' }, '書き出しは設定から')));

  root.append(h('a', { class: 'row-link card', href: '#/planner', 'data-plan-link': '1' },
    h('span', { class: 'grow' }, h('span', { class: 'name' }, state.plan ? 'プランを見る・作り直す' : 'プランを作る'),
      h('span', { class: 'muted' }, '強化したいテーマから器具と回数を提案'))));

  // ---- 今日の予定(プランがある場合のみ。入力欄は変更しない) ----
  if (state.plan) {
    const day = todaysPlan(state, today);
    const box = h('div', { class: 'card', 'data-plan-today': '1' }, h('h3', {}, '今日の予定'));
    if (!day) {
      box.append(h('p', { 'data-plan-empty': '1' }, '今日の予定はありません'));
    } else {
      if (day.focus.length) box.append(h('p', { class: 'tags' }, day.focus.map((f) => h('span', { class: 'tag' }, f))));
      if (!day.items.length) box.append(h('p', {}, '今日の予定はありません'));
      const ul = h('ul', { class: 'plain' });
      for (const it of day.items) {
        const eq = EQUIPMENT.find((e) => e.id === it.equipmentId);
        if (!eq) continue;
        const done = eq.custom ? doneKeys.has(`${eq.id}/${it.exerciseId || ''}`) : doneEq.has(eq.id);
        const href = `#/entry/${eq.id}${it.exerciseId ? `?ex=${encodeURIComponent(it.exerciseId)}` : ''}`;
        ul.append(h('li', {},
          h('a', { class: 'row-link plan-item', href },
            h('span', { class: 'grow' },
              h('span', { class: 'name' }, eq.name, it.exerciseName ? ` / ${it.exerciseName}` : ''),
              h('span', { class: 'plan-val' }, planItemText(it, eq, state)),
              it.reason ? h('span', { class: 'muted block-text' }, it.reason) : null),
            done ? h('span', { class: 'done' }, '記録済み') : null)));
      }
      box.append(ul);
      box.append(h('p', { class: 'muted' }, '予定は参考表示です。入力欄は自動では変わりません。'));
    }
    box.append(h('p', { class: 'muted', 'data-plan-disclaimer': '1' }, state.plan.disclaimer),
      h('p', { class: 'muted' }, `出典: ${state.plan.source}`));
    root.append(box);
  }

  // ---- 器具一覧(17項目) ----
  root.append(h('h3', {}, '器具'));
  root.append(h('ul', { class: 'plain equip-list', 'data-equip-list': '1' }, EQUIPMENT.map((e) => h('li', {},
    h('a', { class: 'row-link', href: `#/entry/${e.id}` },
      h('span', { class: 'grow' }, h('span', { class: 'name' }, e.name),
        h('span', { class: 'tags' }, e.tags.length ? e.tags.map((t) => h('span', { class: 'tag' }, t)) : h('span', { class: 'tag' }, '種目による'))),
      doneEq.has(e.id) ? h('span', { class: 'done' }, '記録済み') : null)))));

  // ---- 今日の記録 ----
  root.append(h('h3', {}, '今日の記録'));
  if (todays.length) {
    root.append(h('ul', { class: 'plain rec-list', 'data-today-records': '1' }, todays.map((r) => recordRow(r, { store, from: 'today' }))));
  } else {
    root.append(h('p', { class: 'muted', 'data-empty-today': '1' }, '器具を選んで記録を始めましょう'));
  }
}

