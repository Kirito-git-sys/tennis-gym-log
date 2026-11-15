// 種目の登録/編集フォーム(S2と設定で共用)。検証は logic.js 側。onSubmit(name, tags) は
// { ok:true } | { ok:false, errors:{name?,tags?,_?} } を返す。
import { h, guardClick, setFieldMessage } from '../ui.js';
import { TAG_VOCABULARY } from '../master.js';

export function exerciseForm({ initialName = '', initialTags = [], submitLabel = '登録', onSubmit, onCancel = null }) {
  const name = h('input', { type: 'text', value: initialName, autocomplete: 'off', 'aria-label': '種目名', placeholder: '種目名(30文字以内)' });
  const nameField = h('div', { class: 'field' }, h('label', {}, '種目名'), name);
  const boxes = TAG_VOCABULARY.map((t) => {
    const cb = h('input', { type: 'checkbox', value: t });
    cb.checked = initialTags.includes(t);
    return { t, cb, el: h('label', { class: 'check' }, cb, t) };
  });
  const tagsField = h('div', { class: 'field' }, h('label', {}, '部位タグ(1つ以上)'), h('div', { class: 'checks' }, boxes.map((b) => b.el)));
  const formError = h('div', { class: 'field-error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary', type: 'button' }, submitLabel);
  const actions = h('div', { class: 'actions-row' }, submit);
  if (onCancel) actions.append(h('button', { class: 'btn', type: 'button', onclick: onCancel }, 'キャンセル'));

  const showErrors = (errors = {}) => {
    setFieldMessage(name, errors.name || '', 'error');
    const old = tagsField.querySelector('.field-error');
    if (old) old.remove();
    if (errors.tags) tagsField.append(h('div', { class: 'field-error', role: 'alert' }, errors.tags));
    formError.hidden = !errors._;
    formError.textContent = errors._ || '';
  };
  guardClick(submit, () => {
    const res = onSubmit(name.value, boxes.filter((b) => b.cb.checked).map((b) => b.t));
    if (res && res.ok === false) { showErrors(res.errors); return false; }
    showErrors({});
    return true; // 成功時は呼び出し側が画面を描き直す(同じフォームは破棄される)
  });
  return h('div', { class: 'card', 'data-exercise-form': '1' }, nameField, tagsField, formError, actions);
}
