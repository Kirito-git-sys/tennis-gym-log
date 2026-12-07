// S2 器具別入力(T08〜T15): 記録フォーム、保存、FR-09警告、初回計測、提案パネル/採用、種目登録、ルームランナー。
// 編集モード(?edit=)は entryedit.js(T17)。
import { h, guardClick, createStepper, toast, setFieldMessage, clearFieldError, showFieldError, showBanner, rerender } from '../ui.js';
import { getEquipment, SUGGEST_RULE, WARN_RATIO, LIMITS, repUnit } from '../master.js';
import { calcRange, suggestAvailability, reviewDate, checkJump } from '../suggest.js';
import * as V from '../validate.js';
import * as L from '../logic.js';
import { fmtNum, localDateStr } from '../util.js';
import { exerciseForm } from './exform.js';
import { renderEdit } from './entryedit.js';
import { recordRow } from './recordrow.js';

export function render(container, { route, store }) {
  if (route.query.edit) { renderEdit(container, { route, store }); return; }
  const eq = getEquipment(route.param);
  if (!eq) {
    container.append(h('p', {}, '器具が見つかりません'), h('a', { href: '#/today', class: 'inline-tap' }, '今日へ戻る'));
    return;
  }
  const state0 = store.getState();
  const readOnly = store.status === 'broken' || store.status === 'too_new';
  const exercises = eq.custom ? L.exercisesOf(state0, eq.id) : [];
  const exQuery = route.query.ex;
  const ex = eq.custom && exQuery ? exercises.find((e) => e.id === exQuery) || null : null;
  const exId = ex ? ex.id : null;

  const root = h('section', { 'data-view': 'entry' });
  container.append(root);

  // ---- ヘッダ ----
  const tags = eq.custom ? (ex ? ex.tags : []) : eq.tags;
  root.append(
    h('h2', {}, eq.name),
    tags.length ? h('p', { class: 'tags' }, tags.map((t) => h('span', { class: 'tag' }, t))) : null,
  );

  // ---- 種目選択・登録(ダンベル/ファンクショナル) ----
  if (eq.custom) {
    const regBox = h('div', {});
    const openReg = () => {
      regBox.textContent = '';
      regBox.append(exerciseForm({
        submitLabel: '種目を登録',
        onSubmit: (name, tg) => {
          const r = L.registerExercise(store.getState(), eq.id, name, tg);
          if (!r.ok) return r;
          const c = store.commit(r.state);
          if (!c.ok) { showBanner('保存できませんでした'); return { ok: false, errors: { _: '保存できませんでした' } }; }
          showBanner('');
          toast('種目を登録しました');
          location.hash = `#/entry/${eq.id}?ex=${encodeURIComponent(r.exercise.id)}`;
          return { ok: true };
        },
        onCancel: exercises.length ? () => { regBox.textContent = ''; } : null,
      }));
    };
    if (exercises.length) {
      const sel = h('select', { 'aria-label': '種目を選ぶ' },
        h('option', { value: '' }, '種目を選んでください'),
        exercises.map((e) => h('option', { value: e.id, selected: e.id === exId }, e.name)));
      sel.addEventListener('change', () => {
        location.hash = sel.value ? `#/entry/${eq.id}?ex=${encodeURIComponent(sel.value)}` : `#/entry/${eq.id}`;
      });
      root.append(h('div', { class: 'field' }, h('label', {}, '種目'), sel),
        h('div', { class: 'actions-row' }, h('button', { class: 'btn', type: 'button', onclick: openReg }, '種目を登録')),
        h('p', { class: 'muted' }, '種目の名称・部位の編集と削除は ', h('a', { href: '#/settings', class: 'inline-tap' }, '設定'), ' から行えます。'));
    } else {
      root.append(h('p', { 'data-empty-exercises': '1' }, '種目が未登録です。種目名と部位を登録すると記録できます。'));
      openReg();
    }
    root.append(regBox);
    if (!exId) {
      if (exercises.length) root.append(h('p', { class: 'muted' }, '種目を選ぶと記録欄が表示されます。'));
      root.append(h('p', {}, h('a', { href: '#/today', class: 'inline-tap' }, '← 今日へ戻る')));
      return;
    }
  }

  // ---- 記録フォーム ----
  const key = L.trackKey(eq.id, exId);
  const prev = L.latestRecord(state0, eq.id, exId);
  const preset = L.presetFor(state0, eq.id, exId);
  const isDur = eq.recordType === 'dur';
  const unit = repUnit(eq);
  const repsLabel = unit === '秒' ? '保持する秒数' : '回数';
  const weightLabel = eq.id === 'dumbbell' ? '重量(片手kg)' : eq.recordType === 'rs_optw' ? '重量(任意)' : '重量';

  if (prev) {
    root.append(h('p', { class: 'prev', 'data-prev': '1' }, '前回 ', prev.date, ' ',
      isDur
        ? `${fmtNum(prev.durationMin)}分${prev.distanceKm != null ? ` ${fmtNum(prev.distanceKm)}km` : ''}`
        : L.recordValueText(prev)));
  }

  const steppers = {};
  const form = h('div', { class: 'card', 'data-record-form': '1' });
  const addField = (name, label, stepper) => { steppers[name] = stepper; form.append(h('div', { class: 'field' }, h('label', {}, label), stepper.el)); };

  if (isDur) {
    addField('duration', '時間', createStepper({ value: preset.durationMin, min: 1, max: LIMITS.durationMax, step: 1, decimals: 1, label: '時間', unit: '分', onChange: () => clearFieldError(steppers.duration.input) }));
    addField('distance', '距離(任意)', createStepper({ value: preset.distanceKm, min: 0.1, max: LIMITS.distanceMax, step: 0.1, decimals: 1, label: '距離', unit: 'km', onChange: () => clearFieldError(steppers.distance.input) }));
  } else {
    const prevWeight = prev ? prev.weightKg : null;
    const updateWarn = () => {
      const r = V.validateWeight(steppers.weight.input.value, { required: false });
      const warn = r.ok && r.value !== null && checkJump(prevWeight, r.value).warn;
      setFieldMessage(steppers.weight.input, warn ? `前回より${Math.round(WARN_RATIO * 100)}%を超える増加です(暫定の目安)` : '', 'warn');
    };
    if (!eq.bodyweight) addField('weight', weightLabel, createStepper({
      value: preset.weightKg, min: 1, max: LIMITS.weightMax, step: 1, decimals: 1, label: weightLabel, unit: 'kg',
      onChange: () => { clearFieldError(steppers.weight.input); updateWarn(); },
    }));
    addField('reps', repsLabel, createStepper({ value: preset.reps, min: LIMITS.repsMin, max: LIMITS.repsMax, step: 1, label: repsLabel, unit, onChange: () => clearFieldError(steppers.reps.input) }));
    addField('sets', 'セット数', createStepper({ value: preset.sets, min: LIMITS.setsMin, max: LIMITS.setsMax, step: 1, label: 'セット数', unit: 'セット', onChange: () => clearFieldError(steppers.sets.input) }));
  }

  const saveBtn = h('button', { class: 'btn primary block', type: 'button', 'data-save': '1', disabled: readOnly }, '記録する');
  guardClick(saveBtn, () => {
    const input = {};
    for (const [k, s] of Object.entries(steppers)) input[k] = s.input.value;
    const r = L.addRecord(store.getState(), eq.id, exId, input, { now: new Date(), date: localDateStr() });
    for (const [k, s] of Object.entries(steppers)) clearFieldError(s.input);
    if (!r.ok) {
      for (const [k, msg] of Object.entries(r.errors)) if (steppers[k]) showFieldError(steppers[k].input, msg);
      if (r.errors._) showBanner(r.errors._);
      return false;
    }
    const c = store.commit(r.state);
    if (!c.ok) { showBanner(c.error || '保存できませんでした'); return false; } // 入力値は保持、既存データ不変
    showBanner('');
    toast('保存しました');
    location.hash = '#/today';
    return true; // 画面遷移するまで無効のまま(二重保存防止)
  });
  root.append(form, saveBtn);

  // ---- 提案パネル / 初回計測(ルームランナーは出さない) ----
  if (!isDur) {
    const sugBox = h('div', { 'data-suggest-box': '1' });
    const baseInfo = h('div', { 'data-baseline-info': '1' });
    const details = h('details', { class: 'card', 'data-baseline': '1' }, h('summary', {}, '初回計測'));
    const bw = createStepper({ value: null, min: 1, max: LIMITS.weightMax, step: 1, decimals: 1, label: '計測の重量', unit: 'kg', onChange: () => clearFieldError(bw.input) });
    const br = createStepper({ value: null, min: LIMITS.repsMin, max: LIMITS.repsMax, step: 1, label: `計測の${repsLabel}`, unit, onChange: () => clearFieldError(br.input) });
    const weeks = h('select', { 'aria-label': '見直し間隔(週)' });
    for (let i = LIMITS.reviewWeeksMin; i <= LIMITS.reviewWeeksMax; i++) weeks.append(h('option', { value: String(i) }, `${i}週`));
    const cur0 = state0.baselines[key];
    if (cur0) { bw.setValue(cur0.weightKg); br.setValue(cur0.reps); }
    weeks.value = String(cur0 ? cur0.reviewWeeks : 4);
    const bsave = h('button', { class: 'btn primary', type: 'button', 'data-baseline-save': '1', disabled: readOnly }, '計測を保存');
    details.append(...[
      baseInfo,
      h('p', { class: 'muted' }, 'セット数は1回で固定です。保存すると今日の記録にもなります（「記録する」を押し直す必要はありません）。' + (eq.recordType === 'rs_optw' && !eq.bodyweight ? '重量は任意です(入れない場合は提案を出しません)。' : '')),
      eq.bodyweight ? null : h('div', { class: 'field' }, h('label', {}, eq.recordType === 'rs_optw' ? '重量(任意)' : weightLabel), bw.el),
      h('div', { class: 'field' }, h('label', {}, repsLabel), br.el),
      h('div', { class: 'field' }, h('label', {}, '見直し間隔(本人設定・出典なし)'), weeks),
      bsave,
    ].filter(Boolean));

    const refreshBaseInfo = () => {
      baseInfo.textContent = '';
      const b = store.getState().baselines[key];
      if (!b) { baseInfo.append(h('p', { class: 'muted' }, 'まだ計測していません(未計測でも記録できます)')); return; }
      baseInfo.append(h('p', { 'data-baseline-current': '1' }, '現在の基準値: ', `${eq.bodyweight ? '' : (b.weightKg != null ? fmtNum(b.weightKg) + 'kg' : '重量なし') + '×'}${b.reps}${unit}`, ` (${localDateStr(new Date(b.measuredAt))})`));
      const hist = [...(b.history || [])].reverse();
      if (hist.length) {
        baseInfo.append(h('p', { class: 'muted' }, '過去の計測'),
          h('ul', { class: 'plain', 'data-baseline-history': '1' }, hist.map((x) => h('li', {}, `${localDateStr(new Date(x.measuredAt))} ${eq.bodyweight ? '' : (x.weightKg != null ? fmtNum(x.weightKg) + 'kg' : '重量なし') + '×'}${x.reps}${unit}`))));
      }
    };

    const refreshSuggest = () => {
      sugBox.textContent = '';
      const st = store.getState();
      const baseline = st.baselines[key] || null;
      const av = suggestAvailability({ equipment: eq, baseline });
      if (!av.show) {
        if (av.reason === 'unmeasured') {
          sugBox.append(h('div', { class: 'card', 'data-suggest': 'unmeasured' },
            h('p', {}, '初回計測してください。初回計測をすると増加幅の目安を表示します。'),
            h('button', { class: 'btn', type: 'button', onclick: () => { details.open = true; details.scrollIntoView({ block: 'nearest' }); } }, '初回計測をする')));
        }
        return; // not_applicable / no_source は何も出さない(FR-05)
      }
      const B = baseline.weightKg;
      const r = calcRange(B);
      if (!r.ok) return;
      const ad = baseline.adoption && baseline.adoption.baseWeightKg === B ? baseline.adoption : null;
      const sel = h('select', { 'aria-label': '増加幅(kg)' });
      for (let i = r.lo; i <= r.hi; i++) sel.append(h('option', { value: String(i) }, `+${i}kg`));
      sel.value = String(ad && ad.incrementKg >= r.lo && ad.incrementKg <= r.hi ? ad.incrementKg : r.lo);
      const adopt = h('button', { class: 'btn', type: 'button', 'data-adopt': '1', disabled: readOnly }, '採用');
      guardClick(adopt, () => {
        const res = L.adoptIncrement(store.getState(), eq.id, exId, Number(sel.value), { now: new Date() });
        if (!res.ok) { showBanner(res.error); return false; }
        const c = store.commit(res.state);
        if (!c.ok) { showBanner(c.error || '保存できませんでした'); return false; }
        showBanner('');
        steppers.weight.setValue(res.weightKg); // 入力欄に反映するのは採用ボタン押下時のみ。記録は「記録する」まで未確定
        toast(`重量を${fmtNum(res.weightKg)}kgにセットしました。「記録する」で確定します`);
        refreshSuggest();
      });
      const rangeText = r.single ? `+${r.lo}kg` : `+${r.lo}〜+${r.hi}kg`;
      const resultText = r.single ? `${fmtNum(r.resultLo)}kg` : `${fmtNum(r.resultLo)}〜${fmtNum(r.resultHi)}kg`;
      sugBox.append(h('div', { class: 'card', 'data-suggest': 'ok' },
        h('h3', {}, '重量アップの目安'),
        h('p', { class: 'big', 'data-suggest-range': '1' }, `増加幅 ${rangeText}(${resultText})`),
        h('p', { class: 'muted' }, `基準重量 ${fmtNum(B)}kg の${Math.round(SUGGEST_RULE.pctMin * 100)}〜${Math.round(SUGGEST_RULE.pctMax * 100)}%を${SUGGEST_RULE.step}kg刻みで丸めた範囲です。`),
        h('p', { class: 'muted' }, `見直し間隔: 計測日から${baseline.reviewWeeks}週(本人設定・出典なし)。見直し日 ${reviewDate(baseline.measuredAt, baseline.reviewWeeks)}`),
        h('p', { class: 'muted' }, `出典: ${SUGGEST_RULE.source}(取得日 ${SUGGEST_RULE.retrievedAt})`),
        h('p', { class: 'muted' }, SUGGEST_RULE.disclaimer),
        h('div', { class: 'adopt-row' }, h('label', {}, '採用する増加幅'), sel, adopt),
        ad ? h('p', { class: 'muted', 'data-adopted': '1' }, `採用済み: +${ad.incrementKg}kg(基準${fmtNum(ad.baseWeightKg)}kgから)`) : null,
      ));
    };

    guardClick(bsave, () => {
      const res = L.saveBaselineWithRecord(store.getState(), eq.id, exId, { weight: bw.input.value, reps: br.input.value, reviewWeeks: weeks.value }, { now: new Date() });
      clearFieldError(bw.input); clearFieldError(br.input);
      if (!res.ok) {
        if (res.errors.weight) showFieldError(bw.input, res.errors.weight);
        if (res.errors.reps) showFieldError(br.input, res.errors.reps);
        if (res.errors.reviewWeeks || res.errors._) showBanner(res.errors.reviewWeeks || res.errors._);
        return false;
      }
      const c = store.commit(res.state);
      if (!c.ok) { showBanner(c.error || '保存できませんでした'); return false; }
      showBanner('');
      toast('計測を保存し、今日の記録にも追加しました');
      rerender(); // 前回値・今日の記録を描き直す
    });
    refreshBaseInfo();
    refreshSuggest();
    root.append(sugBox, details);
  }

  // ---- 今日のこの器具の記録(タップで編集、削除ボタン。T17) ----
  const today = localDateStr();
  const todays = L.recordsOfTrack(state0, eq.id, exId).filter((r) => r.date === today);
  if (todays.length) {
    root.append(h('h3', {}, '今日のこの器具の記録'),
      h('ul', { class: 'plain rec-list', 'data-today-records': '1' }, todays.map((r) => recordRow(r, { store, from: 'today', showName: false }))));
  }
  root.append(h('p', {}, h('a', { href: '#/today', class: 'inline-tap' }, '← 今日へ戻る')));
}
