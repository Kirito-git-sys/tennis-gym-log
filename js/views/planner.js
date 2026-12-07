// S4 プラン作成(FR-14)。テーマ・曜日・器具数・セット数を選んで週間プランを作り、1週間分を表示する。
import { h, toast, confirmDialog, showBanner, guardClick, rerender } from '../ui.js';
import { getEquipment } from '../master.js';
import { todaysPlan } from '../plan.js';
import { THEMES, COUNT_CHOICES, SETS_CHOICES, CORE_CHOICES, RUN_CHOICES, DEFAULT_OPTIONS, getTheme, normalizeOptions, generatePlan } from '../planner.js';
import { planItemText } from './today.js';

const OPTIONS_KEY = 'tgl.planOptions'; // 前回の選択(端末内のみ。書き出しには含めない)
const WEEK = [[1, '月'], [2, '火'], [3, '水'], [4, '木'], [5, '金'], [6, '土'], [0, '日']];

function loadOptions() {
  try { return normalizeOptions(JSON.parse(window.localStorage.getItem(OPTIONS_KEY)) || DEFAULT_OPTIONS); } catch (e) { return normalizeOptions(DEFAULT_OPTIONS); }
}
function saveOptions(o) {
  try { window.localStorage.setItem(OPTIONS_KEY, JSON.stringify(o)); } catch (e) { /* 保存できなくても作成は続ける */ }
}
const dateLabel = (d) => {
  const [y, m, day] = d.split('-').map(Number);
  return `${m}/${day}(${'日月火水木金土'[new Date(y, m - 1, day).getDay()]})`;
};

export function render(container, { store }) {
  const opt = loadOptions();
  const root = h('section', { 'data-view': 'planner' });
  container.append(root);

  const select = (attr, value, choices) => {
    const el = h('select', { [attr]: '1' }, choices.map(([v, label]) => h('option', { value: v }, label)));
    el.value = String(value);
    return el;
  };
  const theme = select('data-theme', opt.themeId, THEMES.map((t) => [t.id, t.label]));
  const note = h('p', { class: 'muted', 'data-theme-note': '1' }, getTheme(opt.themeId).note);
  theme.addEventListener('change', () => { note.textContent = getTheme(theme.value).note; });
  const checks = WEEK.map(([v, label]) => h('input', { type: 'checkbox', value: v, checked: opt.weekdays.includes(v) }));
  const count = select('data-count', opt.count, COUNT_CHOICES.map((n) => [n, `${n}種類`]));
  const sets = select('data-sets', opt.sets, SETS_CHOICES.map((n) => [n, `${n}セット`]));
  const core = select('data-core', opt.core, CORE_CHOICES.map((n) => [n, n ? `${n}種目` : '入れない']));
  const run = select('data-run', opt.run, RUN_CHOICES);
  const msg = h('p', { class: 'field-error', role: 'alert' });
  const make = h('button', { class: 'btn primary block', type: 'button', 'data-make': '1' }, 'プランを作る');

  guardClick(make, async () => {
    msg.textContent = '';
    const options = {
      themeId: theme.value, weekdays: checks.filter((c) => c.checked).map((c) => Number(c.value)),
      count: Number(count.value), sets: Number(sets.value), core: Number(core.value), run: run.value,
    };
    const r = generatePlan(store.getState(), options);
    if (!r.ok) { msg.textContent = r.errors[0]; return; }
    if (store.getState().plan && !(await confirmDialog({ message: '今のプランを置き換えます。記録は変わりません。', okLabel: '置き換える' }))) return;
    const c = store.commit({ ...store.getState(), plan: r.plan });
    if (!c.ok) { showBanner(c.error || '保存できませんでした'); return; }
    saveOptions(options);
    toast(r.warnings.length ? `プランを作りました。${r.warnings[0]}` : 'プランを作りました');
    rerender();
  });

  root.append(h('div', { class: 'card' },
    h('div', { class: 'field' }, h('label', {}, '強化したいテーマ'), theme, note),
    h('div', { class: 'field' }, h('label', {}, 'ジムに行く曜日'),
      h('div', { class: 'checks' }, WEEK.map(([, label], i) => h('label', { class: 'check' }, checks[i], label))),
      h('p', { class: 'muted' }, '続けて行く日は「上半身」と「下半身・体幹」に分けます。1日以上あける日は全身から選びます。')),
    h('div', { class: 'field' }, h('label', {}, '1回の器具の数'), count),
    h('div', { class: 'field' }, h('label', {}, '1器具のセット数'), sets,
      h('p', { class: 'muted' }, 'セット数は自分で決める設定です（出典なし）。')),
    h('div', { class: 'field' }, h('label', {}, '自重の体幹トレーニング'), core),
    h('div', { class: 'field' }, h('label', {}, 'ルームランナー'), run,
      h('p', { class: 'muted' }, '有酸素運動の目安は中強度で週150分以上です（ACSM 2011）。ジムの分だけで足りないときは、テニスや歩きも含めて考えてください。')),
    msg, make));

  const state = store.getState();
  const plan = state.plan;
  if (!plan) return;
  root.append(h('h3', {}, '今のプラン'));
  for (const d of plan.days) {
    const day = todaysPlan(state, d.date);
    root.append(h('div', { class: 'card', 'data-plan-day': d.date }, h('h3', {}, dateLabel(d.date)),
      h('ol', {}, day.items.map((it) => {
        const eq = getEquipment(it.equipmentId);
        const href = `#/entry/${eq.id}${it.exerciseId ? `?ex=${encodeURIComponent(it.exerciseId)}` : ''}`;
        return h('li', {},
          h('a', { class: 'inline-tap', href }, eq.name, it.exerciseName ? ` / ${it.exerciseName}` : ''),
          h('span', { class: 'plan-val' }, planItemText(it, eq, state)),
          it.reason ? h('span', { class: 'muted block-text' }, it.reason) : null);
      }))));
  }
  root.append(h('p', { class: 'muted' }, plan.disclaimer), h('p', { class: 'muted' }, `出典: ${plan.source}`));
}
