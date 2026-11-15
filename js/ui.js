// UI部品: トースト、確認ダイアログ、数値ステッパー、欄下エラー、バナー。
import { UNDO_MS } from './master.js';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

// トースト。actionLabel と onAction で「取り消し」等のボタン付きにできる。duration ms で消える
export function toast(message, { actionLabel = null, onAction = null, duration = UNDO_MS } = {}) {
  const area = document.getElementById('toast-area');
  const el = h('div', { class: 'toast', role: 'status' }, h('span', {}, message));
  let timer = null;
  const close = () => { clearTimeout(timer); el.remove(); };
  if (actionLabel) {
    el.append(h('button', { class: 'btn', type: 'button', onclick: () => { close(); if (onAction) onAction(); } }, actionLabel));
  }
  area.append(el);
  timer = setTimeout(close, duration);
  return { close, el };
}

// 二重タップ対策。押した瞬間に無効化し、handler の完了(Promise可)まで再実行しない。
// handler が true を返したら(保存済みで画面遷移する等)無効のままにし、それ以外は元に戻す。
export function guardClick(btn, handler) {
  btn.addEventListener('click', async (ev) => {
    if (btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';
    const was = btn.disabled;
    btn.disabled = true;
    let keep = false;
    try { keep = (await handler(ev)) === true; } finally {
      if (!keep) { delete btn.dataset.busy; btn.disabled = was; }
    }
  });
}

// 確認ダイアログ。Promise<boolean>。extra={label,onClick} で補助ボタン(押してもダイアログは閉じない。例: 先に書き出す)を足せる
export function confirmDialog({ title = '確認', message = '', okLabel = 'OK', cancelLabel = 'キャンセル', danger = false, extra = null } = {}) {
  return new Promise((resolve) => {
    const done = (v) => { overlay.remove(); resolve(v); };
    const cancel = h('button', { class: 'btn', type: 'button', onclick: () => done(false) }, cancelLabel);
    const ok = h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', onclick: () => done(true) }, okLabel);
    const extraMsg = extra ? h('p', { class: 'muted', role: 'status' }) : null;
    const extraBtn = extra ? h('button', { class: 'btn', type: 'button' }, extra.label) : null;
    if (extraBtn) guardClick(extraBtn, async () => { extraMsg.textContent = (await extra.onClick()) || ''; });
    const overlay = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'dialog' }, h('h2', {}, title), h('p', {}, message), extraBtn ? h('div', { class: 'actions-row' }, extraBtn) : null, extraMsg, h('div', { class: 'actions' }, cancel, ok)));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });
    document.body.append(overlay);
    cancel.focus();
  });
}

// 欄下エラー/警告。input の直後に <div> を1つ持つ。msg が空ならクリア
export function setFieldMessage(input, msg, kind = 'error') {
  const holder = input.closest('.field') || input.parentElement;
  let el = holder.querySelector(`.field-${kind}`);
  if (!msg) { if (el) el.remove(); if (kind === 'error') input.classList.remove('invalid'); return; }
  if (!el) { el = h('div', { class: `field-${kind}`, role: kind === 'error' ? 'alert' : 'status' }); holder.append(el); }
  el.textContent = msg;
  if (kind === 'error') input.classList.add('invalid');
}
export const showFieldError = (input, msg) => setFieldMessage(input, msg, 'error');
export const clearFieldError = (input) => setFieldMessage(input, '', 'error');

// 画面上部のエラーバナー(保存失敗など)。msg が空ならクリア。link で導線を付けられる
export function showBanner(msg, link = null) {
  const area = document.getElementById('banner-area');
  area.textContent = '';
  if (!msg) return;
  const b = h('div', { class: 'banner', role: 'alert' }, h('div', {}, msg));
  if (link) b.append(h('a', { href: link.href }, link.label));
  area.append(b);
}

// 数値ステッパー。−/＋/直接入力。最小値で−を無効化。空欄で＋は min を入れる。
// opts: value, min, max, step, decimals, label, unit, inputmode, onChange(value|null)
export function createStepper({ value = null, min = 1, max = Infinity, step = 1, decimals = 0, label = '', unit = '', onChange = null } = {}) {
  const round = (n) => { const f = Math.pow(10, decimals); return Math.round(n * f) / f; };
  const input = h('input', {
    type: 'text', inputmode: decimals > 0 ? 'decimal' : 'numeric', 'aria-label': label || undefined,
    value: value === null || value === undefined ? '' : String(value), autocomplete: 'off',
  });
  const minus = h('button', { class: 'btn', type: 'button', 'aria-label': `${label}を減らす` }, '−');
  const plus = h('button', { class: 'btn', type: 'button', 'aria-label': `${label}を増やす` }, '＋');
  const wrap = h('div', { class: 'stepper' }, minus, input, plus, unit ? h('span', { class: 'unit' }, unit) : null);
  const num = () => { const s = input.value.trim(); if (!/^-?\d+(\.\d+)?$/.test(s)) return null; return Number(s); };
  const refresh = () => {
    const n = num();
    minus.disabled = n === null || round(n - step) < min;
    plus.disabled = n !== null && round(n + step) > max;
  };
  const set = (n) => { input.value = n === null ? '' : String(round(n)); refresh(); if (onChange) onChange(num()); };
  minus.addEventListener('click', () => { const n = num(); if (n !== null && round(n - step) >= min) set(n - step); });
  plus.addEventListener('click', () => { const n = num(); set(n === null ? min : Math.min(max, n + step)); });
  input.addEventListener('input', () => { refresh(); if (onChange) onChange(num()); });
  refresh();
  return { el: wrap, input, minus, plus, getValue: num, setValue: set };
}

// 現在のルートを描画し直す(main.js が hashchange で再描画する)
export function rerender() {
  window.dispatchEvent(new Event('hashchange'));
}
