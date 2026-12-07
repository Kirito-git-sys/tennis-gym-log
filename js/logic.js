// 記録・基準値・採用・種目登録の状態遷移(純関数、DOM非依存)。02_design.md 2.1 / 3章 / 4章 / 5章。
// すべて「新しい state を返す」。保存(store.commit)は呼び出し側が行う。
import { getEquipment, EQUIPMENT, TAG_VOCABULARY, repUnit } from './master.js';
import * as V from './validate.js';
import { calcRange } from './suggest.js';
import { newId, localDateStr, addDays, daysBetween } from './util.js';

export const trackKey = (equipmentId, exerciseId = null) => (exerciseId ? `${equipmentId}/${exerciseId}` : equipmentId);

// ---- 種目(登録種目) ----
export function exercisesOf(state, equipmentId, { includeDeleted = false } = {}) {
  return state.customExercises.filter((e) => e.equipmentId === equipmentId && (includeDeleted || !e.deletedAt));
}
// 削除済みも含めて id から引く(履歴で現在の名称を表示するため)
export function findExercise(state, id) {
  return state.customExercises.find((e) => e.id === id) || null;
}
export function exerciseName(state, id) {
  const e = findExercise(state, id);
  return e ? e.name : null;
}

// ---- 記録の参照 ----
// 同trackの記録を新しい順(日付降順、同日は createdAt 降順)
export function recordsOfTrack(state, equipmentId, exerciseId = null) {
  const x = exerciseId || null;
  return state.records
    .filter((r) => r.equipmentId === equipmentId && (r.exerciseId || null) === x)
    .sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0) : (a.date < b.date ? 1 : -1)));
}
export function latestRecord(state, equipmentId, exerciseId = null) {
  return recordsOfTrack(state, equipmentId, exerciseId)[0] || null;
}

// プリセット優先順位: ①前回の記録 ②基準値(重量・回数のみ) ③空欄
export function presetFor(state, equipmentId, exerciseId = null) {
  const empty = { weightKg: null, reps: null, sets: null, durationMin: null, distanceKm: null };
  const last = latestRecord(state, equipmentId, exerciseId);
  if (last) {
    return {
      weightKg: last.weightKg ?? null, reps: last.reps ?? null, sets: last.sets ?? null,
      durationMin: last.durationMin ?? null, distanceKm: last.distanceKm ?? null, source: 'record',
    };
  }
  const eq = getEquipment(equipmentId);
  const b = state.baselines[trackKey(equipmentId, exerciseId)];
  if (b && eq && eq.recordType !== 'dur') return { ...empty, weightKg: b.weightKg ?? null, reps: b.reps ?? null, source: 'baseline' };
  return { ...empty, source: 'none' };
}

