// テスト本体(T02〜T06)。後続タスクのテストはここに追記する。
import { fakeStorage } from './harness.js';
import { EQUIPMENT, TAG_VOCABULARY, SUGGEST_RULE, LIMITS, getEquipment } from '../js/master.js';
import { localDateStr, isRealDate, addDays, daysBetween, newId, fmtNum, parseHash } from '../js/util.js';
import * as V from '../js/validate.js';
import { createStore, loadState, initialState, STATE_KEY, BROKEN_KEY, requestPersist, mergeStates } from '../js/store.js';
import { calcRange, suggestAvailability, reviewDate, checkJump } from '../js/suggest.js';
import * as L from '../js/logic.js';
import { buildExport, exportFileName, performExport, markExported, exportStatusText, deriveByTrack } from '../js/exporter.js';
import { parseImportText } from '../js/importer.js';
import { validatePlan, importPlan, parsePlanText, todaysPlan, planWeightView, PLAN_WEIGHT_NOTE } from '../js/plan.js';
import { generatePlan, normalizeOptions, targetFor, getTheme, THEMES } from '../js/planner.js';

export function register(t) {
  const { test, eq, ok, notOk } = t;

  // ---- T02 master ----
  test('T02 件数=22', () => eq(EQUIPMENT.length, 22));
  test('T02 idが一意', () => eq(new Set(EQUIPMENT.map((e) => e.id)).size, 22));
  test('T02 タグが語彙内(語彙は7種)', () => {
    eq(TAG_VOCABULARY.length, 7);
    ok(EQUIPMENT.every((e) => e.tags.every((g) => TAG_VOCABULARY.includes(g))));
  });
  test('T02 ファンクショナル/ダンベルのみcustom', () => {
    eq(EQUIPMENT.filter((e) => e.custom).map((e) => e.id).sort(), ['dumbbell', 'functional_trainer']);
  });
  test('T02 ルームランナーはdur・有酸素', () => {
    const e = getEquipment('treadmill'); eq(e.recordType, 'dur'); eq(e.tags, ['有酸素']);
  });
  test('T02 シットアップベンチはrs_optw', () => eq(getEquipment('situp_bench').recordType, 'rs_optw'));
  test('T02 recordType内訳 wrs=15/rs_optw=6/dur=1', () => {
    const c = (k) => EQUIPMENT.filter((e) => e.recordType === k).length;
    eq([c('wrs'), c('rs_optw'), c('dur')], [15, 6, 1]);
  });
  test('T02 効果説明note/sourceは全てnull', () => ok(EQUIPMENT.every((e) => e.note === null && e.source === null)));
  test('T02 設計2.2の表と一致(id順・名称・タグ)', () => {
    const exp = [
      ['shoulder_press', 'ショルダープレス', ['肩', '腕']], ['chest_press', 'チェストプレス', ['胸', '腕']],
      ['lat_pulldown', 'ラットプルダウン', ['背中', '腕']], ['seated_row', 'シーテッドロー', ['背中', '腕']],
      ['pec_fly', 'ペックフライ', ['胸']], ['rear_delt', 'リアデルト', ['肩', '背中']],
      ['abdominal', 'アブドミナル', ['体幹']], ['rotary_torso', 'ロータリートルソー', ['体幹']],
      ['situp_bench', 'シットアップベンチ', ['体幹']], ['leg_press', 'レッグプレス', ['下肢']],
      ['hip_adduction', 'ヒップアダクション', ['下肢']], ['hip_abduction', 'ヒップアブダクション', ['下肢']],
      ['leg_curl', 'レッグカール', ['下肢']], ['leg_extension', 'レッグエクステンション', ['下肢']],
      ['functional_trainer', 'ファンクショナルトレーナー', []], ['dumbbell', 'ダンベル', []],
      ['treadmill', 'ルームランナー', ['有酸素']],
      ['plank', 'プランク（自重）', ['体幹']], ['side_plank', 'サイドプランク（自重）', ['体幹']],
      ['dead_bug', 'デッドバグ（自重）', ['体幹']], ['bird_dog', 'バードドッグ（自重）', ['体幹']], ['russian_twist', 'ロシアンツイスト（自重）', ['体幹']],
    ];
    eq(EQUIPMENT.map((e) => [e.id, e.name, e.tags]), exp);
  });
  test('T02 SUGGEST_RULE', () => {
    eq(SUGGEST_RULE.retrievedAt, '2026-11-15');
    eq([SUGGEST_RULE.pctMin, SUGGEST_RULE.pctMax, SUGGEST_RULE.step], [0.02, 0.10, 1]);
    ok(SUGGEST_RULE.source.includes('ACSM 2009'));
    ok(SUGGEST_RULE.disclaimer.includes('痛みがあれば中止'));
  });

  // ---- T03 util ----
  test('T03 localDateStr はローカル日付', () => eq(localDateStr(new Date(2026, 10, 5, 23, 59)), '2026-11-05'));
  test('T03 isRealDate', () => {
    ok(isRealDate('2026-02-28')); notOk(isRealDate('2026-02-30')); notOk(isRealDate('2026-2-3')); notOk(isRealDate(null));
    ok(isRealDate('2028-02-29')); notOk(isRealDate('2026-02-29'));
  });
  test('T03 addDays/daysBetween', () => {
    eq(addDays('2026-11-15', 28), '2026-12-13'); eq(addDays('2026-12-30', 3), '2027-01-02');
    eq(daysBetween('2026-11-10', '2026-11-15'), 5); eq(daysBetween('2026-11-15', '2026-11-15'), 0);
    eq(daysBetween('2026-03-01', '2026-03-31'), 30);
  });
  test('T03 newId は接頭辞付きで一意', () => {
    const a = newId('rec'), b = newId('rec');
    ok(a.startsWith('rec_')); ok(a !== b);
  });
  test('T03 fmtNum', () => { eq(fmtNum(60), '60'); eq(fmtNum(0.1 + 0.2), '0.3'); eq(fmtNum(null), ''); });
  test('T03 parseHash', () => {
    eq(parseHash('#/today'), { name: 'today', param: null, query: {} });
    eq(parseHash('#/entry/leg_press?ex=ex_1&edit=rec_2'), { name: 'entry', param: 'leg_press', query: { ex: 'ex_1', edit: 'rec_2' } });
    eq(parseHash('#/history?eq=dumbbell%2Fex_1').query.eq, 'dumbbell/ex_1');
    eq(parseHash('').name, '');
  });

  // ---- T04 validate ----
  const w = (v, o) => V.validateWeight(v, o);
  test('T04 重量 空は拒否', () => notOk(w('').ok));
  test('T04 重量 0/-1/501/abc/0.55 拒否', () => {
    for (const v of ['0', '-1', '501', 'abc', '0.55', '1e2', 'NaN', null, undefined, NaN, Infinity]) notOk(w(v).ok, `値=${v}`);
  });
  test('T04 重量 500/0.5/62.5/"60" 可', () => {
    eq(w('500'), { ok: true, value: 500 }); eq(w(0.5).value, 0.5); eq(w('62.5').value, 62.5); eq(w(' 60 ').value, 60);
  });
  test('T04 重量 required:false は空欄可(null)、入力時は同規則', () => {
    eq(w('', { required: false }), { ok: true, value: null });
    notOk(w('0', { required: false }).ok); notOk(w('501', { required: false }).ok);
  });
  test('T04 回数 0/101/1.5/空/abc 拒否、1/100 可', () => {
    for (const v of ['0', '101', '1.5', '', 'abc', '-3']) notOk(V.validateReps(v).ok, `値=${v}`);
    eq(V.validateReps('1').value, 1); eq(V.validateReps(100).value, 100);
  });
  test('T04 セット 0/21 拒否、1/20 可', () => {
    notOk(V.validateSets('0').ok); notOk(V.validateSets('21').ok); notOk(V.validateSets('').ok);
    ok(V.validateSets('1').ok); ok(V.validateSets('20').ok);
  });
  test('T04 時間 0拒否・負・空・abc 拒否、20/0.5 可', () => {
    for (const v of ['0', '-1', '', 'abc']) notOk(V.validateDuration(v).ok, `値=${v}`);
    eq(V.validateDuration('20').value, 20); ok(V.validateDuration('0.5').ok);
  });
  test('T04 距離 任意(空はnull)・0拒否・負拒否', () => {
    eq(V.validateDistance(''), { ok: true, value: null }); notOk(V.validateDistance('0').ok);
    notOk(V.validateDistance('-1').ok); eq(V.validateDistance('3.2').value, 3.2);
  });
  test('T04 種目名 空/空白のみ/31文字/重複 拒否、30文字・前後空白除去 可', () => {
    notOk(V.validateExerciseName('').ok); notOk(V.validateExerciseName('   ').ok);
    notOk(V.validateExerciseName('あ'.repeat(31)).ok); ok(V.validateExerciseName('あ'.repeat(30)).ok);
    eq(V.validateExerciseName('  カール  ').value, 'カール');
    notOk(V.validateExerciseName('カール', ['カール']).ok);
    ok(V.validateExerciseName('カール', ['プレス']).ok);
  });
  test('T04 部位タグ 0個・語彙外 拒否、語彙内1つ以上 可', () => {
    notOk(V.validateTags([]).ok); notOk(V.validateTags(['脚']).ok); notOk(V.validateTags('腕').ok);
    notOk(V.validateTags(['種目による']).ok);
    eq(V.validateTags(['腕', '腕', '肩']).value, ['腕', '肩']);
  });
  test('T04 見直し間隔 1〜12の整数', () => {
    for (const v of ['0', '13', '1.5', '', 'x']) notOk(V.validateReviewWeeks(v).ok, `値=${v}`);
    ok(V.validateReviewWeeks('1').ok); ok(V.validateReviewWeeks(12).ok);
  });
  test('T04 日付 実在のみ', () => {
    ok(V.validateDate('2026-11-15').ok); notOk(V.validateDate('2026-13-01').ok); notOk(V.validateDate('').ok);
  });
  test('T04 日本語エラーメッセージ', () => ok(/重量/.test(w('0').error)));

  // ---- T05 store ----
  test('T05 空ストレージ→empty・初期state', () => {
    const s = createStore(fakeStorage());
    eq(s.status, 'empty'); eq(s.getState(), initialState());
  });
  test('T05 保存→再読込で同一内容', () => {
    const st = fakeStorage();
    const a = createStore(st);
    const next = { ...a.getState(), records: [{ id: 'rec_1', date: '2026-11-15', equipmentId: 'leg_press', weightKg: 60, reps: 10, sets: 3 }] };
    ok(a.commit(next).ok);
    const b = createStore(st);
    eq(b.status, 'ok'); eq(b.getState(), next);
  });
  test('T05 書込失敗時は旧状態保持・メモリも不変', () => {
    const st = fakeStorage();
    const a = createStore(st);
    const good = { ...a.getState(), records: [{ id: 'rec_1' }] };
    a.commit(good);
    st.failSet = true;
    const r = a.commit({ ...good, records: [{ id: 'rec_1' }, { id: 'rec_2' }] });
    notOk(r.ok); ok(r.error.includes('保存できませんでした'));
    eq(a.getState().records.length, 1);
    st.failSet = false;
    eq(JSON.parse(st.getItem(STATE_KEY)).records.length, 1);
  });
  test('T05 壊れたJSON→broken・原文を退避・元を上書きしない', () => {
    const st = fakeStorage({ [STATE_KEY]: '{oops' });
    const s = createStore(st);
    eq(s.status, 'broken'); eq(st.getItem(BROKEN_KEY), '{oops');
    eq(st.getItem(STATE_KEY), '{oops');
    notOk(s.commit(initialState()).ok, 'broken中はcommit拒否');
    eq(st.getItem(STATE_KEY), '{oops');
  });
  test('T05 schemaVersion:999→too_new・拒否・退避', () => {
    const raw = JSON.stringify({ schemaVersion: 999, records: [] });
    const st = fakeStorage({ [STATE_KEY]: raw });
    const s = createStore(st);
    eq(s.status, 'too_new'); eq(st.getItem(BROKEN_KEY), raw); eq(st.getItem(STATE_KEY), raw);
    notOk(s.commit(initialState()).ok);
  });
  test('T05 構造不正(recordsが配列でない/schemaVersion欠落)→broken', () => {
    eq(loadState(fakeStorage({ [STATE_KEY]: JSON.stringify({ schemaVersion: 1, records: {} }) })).status, 'broken');
    eq(loadState(fakeStorage({ [STATE_KEY]: JSON.stringify({ records: [] }) })).status, 'broken');
    eq(loadState(fakeStorage({ [STATE_KEY]: '[]' })).status, 'broken');
    eq(loadState(fakeStorage({ [STATE_KEY]: 'null' })).status, 'broken');
  });
  test('T05 既存の別内容の退避は上書きしない', () => {
    const st = fakeStorage({ [STATE_KEY]: '{bad2', [BROKEN_KEY]: '{bad1' });
    createStore(st);
    eq(st.getItem(BROKEN_KEY), '{bad1');
    ok(st.keys().some((k) => k.startsWith(BROKEN_KEY + '.')));
  });
  test('T05 migrate: 欠けたキーを既定値で補完', () => {
    const st = fakeStorage({ [STATE_KEY]: JSON.stringify({ schemaVersion: 1 }) });
    const s = createStore(st);
    eq(s.status, 'ok'); eq(s.getState().records, []); eq(s.getState().meta.lastExportedAt, null);
  });
  test('T05 persist要求は1回だけ・meta記録', async () => {
    const s = createStore(fakeStorage());
    let calls = 0;
    const nav = { storage: { persist: async () => { calls++; return false; } } };
    const r1 = await requestPersist(nav, s);
    const r2 = await requestPersist(nav, s);
    eq(calls, 1); eq(r1.requested, true); eq(r2.requested, false);
    eq(s.getState().meta.persistRequested, true);
  });
  test('T05 persist非対応でも例外なし', async () => {
    const s = createStore(fakeStorage());
    eq((await requestPersist({}, s)).requested, false);
  });

  // ---- T06 suggest ----
  const range = (B) => { const r = calcRange(B); return r.ok ? [r.lo, r.hi] : null; };
  test('T06 B=50→(1,5)', () => eq(range(50), [1, 5]));
  test('T06 B=20→(1,2)', () => eq(range(20), [1, 2]));
  test('T06 B=100→(2,10)', () => eq(range(100), [2, 10]));
  test('T06 B=24→(1,2)', () => eq(range(24), [1, 2]));
  test('T06 結果重量と単一値判定', () => {
    const r = calcRange(50); eq([r.resultLo, r.resultHi, r.single], [51, 55, false]);
    const s = calcRange(10); eq([s.lo, s.hi, s.single], [1, 1, true]);
  });
  test('T06 異常値は計算拒否', () => {
    for (const B of [0.5, 0, -5, NaN, Infinity, '50', null, undefined, 501]) eq(calcRange(B).ok, false, `B=${B}`);
  });
  const wrs = getEquipment('leg_press');
  const base = { weightKg: 50, reps: 10, sets: 1 };
  test('T06 ルームランナーは不可', () => eq(suggestAvailability({ equipment: getEquipment('treadmill'), baseline: base }), { show: false, reason: 'not_applicable' }));
  test('T06 出典空・取得日空は不可', () => {
    eq(suggestAvailability({ equipment: wrs, baseline: base, rule: { ...SUGGEST_RULE, source: '' } }).reason, 'no_source');
    eq(suggestAvailability({ equipment: wrs, baseline: base, rule: { ...SUGGEST_RULE, retrievedAt: '' } }).show, false);
  });
  test('T06 基準値なしは未計測', () => eq(suggestAvailability({ equipment: wrs, baseline: null }), { show: false, reason: 'unmeasured' }));
  test('T06 基準値ありwrsは表示可', () => eq(suggestAvailability({ equipment: wrs, baseline: base }), { show: true, reason: 'ok' }));
  test('T06 rs_optw: 基準に重量あり→可、重量なし→不可、未計測→未計測', () => {
    const e = getEquipment('situp_bench');
    eq(suggestAvailability({ equipment: e, baseline: base }).show, true);
    eq(suggestAvailability({ equipment: e, baseline: { weightKg: null, reps: 10, sets: 1 } }).reason, 'not_applicable');
    eq(suggestAvailability({ equipment: e, baseline: null }).reason, 'unmeasured');
  });
  test('T06 FR-09: 前回60で66は警告なし/66.1は警告/前回なしは警告なし', () => {
    eq(checkJump(60, 66).warn, false); eq(checkJump(60, 66.1).warn, true);
    eq(checkJump(null, 100).warn, false); eq(checkJump(undefined, 100).warn, false); eq(checkJump(60, 67).warn, true);
    eq(checkJump(60, 50).warn, false);
  });
  test('T06 見直し日=計測日(ローカル)+週×7日', () => {
    const iso = new Date(2026, 10, 15, 12, 0, 0).toISOString(); // ローカル 2026-11-15 12:00
    eq(reviewDate(iso, 4), '2026-12-13'); eq(reviewDate(iso, 1), '2026-11-22'); eq(reviewDate(iso, 12), '2027-02-07');
  });

  // ---- T08〜T15, T29 logic ----
  const D = (d, h = 10) => new Date(2026, 10, d, h, 0, 0);
  const rin = (weight, reps = 10, sets = 3, extra = {}) => ({ weight, reps, sets, ...extra });
  const add = (s, eqId, exId, input, now) => { const r = L.addRecord(s, eqId, exId, input, { now }); if (!r.ok) throw new Error('addRecord失敗 ' + JSON.stringify(r.errors)); return r.state; };

  test('T08 trackKey: 固定器具はid、登録種目は id/exId', () => {
    eq(L.trackKey('leg_press'), 'leg_press'); eq(L.trackKey('dumbbell', 'ex_1'), 'dumbbell/ex_1');
  });
  test('T08 プリセット: 記録なし・基準値なし→空欄', () => {
    const p = L.presetFor(initialState(), 'leg_press'); eq([p.weightKg, p.reps, p.sets, p.source], [null, null, null, 'none']);
  });
  test('T08 プリセット: 基準値のみ→重量・回数、セットは空', () => {
    const s = L.saveBaseline(initialState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(15) }).state;
    const p = L.presetFor(s, 'leg_press'); eq([p.weightKg, p.reps, p.sets, p.source], [60, 10, null, 'baseline']);
  });
  test('T08 プリセット: 前回の記録が基準値より優先(最新=日付・作成日時順)', () => {
    let s = L.saveBaseline(initialState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    s = add(s, 'leg_press', null, rin('62', 8, 2), D(10, 9));
    s = add(s, 'leg_press', null, rin('64', 6, 4), D(10, 11));
    const p = L.presetFor(s, 'leg_press'); eq([p.weightKg, p.reps, p.sets, p.source], [64, 6, 4, 'record']);
  });
  test('T08 プランの値は入力欄(プリセット)に入らない', () => {
    const s = { ...initialState(), plan: { days: [{ date: '2026-11-15', items: [{ equipmentId: 'leg_press', sets: 5, reps: 5, weightKg: 99 }] }] } };
    const p = L.presetFor(s, 'leg_press'); eq([p.weightKg, p.reps, p.sets], [null, null, null]);
  });
  test('T09 正常保存でrecordsが1件増える(同日同器具は別レコード)', () => {
    let s = add(initialState(), 'leg_press', null, rin('60'), D(15, 9));
    eq(s.records.length, 1);
    s = add(s, 'leg_press', null, rin('60'), D(15, 10));
    eq(s.records.length, 2); ok(s.records[0].id !== s.records[1].id);
    eq([s.records[0].date, s.records[0].exerciseId, s.records[0].durationMin], ['2026-11-15', null, null]);
  });
  test('T09 不正値(重量0/空/501、回数0、セット21)は保存されず理由が返る', () => {
    const s0 = initialState();
    for (const bad of [rin('0'), rin(''), rin('501'), rin('60', 0), rin('60', 10, 21), rin('abc')]) {
      const r = L.addRecord(s0, 'leg_press', null, bad, { now: D(15) });
      notOk(r.ok); ok(Object.keys(r.errors).length > 0);
    }
    eq(s0.records.length, 0);
  });
  test('T09 エラー時にstateは不変(records参照が同一)', () => {
    const s0 = add(initialState(), 'leg_press', null, rin('60'), D(15));
    const before = JSON.stringify(s0);
    L.addRecord(s0, 'leg_press', null, rin('0'), { now: D(15) });
    eq(JSON.stringify(s0), before);
  });
  test('T09 保存→commit→再読込でrecordsが残る', () => {
    const st = fakeStorage(); const a = createStore(st);
    ok(a.commit(add(a.getState(), 'leg_press', null, rin('60'), D(15))).ok);
    eq(createStore(st).getState().records.length, 1);
  });
  test('T09 書込失敗時はメモリ・保存とも旧状態', () => {
    const st = fakeStorage(); const a = createStore(st);
    a.commit(add(a.getState(), 'leg_press', null, rin('60'), D(15)));
    st.failSet = true;
    notOk(a.commit(add(a.getState(), 'leg_press', null, rin('61'), D(16))).ok);
    eq(a.getState().records.length, 1);
  });
  test('T09 シットアップベンチは重量空欄で保存可、他器具は重量必須', () => {
    const s = add(initialState(), 'situp_bench', null, { weight: '', reps: '15', sets: '3' }, D(15));
    eq(s.records[0].weightKg, null);
    notOk(L.addRecord(initialState(), 'leg_press', null, { weight: '', reps: '10', sets: '3' }, { now: D(15) }).ok);
    notOk(L.addRecord(initialState(), 'situp_bench', null, { weight: '0', reps: '15', sets: '3' }, { now: D(15) }).ok);
  });
  test('T10 FR-09: 前回60で67は警告・66は警告なし(警告は保存を妨げない)', () => {
    eq(checkJump(60, 67).warn, true); eq(checkJump(60, 66).warn, false);
    const s = add(initialState(), 'leg_press', null, rin('60'), D(14));
    ok(L.addRecord(s, 'leg_press', null, rin('67'), { now: D(15) }).ok);
  });
  test('T11 初回計測: baselinesに保存(セット1固定、adoption null、history空)', () => {
    const r = L.saveBaseline(initialState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(15) });
    ok(r.ok); const b = r.state.baselines.leg_press;
    eq([b.weightKg, b.reps, b.sets, b.reviewWeeks, b.adoption, b.history, b.equipmentId, b.exerciseId], [60, 10, 1, 4, null, [], 'leg_press', null]);
    eq(b.measuredAt, D(15).toISOString());
  });
  test('T11 未計測でも記録可能', () => ok(L.addRecord(initialState(), 'leg_press', null, rin('60'), { now: D(15) }).ok));
  test('T11 再計測: 直前の基準値がhistory末尾に残り、最上位が最新。2回でhistory2件(古い順)', () => {
    let s = L.saveBaseline(initialState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    s = L.saveBaseline(s, 'leg_press', null, { weight: '65', reps: '9', reviewWeeks: '6' }, { now: D(8) }).state;
    let b = s.baselines.leg_press;
    eq([b.weightKg, b.history.length, b.history[0].weightKg, b.history[0].measuredAt], [65, 1, 60, D(1).toISOString()]);
    s = L.saveBaseline(s, 'leg_press', null, { weight: '70', reps: '8', reviewWeeks: '4' }, { now: D(15) }).state;
    b = s.baselines.leg_press;
    eq([b.weightKg, b.history.map((x) => x.weightKg), b.history[1].reviewWeeks], [70, [60, 65], 6]);
  });
  test('T11 再計測でadoptionはnullに戻り、旧adoptionはhistory側に残る', () => {
    let s = L.saveBaseline(initialState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    s = L.adoptIncrement(s, 'leg_press', null, 2, { now: D(2) }).state;
    s = L.saveBaseline(s, 'leg_press', null, { weight: '65', reps: '10', reviewWeeks: '4' }, { now: D(8) }).state;
    eq(s.baselines.leg_press.adoption, null); eq(s.baselines.leg_press.history[0].adoption.incrementKg, 2);
  });
  test('T11 不正値(回数0・重量0・見直し13週)は拒否し既存不変、ルームランナーは計測不可', () => {
    const s = L.saveBaseline(initialState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    for (const bad of [{ weight: '60', reps: '0', reviewWeeks: '4' }, { weight: '0', reps: '10', reviewWeeks: '4' }, { weight: '60', reps: '10', reviewWeeks: '13' }]) {
      notOk(L.saveBaseline(s, 'leg_press', null, bad, { now: D(2) }).ok);
    }
    eq(s.baselines.leg_press.history.length, 0);
    notOk(L.saveBaseline(initialState(), 'treadmill', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(1) }).ok);
  });
  test('T11 シットアップ: 重量なしの計測は可(提案は出ない)、重量ありは提案可', () => {
    const s = L.saveBaseline(initialState(), 'situp_bench', null, { weight: '', reps: '15', reviewWeeks: '4' }, { now: D(1) });
    ok(s.ok); eq(s.state.baselines.situp_bench.weightKg, null);
    eq(suggestAvailability({ equipment: getEquipment('situp_bench'), baseline: s.state.baselines.situp_bench }).show, false);
    const s2 = L.saveBaseline(initialState(), 'situp_bench', null, { weight: '10', reps: '15', reviewWeeks: '4' }, { now: D(1) });
    eq(suggestAvailability({ equipment: getEquipment('situp_bench'), baseline: s2.state.baselines.situp_bench }).show, true);
  });
  test('T12 基準50kg→提案 +1〜+5kg(51〜55kg)・未計測は促し(unmeasured)・出典空は非表示', () => {
    const b = L.saveBaseline(initialState(), 'leg_press', null, { weight: '50', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state.baselines.leg_press;
    const r = calcRange(b.weightKg); eq([r.lo, r.hi, r.resultLo, r.resultHi], [1, 5, 51, 55]);
    eq(suggestAvailability({ equipment: wrs, baseline: null }).reason, 'unmeasured');
    eq(suggestAvailability({ equipment: wrs, baseline: b, rule: { ...SUGGEST_RULE, source: '' } }).show, false);
  });
  test('T12/T13 提案の計算は入力・記録・基準値を変更しない(純関数)', () => {
    const s = add(L.saveBaseline(initialState(), 'leg_press', null, { weight: '50', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state, 'leg_press', null, rin('52'), D(2));
    const before = JSON.stringify(s);
    calcRange(50); suggestAvailability({ equipment: wrs, baseline: s.baselines.leg_press });
    eq(JSON.stringify(s), before);
  });
  test('T13 採用: adoption保存・重量=基準+幅を返す・recordsは増えない', () => {
    const s0 = L.saveBaseline(initialState(), 'leg_press', null, { weight: '50', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    const r = L.adoptIncrement(s0, 'leg_press', null, 3, { now: D(2) });
    ok(r.ok); eq(r.weightKg, 53);
    eq(r.state.baselines.leg_press.adoption, { incrementKg: 3, baseWeightKg: 50, adoptedAt: D(2).toISOString() });
    eq(r.state.records.length, 0);
    eq(s0.baselines.leg_press.adoption, null);
  });
  test('T13 採用: 範囲外・非整数・未計測は拒否', () => {
    const s0 = L.saveBaseline(initialState(), 'leg_press', null, { weight: '50', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    for (const v of [0, 6, 1.5, NaN]) notOk(L.adoptIncrement(s0, 'leg_press', null, v).ok, `v=${v}`);
    notOk(L.adoptIncrement(initialState(), 'leg_press', null, 1).ok);
  });
  test('T13 採用後に+10%超なら警告(前回50→採用で55は警告なし、前回50で56は警告)', () => {
    eq(checkJump(50, 55).warn, false); eq(checkJump(50, 56).warn, true);
  });
  test('T13 採用設定は保存→再読込で保持', () => {
    const st = fakeStorage(); const a = createStore(st);
    const s1 = L.saveBaseline(a.getState(), 'leg_press', null, { weight: '50', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    a.commit(L.adoptIncrement(s1, 'leg_press', null, 2, { now: D(2) }).state);
    eq(createStore(st).getState().baselines.leg_press.adoption.incrementKg, 2);
  });

  // T14 種目登録
  const reg = (s, name, tags = ['腕'], eqId = 'dumbbell') => L.registerExercise(s, eqId, name, tags, { now: D(15) });
  test('T14 種目登録: id/タグ/deletedAt=null、固定器具には登録不可', () => {
    const r = reg(initialState(), 'ダンベルカール'); ok(r.ok);
    const e = r.state.customExercises[0];
    ok(e.id.startsWith('ex_')); eq([e.equipmentId, e.name, e.tags, e.deletedAt], ['dumbbell', 'ダンベルカール', ['腕'], null]);
    notOk(reg(initialState(), 'x', ['腕'], 'leg_press').ok);
  });
  test('T14 空名・同名・タグ0個・語彙外は拒否', () => {
    const s = reg(initialState(), 'カール').state;
    notOk(reg(s, '').ok); notOk(reg(s, 'カール').ok); notOk(reg(s, 'プレス', []).ok); notOk(reg(s, 'プレス', ['脚']).ok);
    ok(reg(s, 'カール', ['腕'], 'functional_trainer').ok); // 別器具なら同名可
  });
  test('T14 登録種目ごとにtrackが分離(前回値・基準値が混ざらない)', () => {
    let s = reg(initialState(), 'カール').state; s = reg(s, 'ラテラルレイズ', ['肩']).state;
    const [a, b] = s.customExercises.map((e) => e.id);
    s = add(s, 'dumbbell', a, rin('10'), D(15));
    eq(L.presetFor(s, 'dumbbell', a).weightKg, 10); eq(L.presetFor(s, 'dumbbell', b).weightKg, null);
    s = L.saveBaseline(s, 'dumbbell', a, { weight: '8', reps: '12', reviewWeeks: '4' }, { now: D(15) }).state;
    eq(Object.keys(s.baselines), [`dumbbell/${a}`]); eq(s.baselines[`dumbbell/${a}`].exerciseId, a);
    eq(L.presetFor(s, 'dumbbell', b).source, 'none');
  });
  test('T14 種目未選択・削除済み種目・未登録idでの記録/計測は拒否', () => {
    let s = reg(initialState(), 'カール').state; const id = s.customExercises[0].id;
    notOk(L.addRecord(s, 'dumbbell', null, rin('10'), { now: D(15) }).ok);
    notOk(L.addRecord(s, 'dumbbell', 'ex_none', rin('10'), { now: D(15) }).ok);
    s = L.deleteExercise(s, id).state;
    notOk(L.addRecord(s, 'dumbbell', id, rin('10'), { now: D(15) }).ok);
    notOk(L.saveBaseline(s, 'dumbbell', id, { weight: '10', reps: '10', reviewWeeks: '4' }).ok);
  });
  test('T14 ダンベルの重量欄は「片手kg」(マスタ名)', () => eq(getEquipment('dumbbell').name, 'ダンベル'));

  // T15 ルームランナー
  test('T15 時間のみ/時間+距離で保存、重量・回数・セットはnull', () => {
    const tm = (d, dist = '') => L.addRecord(initialState(), 'treadmill', null, { duration: d, distance: dist }, { now: D(15) });
    const a = tm('20'); ok(a.ok);
    eq([a.record.durationMin, a.record.distanceKm, a.record.weightKg, a.record.reps, a.record.sets], [20, null, null, null, null]);
    eq(tm('20', '3.2').record.distanceKm, 3.2);
  });
  test('T15 時間0/空/負・距離0/負は拒否', () => {
    const tm = (d, dist = '') => L.addRecord(initialState(), 'treadmill', null, { duration: d, distance: dist }, { now: D(15) });
    for (const d of ['0', '', '-5']) notOk(tm(d).ok); notOk(tm('20', '0').ok); notOk(tm('20', '-1').ok);
  });
  test('T15 ルームランナーは計測・提案なし、前回値は時間・距離がプリセット', () => {
    eq(suggestAvailability({ equipment: getEquipment('treadmill'), baseline: null }).reason, 'not_applicable');
    const s = L.addRecord(initialState(), 'treadmill', null, { duration: '20', distance: '3' }, { now: D(15) }).state;
    const p = L.presetFor(s, 'treadmill'); eq([p.durationMin, p.distanceKm, p.weightKg], [20, 3, null]);
  });

  // T29 種目の編集・削除
  test('T29 編集: idは不変・名称/タグ更新、過去記録が新名称で解決できる', () => {
    let s = reg(initialState(), 'ダンベルカール').state; const id = s.customExercises[0].id;
    s = add(s, 'dumbbell', id, rin('10'), D(14)); s = add(s, 'dumbbell', id, rin('12'), D(15));
    const r = L.editExercise(s, id, 'アームカール', ['腕', '肩'], { now: D(16) }); ok(r.ok);
    eq([r.state.customExercises[0].id, r.state.customExercises[0].name, r.state.customExercises[0].tags], [id, 'アームカール', ['腕', '肩']]);
    eq(L.exerciseName(r.state, id), 'アームカール'); eq(r.state.records.length, 2);
  });
  test('T29 編集の拒否(タグ0個・空名・同器具内の重複)で元の値が残る。自分自身と同名は可', () => {
    let s = reg(initialState(), 'カール').state; s = reg(s, 'プレス').state;
    const [a] = s.customExercises.map((e) => e.id);
    notOk(L.editExercise(s, a, 'カール', []).ok); notOk(L.editExercise(s, a, '  ', ['腕']).ok); notOk(L.editExercise(s, a, 'プレス', ['腕']).ok);
    eq(L.exerciseName(s, a), 'カール');
    ok(L.editExercise(s, a, 'カール', ['肩']).ok);
  });
  test('T29 削除: 論理削除でrecords/baselinesの件数不変・exerciseId参照が解決でき、選択肢から消える', () => {
    let s = reg(initialState(), 'カール').state; const id = s.customExercises[0].id;
    s = add(s, 'dumbbell', id, rin('10'), D(14)); s = add(s, 'dumbbell', id, rin('12'), D(15));
    s = L.saveBaseline(s, 'dumbbell', id, { weight: '8', reps: '10', reviewWeeks: '4' }, { now: D(15) }).state;
    const r = L.deleteExercise(s, id, { now: D(16) }); ok(r.ok);
    eq([r.state.records.length, Object.keys(r.state.baselines).length], [2, 1]);
    eq(L.exerciseName(r.state, id), 'カール'); ok(r.state.customExercises[0].deletedAt);
    eq(L.exercisesOf(r.state, 'dumbbell').length, 0); eq(L.exercisesOf(r.state, 'dumbbell', { includeDeleted: true }).length, 1);
    eq(L.recordsOfTrack(r.state, 'dumbbell', id).length, 2);
  });
  test('T29 削除済みと同名で再登録可、削除済みは編集不可・二重削除不可', () => {
    let s = reg(initialState(), 'カール').state; const id = s.customExercises[0].id;
    s = L.deleteExercise(s, id).state;
    const r = reg(s, 'カール'); ok(r.ok); ok(r.exercise.id !== id);
    notOk(L.editExercise(s, id, 'X', ['腕']).ok); notOk(L.deleteExercise(s, id).ok);
  });
  test('T29 同名種目: 別idの旧記録と新記録が混ざらない', () => {
    let s = reg(initialState(), 'カール').state; const old = s.customExercises[0].id;
    s = add(s, 'dumbbell', old, rin('10'), D(14)); s = L.deleteExercise(s, old).state;
    s = reg(s, 'カール').state; const nw = L.exercisesOf(s, 'dumbbell')[0].id;
    eq(L.presetFor(s, 'dumbbell', nw).source, 'none'); eq(L.recordsOfTrack(s, 'dumbbell', old).length, 1);
  });

  // ======== T16〜T23 ========
  // 代表データ: 記録・再計測履歴・採用・登録種目(削除済み含む)・プラン
  function PLAN_OK() {
    return {
      schemaVersion: 1, weekStart: '2026-11-16', createdAt: '2026-11-15T10:00:00.000Z',
      source: 'ACSM 2009 Position Stand（進行の目安）／連日同部位を避ける（本人指定）', disclaimer: '一般的な目安です。痛みがあれば中止。医療助言ではありません',
      days: [
        { date: '2026-11-16', focus: ['肩', '体幹'], items: [
          { equipmentId: 'shoulder_press', sets: 3, reps: 10, weightKg: null, reason: '未計測のため重量なし' },
          { equipmentId: 'treadmill', durationMin: 20, reason: '有酸素' },
          { equipmentId: 'dumbbell', exerciseName: 'ダンベルカール', sets: 3, reps: 10, weightKg: 8, reason: '前回と同じ' },
        ] },
        { date: '2026-11-18', focus: ['下肢'], items: [{ equipmentId: 'leg_press', sets: 3, reps: 10, weightKg: 62, reason: '一言' }] },
      ],
    };
  }
  function richState() {
    let s = initialState();
    s = L.saveBaseline(s, 'leg_press', null, { weight: '50', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    s = L.saveBaseline(s, 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '6' }, { now: D(8) }).state;
    s = L.adoptIncrement(s, 'leg_press', null, 2, { now: D(9) }).state;
    s = L.saveBaseline(s, 'situp_bench', null, { weight: '', reps: '15', reviewWeeks: '4' }, { now: D(2) }).state;
    s = L.registerExercise(s, 'dumbbell', 'ダンベルカール', ['腕'], { now: D(3) }).state;
    s = L.registerExercise(s, 'dumbbell', '古い種目', ['肩'], { now: D(3, 11) }).state;
    const cur = s.customExercises.find((e) => e.name === 'ダンベルカール').id;
    const old = s.customExercises.find((e) => e.name === '古い種目').id;
    s = L.saveBaseline(s, 'dumbbell', cur, { weight: '8', reps: '12', reviewWeeks: '4' }, { now: D(4) }).state;
    s = L.saveBaseline(s, 'dumbbell', old, { weight: '5', reps: '12', reviewWeeks: '4' }, { now: D(4) }).state;
    s = add(s, 'leg_press', null, rin('60'), D(10, 9)); s = add(s, 'leg_press', null, rin('62.5', 8, 2), D(12, 9));
    s = add(s, 'dumbbell', cur, rin('8'), D(11)); s = add(s, 'dumbbell', old, rin('5'), D(11, 12));
    s = add(s, 'situp_bench', null, { weight: '', reps: '15', sets: '3' }, D(12));
    s = L.addRecord(s, 'treadmill', null, { duration: '20', distance: '3.2' }, { now: D(13) }).state;
    s = L.deleteExercise(s, old, { now: D(14) }).state;
    s = importPlan(s, PLAN_OK(), { now: D(14, 20) }).state;
    s = { ...s, meta: { ...s.meta, lastExportedAt: D(14).toISOString() } };
    return s;
  }
  const stateWithDb = () => L.registerExercise(initialState(), 'dumbbell', 'ダンベルカール', ['腕'], { now: D(3) }).state;

  // ---- T17 編集・削除 ----
  test('T17 編集: 値と日付が変わり、id/createdAtは不変・updatedAt更新', () => {
    const s = add(initialState(), 'leg_press', null, rin('60'), D(15, 9)); const r0 = s.records[0];
    const r = L.updateRecord(s, r0.id, { weight: '65', reps: '8', sets: '2', date: '2026-11-14' }, { now: D(16) }); ok(r.ok);
    const n = r.state.records[0];
    eq([n.id, n.createdAt, n.weightKg, n.reps, n.sets, n.date, n.updatedAt], [r0.id, r0.createdAt, 65, 8, 2, '2026-11-14', D(16).toISOString()]);
    eq([n.equipmentId, n.exerciseId], ['leg_press', null]);
  });
  test('T17 不正値(重量0・回数0・日付不正)の編集は拒否され元の値が残る', () => {
    const s = add(initialState(), 'leg_press', null, rin('60'), D(15)); const id = s.records[0].id; const before = JSON.stringify(s);
    for (const bad of [{ weight: '0', reps: '10', sets: '3', date: '2026-11-15' }, { weight: '60', reps: '0', sets: '3', date: '2026-11-15' }, { weight: '60', reps: '10', sets: '3', date: '2026-02-30' }, { weight: '60', reps: '10', sets: '3', date: '' }]) {
      const r = L.updateRecord(s, id, bad); notOk(r.ok); ok(Object.keys(r.errors).length > 0);
    }
    eq(JSON.stringify(s), before);
    notOk(L.updateRecord(s, 'rec_none', { weight: '60', reps: '10', sets: '3', date: '2026-11-15' }).ok);
  });
  test('T17 ルームランナー・シットアップの編集(時間・重量空欄)', () => {
    let s = L.addRecord(initialState(), 'treadmill', null, { duration: '20', distance: '' }, { now: D(15) }).state;
    const r = L.updateRecord(s, s.records[0].id, { duration: '25', distance: '4', date: '2026-11-15' }); ok(r.ok);
    eq([r.state.records[0].durationMin, r.state.records[0].distanceKm], [25, 4]);
    notOk(L.updateRecord(s, s.records[0].id, { duration: '0', distance: '', date: '2026-11-15' }).ok);
    s = add(initialState(), 'situp_bench', null, { weight: '', reps: '15', sets: '3' }, D(15));
    ok(L.updateRecord(s, s.records[0].id, { weight: '', reps: '20', sets: '3', date: '2026-11-15' }).ok);
  });
  test('T17 削除済み種目の記録も編集できる', () => {
    let s = stateWithDb(); const id = s.customExercises[0].id; s = add(s, 'dumbbell', id, rin('10'), D(14)); s = L.deleteExercise(s, id).state;
    ok(L.updateRecord(s, s.records[0].id, { weight: '11', reps: '10', sets: '3', date: '2026-11-14' }).ok);
  });
  test('T17 削除→取り消しで元の位置に復元。二重復元はしない', () => {
    let s = add(initialState(), 'leg_press', null, rin('60'), D(14)); s = add(s, 'leg_press', null, rin('61'), D(15)); s = add(s, 'leg_press', null, rin('62'), D(16));
    const mid = s.records[1];
    const d = L.deleteRecord(s, mid.id); ok(d.ok); eq(d.state.records.length, 2); eq(d.index, 1);
    const b = L.restoreRecord(d.state, d.record, d.index); ok(b.ok);
    eq(b.state.records.map((r) => r.id), s.records.map((r) => r.id));
    notOk(L.restoreRecord(s, mid, 1).ok, '既に存在する記録は二重追加しない');
    notOk(L.deleteRecord(s, 'rec_none').ok);
    eq(s.records.length, 3);
  });
  test('T17 削除・編集は他の記録/基準値に影響しない', () => {
    let s = L.saveBaseline(initialState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    s = add(s, 'leg_press', null, rin('60'), D(14)); s = add(s, 'leg_press', null, rin('61'), D(15));
    const d = L.deleteRecord(s, s.records[0].id);
    eq([d.state.records.length, JSON.stringify(d.state.baselines)], [1, JSON.stringify(s.baselines)]);
  });

  // ---- T18 履歴 ----
  const trends = (s, eqId, exId = null) => L.historyRows(s, eqId, exId).map((x) => x.trend);
  test('T18 前回比: 60,60,62 → 新→旧で ↑ → －。62→58を追加で ↓', () => {
    let s = add(initialState(), 'leg_press', null, rin('60'), D(10)); s = add(s, 'leg_press', null, rin('60'), D(11)); s = add(s, 'leg_press', null, rin('62'), D(12));
    eq(trends(s, 'leg_press'), ['↑', '→', '－']);
    eq(L.historyRows(s, 'leg_press').map((x) => x.record.date), ['2026-11-12', '2026-11-11', '2026-11-10']);
    s = add(s, 'leg_press', null, rin('58'), D(13));
    eq(trends(s, 'leg_press'), ['↓', '↑', '→', '－']);
  });
  test('T18 同日は createdAt 降順、記録0件は空', () => {
    let s = add(initialState(), 'leg_press', null, rin('60'), D(10, 9)); s = add(s, 'leg_press', null, rin('61'), D(10, 11));
    eq(L.historyRows(s, 'leg_press').map((x) => x.record.weightKg), [61, 60]);
    eq(L.historyRows(initialState(), 'leg_press'), []);
  });
  test('T18 ルームランナーは時間で比較、シットアップは重量なしなら回数', () => {
    let s = L.addRecord(initialState(), 'treadmill', null, { duration: '20', distance: '' }, { now: D(10) }).state;
    s = L.addRecord(s, 'treadmill', null, { duration: '25', distance: '' }, { now: D(11) }).state;
    s = L.addRecord(s, 'treadmill', null, { duration: '25', distance: '3' }, { now: D(12) }).state;
    eq(trends(s, 'treadmill'), ['→', '↑', '－']);
    let u = add(initialState(), 'situp_bench', null, { weight: '', reps: '15', sets: '3' }, D(10)); u = add(u, 'situp_bench', null, { weight: '', reps: '12', sets: '3' }, D(11));
    eq(trends(u, 'situp_bench'), ['↓', '－']);
  });
  test('T18 登録種目はtrack単位で比較(別種目と混ざらない)', () => {
    let s = L.registerExercise(initialState(), 'dumbbell', 'A', ['腕']).state; s = L.registerExercise(s, 'dumbbell', 'B', ['肩']).state;
    const [a, b] = s.customExercises.map((e) => e.id);
    s = add(s, 'dumbbell', a, rin('10'), D(10)); s = add(s, 'dumbbell', b, rin('20'), D(11)); s = add(s, 'dumbbell', a, rin('12'), D(12));
    eq(trends(s, 'dumbbell', a), ['↑', '－']); eq(trends(s, 'dumbbell', b), ['－']);
  });
  test('T18 セレクタ: 固定20+登録種目、削除済みは記録があれば「(削除済み)」付きで残る', () => {
    let s = L.registerExercise(initialState(), 'dumbbell', 'カール', ['腕']).state; s = L.registerExercise(s, 'dumbbell', '空', ['腕']).state;
    const [a, b] = s.customExercises.map((e) => e.id);
    s = add(s, 'dumbbell', a, rin('10'), D(10));
    s = L.deleteExercise(s, a).state; s = L.deleteExercise(s, b).state;
    const tr = L.historyTracks(s);
    eq(tr.filter((t) => t.exerciseId === null).length, 20);
    eq(tr.filter((t) => t.exerciseId).map((t) => t.label), ['ダンベル / カール(削除済み)']);
    eq(L.recordsOfTrack(s, 'dumbbell', a).length, 1);
  });

  // ---- T19 書き出し ----
  const NOW1 = new Date(2026, 10, 15, 10, 30, 0);
  test('T19 ファイル名 tennis-gym-log_YYYYMMDD-HHmm.json(ローカル時刻)', () => {
    eq(exportFileName(new Date(2026, 10, 5, 9, 7)), 'tennis-gym-log_20261105-0907.json');
  });
  test('T19 必須トップレベル・件数・master22・rules', () => {
    const s = richState(); const e = buildExport(s, NOW1);
    eq(Object.keys(e), ['schemaVersion', 'app', 'description', 'exportedAt', 'master', 'customExercises', 'baselines', 'records', 'plan', 'rules', 'derived', 'meta']);
    eq([e.schemaVersion, e.app, e.exportedAt, e.master.equipment.length, e.master.masterVersion], [1, 'tennis-gym-log', NOW1.toISOString(), 22, 1]);
    eq(e.master.tagVocabulary.length, 7);
    eq(e.records.length, s.records.length); eq(e.customExercises.length, 2); eq(e.baselines.length, Object.keys(s.baselines).length);
    eq([e.rules.retrievedAt, e.rules.incrementPercent, e.rules.source], ['2026-11-15', { min: 2, max: 10 }, 'ACSM 2009 Position Stand（進行の目安）']);
    eq(e.meta.lastExportedAt, NOW1.toISOString());
    ok(e.plan && e.plan.weekStart === '2026-11-16');
  });
  test('T19 基準値の履歴(history)と削除済み種目(deletedAt)を含む', () => {
    const e = buildExport(richState(), NOW1);
    const lp = e.baselines.find((b) => b.equipmentId === 'leg_press');
    eq([lp.weightKg, lp.history.length, lp.history[0].weightKg, lp.adoption.incrementKg], [60, 1, 50, 2]);
    ok(e.customExercises.some((x) => x.deletedAt));
  });
  test('T19 records は日付昇順・同日はcreatedAt昇順', () => {
    const e = buildExport(richState(), NOW1);
    const k = e.records.map((r) => r.date + r.createdAt);
    eq(k, [...k].sort());
  });
  test('T19 derived.byTrack: 最新基準重量・最新記録重量・提案幅がsuggest.jsと一致', () => {
    const s = richState(); const d = buildExport(s, NOW1).derived.byTrack;
    const lp = d.find((t) => t.equipmentId === 'leg_press');
    const r = calcRange(60);
    eq([lp.baselineWeightKg, lp.latestWeightKg, lp.lastRecordDate, lp.suggestedIncrementKg], [60, 62.5, '2026-11-12', { min: r.lo, max: r.hi }]);
    const tm = d.find((t) => t.equipmentId === 'treadmill'); eq([tm.baselineWeightKg, tm.latestWeightKg, tm.suggestedIncrementKg], [null, null, null]);
    const su = d.find((t) => t.equipmentId === 'situp_bench'); eq(su.suggestedIncrementKg, null);
    ok(d.filter((t) => t.exerciseId).length === 2, '登録種目(削除済み含む)のtrackがある');
    eq(d.length, 5); // leg_press, situp_bench, dumbbell×2, treadmill
  });
  test('T19 derived: 基準値のみのtrackも出る / 空stateは空配列', () => {
    eq(deriveByTrack(initialState()), []);
    const s = L.saveBaseline(initialState(), 'leg_press', null, { weight: '50', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    eq(deriveByTrack(s), [{ equipmentId: 'leg_press', exerciseId: null, baselineWeightKg: 50, latestWeightKg: null, lastRecordDate: null, suggestedIncrementKg: { min: 1, max: 5 } }]);
  });

  // ---- T20 書き出し(共有/ダウンロード/取消) ----
  const mkNav = (impl) => ({ canShare: impl.canShare || (() => true), share: impl.share });
  test('T20 共有成功: status=shared でdownloadは呼ばれない', async () => {
    let dl = 0; let shared = null;
    const r = await performExport(richState(), NOW1, { nav: mkNav({ share: async (d) => { shared = d; } }), File, download: () => { dl++; } });
    eq([r.status, dl, shared.files[0].name, shared.files[0].type], ['shared', 0, 'tennis-gym-log_20261115-1030.json', 'application/json']);
    eq(JSON.parse(await shared.files[0].text()).exportedAt, NOW1.toISOString());
  });
  test('T20 Web Share非対応/canShare偽→ダウンロード', async () => {
    let dl = null;
    const r1 = await performExport(richState(), NOW1, { nav: undefined, File, download: (n, t) => { dl = [n, t]; } });
    eq(r1.status, 'downloaded'); eq(dl[0], 'tennis-gym-log_20261115-1030.json'); ok(JSON.parse(dl[1]).records.length > 0);
    const r2 = await performExport(richState(), NOW1, { nav: mkNav({ canShare: () => false, share: async () => { throw new Error('呼ばれない'); } }), File, download: () => {} });
    eq(r2.status, 'downloaded');
  });
  test('T20 共有が失敗(取消以外)したらダウンロードに切り替わる', async () => {
    let dl = 0;
    const r = await performExport(richState(), NOW1, { nav: mkNav({ share: async () => { const e = new Error('NotAllowed'); e.name = 'NotAllowedError'; throw e; } }), File, download: () => { dl++; } });
    eq([r.status, dl], ['downloaded', 1]);
  });
  test('T20 取消(AbortError)は cancelled・ダウンロードしない・exportedAtを返さない(日時は更新されない)', async () => {
    let dl = 0;
    const r = await performExport(richState(), NOW1, { nav: mkNav({ share: async () => { const e = new Error('abort'); e.name = 'AbortError'; throw e; } }), File, download: () => { dl++; } });
    eq([r.status, dl, 'exportedAt' in r], ['cancelled', 0, false]);
  });
  test('T20 ダウンロード失敗は failed', async () => {
    const r = await performExport(richState(), NOW1, { nav: undefined, File, download: () => { throw new Error('x'); } });
    eq(r.status, 'failed');
  });
  test('T20 最終書き出し日時: 未実施→「まだ書き出していません」、書き出し後「今日」、3日後「3日前」', () => {
    const s0 = initialState();
    eq(exportStatusText(s0, '2026-11-15'), 'まだ書き出していません');
    const s1 = markExported(s0, D(15, 12).toISOString());
    eq(exportStatusText(s1, '2026-11-15'), '最終書き出し: 今日'); eq(exportStatusText(s1, '2026-11-18'), '最終書き出し: 3日前');
    eq(s0.meta.lastExportedAt, null);
  });
  test('T20 新規コードに外部送信の経路がない(fetch/XMLHttpRequest/sendBeacon/WebSocket/外部URL)', async () => {
    let fs; try { fs = await import('node:fs'); } catch (e) { return; } // ブラウザでは対象外
    const base = new URL('../js/', import.meta.url);
    for (const f of ['exporter.js', 'importer.js', 'plan.js', 'views/settings.js', 'views/today.js', 'views/history.js', 'views/recordrow.js', 'views/entryedit.js', 'planner.js', 'views/planner.js']) {
      const src = fs.readFileSync(new URL(f, base), 'utf8');
      notOk(/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource)\b/.test(src.replace(/\/\/.*$/gm, '')), `${f} に外部通信API`);
      notOk(/https?:\/\//.test(src), `${f} に外部URL`);
    }
  });

  // ---- T21 読み込み(復元) ----
  const strip = (e) => { const c = JSON.parse(JSON.stringify(e)); delete c.exportedAt; delete c.derived; c.meta = { ...c.meta }; delete c.meta.lastExportedAt; return c; };
  test('T21 書き出し→全削除→読み込み→再書き出しが exportedAt/derived を除き完全一致(基準値履歴・削除済み種目・採用・プラン含む)', () => {
    const st1 = fakeStorage(); const a = createStore(st1);
    ok(a.commit(richState()).ok);
    const exp1 = buildExport(a.getState(), NOW1);
    const text = JSON.stringify(exp1, null, 2);
    const st2 = fakeStorage(); const b = createStore(st2); // 全削除した状態(空のストレージ)
    eq(b.getState().records.length, 0);
    const r = parseImportText(text, b.getState()); ok(r.ok, JSON.stringify(r.errors));
    ok(b.commit(r.state).ok);
    const c = createStore(st2); // 保存→再読込を経由
    const NOW2 = new Date(2026, 10, 16, 8, 0, 0);
    const exp2 = buildExport(c.getState(), NOW2);
    eq(strip(exp2), strip(exp1));
    eq(buildExport(c.getState(), NOW1), exp1); // 同時刻なら derived も含め完全一致
    const s = c.getState();
    eq(s.baselines.leg_press.history.length, 1); eq(s.baselines.leg_press.adoption.incrementKg, 2);
    ok(s.customExercises.some((x) => x.deletedAt)); ok(s.plan && s.plan.importedAt);
    eq(s.records.length, 6);
  });
  test('T21 何もないstateも往復できる', () => {
    const e = buildExport(initialState(), NOW1); const r = parseImportText(JSON.stringify(e), initialState()); ok(r.ok);
    eq(strip(buildExport(r.state, NOW1)), strip(e));
  });
  test('T21 拒否: 壊れたJSON/schemaVersion:999/recordsが配列でない/存在しないequipmentIdの記録ほか → 既存データ不変', () => {
    const st = fakeStorage(); const a = createStore(st); a.commit(richState());
    const raw = st.getItem(STATE_KEY); const good = buildExport(a.getState(), NOW1);
    const mut = (f) => { const c = JSON.parse(JSON.stringify(good)); f(c); return c; };
    const cases = [
      ['{oops', 'JSON'],
      [JSON.stringify(mut((c) => { c.schemaVersion = 999; })), '新しい版'],
      [JSON.stringify(mut((c) => { c.records = {}; })), '配列'],
      [JSON.stringify(mut((c) => { c.records[0].equipmentId = 'no_such'; })), 'equipmentId'],
      [JSON.stringify(mut((c) => { c.records[0].weightKg = 0; })), 'weightKg'],
      [JSON.stringify(mut((c) => { c.records[1].id = c.records[0].id; })), '重複'],
      [JSON.stringify(mut((c) => { c.records.find((r) => r.exerciseId).exerciseId = 'ex_none'; })), 'exerciseId'],
      [JSON.stringify(mut((c) => { c.baselines[0].reps = 0; })), 'reps'],
      [JSON.stringify(mut((c) => { c.baselines[0].history[0].weightKg = -1; })), 'weightKg'],
      [JSON.stringify(mut((c) => { c.customExercises[0].tags = []; })), 'tags'],
      [JSON.stringify(mut((c) => { c.plan.days[0].items[0].equipmentId = 'x'; })), 'equipmentId'],
      [JSON.stringify(mut((c) => { delete c.schemaVersion; })), 'schemaVersion'],
      ['[]', 'オブジェクト'], ['null', 'オブジェクト'],
    ];
    for (const [text, kw] of cases) {
      const r = parseImportText(text, a.getState());
      notOk(r.ok, kw); ok(r.errors.length > 0 && r.errors.length <= 5); ok(r.errors.some((m) => m.includes(kw)), `${kw} を含む理由: ${r.errors.join(' / ')}`);
    }
    eq(st.getItem(STATE_KEY), raw); // 既存データ不変(読み込み検証は保存しない)
    eq(JSON.stringify(a.getState()), JSON.stringify(createStore(st).getState()));
  });
  test('T21 プランのみのファイルは案内、不明キーは無視して受理', () => {
    const r = parseImportText(JSON.stringify(PLAN_OK()), initialState());
    notOk(r.ok); eq(r.kind, 'plan_only'); ok(r.errors[0].includes('プラン取り込み'));
    const e = buildExport(richState(), NOW1); e.unknownKey = { x: 1 }; e.derived = 'ignored'; e.master = null; e.rules = 5;
    ok(parseImportText(JSON.stringify(e), initialState()).ok);
  });
  test('T21 読めない状態(broken)からの復元は restore:true で可能、通常commitは拒否', () => {
    const st = fakeStorage({ [STATE_KEY]: '{oops' }); const a = createStore(st);
    eq(a.status, 'broken'); notOk(a.commit(initialState()).ok);
    const r = parseImportText(JSON.stringify(buildExport(richState(), NOW1)), a.getState()); ok(r.ok);
    ok(a.commit(r.state, { restore: true }).ok); eq(a.status, 'ok');
    ok(a.commit({ ...a.getState(), plan: null }).ok);
    eq(createStore(st).status, 'ok'); eq(st.getItem(BROKEN_KEY), '{oops'); // 壊れた元データは退避済み
  });
  test('T21 復元で meta.persistRequested は現在値を維持、lastExportedAt はファイルの値', () => {
    const cur = { ...initialState(), meta: { lastExportedAt: null, persistRequested: true } };
    const r = parseImportText(JSON.stringify(buildExport(richState(), NOW1)), cur);
    eq([r.state.meta.persistRequested, r.state.meta.lastExportedAt], [true, NOW1.toISOString()]);
  });

  // ---- T22 プラン取り込み ----
  const plan = (f) => { const p = PLAN_OK(); f(p); return p; };
  const reject = (p, s = stateWithDb()) => { const r = validatePlan(p, s); notOk(r.ok); ok(r.errors.length >= 1 && r.errors.length <= 5); return r; };
  test('T22 手順書の形の有効サンプルを取り込める(ダンベルは登録済みの種目名)', () => {
    const s = stateWithDb(); const r = importPlan(s, PLAN_OK(), { now: D(15) }); ok(r.ok, JSON.stringify(r.errors));
    eq([r.state.plan.weekStart, r.state.plan.importedAt, r.state.plan.days.length], ['2026-11-16', D(15).toISOString(), 2]);
    ok(parsePlanText(JSON.stringify(PLAN_OK()), s).ok);
  });
  test('T22 必須キーを1つずつ欠かすと拒否され、既存プラン・records・baselinesは不変', () => {
    const base = importPlan(stateWithDb(), PLAN_OK(), { now: D(15) }).state;
    const with1 = add(base, 'leg_press', null, rin('60'), D(15));
    const before = JSON.stringify(with1);
    const drops = [(p) => { delete p.schemaVersion; }, (p) => { delete p.weekStart; }, (p) => { delete p.source; }, (p) => { delete p.disclaimer; },
      (p) => { delete p.days; }, (p) => { delete p.days[0].date; }, (p) => { delete p.days[0].items; }, (p) => { delete p.days[0].items[0].equipmentId; }];
    for (const f of drops) {
      const r = importPlan(with1, plan(f), { now: D(16) }); notOk(r.ok); ok(r.errors.length > 0);
      eq(JSON.stringify(with1), before);
    }
    const t = parsePlanText(JSON.stringify(plan((p) => { delete p.source; })), with1); notOk(t.ok); eq(JSON.stringify(with1), before);
  });
  test('T22 sets/reps/weightKg/durationMin/reason/focus/createdAt が欠けても受理', () => {
    const p = plan((x) => { delete x.createdAt; delete x.days[0].focus; x.days[0].items = [{ equipmentId: 'leg_press' }, { equipmentId: 'treadmill' }, { equipmentId: 'dumbbell', exerciseName: 'ダンベルカール' }]; });
    ok(validatePlan(p, stateWithDb()).ok);
    ok(validatePlan(plan((x) => { x.days = []; }), stateWithDb()).ok, 'days が空配列でも可');
  });
  test('T22 範囲違反(sets0/21/1.5, reps101/0, weightKg-1/0/501/"60", durationMin0)は拒否、境界は受理', () => {
    const it = (patch) => plan((p) => { p.days[0].items[0] = { equipmentId: 'leg_press', ...patch }; });
    for (const patch of [{ sets: 0 }, { sets: 21 }, { sets: 1.5 }, { reps: 101 }, { reps: 0 }, { weightKg: -1 }, { weightKg: 0 }, { weightKg: 501 }, { weightKg: '60' }, { durationMin: 0 }, { reason: 5 }, { sets: '3' }]) reject(it(patch));
    for (const patch of [{ sets: 1 }, { sets: 20 }, { reps: 100 }, { weightKg: 500 }, { weightKg: 62.5 }, { weightKg: null }, { durationMin: 0.5 }]) ok(validatePlan(it(patch), stateWithDb()).ok, JSON.stringify(patch));
  });
  test('T22 不明なequipmentId・日付不正・日付重複・schemaVersion違い・weekStart不正は拒否', () => {
    reject(plan((p) => { p.days[0].items[0].equipmentId = 'unknown'; }));
    reject(plan((p) => { p.days[0].date = '2026-02-30'; })); reject(plan((p) => { p.days[1].date = p.days[0].date; }));
    reject(plan((p) => { p.schemaVersion = 2; })); reject(plan((p) => { p.weekStart = '2026/11/16'; }));
    reject(plan((p) => { p.source = ''; })); reject(plan((p) => { p.disclaimer = ' '; }));
    reject(plan((p) => { p.days = {}; })); reject(plan((p) => { p.days[0].focus = '肩'; }));
    notOk(parsePlanText('{oops', stateWithDb()).ok);
  });
  test('T22 ダンベル/ファンクショナル: exerciseNameなし・未登録・削除済みは拒否', () => {
    const base = (name) => plan((p) => { p.days[0].items = [{ equipmentId: 'dumbbell', ...(name === undefined ? {} : { exerciseName: name }) }]; });
    reject(base(undefined)); reject(base('')); reject(base('未登録の種目'));
    const s = stateWithDb(); ok(validatePlan(base('ダンベルカール'), s).ok);
    const del = L.deleteExercise(s, s.customExercises[0].id).state; reject(base('ダンベルカール'), del);
    reject(plan((p) => { p.days[0].items = [{ equipmentId: 'functional_trainer', exerciseName: 'ダンベルカール' }]; }), s);
  });
  test('T22 不明キーは無視(正規化後に残らない)・取り込みで records/baselines/customExercises は不変', () => {
    const s = add(L.saveBaseline(stateWithDb(), 'leg_press', null, { weight: '50', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state, 'leg_press', null, rin('50'), D(2));
    const p = plan((x) => { x.extra = 1; x.days[0].extra = 2; x.days[0].items[0].extra = 3; });
    const r = importPlan(s, p, { now: D(15) }); ok(r.ok);
    notOk(JSON.stringify(r.state.plan).includes('extra'));
    eq([JSON.stringify(r.state.records), JSON.stringify(r.state.baselines), JSON.stringify(r.state.customExercises)], [JSON.stringify(s.records), JSON.stringify(s.baselines), JSON.stringify(s.customExercises)]);
  });
  test('T22 取り込みは既存プランを置換、データの書き出しファイルを渡すと案内', () => {
    const s1 = importPlan(stateWithDb(), PLAN_OK(), { now: D(15) }).state;
    const p2 = plan((p) => { p.weekStart = '2026-11-23'; p.days = [{ date: '2026-11-23', items: [] }]; });
    const s2 = importPlan(s1, p2, { now: D(16) }).state; eq([s2.plan.weekStart, s2.plan.days.length], ['2026-11-23', 1]);
    const r = parsePlanText(JSON.stringify(buildExport(richState(), NOW1)), s1); notOk(r.ok); ok(r.errors[0].includes('データの読み込み'));
  });
  test('T22 エラーは最大5件', () => {
    const r = validatePlan({ schemaVersion: 9, days: [{}, {}, {}, {}, {}, {}] }, stateWithDb()); notOk(r.ok); ok(r.errors.length <= 5);
  });

  // ---- T23 今日の予定 ----
  test('T23 今日の日付の予定が出る(種目名からexerciseIdを解決)。他の日付・プランなしはnull', () => {
    const s = importPlan(stateWithDb(), PLAN_OK(), { now: D(15) }).state;
    const t = todaysPlan(s, '2026-11-16'); eq(t.items.length, 3); eq(t.focus, ['肩', '体幹']);
    eq(t.items[2].exerciseId, s.customExercises[0].id); eq(t.items[0].exerciseId, null);
    eq(todaysPlan(s, '2026-11-17'), null); eq(todaysPlan(initialState(), '2026-11-16'), null);
    eq(todaysPlan(s, '2026-11-18').items[0].weightKg, 62);
  });
  test('T23 プランは記録・基準値・入力欄プリセットを変更しない/プラン無しでも記録できる', () => {
    const s = L.saveBaseline(stateWithDb(), 'leg_press', null, { weight: '50', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    const pre0 = JSON.stringify(L.presetFor(s, 'leg_press'));
    const p = importPlan(s, plan((x) => { x.days[1].items[0].weightKg = 99; x.days[1].items[0].sets = 5; }), { now: D(15) }).state;
    eq(JSON.stringify(L.presetFor(p, 'leg_press')), pre0);
    eq(JSON.stringify(p.baselines), JSON.stringify(s.baselines)); eq(p.records.length, 0);
    ok(L.addRecord(initialState(), 'leg_press', null, rin('60'), { now: D(15) }).ok);
  });
  test('T23 削除済み種目の予定はexerciseId=null(リンクは器具のみ)', () => {
    let s = importPlan(stateWithDb(), PLAN_OK(), { now: D(15) }).state;
    s = L.deleteExercise(s, s.customExercises[0].id).state;
    eq(todaysPlan(s, '2026-11-16').items[2].exerciseId, null);
  });

  // ---- T24 手順書(docs/weekly_plan_procedure.md)の手順1〜5を通す ----
  // ブラウザでは fs が無いので、手順書ファイルやソースを読む検査は node 専用(ブラウザでは対象外として return)
  const nodeFs = async () => { try { return await import('node:fs'); } catch (e) { return null; } };
  const readDoc = async () => { const fs = await nodeFs(); return fs ? fs.readFileSync(new URL('../../docs/weekly_plan_procedure.md', import.meta.url), 'utf8') : null; };
  const t24State = () => ({ ...richState(), plan: null }); // 計測・記録・登録種目(削除済み含む)あり、プランなし

  // Claude 役(手順書「プラン作成の制約」を、書き出しJSONだけを読んで守る最小の再現)
  function planFromExport(exp, weekStart, dates) {
    const eqById = new Map(exp.master.equipment.map((e) => [e.id, e]));
    const cands = [];
    for (const bt of exp.derived.byTrack) {
      const e = eqById.get(bt.equipmentId); if (!e) continue;      // 種目マスタにあるものだけ
      const item = { equipmentId: e.id }; let tags = e.tags;
      if (e.custom) {
        const ex = exp.customExercises.find((x) => x.id === bt.exerciseId && !x.deletedAt); if (!ex) continue; // 登録済み(削除済みでない)種目名のみ
        item.exerciseName = ex.name; tags = ex.tags;
      }
      if (e.recordType === 'dur') item.durationMin = 20;
      else {
        item.sets = 3; item.reps = 10;
        if (bt.baselineWeightKg != null && bt.suggestedIncrementKg) item.weightKg = (bt.latestWeightKg ?? bt.baselineWeightKg) + bt.suggestedIncrementKg.min; // 基準+提案範囲の内
        else item.weightKg = null;                                  // 未計測・重量なしは重量を出さない
      }
      item.reason = bt.lastRecordDate ? `前回 ${bt.lastRecordDate}` : '記録なし';
      cands.push({ item, tags });
    }
    let prev = new Set(); const days = [];
    for (const date of dates) {
      const pick = cands.filter((c) => c.tags.every((g) => !prev.has(g))).slice(0, 2);   // 昨日の部位は今日やらない
      prev = new Set(pick.flatMap((c) => c.tags));
      days.push({ date, focus: [...prev], items: pick.map((c) => c.item) });
    }
    return { schemaVersion: 1, weekStart, createdAt: '2026-11-15T10:00:00.000Z', source: exp.rules.source + '／連日同部位を避ける（本人指定）', disclaimer: exp.rules.disclaimer, days };
  }

  test('T24 手順1〜5: 書き出し→plan_YYYYMMDD.json作成→取り込み成功→今日の予定が出る(保存・再読込も)', () => {
    const st = fakeStorage(); const a = createStore(st); ok(a.commit(t24State()).ok);
    // 手順1: アプリの書き出し(ファイルに書いて読み直す)
    const exportText = JSON.stringify(buildExport(a.getState(), NOW1), null, 2);
    const exp = JSON.parse(exportText);
    ok(/^tennis-gym-log_\d{8}-\d{4}\.json$/.test(exportFileName(NOW1)));
    // 手順2〜3: Claude役がJSONだけを読んでプランを作る
    const plan = planFromExport(exp, '2026-11-16', ['2026-11-16', '2026-11-17', '2026-11-18']);
    const planName = `plan_${plan.weekStart.replace(/-/g, '')}.json`; eq(planName, 'plan_20261116.json'); ok(/^plan_\d{8}\.json$/.test(planName));
    ok(plan.days.every((d) => d.items.length > 0));
    for (let i = 1; i < plan.days.length; i++) { const pv = new Set(plan.days[i - 1].focus); ok(plan.days[i].focus.every((g) => !pv.has(g)), '連日同部位なし'); }
    notOk(JSON.stringify(plan).includes('古い種目'), '削除済み種目は入れない');
    // 手順4: アプリの設定「プラン取り込み」(parsePlanText→commit)
    const before = a.getState();
    const r = parsePlanText(JSON.stringify(plan, null, 2), before, { now: D(15, 21) }); ok(r.ok, JSON.stringify(r.errors));
    ok(a.commit(r.state).ok);
    const re = createStore(st).getState();                      // リロード相当
    eq([JSON.stringify(re.records), JSON.stringify(re.baselines)], [JSON.stringify(before.records), JSON.stringify(before.baselines)]);
    // 手順5: 「今日」画面の予定
    const today = todaysPlan(re, '2026-11-16');
    eq(today.items.map((i) => i.equipmentId), plan.days[0].items.map((i) => i.equipmentId));
    ok(plan.days.some((d) => todaysPlan(re, d.date).items.some((i) => i.exerciseId)), '登録種目はexerciseIdが解決される');
    eq(todaysPlan(re, '2026-11-17').date, '2026-11-17'); eq(todaysPlan(re, '2026-11-20'), null);
    // 重量は基準重量+提案範囲の内
    const bt = exp.derived.byTrack.find((x) => x.equipmentId === 'leg_press'); const lp = plan.days.flatMap((d) => d.items).find((i) => i.equipmentId === 'leg_press');
    ok(lp.weightKg >= bt.baselineWeightKg + bt.suggestedIncrementKg.min && lp.weightKg <= bt.baselineWeightKg + bt.suggestedIncrementKg.max, `leg_press ${lp.weightKg}`);
  });
  test('T24 書き出しJSONに、手順書が「Claudeが読む情報」として使う項目が揃う(基準値・直近記録・提案範囲・登録種目・種目マスタ・出典・免責)', () => {
    const e = JSON.parse(JSON.stringify(buildExport(t24State(), NOW1)));
    ok(e.master.equipment.length === 22 && e.master.equipment.every((x) => x.id && x.tags && x.recordType));
    ok(e.customExercises.every((x) => 'deletedAt' in x && x.name && x.tags.length));
    ok(e.baselines.find((b) => b.equipmentId === 'leg_press').history.length === 1);
    const bt = e.derived.byTrack.find((x) => x.equipmentId === 'leg_press');
    eq([bt.baselineWeightKg, bt.latestWeightKg, bt.lastRecordDate, bt.suggestedIncrementKg], [60, 62.5, '2026-11-12', { min: 1, max: 6 }]);
    eq(e.derived.byTrack.find((x) => x.equipmentId === 'situp_bench').suggestedIncrementKg, null); // 重量なしは提案なし
    eq(e.derived.byTrack.find((x) => x.equipmentId === 'treadmill').baselineWeightKg, null);
    ok(e.records.length > 0 && e.rules.source.includes('ACSM 2009') && e.rules.disclaimer.includes('痛みがあれば中止') && e.rules.incrementPercent.min === 2 && e.rules.incrementPercent.max === 10);
  });
  test('T24 手順書の必須キー(schemaVersion,weekStart,source,disclaimer,days[].date,days[].items[].equipmentId)を1つずつ欠かすと拒否・全て揃えば受理', async () => {
    const doc = await readDoc(); if (!doc) return;
    const m = /必須キーは(.+?)。/.exec(doc); ok(m, '手順書に必須キーの記述');
    const keys = [...m[1].matchAll(/`([^`]+)`/g)].map((x) => x[1]);
    eq(keys, ['schemaVersion', 'weekStart', 'source', 'disclaimer', 'days[].date', 'days[].items[].equipmentId']);
    const drop = {
      schemaVersion: (p) => { delete p.schemaVersion; }, weekStart: (p) => { delete p.weekStart; }, source: (p) => { delete p.source; }, disclaimer: (p) => { delete p.disclaimer; },
      'days[].date': (p) => { delete p.days[0].date; }, 'days[].items[].equipmentId': (p) => { delete p.days[0].items[0].equipmentId; },
    };
    for (const k of keys) { ok(drop[k], `${k} の検査が未定義`); const r = validatePlan((() => { const p = PLAN_OK(); drop[k](p); return p; })(), stateWithDb()); notOk(r.ok, `${k} 欠落が受理された`); }
    ok(validatePlan(PLAN_OK(), stateWithDb()).ok);
  });
  test('T24 手順書のJSON例のキーが全て取り込み検証に通り、正規化後も残る(placeholderを実値に置換)', async () => {
    const doc = await readDoc(); if (!doc) return;
    const jm = /```json\r?\n([\s\S]*?)```/.exec(doc); ok(jm, '手順書にJSON例');
    const ex = JSON.parse(jm[1]);
    eq(Object.keys(ex), ['schemaVersion', 'weekStart', 'createdAt', 'source', 'disclaimer', 'days']);
    eq(Object.keys(ex.days[0]), ['date', 'focus', 'items']); eq(Object.keys(ex.days[0].items[0]), ['equipmentId', 'sets', 'reps', 'weightKg', 'reason']);
    const p = JSON.parse(JSON.stringify(ex));
    p.weekStart = '2026-11-16'; p.createdAt = '2026-11-15T10:00:00.000Z'; p.days[0].date = '2026-11-16'; p.days[0].items[0].equipmentId = 'leg_press';
    const r = validatePlan(p, initialState()); ok(r.ok, JSON.stringify(r.errors));
    eq(r.plan, p);                                           // 例のキーは全て残る(型・値は変わらない)
    // 本文: ルームランナーは durationMin、ダンベル/ファンクショナルは exerciseName
    ok(doc.includes('durationMin') && doc.includes('exerciseName'));
    const q = { ...p, days: [{ date: '2026-11-16', items: [{ equipmentId: 'treadmill', durationMin: 20 }, { equipmentId: 'dumbbell', exerciseName: 'ダンベルカール' }, { equipmentId: 'functional_trainer', exerciseName: 'ケーブルロウ' }] }] };
    let s = L.registerExercise(initialState(), 'dumbbell', 'ダンベルカール', ['腕'], { now: D(3) }).state;
    s = L.registerExercise(s, 'functional_trainer', 'ケーブルロウ', ['背中'], { now: D(3) }).state;
    ok(validatePlan(q, s).ok);
    notOk(validatePlan({ ...q, days: [{ date: '2026-11-16', items: [{ equipmentId: 'dumbbell' }] }] }, s).ok, 'exerciseNameなしのダンベルは拒否');
  });
  test('T24 手順書の記述と実装の整合(ファイル名plan_YYYYMMDD.json・設定画面の導線)', async () => {
    const doc = await readDoc(); if (!doc) return;
    ok(doc.includes('plan_YYYYMMDD.json'));
    ok(doc.includes('プラン取り込み'));   // 設定画面の見出し
    const src = (await nodeFs()).readFileSync(new URL('../js/views/settings.js', import.meta.url), 'utf8');
    ok(src.includes("'プラン取り込み'") && src.includes("'データの書き出し'"));
  });

  // ---- T25 PWA資産 ----
  const readApp = async (rel) => (await nodeFs()).readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
  const pngSize = async (rel) => { const b = (await nodeFs()).readFileSync(new URL('../' + rel, import.meta.url)); const sig = b.subarray(0, 8).toString('hex'); return { sig, w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25] }; };
  test('T25 manifest: name/short_name/start_url/scope/display/色/icons(相対パス・実在・サイズ一致)', async () => {
    if (!(await nodeFs())) return;
    const m = JSON.parse(await readApp('manifest.webmanifest'));
    ok(m.name && m.short_name && m.short_name.length <= 12);
    eq([m.start_url, m.scope, m.display, m.lang], ['./', './', 'standalone', 'ja']);
    ok(/^#[0-9a-f]{6}$/i.test(m.theme_color) && /^#[0-9a-f]{6}$/i.test(m.background_color));
    eq(m.icons.map((i) => i.sizes).sort(), ['192x192', '512x512']);
    for (const i of m.icons) {
      ok(!/^([a-z]+:)?\/\//i.test(i.src) && !i.src.startsWith('/'), `相対パス ${i.src}`); eq(i.type, 'image/png');
      const p = await pngSize(i.src); eq(p.sig, '89504e470d0a1a0a'); eq(`${p.w}x${p.h}`, i.sizes);
    }
  });
  test('T25 アイコン3種(192/512/apple-touch-icon 180)がPNGで実在し、tools/make-icons.html と make-icons.mjs が存在する', async () => {
    if (!(await nodeFs())) return;
    for (const [f, n] of [['icons/icon-192.png', 192], ['icons/icon-512.png', 512], ['icons/apple-touch-icon.png', 180]]) { const p = await pngSize(f); eq([p.sig, p.w, p.h, p.colorType], ['89504e470d0a1a0a', n, n, 2], f); }
    ok((await readApp('tools/make-icons.html')).includes('canvas')); ok((await readApp('tools/make-icons.mjs')).includes('deflateSync'));
  });
  test('T25 index.html: viewport-fit=cover・manifest・apple-touch-icon・apple-mobile-web-app-capable/status-bar-style・theme-color・color-scheme', async () => {
    if (!(await nodeFs())) return;
    const h = await readApp('index.html');
    ok(/name="viewport"[^>]*viewport-fit=cover/.test(h));
    ok(/<link rel="manifest" href="manifest\.webmanifest">/.test(h));
    ok(/<link rel="apple-touch-icon" href="icons\/apple-touch-icon\.png">/.test(h));
    ok(/name="apple-mobile-web-app-capable" content="yes"/.test(h));
    ok(/name="apple-mobile-web-app-status-bar-style" content="[a-z-]+"/.test(h));
    ok(/name="apple-mobile-web-app-title"/.test(h)); ok(/name="theme-color"/.test(h)); ok(/name="color-scheme" content="light dark"/.test(h));
  });
  test('T25/T27 外部URL・外部フォント・CDN参照がない(index/manifest/css/sw/main/tools)', async () => {
    if (!(await nodeFs())) return;
    for (const f of ['index.html', 'manifest.webmanifest', 'css/style.css', 'sw.js', 'js/main.js', 'tools/make-icons.html', 'tools/make-icons.mjs']) {
      const s = await readApp(f); notOk(/https?:\/\//.test(s), `${f} に外部URL`); notOk(/@import|fonts\.googleapis|<script[^>]+src="(?!js\/)/.test(s), `${f} に外部読込`);
    }
  });
  test('T25/T27 入力欄のfont-sizeは16px以上、Dynamic Type(-apple-system-body)・safe-area・44pxタップ領域・ダークモードのCSSがある', async () => {
    if (!(await nodeFs())) return;
    const c = await readApp('css/style.css');
    ok(/input, select, textarea \{[^}]*font-size: max\(16px, 1rem\)/.test(c));
    ok(/html \{[^}]*font: -apple-system-body/.test(c));
    for (const side of ['top', 'right', 'bottom', 'left']) ok(c.includes(`safe-area-inset-${side}`), side);
    ok(c.includes('--tap: 44px'));
    ok(/@media \(prefers-color-scheme: dark\)/.test(c));
    notOk(/(^|[^-])height:\s*\d+px/.test(c), '固定px高さを避ける');
  });

  // ---- T26 Service Worker ----
  const walk = async (dirUrl, base = '') => {
    const fs = await nodeFs(); const out = [];
    for (const e of fs.readdirSync(dirUrl, { withFileTypes: true })) {
      if (e.isDirectory()) out.push(...await walk(new URL(e.name + '/', dirUrl), base + e.name + '/')); else out.push(base + e.name);
    }
    return out;
  };
  const swPrecache = async () => { const src = await readApp('sw.js'); const m = /const PRECACHE = (\[[\s\S]*?\]);/.exec(src); ok(m, 'PRECACHE定義'); return new Function('return ' + m[1])(); };
  test('T26 precache一覧がapp/の実ファイル(sw.js・tests/・tools/・.gitkeepを除く)と過不足なく一致、重複なし', async () => {
    if (!(await nodeFs())) return;
    const list = await swPrecache();
    const real = (await walk(new URL('../', import.meta.url))).filter((f) => f !== 'sw.js' && f !== '.gitkeep' && !f.startsWith('tests/') && !f.startsWith('tools/')).sort();
    eq([...list].sort(), real); eq(new Set(list).size, list.length);
    ok(list.includes('index.html') && list.includes('manifest.webmanifest') && list.includes('icons/apple-touch-icon.png'));
  });
  test('T26 index.html・manifest・jsのimportが参照するファイルは全てprecacheにある', async () => {
    if (!(await nodeFs())) return;
    const list = new Set(await swPrecache());
    const h = await readApp('index.html');
    for (const m of h.matchAll(/(?:href|src)="([^"#]+)"/g)) ok(list.has(m[1]), `index.html が参照 ${m[1]} がprecacheに無い`);
    for (const f of list) {
      if (!f.endsWith('.js')) continue;
      const dir = f.includes('/') ? f.slice(0, f.lastIndexOf('/') + 1) : '';
      const s = await readApp(f);
      for (const m of s.matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)) { const p = new URL(m[1], 'http://x/' + dir).pathname.slice(1); ok(list.has(p), `${f} の import ${m[1]} → ${p} がprecacheに無い`); }
    }
    const man = JSON.parse(await readApp('manifest.webmanifest')); for (const i of man.icons) ok(list.has(i.src), i.src);
  });
  // sw.js を最小のfake環境で実行して install/activate/fetch を検証する
  async function loadSw(existing = {}) {
    const src = await readApp('sw.js'); const handlers = {};
    const stores = new Map(Object.entries(existing).map(([k, v]) => [k, new Map(Object.entries(v))]));
    const norm = (u) => (typeof u === 'string' ? u : u.url).replace('http://app.test/', '');
    const mkCache = (m) => ({
      async addAll(reqs) { for (const r of reqs) m.set(norm(r), 'precached:' + norm(r)); },
      async match(r) { return m.get(norm(r).split('?')[0].replace(/^$/, 'index.html')); },
    });
    const caches = {
      async open(n) { if (!stores.has(n)) stores.set(n, new Map()); return mkCache(stores.get(n)); },
      async keys() { return [...stores.keys()]; }, async delete(n) { return stores.delete(n); },
    };
    class FakeReq { constructor(p, o = {}) { this.url = new URL(p, 'http://app.test/').href; this.method = o.method || 'GET'; this.mode = o.mode || 'cors'; this.cache = o.cache; } }
    const self = { location: new URL('http://app.test/sw.js'), addEventListener: (n, f) => { handlers[n] = f; }, clients: { claim: async () => { self.claimed = true; } }, claimed: false };
    const net = []; const fetchFn = async (r) => { net.push(r.url); throw new Error('offline'); };
    new Function('self', 'caches', 'Request', 'fetch', 'Response', src)(self, caches, FakeReq, fetchFn, { error: () => 'NETWORK_ERROR' });
    const wait = async (type) => { let p; handlers[type]({ waitUntil: (x) => { p = x; } }); await p; };
    const doFetch = async (req) => { let res; let handled = false; handlers.fetch({ request: req, respondWith: (p) => { handled = true; res = p; } }); return handled ? await res : undefined; };
    return { wait, doFetch, stores, net, self, FakeReq };
  }
  test('T26 install: 全ファイルをprecacheし、キャッシュ名に CACHE_VERSION が入る', async () => {
    if (!(await nodeFs())) return;
    const sw = await loadSw(); await sw.wait('install');
    const ver = /const CACHE_VERSION = '([^']+)'/.exec(await readApp('sw.js')); ok(ver);
    eq([...sw.stores.keys()], ['tennis-gym-log-' + ver[1]]);
    eq([...sw.stores.values()][0].size, (await swPrecache()).length);
  });
  test('T26 activate: 旧バージョンのキャッシュだけ削除(他アプリ名のキャッシュは残す)、clients.claim', async () => {
    if (!(await nodeFs())) return;
    const sw = await loadSw({ 'tennis-gym-log-v0': { 'index.html': 'old' }, 'other-app-v1': { x: 1 } });
    await sw.wait('install'); await sw.wait('activate');
    const keys = [...sw.stores.keys()]; ok(!keys.includes('tennis-gym-log-v0')); ok(keys.includes('other-app-v1')); ok(keys.some((k) => k.startsWith('tennis-gym-log-v') && k !== 'tennis-gym-log-v0')); ok(sw.self.claimed);
  });
  test('T26 fetch: cache-first(命中は通信しない)、ナビゲーションはindex.htmlへフォールバック、?付きも一致、外部オリジン/非GETは介入しない', async () => {
    if (!(await nodeFs())) return;
    const sw = await loadSw(); await sw.wait('install');
    const R = sw.FakeReq;
    eq(await sw.doFetch(new R('js/main.js')), 'precached:js/main.js');
    eq(await sw.doFetch(new R('css/style.css?v=1')), 'precached:css/style.css');
    eq(await sw.doFetch(new R('./', { mode: 'navigate' })), 'precached:index.html');
    eq(await sw.doFetch(new R('unknown/path', { mode: 'navigate' })), 'precached:index.html');
    eq(sw.net.length, 0, 'キャッシュ命中では通信しない');
    eq(await sw.doFetch(new R('nope.png')), 'NETWORK_ERROR'); eq(sw.net.length, 1);   // 未命中だけネットワーク(失敗時はエラー応答)
    eq(await sw.doFetch(new R('https://example.com/x.js')), undefined);               // 外部オリジンには介入しない
    eq(await sw.doFetch(new R('js/main.js', { method: 'POST' })), undefined);
  });
  test('T26 main.js: sw.js を登録し、登録失敗でも本体は動く(try/catch・.catch・boot()の後)', async () => {
    if (!(await nodeFs())) return;
    const m = await readApp('js/main.js');
    ok(m.includes("serviceWorker.register('sw.js')") && m.includes('.catch(') && /function registerServiceWorker\(\) \{\s*try \{/.test(m));
    ok(m.indexOf('boot();\nregisterServiceWorker();') > 0);
  });

  // ---- レビュー修正 ----
  // (1) requestPersist: await中に入った保存を、古いstateで上書きして消さない
  test('R1 requestPersist: persist待機中の記録が消えない(commit直前に最新stateを取り直す)', async () => {
    const st = fakeStorage(); const s = createStore(st);
    let release; const gate = new Promise((r) => { release = r; });
    const nav = { storage: { persist: () => gate.then(() => true) } };
    const p = requestPersist(nav, s);
    ok(s.commit(add(s.getState(), 'leg_press', null, rin('60'), D(15))).ok);   // 待機中に記録を保存
    release(); const r = await p; eq(r, { requested: true, granted: true });
    const re = createStore(st).getState();
    eq(re.records.length, 1); eq(re.meta.persistRequested, true);
    eq(s.getState().records.length, 1);
  });

  // (3) 複数タブ: 各自のメモリstateで保存しても先の記録を消さない
  test('R3 2つのstore(別タブ)が別々に記録→両方残る(双方向・保存データにも残る)', () => {
    const st = fakeStorage(); const A = createStore(st); const B = createStore(st);
    ok(A.commit(add(A.getState(), 'leg_press', null, rin('60'), D(15, 9))).ok);
    ok(B.commit(add(B.getState(), 'chest_press', null, rin('30'), D(15, 10))).ok);   // Bは古いstateから
    ok(A.commit(add(A.getState(), 'leg_curl', null, rin('20'), D(15, 11))).ok);      // Aも古い(Bの記録を知らない)stateから
    const fin = createStore(st).getState();
    eq(fin.records.map((r) => r.equipmentId).sort(), ['chest_press', 'leg_curl', 'leg_press']);
    eq(new Set(fin.records.map((r) => r.id)).size, 3);
    eq(JSON.stringify(A.getState()), JSON.stringify(fin));                           // 保存したAのメモリも最新
  });
  test('R3 別タブの編集・削除・基準値・プランも保持され、自分の編集・削除も反映される', () => {
    const st = fakeStorage(); const A = createStore(st);
    let s = add(add(A.getState(), 'leg_press', null, rin('60'), D(10)), 'chest_press', null, rin('30'), D(11)); A.commit(s);
    const B = createStore(st);                                                         // 同じ状態から2タブ
    const idLP = B.getState().records.find((r) => r.equipmentId === 'leg_press').id; const idCP = B.getState().records.find((r) => r.equipmentId === 'chest_press').id;
    // A: 基準値を保存+プラン取り込み+レッグプレスを編集
    let a = L.saveBaseline(A.getState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(12) }).state;
    a = L.updateRecord(a, idLP, { weight: '65', reps: '10', sets: '3', date: '2026-11-10' }, { now: D(12) }).state;
    const pl = importPlan(a, plan((x) => { x.days = [{ date: '2026-11-16', items: [{ equipmentId: 'leg_press', sets: 3, reps: 10, weightKg: 62 }] }]; }), { now: D(12) }); ok(pl.ok, JSON.stringify(pl.errors)); a = pl.state; ok(A.commit(a).ok);
    // B(古い): チェストプレスを削除+ダンベルを登録
    let b = L.deleteRecord(B.getState(), idCP).state; b = L.registerExercise(b, 'dumbbell', 'カール', ['腕'], { now: D(13) }).state; ok(B.commit(b).ok);
    const f = createStore(st).getState();
    eq(f.records.map((r) => r.equipmentId), ['leg_press']);                            // Bの削除が反映
    eq(f.records[0].weightKg, 65);                                                     // Aの編集が残る
    ok(f.baselines.leg_press && f.plan && f.plan.weekStart === '2026-11-16');          // Aの基準値・プランが残る
    eq(f.customExercises.map((e) => e.name), ['カール']);                              // Bの登録
  });
  test('R3 同じ器具の基準値を両タブで更新→自分の更新を優先、他のtrackは保持', () => {
    const st = fakeStorage(); const A = createStore(st); const B = createStore(st);
    A.commit(L.saveBaseline(A.getState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state);
    B.commit(L.saveBaseline(B.getState(), 'leg_curl', null, { weight: '30', reps: '10', reviewWeeks: '4' }, { now: D(2) }).state);
    const f = createStore(st).getState(); eq(Object.keys(f.baselines).sort(), ['leg_curl', 'leg_press']);
  });
  test('R3 sync(): 他タブの保存をメモリに取り込む/保存領域が空・壊れているときは何もしない/保存領域が消えても自分のデータは保持', () => {
    const st = fakeStorage(); const A = createStore(st); const B = createStore(st);
    A.commit(add(A.getState(), 'leg_press', null, rin('60'), D(10)));
    eq(B.sync(), true); eq(B.getState().records.length, 1); eq(B.sync(), false);
    st.removeItem(STATE_KEY); eq(B.sync(), false); eq(B.getState().records.length, 1);   // 空は取り込まない
    ok(B.commit(add(B.getState(), 'leg_curl', null, rin('20'), D(11))).ok);               // 消えていても自分のデータで保存できる
    eq(createStore(st).getState().records.length, 2);
    st.setItem(STATE_KEY, '{oops'); notOk(B.commit(add(B.getState(), 'leg_press', null, rin('61'), D(12))).ok, '壊れた保存データへは上書きしない');
    eq(st.getItem(STATE_KEY), '{oops');
  });
  test('R3 restore:true はマージせず置換する(データの読み込み)', () => {
    const st = fakeStorage(); const A = createStore(st); const B = createStore(st);
    A.commit(add(A.getState(), 'leg_press', null, rin('60'), D(10)));
    ok(B.commit(initialState(), { restore: true }).ok); eq(createStore(st).getState().records.length, 0);
  });

  // (2) 今日の予定の重量は、基準値の範囲内(基準以上〜基準+提案上限)のときだけ表示する
  const wv = (s, it) => planWeightView(s, it);
  test('R2 予定の重量: 基準60kgなら60〜66kgだけ表示。範囲外・基準なし・基準未満は表示しない', () => {
    const s = L.saveBaseline(initialState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    const it = (w) => ({ equipmentId: 'leg_press', exerciseId: null, sets: 3, reps: 10, weightKg: w });
    for (const w of [60, 61, 62.5, 66]) eq(wv(s, it(w)), { show: true, weightKg: w }, `w=${w}`);
    for (const w of [59.9, 50, 66.1, 67, 100, 1]) { const r = wv(s, it(w)); eq(r.show, false, `w=${w}`); eq(r.text, PLAN_WEIGHT_NOTE); }
    const none = wv(initialState(), it(62)); eq([none.show, none.text], [false, '要計測']);   // 基準値なし(未計測)
    eq(wv(s, { equipmentId: 'leg_press', exerciseId: null, weightKg: null }).text, PLAN_WEIGHT_NOTE);
    eq(wv(initialState(), { equipmentId: 'leg_press', exerciseId: null, weightKg: null }).text, '要計測');
  });
  test('R2 予定の重量: 登録種目はその種目の基準値で判定、別種目の基準は使わない/ルームランナーの時間は影響なし/シットアップの重量なしは何も出さない', () => {
    let s = L.registerExercise(initialState(), 'dumbbell', 'カール', ['腕'], { now: D(3) }).state; s = L.registerExercise(s, 'dumbbell', 'プレス', ['肩'], { now: D(3, 11) }).state;
    const [c, p] = s.customExercises.map((e) => e.id);
    s = L.saveBaseline(s, 'dumbbell', c, { weight: '10', reps: '10', reviewWeeks: '4' }, { now: D(4) }).state;
    eq(wv(s, { equipmentId: 'dumbbell', exerciseId: c, weightKg: 11 }).show, true);
    eq(wv(s, { equipmentId: 'dumbbell', exerciseId: c, weightKg: 12 }).show, false);
    eq(wv(s, { equipmentId: 'dumbbell', exerciseId: p, weightKg: 11 }).text, '要計測');          // プレスは未計測
    eq(wv(s, { equipmentId: 'dumbbell', exerciseId: null, weightKg: 11 }).text, '要計測');
    eq(wv(s, { equipmentId: 'treadmill', exerciseId: null, durationMin: 20 }), { show: false, text: null });
    eq(wv(s, { equipmentId: 'situp_bench', exerciseId: null, sets: 3, reps: 15 }), { show: false, text: null });
  });
  test('R2 範囲外の重量を含むプランも取り込みは拒否しない(表示だけ抑える)', () => {
    const p = PLAN_OK(); p.days[1].items[0].weightKg = 400;
    ok(importPlan(stateWithDb(), p, { now: D(15) }).ok);
  });
  test('R2 today.js は planWeightView を通し、予定のweightKgを直接「kg」表示しない', async () => {
    const fs = await nodeFs(); if (!fs) return;
    const src = fs.readFileSync(new URL('../js/views/today.js', import.meta.url), 'utf8');
    ok(src.includes('planWeightView(state, it)')); notOk(/it\.weightKg\)\}kg/.test(src));
  });

  // (9) 器具名は「ダンベル」のまま。「片手kg」は入力欄ラベルにだけ出す
  test('R9 器具名に注記を混ぜない(今日/履歴に出る名称)。入力欄ラベルに「片手kg」', async () => {
    eq(getEquipment('dumbbell').name, 'ダンベル'); ok(EQUIPMENT.every((e) => !e.name.includes('kg')));
    const fs = await nodeFs(); if (!fs) return;
    for (const f of ['entry.js', 'entryedit.js']) ok(fs.readFileSync(new URL('../js/views/' + f, import.meta.url), 'utf8').includes('重量(片手kg)'), f);
  });

  // (7) 読み込みの追加検証
  test('R7 読み込み: adoption.incrementKgが提案範囲外/非整数は拒否、範囲内は受理', () => {
    const mk = (f) => { const e = JSON.parse(JSON.stringify(buildExport(richState(), NOW1))); f(e.baselines.find((b) => b.equipmentId === 'leg_press')); return JSON.stringify(e); };
    const good = parseImportText(mk(() => {}), initialState()); ok(good.ok, JSON.stringify(good.errors));
    for (const inc of [0, 7, 100, -1, 1.5]) { const r = parseImportText(mk((b) => { b.adoption.incrementKg = inc; }), initialState()); notOk(r.ok, `inc=${inc}`); ok(r.errors.some((m) => m.includes('adoption')), r.errors.join()); }
    notOk(parseImportText(mk((b) => { b.history[0].adoption = { incrementKg: 99, baseWeightKg: 50, adoptedAt: '2026-11-09T00:00:00.000Z' }; }), initialState()).ok);
    ok(parseImportText(mk((b) => { b.adoption.incrementKg = 6; }), initialState()).ok); // 60kgの上限(+6)は可
  });
  test('R7 時間(分)・距離(km)の上限、ファイルサイズ上限(LIMITSに集約)', () => {
    eq([LIMITS.durationMax, LIMITS.distanceMax, LIMITS.importMaxBytes], [600, 100, 5 * 1024 * 1024]);
    ok(V.validateDuration('600').ok); notOk(V.validateDuration('601').ok); ok(V.validateDistance('100').ok); notOk(V.validateDistance('100.1').ok);
    const bad = (f) => { const e = JSON.parse(JSON.stringify(buildExport(richState(), NOW1))); f(e); return parseImportText(JSON.stringify(e), initialState()); };
    notOk(bad((e) => { e.records.find((r) => r.equipmentId === 'treadmill').durationMin = 601; }).ok);
    notOk(bad((e) => { e.records.find((r) => r.equipmentId === 'treadmill').distanceKm = 101; }).ok);
    const big = ' '.repeat(LIMITS.importMaxBytes + 1);
    const r1 = parseImportText(big, initialState()); notOk(r1.ok); ok(r1.errors[0].includes('大きすぎ'));
    const r2 = parsePlanText(big, initialState()); notOk(r2.ok); ok(r2.errors[0].includes('大きすぎ'));
    ok(parseImportText(JSON.stringify(buildExport(richState(), NOW1)), initialState()).ok);
  });

  // (4)(6) UIの導線(ソースの静的確認。実動作はブラウザで確認)
  test('R4 読み込みの確認ダイアログに「先に現在のデータを書き出す」と、5秒の取り消し説明がある', async () => {
    const fs = await nodeFs(); if (!fs) return;
    const src = fs.readFileSync(new URL('../js/views/settings.js', import.meta.url), 'utf8');
    ok(src.includes('先に現在のデータを書き出す') && src.includes('extra:') && src.includes('5秒間'));
    ok(fs.readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8').includes('extra = null'));
  });
  test('R6 保存系ボタン(記録する・計測を保存・採用・更新する・削除・種目登録)は guardClick で二重タップを防ぐ', async () => {
    const fs = await nodeFs(); if (!fs) return;
    const rd = (f) => fs.readFileSync(new URL('../js/' + f, import.meta.url), 'utf8');
    for (const [f, names] of [['views/entry.js', ['saveBtn', 'bsave', 'adopt']], ['views/entryedit.js', ['save', 'del']], ['views/recordrow.js', ['delBtn']], ['views/exform.js', ['submit']]]) {
      for (const n of names) ok(rd(f).includes(`guardClick(${n},`), `${f} ${n}`);
    }
    notOk(/saveBtn\.addEventListener\('click'/.test(rd('views/entry.js')));
  });

  // ---- 再レビュー修正(マージの競合シナリオ) ----
  const meas = (s, w, now) => L.saveBaseline(s, 'leg_press', null, { weight: String(w), reps: '10', reviewWeeks: '4' }, { now }).state;
  const twoTabs = (init) => { const st = fakeStorage(); const A = createStore(st); if (init) ok(A.commit(init(A.getState())).ok); const B = createStore(st); return { st, A, B }; };
  test('M1 Aが再計測(70kg)・Bが古い基準値(60kg)に採用 → 基準は70kg、60kgは履歴に残り、古い採用は載らない', () => {
    const { st, A, B } = twoTabs((s) => meas(s, 60, D(1)));
    ok(A.commit(meas(A.getState(), 70, D(5))).ok);
    ok(B.commit(L.adoptIncrement(B.getState(), 'leg_press', null, 2, { now: D(6) }).state).ok);
    const b = createStore(st).getState().baselines.leg_press;
    eq([b.weightKg, b.adoption, b.history.map((h) => h.weightKg)], [70, null, [60]]);
    eq(b.measuredAt, D(5).toISOString());
  });
  test('M1 Aが採用・Bが古い基準値から再計測 → Bの再計測が最新、Aの採用(旧60kg)は履歴側に残る', () => {
    const { st, A, B } = twoTabs((s) => meas(s, 60, D(1)));
    ok(A.commit(L.adoptIncrement(A.getState(), 'leg_press', null, 3, { now: D(5) }).state).ok);
    ok(B.commit(meas(B.getState(), 65, D(6))).ok);
    const b = createStore(st).getState().baselines.leg_press;
    eq([b.weightKg, b.adoption, b.history.map((h) => [h.weightKg, h.adoption && h.adoption.incrementKg])], [65, null, [[60, 3]]]);
  });
  test('M1 両方が再計測 → measuredAt順の和集合(古い順)、最新が基準値', () => {
    const { st, A, B } = twoTabs((s) => meas(s, 60, D(1)));
    ok(A.commit(meas(A.getState(), 70, D(5))).ok); ok(B.commit(meas(B.getState(), 65, D(6))).ok);
    const b = createStore(st).getState().baselines.leg_press;
    eq([b.weightKg, b.history.map((h) => h.weightKg)], [65, [60, 70]]);
    eq(b.history.map((h) => h.measuredAt), [D(1).toISOString(), D(5).toISOString()]);
  });
  test('M1 Bだけが古い画面で採用(Aは何もしていない) → 採用は残る。基準重量と一致する採用だけを載せる', () => {
    const { st, A, B } = twoTabs((s) => meas(s, 60, D(1)));
    ok(A.commit(add(A.getState(), 'chest_press', null, rin('30'), D(5))).ok);
    ok(B.commit(L.adoptIncrement(B.getState(), 'leg_press', null, 2, { now: D(6) }).state).ok);
    const f = createStore(st).getState(); eq(f.baselines.leg_press.adoption.incrementKg, 2); eq(f.records.length, 1);
  });
  test('M2 Aが種目を論理削除・Bが古い画面で名称編集 → 削除が優先(復活しない)。記録は残る', () => {
    const { st, A, B } = twoTabs((s) => { let x = L.registerExercise(s, 'dumbbell', 'カール', ['腕'], { now: D(1) }).state; return add(x, 'dumbbell', x.customExercises[0].id, rin('8'), D(2)); });
    const id = A.getState().customExercises[0].id;
    ok(A.commit(L.deleteExercise(A.getState(), id, { now: D(5) }).state).ok);
    const ed = L.editExercise(B.getState(), id, 'ハンマーカール', ['腕'], { now: D(6) }); ok(ed.ok);
    ok(B.commit(ed.state).ok);
    const f = createStore(st).getState(); const x = f.customExercises[0];
    eq([x.deletedAt !== null, x.name, f.records.length], [true, 'カール', 1]);
    eq(L.exercisesOf(f, 'dumbbell').length, 0);                                    // 選択肢には出ない
  });
  test('M2 他タブが編集しただけなら、自分の別の編集と共存(削除されていない種目は従来どおり自分の変更を優先)', () => {
    const { st, A, B } = twoTabs((s) => L.registerExercise(s, 'dumbbell', 'カール', ['腕'], { now: D(1) }).state);
    const id = A.getState().customExercises[0].id;
    ok(B.commit(L.editExercise(B.getState(), id, 'ハンマー', ['腕'], { now: D(6) }).state).ok);
    eq(createStore(st).getState().customExercises[0].name, 'ハンマー');
  });
  test('M3 キー順だけが違うが内容は同じ → 変更なしと判定し、他タブの編集を上書きしない', () => {
    const rec = { id: 'r1', date: '2026-11-10', equipmentId: 'leg_press', exerciseId: null, weightKg: 60, reps: 10, sets: 3, durationMin: null, distanceKm: null, createdAt: '2026-11-10T01:00:00.000Z', updatedAt: '2026-11-10T01:00:00.000Z' };
    const reorder = (o) => Object.fromEntries(Object.entries(o).reverse());
    const mk = (records) => ({ ...initialState(), records });
    const base = mk([rec]); const theirs = mk([{ ...rec, weightKg: 70 }]);
    const newRec = { ...rec, id: 'r2', equipmentId: 'leg_curl' };
    const mine = mk([reorder(rec), newRec]);                                         // 同内容(キー順違い)+新規
    const m = mergeStates(base, mine, theirs);
    eq(m.records.map((r) => [r.id, r.weightKg]), [['r1', 70], ['r2', 60]]);
    // 基準値・プランもキー順に依存しない
    const bl = { equipmentId: 'leg_press', exerciseId: null, weightKg: 60, reps: 10, sets: 1, measuredAt: '2026-11-01T00:00:00.000Z', reviewWeeks: 4, adoption: null, history: [] };
    const m2 = mergeStates({ ...initialState(), baselines: { leg_press: bl } }, { ...initialState(), baselines: { leg_press: reorder(bl) } }, { ...initialState(), baselines: { leg_press: { ...bl, weightKg: 65, measuredAt: '2026-11-05T00:00:00.000Z' } } });
    eq(m2.baselines.leg_press.weightKg, 65);
  });
  test('M3 同名の種目を別タブで別idに登録 → 両方残り、後から作った側に(2)を付けて重複を避ける(記録も失わない)', () => {
    const { st, A, B } = twoTabs();
    const a = L.registerExercise(A.getState(), 'dumbbell', 'カール', ['腕'], { now: D(3) }); ok(A.commit(add(a.state, 'dumbbell', a.exercise.id, rin('8'), D(3))).ok);
    const b = L.registerExercise(B.getState(), 'dumbbell', 'カール', ['腕'], { now: D(4) }); ok(b.ok);
    ok(B.commit(add(b.state, 'dumbbell', b.exercise.id, rin('10'), D(4))).ok);
    const f = createStore(st).getState();
    eq(f.customExercises.map((e) => e.name).sort(), ['カール', 'カール(2)']);
    eq(f.customExercises.find((e) => e.id === a.exercise.id).name, 'カール');      // 先に作った側は変えない
    eq(f.customExercises.find((e) => e.id === b.exercise.id).name, 'カール(2)');
    eq(f.records.length, 2);
    ok(parseImportText(JSON.stringify(buildExport(f, NOW1)), initialState()).ok);   // 書き出し→読み込みでも重複エラーにならない
    // 30文字の名前でも上限を超えない
    const long = '長'.repeat(30);
    const t = twoTabs(); t.A.commit(L.registerExercise(t.A.getState(), 'dumbbell', long, ['腕'], { now: D(3) }).state);
    const t2 = createStore(t.st); // 先にA側が登録済み。Bは古い状態から同名登録
    const bb = L.registerExercise(t.B.getState(), 'dumbbell', long, ['腕'], { now: D(4) }).state; t.B.commit(bb);
    const names = createStore(t.st).getState().customExercises.map((e) => e.name);
    ok(names.every((n) => [...n].length <= 30) && new Set(names).size === 2, names.join()); void t2;
  });

  // ---- 再レビュー修正(予定の重量・読み込み) ----
  test('M4 予定の重量: 基準ちょうど(維持)を含む。浮動小数の誤差(1e-9程度)は許容、それ以上の逸脱は不可', () => {
    const s = L.saveBaseline(initialState(), 'leg_press', null, { weight: '60', reps: '10', reviewWeeks: '4' }, { now: D(1) }).state;
    const it = (w) => ({ equipmentId: 'leg_press', exerciseId: null, weightKg: w });
    for (const w of [60, 60 - 1e-10, 66, 66 + 1e-10, 0.1 + 0.2 + 59.7]) eq(planWeightView(s, it(w)).show, true, `w=${w}`);
    for (const w of [60 - 1e-6, 66 + 1e-6]) eq(planWeightView(s, it(w)).show, false, `w=${w}`);
  });
  test('M5 読み込み: adoption.baseWeightKg が基準重量(その計測の重量)と違うと拒否', () => {
    const mk = (f) => { const e = JSON.parse(JSON.stringify(buildExport(richState(), NOW1))); f(e.baselines.find((b) => b.equipmentId === 'leg_press')); return JSON.stringify(e); };
    ok(parseImportText(mk(() => {}), initialState()).ok);
    const r = parseImportText(mk((b) => { b.adoption.baseWeightKg = 55; }), initialState()); notOk(r.ok); ok(r.errors.some((m) => m.includes('baseWeightKg')), r.errors.join());
    notOk(parseImportText(mk((b) => { b.history[0].adoption = { incrementKg: 1, baseWeightKg: 55, adoptedAt: '2026-11-09T00:00:00.000Z' }; }), initialState()).ok);
    ok(parseImportText(mk((b) => { b.history[0].adoption = { incrementKg: 1, baseWeightKg: b.history[0].weightKg, adoptedAt: '2026-11-09T00:00:00.000Z' }; }), initialState()).ok);
  });

  // ---- FR-13 部位別の履歴 ----
  const TODAY = '2026-11-15';
  const addOn = (s, eqId, exId, input, date, hour = 10) => { const r = L.addRecord(s, eqId, exId, input, { now: D(15, hour), date }); if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.state; };
  const partState = () => {
    let s = initialState();
    s = addOn(s, 'leg_press', null, rin('60'), '2026-11-14');
    s = addOn(s, 'leg_press', null, rin('58'), '2026-11-12');
    s = addOn(s, 'chest_press', null, rin('30'), '2026-11-15');          // 胸+腕
    s = addOn(s, 'shoulder_press', null, rin('20'), '2026-11-13');       // 肩+腕
    s = L.registerExercise(s, 'dumbbell', 'カール', ['腕'], { now: D(1) }).state;
    const ex = s.customExercises[0].id;
    s = addOn(s, 'dumbbell', ex, rin('8'), '2026-11-10');
    s = L.deleteExercise(s, ex, { now: D(14) }).state;                   // 削除済み種目の過去記録
    s = addOn(s, 'treadmill', null, { duration: '20', distance: '3.2' }, '2026-11-09');
    return s;
  };
  const sec = (r, tag) => r.sections.find((x) => x.tag === tag);
  const sum = (r, tag) => r.summary.find((x) => x.tag === tag);
  test('F13 部位ごとに7見出し(語彙順)。固定器具はマスタのタグで分類し、複数タグの器具は各部位に出る', () => {
    const r = L.historyByPart(partState(), TODAY, 'all');
    eq(r.sections.map((x) => x.tag), ['肩', '胸', '背中', '腕', '体幹', '下肢', '有酸素']);
    eq(sec(r, '下肢').rows.map((x) => x.label), ['レッグプレス', 'レッグプレス']);
    eq(sec(r, '胸').rows.map((x) => x.label), ['チェストプレス']); eq(sec(r, '肩').rows.map((x) => x.label), ['ショルダープレス']);
    eq(sec(r, '腕').rows.map((x) => x.label), ['チェストプレス', 'ショルダープレス', 'ダンベル / カール(削除済み)']); // 腕: 15日→13日→10日
    eq(sec(r, '背中').rows, []); eq(sec(r, '体幹').rows, []);
    eq(r.total, 6);                                                                  // 重複なしの記録件数
  });
  test('F13 各部位は日付の新しい順(同日はcreatedAt降順)、値は重量×回数×セット', () => {
    const r = L.historyByPart(partState(), TODAY, 'all'); const lo = sec(r, '下肢').rows;
    eq(lo.map((x) => x.record.date), ['2026-11-14', '2026-11-12']); eq(lo[0].valueText, '60kg×10回×3セット');
    let s = addOn(addOn(initialState(), 'leg_press', null, rin('50'), '2026-11-14', 9), 'leg_press', null, rin('51'), '2026-11-14', 11);
    eq(sec(L.historyByPart(s, TODAY, 'all'), '下肢').rows.map((x) => x.record.weightKg), [51, 50]);
  });
  test('F13 期間フィルタの境界: 直近7日=今日-6日まで、30日=今日-29日まで、全期間は全て。既定は7日、不明なキーも7日', () => {
    eq(L.periodStart(TODAY, '7'), '2026-11-09'); eq(L.periodStart(TODAY, '30'), '2026-10-17'); eq(L.periodStart(TODAY, 'all'), null);
    let s = initialState();
    for (const d of ['2026-11-15', '2026-11-09', '2026-11-08', '2026-10-17', '2026-10-16', '2026-01-01']) s = addOn(s, 'leg_press', null, rin('60'), d);
    const dates = (k) => sec(L.historyByPart(s, TODAY, k), '下肢').rows.map((x) => x.record.date);
    eq(dates('7'), ['2026-11-15', '2026-11-09']); eq(dates('30'), ['2026-11-15', '2026-11-09', '2026-11-08', '2026-10-17']); eq(dates('all').length, 6);
    eq(dates(undefined), dates('7')); eq(dates('x'), dates('7')); eq(L.DEFAULT_PERIOD, '7');
    eq(L.HISTORY_PERIODS.map((p) => p.label), ['直近7日', '直近30日', '全期間']);
  });
  test('F13 最後に実施した日: 今日/昨日/N日前/記録なし。期間に依存せず全期間の最新、日付はローカル日付の差', () => {
    const r = L.historyByPart(partState(), TODAY, '7');
    eq(sum(r, '胸').text, '今日'); eq(sum(r, '下肢').text, '昨日'); eq(sum(r, '肩').text, '2日前'); eq(sum(r, '有酸素').text, '6日前');
    eq(sum(r, '背中').text, '記録なし'); eq(sum(r, '体幹').lastDate, null); eq(sum(r, '下肢').lastDate, '2026-11-14');
    const old = L.historyByPart(addOn(initialState(), 'abdominal', null, rin('20'), '2026-11-01'), TODAY, '7');
    eq(sum(old, '体幹').text, '14日前'); eq(sec(old, '体幹').rows, []);               // 期間外でも最終実施日は出る
    eq([L.daysAgoText(0), L.daysAgoText(1), L.daysAgoText(2), L.daysAgoText(30), L.daysAgoText(-1)], ['今日', '昨日', '2日前', '30日前', '今日']);
    eq(sum(L.historyByPart(addOn(initialState(), 'abdominal', null, rin('20'), '2026-02-28'), '2026-03-01', 'all'), '体幹').text, '昨日');
  });
  test('F13 削除済み種目: 登録種目のタグで分類し「(削除済み)」付きで過去記録も表示。種目のタグが変わっても現在のタグで分類', () => {
    const s = partState(); const r = L.historyByPart(s, TODAY, 'all');
    ok(sec(r, '腕').rows.some((x) => x.label === 'ダンベル / カール(削除済み)'));
    eq(sum(r, '腕').text, '今日');
    let t = L.registerExercise(initialState(), 'functional_trainer', 'ロウ', ['背中', '肩'], { now: D(1) }).state;
    t = addOn(t, 'functional_trainer', t.customExercises[0].id, rin('20'), '2026-11-14');
    const q = L.historyByPart(t, TODAY, '7'); eq(sec(q, '背中').rows.map((x) => x.label), ['ファンクショナルトレーナー / ロウ']); eq(sec(q, '肩').rows.length, 1);
    eq(L.recordTags(t, t.records[0]), ['背中', '肩']);
  });
  test('F13 ルームランナーは有酸素に時間・距離で表示(重量×回数×セットではない)', () => {
    const r = L.historyByPart(partState(), TODAY, '7');
    eq(sec(r, '有酸素').rows.map((x) => [x.label, x.valueText]), [['ルームランナー', '20分 3.2km']]);
    eq(sec(L.historyByPart(addOn(initialState(), 'treadmill', null, { duration: '30' }, '2026-11-14'), TODAY, '7'), '有酸素').rows[0].valueText, '30分');
  });
  test('F13 記録0件/期間内0件: 全部位「記録なし」、sectionsは空、totalは0。期間内なしでも最終実施日は出る', () => {
    const e = L.historyByPart(initialState(), TODAY, '7');
    eq(e.total, 0); ok(e.summary.every((x) => x.text === '記録なし' && x.lastDate === null)); ok(e.sections.every((x) => x.rows.length === 0));
    const old = L.historyByPart(addOn(initialState(), 'leg_press', null, rin('60'), '2026-06-01'), TODAY, '7');
    eq(old.total, 0); eq(sum(old, '下肢').text, '167日前');
  });
  test('F13 既存の器具別履歴(historyRows/前回比/セレクタ)は変わらない。画面に器具別/部位別の切り替えがある', async () => {
    const s = addOn(addOn(initialState(), 'leg_press', null, rin('60'), '2026-11-13'), 'leg_press', null, rin('62'), '2026-11-14');
    eq(L.historyRows(s, 'leg_press').map((x) => [x.record.weightKg, x.trend]), [[62, '↑'], [60, '－']]);
    const fs = await nodeFs(); if (!fs) return;
    const src = fs.readFileSync(new URL('../js/views/history.js', import.meta.url), 'utf8');
    ok(src.includes('器具別') && src.includes('部位別') && src.includes('data-history-select') && src.includes('view=part') && src.includes('localDateStr'));
    notOk(/fetch|https?:\/\//.test(src));
  });

  // ---- FR-14 アプリ内プラン作成 ----
  const MON = new Date(2026, 11, 7, 9, 0, 0); // 2026-12-07(月)
  const base14 = (kg, reps) => L.saveBaseline(initialState(), 'leg_press', null, { weight: kg, reps, reviewWeeks: 4 }, { now: new Date(2026, 11, 3) }).state;
  test('FR14 全テーマの器具IDが実在し、作ったプランが取り込み検証を通る', () => {
    for (const th of THEMES) {
      ok([...th.primary, ...th.secondary].every((id) => getEquipment(id)), th.id);
      const r = generatePlan(initialState(), { themeId: th.id, weekdays: [1, 3, 5], count: 6, sets: 3, core: 0, run: 'none' }, { now: MON });
      ok(r.ok); const v = validatePlan(r.plan, initialState(), { allowImportedAt: true }); ok(v.ok, JSON.stringify(v.errors));
      eq(r.plan.days.map((d) => d.date), ['2026-12-07', '2026-12-09', '2026-12-11']);
      ok(r.plan.days.every((d) => d.items.length === 6 && new Set(d.items.map((i) => i.equipmentId)).size === 6), th.id);
    }
  });
  test('FR14 連日は同じ部位を入れない(予定どうし・前日の実績)', () => {
    const r = generatePlan(initialState(), { weekdays: [1, 2], count: 6 }, { now: MON });
    const [a, b] = r.plan.days;
    notOk(b.focus.some((t) => t !== '有酸素' && a.focus.includes(t)), JSON.stringify([a.focus, b.focus]));
    const s = L.addRecord(initialState(), 'leg_press', null, { weight: 50, reps: 10, sets: 1 }, { now: new Date(2026, 11, 6), date: '2026-12-06' }).state;
    notOk(generatePlan(s, { weekdays: [1] }, { now: MON }).plan.days[0].focus.includes('下肢'));
  });
  test('FR14 重量: 未計測はnull / 12回超は+下限 / 範囲内は維持 / 常に基準値の範囲', () => {
    const c = { equipmentId: 'leg_press', exerciseId: null };
    eq(targetFor(initialState(), c, getTheme('balance')).weightKg, null);
    eq(targetFor(base14(75, 20), c, getTheme('balance')).weightKg, 77);
    eq(targetFor(base14(75, 10), c, getTheme('balance')).weightKg, 75);
    eq(targetFor(base14(75, 10), c, getTheme('endurance')).weightKg, null);
    eq(targetFor(base14(75, 20), c, getTheme('endurance')).weightKg, 75);
    eq(targetFor(base14(75, 20), c, getTheme('balance')).reps, 10);
  });
  test('FR14 曜日なしは拒否、不正な選択は初期値、記録は変えない', () => {
    notOk(generatePlan(initialState(), { weekdays: [] }, { now: MON }).ok);
    eq(normalizeOptions({ themeId: 'x', count: 99, sets: 0 }), { themeId: 'core', weekdays: [1, 3, 5], count: 6, sets: 3, core: 3, run: 'auto' });
    const s = base14(75, 20); const before = JSON.stringify(s); generatePlan(s, {}, { now: MON }); eq(JSON.stringify(s), before);
  });
  test('FR15 初回計測は当日の1セットの記録にもなる。不正値は何も保存しない', () => {
    const s0 = initialState();
    const r = L.saveBaselineWithRecord(s0, 'leg_press', null, { weight: 75, reps: 20, reviewWeeks: 4 }, { now: MON });
    ok(r.ok); eq(r.state.records.map((x) => [x.date, x.weightKg, x.reps, x.sets]), [['2026-12-07', 75, 20, 1]]);
    eq(r.state.baselines.leg_press.weightKg, 75);
    notOk(L.saveBaselineWithRecord(s0, 'leg_press', null, { weight: 0, reps: 20, reviewWeeks: 4 }).ok); eq(s0.records.length, 0);
    const p = L.saveBaselineWithRecord(s0, 'plank', null, { weight: '', reps: 40, reviewWeeks: 4 }, { now: MON });
    ok(p.ok); eq(L.recordValueText(p.record), '40秒×1セット');
  });
  test('FR16 自重の体幹とルームランナーがプランに入り、検証を通る', () => {
    const g = (o) => generatePlan(initialState(), o, { now: MON }).plan;
    const p = g({});
    ok(validatePlan(p, initialState(), { allowImportedAt: true }).ok);
    eq(p.days.map((d) => d.items.filter((i) => getEquipment(i.equipmentId).bodyweight).length), [3, 3, 3]);
    eq([p.days[0].items[0].equipmentId, p.days[0].items[0].durationMin], ['treadmill', 5]);
    const last = (o) => { const it = g(o).days[0].items; return it[it.length - 1]; };
    eq(last({ run: 'stamina' }).durationMin, 30);
    eq(last({ themeId: 'footwork' }).durationMin, 16);
    eq(last({ themeId: 'endurance' }).durationMin, 30);
    notOk(g({ run: 'none', core: 0 }).days[0].items.some((i) => i.equipmentId === 'treadmill' || getEquipment(i.equipmentId).bodyweight));
    const consec = g({ weekdays: [1, 2] });
    notOk(consec.days[1].items.some((i) => getEquipment(i.equipmentId).tags.includes('体幹')));
  });
  test('FR18 連日は上半身と下半身・体幹に分けて両日とも6種類、中1日あけば全身', () => {
    const strength = (d) => d.items.filter((i) => i.equipmentId !== 'treadmill' && !getEquipment(i.equipmentId).bodyweight);
    const tags = (d) => new Set(d.items.flatMap((i) => getEquipment(i.equipmentId).tags).filter((t) => t !== '有酸素'));
    for (const th of THEMES) {
      const days = generatePlan(initialState(), { themeId: th.id, weekdays: [1, 2, 3] }, { now: MON }).plan.days;
      eq(days.map((d) => strength(d).length), [6, 6, 6], th.id);
      for (let i = 1; i < days.length; i++) notOk([...tags(days[i])].some((t) => tags(days[i - 1]).has(t)), th.id);
    }
    const gap = generatePlan(initialState(), { weekdays: [1, 3] }, { now: MON }).plan.days;
    ok(gap.every((d) => tags(d).has('下肢') && tags(d).has('背中') && tags(d).has('体幹')));
  });
  test('FR18 前日の実績がある連日は、その部位を避ける組から始める', () => {
    const s = L.addRecord(initialState(), 'leg_press', null, { weight: 50, reps: 10, sets: 1 }, { now: new Date(2026, 11, 6), date: '2026-12-06' }).state;
    const d = generatePlan(s, { weekdays: [1, 2] }, { now: MON }).plan.days[0];
    notOk(d.items.some((i) => getEquipment(i.equipmentId).tags.includes('下肢')));
  });
}
