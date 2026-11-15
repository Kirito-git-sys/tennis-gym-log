// プラン(FR-10)の検証・正規化・今日の予定抽出。DOM非依存。02_design.md 2.4 / docs/weekly_plan_procedure.md。
// 必須: schemaVersion(=1), weekStart, source, disclaimer, days[].date, days[].items[].equipmentId
// 任意(あれば型・範囲を検証): createdAt, focus, sets(1〜20), reps(1〜100), weightKg(null可/0超500以下), durationMin(0超), reason, exerciseName(カスタム器具は必須)
import { getEquipment, LIMITS } from './master.js';
import { isRealDate } from './util.js';
import { exercisesOf, trackKey } from './logic.js';
import { calcRange } from './suggest.js';
import { LIMITS as LIM } from './master.js';

const MAX_ERRORS = 5;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isIso = (v) => typeof v === 'string' && v !== '' && !Number.isNaN(Date.parse(v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// obj を検証し、既知のキーだけを持つ正規化済みプランを返す(不明キーは無視)。
// opts.checkExercises=false のときは exerciseName の「登録済み照合」を行わない(書き出しファイルからの復元用)
export function validatePlan(obj, state, { checkExercises = true, allowImportedAt = false } = {}) {
  const errors = [];
  const err = (m) => { if (errors.length < MAX_ERRORS) errors.push(m); };
  if (!isObj(obj)) return { ok: false, errors: ['プランがオブジェクトではありません'] };

  if (obj.schemaVersion !== 1) err(obj.schemaVersion === undefined ? '必須キー schemaVersion がありません' : `schemaVersion は 1 のみ対応です(${JSON.stringify(obj.schemaVersion)})`);
  if (obj.weekStart === undefined) err('必須キー weekStart がありません');
  else if (!isRealDate(obj.weekStart)) err('weekStart は実在する YYYY-MM-DD にしてください');
  if (obj.source === undefined) err('必須キー source がありません');
  else if (!isStr(obj.source)) err('source は空でない文字列にしてください');
  if (obj.disclaimer === undefined) err('必須キー disclaimer がありません');
  else if (!isStr(obj.disclaimer)) err('disclaimer は空でない文字列にしてください');
  if (obj.createdAt !== undefined && !isIso(obj.createdAt)) err('createdAt は日時の文字列にしてください');
  if (allowImportedAt && obj.importedAt !== undefined && !isIso(obj.importedAt)) err('importedAt は日時の文字列にしてください');

  const days = [];
  if (obj.days === undefined) err('必須キー days がありません');
  else if (!Array.isArray(obj.days)) err('days は配列にしてください');
  else {
    const seen = new Set();
    obj.days.forEach((d, di) => {
      const p = `days[${di}]`;
      if (!isObj(d)) { err(`${p} がオブジェクトではありません`); return; }
      const day = {};
      if (d.date === undefined) err(`必須キー ${p}.date がありません`);
      else if (!isRealDate(d.date)) err(`${p}.date は実在する YYYY-MM-DD にしてください`);
      else if (seen.has(d.date)) err(`${p}.date が重複しています(${d.date})`);
      else { seen.add(d.date); day.date = d.date; }
      if (d.focus !== undefined) {
        if (!Array.isArray(d.focus) || d.focus.some((f) => typeof f !== 'string')) err(`${p}.focus は文字列の配列にしてください`);
        else day.focus = d.focus.slice();
      }
      const items = [];
      if (d.items === undefined) err(`必須キー ${p}.items がありません`);
      else if (!Array.isArray(d.items)) err(`${p}.items は配列にしてください`);
      else {
        d.items.forEach((it, ii) => {
          const q = `${p}.items[${ii}]`;
          if (!isObj(it)) { err(`${q} がオブジェクトではありません`); return; }
          const out = {};
          const eq = typeof it.equipmentId === 'string' ? getEquipment(it.equipmentId) : null;
          if (it.equipmentId === undefined) err(`必須キー ${q}.equipmentId がありません`);
          else if (!eq) err(`${q}.equipmentId が種目マスタにありません(${JSON.stringify(it.equipmentId)})`);
          else out.equipmentId = it.equipmentId;
          if (eq && eq.custom) {
            if (!isStr(it.exerciseName)) err(`${q}.exerciseName が必要です(${eq.name}は登録済みの種目名を指定)`);
            else if (checkExercises && !exercisesOf(state, eq.id).some((e) => e.name === it.exerciseName)) err(`${q}.exerciseName「${it.exerciseName}」はアプリに登録されていません`);
            else out.exerciseName = it.exerciseName;
          } else if (it.exerciseName !== undefined) {
            if (typeof it.exerciseName !== 'string') err(`${q}.exerciseName は文字列にしてください`);
            else out.exerciseName = it.exerciseName;
          }
          if (it.sets !== undefined) {
            if (!Number.isInteger(it.sets) || it.sets < LIMITS.setsMin || it.sets > LIMITS.setsMax) err(`${q}.sets は${LIMITS.setsMin}〜${LIMITS.setsMax}の整数にしてください`);
            else out.sets = it.sets;
          }
          if (it.reps !== undefined) {
            if (!Number.isInteger(it.reps) || it.reps < LIMITS.repsMin || it.reps > LIMITS.repsMax) err(`${q}.reps は${LIMITS.repsMin}〜${LIMITS.repsMax}の整数にしてください`);
            else out.reps = it.reps;
          }
          if (it.weightKg !== undefined) {
            if (it.weightKg === null) out.weightKg = null;
            else if (!isNum(it.weightKg) || it.weightKg <= 0 || it.weightKg > LIMITS.weightMax) err(`${q}.weightKg は null または0より大きく${LIMITS.weightMax}以下の数値にしてください`);
            else out.weightKg = it.weightKg;
          }
          if (it.durationMin !== undefined) {
            if (it.durationMin === null) out.durationMin = null;
            else if (!isNum(it.durationMin) || it.durationMin <= 0) err(`${q}.durationMin は0より大きい数値にしてください`);
            else out.durationMin = it.durationMin;
          }
          if (it.reason !== undefined) {
            if (typeof it.reason !== 'string') err(`${q}.reason は文字列にしてください`);
            else out.reason = it.reason;
          }
          items.push(out);
        });
      }
      day.items = items;
      days.push(day);
    });
  }
  if (errors.length) return { ok: false, errors };

  const plan = { schemaVersion: 1, weekStart: obj.weekStart };
  if (obj.createdAt !== undefined) plan.createdAt = obj.createdAt;
  plan.source = obj.source; plan.disclaimer = obj.disclaimer;
  plan.days = days.map((d) => {
    const o = { date: d.date };
    if (d.focus !== undefined) o.focus = d.focus;
    o.items = d.items.map((it) => {
      const x = { equipmentId: it.equipmentId };
      for (const k of ['exerciseName', 'sets', 'reps', 'weightKg', 'durationMin', 'reason']) if (it[k] !== undefined) x[k] = it[k];
      return x;
    });
    return o;
  });
  if (allowImportedAt && obj.importedAt !== undefined) plan.importedAt = obj.importedAt;
  return { ok: true, plan };
}

// 取り込み: 成功時のみ state.plan を置換(records/baselines/customExercises は変更しない)。失敗時は state 不変
export function importPlan(state, obj, { now = new Date() } = {}) {
  const v = validatePlan(obj, state);
  if (!v.ok) return v;
  const plan = { ...v.plan, importedAt: now.toISOString() };
  return { ok: true, state: { ...state, plan }, plan };
}

// 取り込み用テキストの解析。データの書き出しファイルを渡された場合は案内する
export function parsePlanText(text, state, opts) {
  if (typeof text === 'string' && new TextEncoder().encode(text).length > LIM.importMaxBytes) return { ok: false, errors: [`ファイルが大きすぎます(${Math.round(LIM.importMaxBytes / 1024 / 1024)}MBまで)`] };
  let obj;
  try { obj = JSON.parse(text); } catch (e) { return { ok: false, errors: ['JSONとして読めません'] }; }
  if (isObj(obj) && Array.isArray(obj.records) && obj.weekStart === undefined) {
    return { ok: false, errors: ['これはデータの書き出しファイルです。「データの読み込み」から読み込んでください'] };
  }
  return importPlan(state, obj, opts);
}

// 今日の予定: { date, focus, items:[{equipmentId, exerciseName, exerciseId|null, sets, reps, weightKg, durationMin, reason}] } | null
export function todaysPlan(state, dateStr) {
  const plan = state.plan;
  if (!plan || !Array.isArray(plan.days)) return null;
  const day = plan.days.find((d) => d.date === dateStr);
  if (!day) return null;
  return {
    date: day.date,
    focus: day.focus || [],
    items: day.items.map((it) => {
      const eq = getEquipment(it.equipmentId);
      const ex = eq && eq.custom && it.exerciseName ? exercisesOf(state, eq.id).find((e) => e.name === it.exerciseName) : null;
      return { ...it, exerciseId: ex ? ex.id : null };
    }),
  };
}

// 予定の重量の表示可否(FR-04: 重量の絶対値は出さず、基準重量の2〜10%の範囲だけを出す)。
// 返り値: { show:true, weightKg } | { show:false, text }  取り込みは拒否しないが、表示は範囲内のときだけ。
export const PLAN_WEIGHT_NOTE = '重量は基準値の範囲で本人が決定';
export function planWeightView(state, item) {
  const eq = getEquipment(item.equipmentId);
  if (!eq || eq.recordType === 'dur') return { show: false, text: null };
  const b = state.baselines[trackKey(item.equipmentId, item.exerciseId || null)] || null;
  const B = b && typeof b.weightKg === 'number' ? b.weightKg : null;
  const range = B === null ? null : calcRange(B);
  if (item.weightKg == null) {
    if (eq.recordType === 'rs_optw') return { show: false, text: null };
    return { show: false, text: range && range.ok ? PLAN_WEIGHT_NOTE : '要計測' };
  }
  if (!range || !range.ok) return { show: false, text: eq.recordType === 'rs_optw' ? null : '要計測' };
  // 基準重量ちょうど(維持)を含む設計判断。浮動小数の誤差(1e-9)は許容
  if (item.weightKg >= B - 1e-9 && item.weightKg <= B + range.hi + 1e-9) return { show: true, weightKg: item.weightKg };
  return { show: false, text: PLAN_WEIGHT_NOTE };
}