// ---- 記録の追加 ----
// input: { weight, reps, sets, duration, distance }(文字列/数値/空)。errors のキー: weight/reps/sets/duration/distance/_
export function validateRecordInput(eq, input) {
  const errors = {};
  const value = { weightKg: null, reps: null, sets: null, durationMin: null, distanceKm: null };
  const take = (key, field, res) => { if (res.ok) value[key] = res.value; else errors[field] = res.error; };
  if (eq.recordType === 'dur') {
    take('durationMin', 'duration', V.validateDuration(input.duration));
    take('distanceKm', 'distance', V.validateDistance(input.distance));
  } else {
    take('weightKg', 'weight', V.validateWeight(input.weight, { required: eq.recordType === 'wrs' }));
    take('reps', 'reps', V.validateReps(input.reps));
    take('sets', 'sets', V.validateSets(input.sets));
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

function checkTrack(state, eq, exerciseId) {
  if (!eq) return { ok: false, errors: { _: '器具が見つかりません' } };
  if (!eq.custom) return { ok: true, exerciseId: null };
  const ex = exerciseId ? exercisesOf(state, eq.id).find((e) => e.id === exerciseId) : null;
  if (!ex) return { ok: false, errors: { _: '種目を選んでください' } };
  return { ok: true, exerciseId: ex.id };
}

export function addRecord(state, equipmentId, exerciseId, input, { now = new Date(), date = null } = {}) {
  const eq = getEquipment(equipmentId);
  const tr = checkTrack(state, eq, exerciseId);
  if (!tr.ok) return tr;
  const v = validateRecordInput(eq, input);
  if (!v.ok) return v;
  const iso = now.toISOString();
  const record = {
    id: newId('rec'), date: date || localDateStr(now), equipmentId, exerciseId: tr.exerciseId,
    weightKg: v.value.weightKg, reps: v.value.reps, sets: v.value.sets,
    durationMin: v.value.durationMin, distanceKm: v.value.distanceKm,
    createdAt: iso, updatedAt: iso,
  };
  return { ok: true, state: { ...state, records: [...state.records, record] }, record };
}

// ---- 初回計測(基準値) ----
// input: { weight, reps, reviewWeeks }。セットは1固定。再計測時は直前の基準値を history 末尾へ追加し、adoption は null に戻る
export function saveBaseline(state, equipmentId, exerciseId, input, { now = new Date() } = {}) {
  const eq = getEquipment(equipmentId);
  const tr = checkTrack(state, eq, exerciseId);
  if (!tr.ok) return tr;
  if (eq.recordType === 'dur') return { ok: false, errors: { _: 'この器具には初回計測がありません' } };
  const errors = {};
  const w = V.validateWeight(input.weight, { required: eq.recordType === 'wrs' });
  const r = V.validateReps(input.reps);
  const k = V.validateReviewWeeks(input.reviewWeeks);
  if (!w.ok) errors.weight = w.error;
  if (!r.ok) errors.reps = r.error;
  if (!k.ok) errors.reviewWeeks = k.error;
  if (Object.keys(errors).length) return { ok: false, errors };
  const key = trackKey(equipmentId, tr.exerciseId);
  const old = state.baselines[key];
  const history = old
    ? [...(old.history || []), { weightKg: old.weightKg, reps: old.reps, sets: old.sets, measuredAt: old.measuredAt, reviewWeeks: old.reviewWeeks, adoption: old.adoption ?? null }]
    : [];
  const baseline = {
    equipmentId, exerciseId: tr.exerciseId, weightKg: w.value, reps: r.value, sets: 1,
    measuredAt: now.toISOString(), reviewWeeks: k.value, adoption: null, history,
  };
  return { ok: true, state: { ...state, baselines: { ...state.baselines, [key]: baseline } }, baseline };
}

// 初回計測を保存し、同じ内容を当日の記録(1セット)にも追加する(FR-15)
export function saveBaselineWithRecord(state, equipmentId, exerciseId, input, { now = new Date() } = {}) {
  const b = saveBaseline(state, equipmentId, exerciseId, input, { now });
  if (!b.ok) return b;
  const r = addRecord(b.state, equipmentId, exerciseId, { weight: input.weight, reps: input.reps, sets: 1 }, { now });
  if (!r.ok) return r;
  return { ok: true, state: r.state, baseline: b.baseline, record: r.record };
}

// ---- 採用 ----
// 増加幅 incrementKg(lo〜hi の整数)を adoption に保存し、入力欄にセットすべき重量 weightKg(=基準+幅)を返す。records は変えない
export function adoptIncrement(state, equipmentId, exerciseId, incrementKg, { now = new Date() } = {}) {
  const key = trackKey(equipmentId, exerciseId);
  const b = state.baselines[key];
  if (!b || b.weightKg == null) return { ok: false, error: '初回計測がありません' };
  const range = calcRange(b.weightKg);
  if (!range.ok) return { ok: false, error: '基準重量から提案を計算できません' };
  if (!Number.isInteger(incrementKg) || incrementKg < range.lo || incrementKg > range.hi) {
    return { ok: false, error: `増加幅は${range.lo}〜${range.hi}kgの整数で選んでください` };
  }
  const adoption = { incrementKg, baseWeightKg: b.weightKg, adoptedAt: now.toISOString() };
  const next = { ...state, baselines: { ...state.baselines, [key]: { ...b, adoption } } };
  return { ok: true, state: next, adoption, weightKg: Math.round((b.weightKg + incrementKg) * 10) / 10 };
}

// ---- 種目の登録・編集・削除(FR-12) ----
function activeNames(state, equipmentId, exceptId = null) {
  return exercisesOf(state, equipmentId).filter((e) => e.id !== exceptId).map((e) => e.name);
}
function validateExerciseFields(state, equipmentId, name, tags, exceptId) {
  const errors = {};
  const n = V.validateExerciseName(name, activeNames(state, equipmentId, exceptId));
  const t = V.validateTags(tags);
  if (!n.ok) errors.name = n.error;
  if (!t.ok) errors.tags = t.error;
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, name: n.value, tags: t.value };
}

export function registerExercise(state, equipmentId, name, tags, { now = new Date() } = {}) {
  const eq = getEquipment(equipmentId);
  if (!eq || !eq.custom) return { ok: false, errors: { _: 'この器具には種目を登録できません' } };
  const v = validateExerciseFields(state, equipmentId, name, tags, null);
  if (!v.ok) return v;
  const iso = now.toISOString();
  const exercise = { id: newId('ex'), equipmentId, name: v.name, tags: v.tags, createdAt: iso, updatedAt: iso, deletedAt: null };
  return { ok: true, state: { ...state, customExercises: [...state.customExercises, exercise] }, exercise };
}

// 名称・部位タグの編集。id は変えない(過去の記録も新しい名称で表示される)
export function editExercise(state, id, name, tags, { now = new Date() } = {}) {
  const ex = findExercise(state, id);
  if (!ex || ex.deletedAt) return { ok: false, errors: { _: '種目が見つかりません' } };
  const v = validateExerciseFields(state, ex.equipmentId, name, tags, id);
  if (!v.ok) return v;
  const updated = { ...ex, name: v.name, tags: v.tags, updatedAt: now.toISOString() };
  return { ok: true, state: { ...state, customExercises: state.customExercises.map((e) => (e.id === id ? updated : e)) }, exercise: updated };
}

// 論理削除。records/baselines は変えない
export function deleteExercise(state, id, { now = new Date() } = {}) {
  const ex = findExercise(state, id);
  if (!ex || ex.deletedAt) return { ok: false, errors: { _: '種目が見つかりません' } };
  const iso = now.toISOString();
  const updated = { ...ex, deletedAt: iso, updatedAt: iso };
  return { ok: true, state: { ...state, customExercises: state.customExercises.map((e) => (e.id === id ? updated : e)) }, exercise: updated };
}

// ---- 記録の編集・削除・取り消し(T17) ----
// input: { weight, reps, sets, duration, distance, date }。器具・種目は変えない。削除済み種目の記録も編集できる。
export function updateRecord(state, id, input, { now = new Date() } = {}) {
  const idx = state.records.findIndex((r) => r.id === id);
  if (idx < 0) return { ok: false, errors: { _: '記録が見つかりません' } };
  const old = state.records[idx];
  const eq = getEquipment(old.equipmentId);
  if (!eq) return { ok: false, errors: { _: '器具が見つかりません' } };
  const v = validateRecordInput(eq, input);
  const errors = v.ok ? {} : { ...v.errors };
  const d = V.validateDate(input.date);
  if (!d.ok) errors.date = d.error;
  if (Object.keys(errors).length) return { ok: false, errors };
  const record = {
    ...old, date: d.value,
    weightKg: v.value.weightKg, reps: v.value.reps, sets: v.value.sets,
    durationMin: v.value.durationMin, distanceKm: v.value.distanceKm,
    updatedAt: now.toISOString(),
  };
  const records = state.records.slice();
  records[idx] = record;
  return { ok: true, state: { ...state, records }, record };
}

// 削除。取り消し用に元の位置(index)と記録を返す
export function deleteRecord(state, id) {
  const index = state.records.findIndex((r) => r.id === id);
  if (index < 0) return { ok: false, errors: { _: '記録が見つかりません' } };
  const record = state.records[index];
  return { ok: true, state: { ...state, records: state.records.filter((r) => r.id !== id) }, record, index };
}

// 取り消し: 削除した記録を元の位置へ戻す(同idが既にあれば何もしない)
export function restoreRecord(state, record, index = null) {
  if (state.records.some((r) => r.id === record.id)) return { ok: false, errors: { _: 'すでに存在します' } };
  const records = state.records.slice();
  const at = Number.isInteger(index) && index >= 0 && index <= records.length ? index : records.length;
  records.splice(at, 0, record);
  return { ok: true, state: { ...state, records } };
}

// ---- 履歴の前回比(02_design.md 6章) ----
// 主指標: wrs=重量 / rs_optw=重量(双方にあれば)なければ回数 / dur=時間。大きければ↑、同じ→、小さい↓、比較対象なし－
export function compareRecords(eq, cur, prev) {
  if (!prev) return '－';
  let a; let b;
  if (eq.recordType === 'dur') { a = cur.durationMin; b = prev.durationMin; }
  else if (eq.recordType === 'rs_optw') {
    if (cur.weightKg != null && prev.weightKg != null) { a = cur.weightKg; b = prev.weightKg; } else { a = cur.reps; b = prev.reps; }
  } else { a = cur.weightKg; b = prev.weightKg; }
  if (a == null || b == null) return '－';
  if (Math.abs(a - b) < 1e-9) return '→';
  return a > b ? '↑' : '↓';
}

// そのtrackの履歴行(日付降順、同日はcreatedAt降順)。trend は一つ前(古い方)との比較
export function historyRows(state, equipmentId, exerciseId = null) {
  const eq = getEquipment(equipmentId);
  const recs = recordsOfTrack(state, equipmentId, exerciseId);
  return recs.map((r, i) => ({ record: r, trend: eq ? compareRecords(eq, r, recs[i + 1] || null) : '－' }));
}

// 履歴セレクタ用のtrack一覧(固定器具+登録種目。削除済み種目は記録がある場合のみ、「(削除済み)」付き)
export function historyTracks(state) {
  const out = [];
  for (const e of EQUIPMENT) {
    if (!e.custom) { out.push({ key: e.id, equipmentId: e.id, exerciseId: null, label: e.name }); continue; }
    for (const x of state.customExercises.filter((c) => c.equipmentId === e.id)) {
      const has = state.records.some((r) => r.equipmentId === e.id && r.exerciseId === x.id);
      if (x.deletedAt && !has) continue;
      out.push({ key: trackKey(e.id, x.id), equipmentId: e.id, exerciseId: x.id, label: `${e.name} / ${x.name}${x.deletedAt ? '(削除済み)' : ''}` });
    }
  }
  return out;
}

// 記録1件の表示文字列
export function recordValueText(r) {
  const n = (v) => String(Math.round(v * 10) / 10);
  if (r.durationMin != null) return `${n(r.durationMin)}分${r.distanceKm != null ? ` ${n(r.distanceKm)}km` : ''}`;
  const eq = getEquipment(r.equipmentId);
  const reps = `${r.reps}${repUnit(eq)}×${r.sets}セット`;
  if (eq && eq.bodyweight && r.weightKg == null) return reps;
  return `${r.weightKg != null ? `${n(r.weightKg)}kg` : '重量なし'}×${reps}`;
}

// ---- 部位別の履歴(FR-13) ----

// 期間: 直近7日=今日を含む7日間(今日-6日〜)、直近30日=今日を含む30日間(今日-29日〜)、全期間。既定は7日
export const HISTORY_PERIODS = [
  { key: '7', label: '直近7日', days: 7 },
  { key: '30', label: '直近30日', days: 30 },
  { key: 'all', label: '全期間', days: null },
];
export const DEFAULT_PERIOD = '7';
export const periodStart = (today, key) => {
  const p = HISTORY_PERIODS.find((x) => x.key === key) || HISTORY_PERIODS[0];
  return p.days === null ? null : addDays(today, -(p.days - 1));
};

// 「最後に実施した日」の日数表示
export const daysAgoText = (n) => (n <= 0 ? '今日' : n === 1 ? '昨日' : `${n}日前`);

// 記録の部位タグ: 固定器具はマスタのタグ、ダンベル/ファンクショナルは登録種目のタグ(削除済み種目も参照できる)
export function recordTags(state, r) {
  const eq = getEquipment(r.equipmentId);
  if (!eq) return [];
  if (!eq.custom) return eq.tags;
  const ex = r.exerciseId ? findExercise(state, r.exerciseId) : null;
  return ex ? ex.tags : [];
}

const newestFirst = (a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0) : (a.date < b.date ? 1 : -1));

