// S3 設定。T20 書き出し / T21 データ読み込み / T22 プラン取り込み / T29 種目の編集・削除 / Q-12 消失リスクの説明。
import { h, toast, confirmDialog, showBanner } from '../ui.js';
import { LIMITS } from '../master.js';
import { EQUIPMENT } from '../master.js';
import * as L from '../logic.js';
import { segment } from './history.js';
import { exerciseForm } from './exform.js';
import { performExport, markExported, exportStatusText } from '../exporter.js';
import { parseImportText } from '../importer.js';
import { parsePlanText } from '../plan.js';
import { localDateStr } from '../util.js';

export function render(container, { store }) {
  const readOnly = store.status === 'broken' || store.status === 'too_new';
  let editingId = null;   // 編集中の種目id
  let addingFor = null;   // 追加フォームを開いている器具id

  const commit = (res) => {
    if (!res.ok) return res;
    const c = store.commit(res.state);
    if (!c.ok) { showBanner(c.error || '保存できませんでした'); return { ok: false, errors: { _: '保存できませんでした' } }; }
    showBanner('');
    return res;
  };


  const errorList = (errors) => h('ul', { class: 'err-list', role: 'alert' }, errors.slice(0, 5).map((m) => h('li', {}, m)));
  const readFile = (file) => (typeof file.text === 'function' ? file.text() : new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(fr.error); fr.readAsText(file); }));
  const fileButton = (label, attr, onFile) => {
    const input = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': label, [attr]: '1', disabled: readOnlyForImport });
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0];
      if (!f) return;
      if (f.size > LIMITS.importMaxBytes) { onFile(null, `ファイルが大きすぎます(${Math.round(LIMITS.importMaxBytes / 1024 / 1024)}MBまで)`); input.value = ''; return; }
      let text;
      try { text = await readFile(f); } catch (e) { onFile(null, 'ファイルを読めませんでした'); input.value = ''; return; }
      await onFile(text, null);
      input.value = ''; // 同じファイルを再選択できるように
    });
    return h('label', { class: 'btn file-btn' }, label, input);
  };
  const readOnlyForImport = false; // 保存データが読めない状態でも、復元のための読み込み操作は出す(commit 可否は store が判断)

  function exportSection() {
    const status = h('p', { class: 'muted', 'data-export-status': '1' }, exportStatusText(store.getState()));
    const msg = h('div', { 'data-export-msg': '1' });
    const btn = h('button', { class: 'btn primary', type: 'button', 'data-export': '1' }, '書き出す');
    btn.addEventListener('click', async () => {
      btn.disabled = true; btn.textContent = '書き出し中…'; msg.textContent = '';
      const now = new Date();
      let res;
      try { res = await performExport(store.getState(), now); } catch (e) { res = { status: 'failed', error: '書き出しに失敗しました' }; }
      btn.disabled = false; btn.textContent = '書き出す';
      if (res.status === 'shared' || res.status === 'downloaded') {
        const c = store.commit(markExported(store.getState(), res.exportedAt));
        if (!c.ok) showBanner('書き出しは完了しましたが、最終書き出し日時を保存できませんでした');
        status.textContent = exportStatusText(store.getState());
        toast(res.status === 'shared' ? '書き出しました' : `${res.fileName} をダウンロードしました`);
      } else if (res.status === 'cancelled') {
        msg.append(h('p', { class: 'muted' }, '書き出しを取り消しました(最終書き出し日時は更新していません)'));
      } else {
        msg.append(h('p', { class: 'field-error', role: 'alert' }, res.error || '書き出しに失敗しました'));
      }
    });
    return h('section', { 'data-section': 'export' }, h('h3', {}, 'データの書き出し'),
      h('div', { class: 'card notice', 'data-risk': '1' },
        h('p', {}, '記録はこの端末のブラウザ内だけに保存されています。端末やブラウザの保存領域が消えると、記録も失われることがあります。Safariのタブとホーム画面から開いたアプリでは、保存場所が別になる場合もあります。'),
        h('p', {}, '定期的に「書き出す」でファイルを保存し、Google Driveなどに置いておくと、あとから復元できます。'),
        h('p', { class: 'muted' }, '記録を削除した直後の「取り消し」は5秒間だけ使えます。')),
      status, btn, msg);
  }

  // 読み込み(置換)の確認ダイアログから呼ぶ「先に現在のデータを書き出す」。成功時のみ最終書き出し日時を更新
  async function exportCurrent() {
    let res;
    try { res = await performExport(store.getState(), new Date()); } catch (e) { res = { status: 'failed' }; }
    if (res.status === 'shared' || res.status === 'downloaded') {
      const c = store.commit(markExported(store.getState(), res.exportedAt));
      const st = container.querySelector('[data-export-status]'); if (st) st.textContent = exportStatusText(store.getState());
      return c.ok ? '現在のデータを書き出しました。続けて「置き換える」を押せます。' : '書き出しは完了しましたが、最終書き出し日時を保存できませんでした。';
    }
    return res.status === 'cancelled' ? '書き出しを取り消しました。' : '書き出しに失敗しました。';
  }

  function importSection() {
    const msg = h('div', { 'data-import-msg': '1' });
    const btn = fileButton('ファイルを選んで読み込む', 'data-import-file', async (text, readErr) => {
      msg.textContent = '';
      if (readErr) { msg.append(errorList([readErr])); return; }
      const r = parseImportText(text, store.getState());
      if (!r.ok) { msg.append(h('p', { class: 'field-error' }, '読み込めません。現在のデータは変更していません。'), errorList(r.errors)); return; }
      const sm = r.summary;
      const ok = await confirmDialog({
        title: 'データを読み込む',
        message: `現在のデータを全て置き換えます。読み込む内容: 記録${sm.records}件、基準値${sm.baselines}件、登録種目${sm.exercises}件、プラン${sm.hasPlan ? 'あり' : 'なし'}。`,
        okLabel: '置き換える', danger: true,
        extra: { label: '先に現在のデータを書き出す', onClick: exportCurrent },
      });
      if (!ok) { msg.append(h('p', { class: 'muted' }, '読み込みをキャンセルしました。現在のデータは変更していません。')); return; }
      const c = store.commit(r.state, { restore: true });
      if (!c.ok) { showBanner(c.error || '保存できませんでした'); msg.append(h('p', { class: 'field-error' }, c.error || '保存できませんでした。現在のデータは変更していません。')); return; }
      showBanner('');
      toast('読み込みました');
      draw();
    });
    return h('section', { 'data-section': 'import' }, h('h3', {}, 'データの読み込み'),
      h('p', { class: 'muted' }, 'このアプリで書き出したファイルから復元します。現在のデータは置き換わります(実行前に確認します)。'), btn, msg);
  }

  function planSection() {
    const plan = store.getState().plan;
    const msg = h('div', { 'data-plan-msg': '1' });
    const info = plan
      ? h('p', { 'data-plan-info': '1' }, `現在のプラン: 週開始日 ${plan.weekStart}、取り込み日時 ${plan.importedAt ? `${localDateStr(new Date(plan.importedAt))} ${new Date(plan.importedAt).toTimeString().slice(0, 5)}` : '不明'}`)
      : h('p', { class: 'muted', 'data-plan-info': '1' }, 'プランは未取り込み');
    const btn = fileButton('プランのファイルを選んで取り込む', 'data-plan-file', async (text, readErr) => {
      msg.textContent = '';
      if (readErr) { msg.append(errorList([readErr])); return; }
      const r = parsePlanText(text, store.getState(), { now: new Date() });
      if (!r.ok) { msg.append(h('p', { class: 'field-error' }, '取り込めません。現在のプランは変更していません。'), errorList(r.errors)); return; }
      const c = store.commit(r.state);
      if (!c.ok) { showBanner(c.error || '保存できませんでした'); msg.append(h('p', { class: 'field-error' }, '保存できませんでした。現在のプランは変更していません。')); return; }
      showBanner('');
      toast('プランを取り込みました');
      draw();
    });
    return h('section', { 'data-section': 'plan' }, h('h3', {}, 'プラン取り込み'),
      h('p', { class: 'muted' }, '週間プランのファイルを読み込みます。取り込んだプランは「今日」画面に予定として表示されるだけで、記録や入力欄は変わりません。'),
      info, btn, msg);
  }

  function exerciseSection() {
    const sec = h('section', { 'data-section': 'exercises' }, h('h3', {}, '種目の管理'),
      h('p', { class: 'muted' }, 'ダンベル・ファンクショナルトレーナーの種目を登録・編集・削除できます。削除しても過去の記録は残ります。'));
    for (const eq of EQUIPMENT.filter((e) => e.custom)) {
      const list = L.exercisesOf(store.getState(), eq.id);
      const block = h('div', { class: 'card', 'data-equipment': eq.id }, h('h4', {}, eq.name));
      if (!list.length) block.append(h('p', { class: 'muted' }, '登録された種目はありません'));
      for (const ex of list) {
        if (editingId === ex.id) {
          block.append(exerciseForm({
            initialName: ex.name, initialTags: ex.tags, submitLabel: '保存',
            onSubmit: (name, tags) => {
              const r = commit(L.editExercise(store.getState(), ex.id, name, tags));
              if (!r.ok) return r;
              toast('種目を更新しました'); editingId = null; draw(); return { ok: true };
            },
            onCancel: () => { editingId = null; draw(); },
          }));
          continue;
        }
        block.append(h('div', { class: 'row', 'data-exercise': ex.id },
          h('div', { class: 'grow' }, h('div', { class: 'name' }, ex.name), h('div', { class: 'tags' }, ex.tags.map((t) => h('span', { class: 'tag' }, t)))),
          h('button', { class: 'btn', type: 'button', disabled: readOnly, 'data-edit': ex.id, onclick: () => { editingId = ex.id; addingFor = null; draw(); } }, '編集'),
          h('button', { class: 'btn danger', type: 'button', disabled: readOnly, 'data-delete': ex.id, onclick: async () => {
            const ok = await confirmDialog({
              title: '種目を削除', message: `「${ex.name}」を削除します。過去の記録は残り、履歴では引き続き表示されます。`, okLabel: '削除', danger: true,
            });
            if (!ok) return;
            const r = commit(L.deleteExercise(store.getState(), ex.id));
            if (r.ok) { toast('種目を削除しました'); draw(); }
          } }, '削除')));
      }
      if (addingFor === eq.id) {
        block.append(exerciseForm({
          submitLabel: '追加',
          onSubmit: (name, tags) => {
            const r = commit(L.registerExercise(store.getState(), eq.id, name, tags));
            if (!r.ok) return r;
            toast('種目を登録しました'); addingFor = null; draw(); return { ok: true };
          },
          onCancel: () => { addingFor = null; draw(); },
        }));
      } else {
        block.append(h('button', { class: 'btn', type: 'button', disabled: readOnly, 'data-add': eq.id, onclick: () => { addingFor = eq.id; editingId = null; draw(); } }, '種目を追加'));
      }
      sec.append(block);
    }
    return sec;
  }

  function draw() {
    container.textContent = '';
    container.append(
      segment('settings'),
      h('section', { 'data-view': 'settings' },
        h('h2', {}, '設定'),
        exportSection(),
        importSection(),
        planSection(),
        exerciseSection(),
      ),
    );
  }
  draw();
}
