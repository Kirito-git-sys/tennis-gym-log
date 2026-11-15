// 記録1行(編集リンク+削除ボタン)。S1/S2/S3 で共用(T17)。削除は確認ダイアログ→削除→「取り消し」トースト。
import { h, guardClick, toast, confirmDialog, showBanner, rerender } from '../ui.js';
import { getEquipment } from '../master.js';
import * as L from '../logic.js';

// opts: store, from('today'|'history'), showName(器具名を出す), trend(前回比の記号)
export function recordRow(r, { store, from = 'today', showName = true, trend = null, showDate = false }) {
  const state = store.getState();
  const eq = getEquipment(r.equipmentId);
  const ex = r.exerciseId ? L.findExercise(state, r.exerciseId) : null;
  const name = `${eq ? eq.name : r.equipmentId}${ex ? ` / ${ex.name}${ex.deletedAt ? '(削除済み)' : ''}` : ''}`;
  const q = new URLSearchParams();
  if (r.exerciseId) q.set('ex', r.exerciseId);
  q.set('edit', r.id);
  q.set('from', from);
  const readOnly = store.status === 'broken' || store.status === 'too_new';
  const onDelete = async () => {
    const ok = await confirmDialog({ title: '記録を削除', message: `${r.date} ${name} ${L.recordValueText(r)} を削除します。`, okLabel: '削除', danger: true });
    if (!ok) return false;
    const res = L.deleteRecord(store.getState(), r.id);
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
        rerender();
      },
    });
    rerender();
    return true;
  };
  const delBtn = h('button', { class: 'btn danger', type: 'button', disabled: readOnly, 'data-delete-record': r.id }, '削除');
  guardClick(delBtn, onDelete);
  return h('li', { class: 'rec-row', 'data-record': r.id },
    h('a', { class: 'rec-main', href: `#/entry/${r.equipmentId}?${q.toString()}`, 'aria-label': `${r.date} ${name} ${L.recordValueText(r)} を編集` },
      showName && showDate ? h('span', { class: 'muted' }, r.date) : null,
      showName ? h('span', { class: 'name' }, name) : h('span', { class: 'name' }, r.date),
      h('span', { class: 'rec-val' }, L.recordValueText(r)),
      trend ? h('span', { class: 'trend', 'aria-label': { '↑': '前回より増加', '→': '前回と同じ', '↓': '前回より減少', '－': '前回なし' }[trend] }, trend) : null),
    delBtn);
}