// 器具(種目)の表示名。削除済み種目には「(削除済み)」を付ける
export function recordLabel(state, r) {
  const eq = getEquipment(r.equipmentId);
  const ex = r.exerciseId ? findExercise(state, r.exerciseId) : null;
  return `${eq ? eq.name : r.equipmentId}${ex ? ` / ${ex.name}${ex.deletedAt ? '(削除済み)' : ''}` : ''}`;
}

// 部位別の履歴。today は 'YYYY-MM-DD'(端末ローカル)、periodKey は '7'|'30'|'all'
// 戻り値: { summary:[{tag,lastDate,daysAgo,text}], sections:[{tag,rows:[{record,label,valueText}]}], total }
// summary は全期間の最終実施日(期間に依存しない)。sections は期間内のみ。複数タグの記録は各部位に出す。
export function historyByPart(state, today, periodKey = DEFAULT_PERIOD) {
  const start = periodStart(today, periodKey);
  const all = state.records.slice().sort(newestFirst);
  const inPeriod = start === null ? all : all.filter((r) => r.date >= start);
  const summary = []; const sections = [];
  for (const tag of TAG_VOCABULARY) {
    const mine = (list) => list.filter((r) => recordTags(state, r).includes(tag));
    const last = mine(all)[0] || null;
    const n = last ? daysBetween(last.date, today) : null;
    summary.push({ tag, lastDate: last ? last.date : null, daysAgo: n, text: last ? daysAgoText(n) : '記録なし' });
    const rows = mine(inPeriod).map((r) => ({ record: r, label: recordLabel(state, r), valueText: recordValueText(r) }));
    sections.push({ tag, rows });
  }
  return { summary, sections, total: inPeriod.length };
}
