// S2 編集モード(?edit=<recordId>)。T17。日付も変更可。「更新する」「削除」。不正値は保存せず元の値が残る。
import { h, guardClick, createStepper, toast, confirmDialog, showBanner, showFieldError, clearFieldError, setFieldMessage } from '../ui.js';
import { getEquipment, LIMITS, repUnit } from '../master.js';
import * as L from '../logic.js';

export function renderEdit(container, { route, store }) {
  const state0 = store.getState();
  const rec = state0.records.find((r) => r.id === route.query.edit) || null;
  const root = h('section', { 'data-view': 'entry-edit' });
  container.append(root);
  const from = route.query.from === 'history' ? 'history' : 'today';
  const eq0 = rec ? getEquipment(rec.equipmentId) : null;
  const backHash = () => (from === 'history' && rec ? `#/history?eq=${encodeURIComponent(L.trackKey(rec.equipmentId, rec.exerciseId))}` : '#/today');
  if (!rec || !eq0) {
    root.append(h('p', {}, '記録が見つかりません(削除された可能性があります)'), h('a', { href: backHash() }, '← 戻る'));
    return;
  }
  const eq = eq0;
  const ex = rec.exerciseId ? L.findExercise(state0, rec.exerciseId) : null;
  const readOnly = store.status === 'broken' || store.status === 'too_new';
  root.append(h('h2', {}, `${eq.name}${ex ? ` / ${ex.name}${ex.deletedAt ? '(削除済み)' : ''}` : ''}`),
    h('p', { class: 'muted' }, '記録を編集しています'));

  const steppers = {};
  const form = h('div', { class: 'card', 'data-edit-form': '1' });
  const addField = (name, label, stepper) => { steppers[name] = stepper; form.append(h('div', { class: 'field' }, h('label', {}, label), stepper.el)); };
  const dateInput = h('input', { type: 'date', value: rec.date, 'aria-label': '日付', 'data-edit-date': '1' });
  form.append(h('div', { class: 'field' }, h('label', {}, '日付'), dateInput));
  const clr = (k) => () => clearFieldError(steppers[k].input);
  if (eq.recordType === 'dur') {
    addField('duration', '時間', createStepper({ value: rec.durationMin, min: 1, max: LIMITS.durationMax, step: 1, decimals: 1, label: '時間', unit: '分', onChange: clr('duration') }));
    addField('distance', '距離(任意)', createStepper({ value: rec.distanceKm, min: 0.1, max: LIMITS.distanceMax, step: 0.1, decimals: 1, label: '距離', unit: 'km', onChange: clr('distance') }));
  } else {
    const wl = eq.id === 'dumbbell' ? '重量(片手kg)' : eq.recordType === 'rs_optw' ? '重量(任意)' : '重量';
    if (!eq.bodyweight) addField('weight', wl, createStepper({ value: rec.weightKg, min: 1, max: LIMITS.weightMax, step: 1, decimals: 1, label: wl, unit: 'kg', onChange: clr('weight') }));
    const rl = repUnit(eq) === '秒' ? '保持する秒数' : '回数';
    addField('reps', rl, createStepper({ value: rec.reps, min: LIMITS.repsMin, max: LIMITS.repsMax, step: 1, label: rl, unit: repUnit(eq), onChange: clr('reps') }));
    addField('sets', 'セット数', createStepper({ value: rec.sets, min: LIMITS.setsMin, max: LIMITS.setsMax, step: 1, label: 'セット数', unit: 'セット', onChange: clr('sets') }));
  }
  dateInput.addEventListener('input', () => setFieldMessage(dateInput, '', 'error'));

  const save = h('button', { class: 'btn primary block', type: 'button', 'data-update': '1', disabled: readOnly }, '更新する');
  guardClick(save, () => {
    const input = { date: dateInput.value };
    for (const [k, s] of Object.entries(steppers)) input[k] = s.input.value;
    const r = L.updateRecord(store.getState(), rec.id, input, { now: new Date() });
    for (const s of Object.values(steppers)) clearFieldError(s.input);
    setFieldMessage(dateInput, '', 'error');
    if (!r.ok) {
      if (r.errors.date) showFieldError(dateInput, r.errors.date);
      for (const [k, msg] of Object.entries(r.errors)) if (steppers[k]) showFieldError(steppers[k].input, msg);
      if (r.errors._) showBanner(r.errors._);
      return false; // 保存せず、既存の記録は変更されない
    }
    const c = store.commit(r.state);
    if (!c.ok) { showBanner(c.error || '保存できませんでした'); return false; }
    showBanner('');
    toast('更新しました');
    location.hash = backHash();
    return true;
  });

  const del = h('button', { class: 'btn danger block', type: 'button', 'data-delete-edit': '1', disabled: readOnly }, '削除');
  guardClick(del, async () => {
    const ok = await confirmDialog({ title: '記録を削除', message: `${rec.date} ${eq.name} ${L.recordValueText(rec)} を削除します。`, okLabel: '削除', danger: true });
    if (!ok) return false;
    const res = L.deleteRecord(store.getState(), rec.id);
    if (!res.ok) { showBanner(res.errors._); return false; }
    const c = store.commit(res.state);
    if (!c.ok) { showBanner(c.error || '保存できませんでした'); return false; }
    showBanner('');
    toast('削除しました', {
      actionLabel: '取り消し',
      onAction: () => {
        const back = L.restoreRecord(store.getState(), res.record, res.index);
        if (back.ok) { const cc = store.commit(back.state); if (!cc.ok) { showBanner(cc.error || '保存できませんでした'); return; } }
        toast('元に戻しました');
        window.dispatchEvent(new Event('hashchange'));
      },
    });
    location.hash = backHash();
    return true;
  });
  root.append(form, save, del, h('p', {}, h('a', { href: backHash() }, '← 保存せずに戻る')));
}
