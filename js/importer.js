// データの読み込み(復元)の検証と状態構築。DOM非依存。02_design.md 2.3 / 6章。
// 使うのは baselines / customExercises / records / plan / meta.lastExportedAt のみ。master/rules/derived/description は無視。
// 1つでも違反があれば全体を拒否し、既存データには触れない(呼び出し側が commit するのは成功時のみ)。
import { getEquipment, LIMITS } from './master.js';
import * as V from './validate.js';
import { validatePlan } from './plan.js';
import { SCHEMA_VERSION } from './store.js';
import { calcRange } from './suggest.js';

const MAX_ERRORS = 5;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isIso = (v) => typeof v === 'string' && v !== '' && !Number.isNaN(Date.parse(v));
const key = (eqId, exId) => (exId ? `${eqId}/${exId}` : eqId);

export const tooLarge = (text) => typeof text === 'string' && new TextEncoder().encode(text).length > LIMITS.importMaxBytes;

export function validateImport(obj, currentState) {
  const errors = [];
  const err = (m) => { if (errors.length < MAX_ERRORS) errors.push(m); };
  const fail = (extra = {}) => ({ ok: false, errors, ...extra });

  if (!isObj(obj)) { err('JSONの最上位がオブジェクトではありません'); return fail(); }
  // プランのみのファイル
  if (obj.weekStart !== undefined && obj.days !== undefined && obj.records === undefined && obj.baselines === undefined) {
    err('これはプランのファイルです。設定の「プラン取り込み」から読み込んでください'); return fail({ kind: 'plan_only' });
  }
  if (typeof obj.schemaVersion !== 'number' || !Number.isInteger(obj.schemaVersion) || obj.schemaVersion < 1) {
    err('schemaVersion がありません、または不正です'); return fail();
  }
  if (obj.schemaVersion > SCHEMA_VERSION) {
    err(`新しい版(${obj.schemaVersion})のデータです。このアプリでは読み込めません`); return fail({ kind: 'too_new' });
  }
  for (const k of ['baselines', 'customExercises', 'records']) {
    if (!Array.isArray(obj[k])) err(`${k} が配列ではありません`);
  }
  if (errors.length) return fail();

  // ---- customExercises ----
  const exById = new Map();
  const exOut = [];
  obj.customExercises.forEach((e, i) => {
    const p = `customExercises[${i}]`;
    if (!isObj(e)) { err(`${p} がオブジェクトではありません`); return; }
    const eq = typeof e.equipmentId === 'string' ? getEquipment(e.equipmentId) : null;
    if (typeof e.id !== 'string' || !e.id) err(`${p}.id がありません`);
    else if (exById.has(e.id)) err(`${p}.id が重複しています`);
    if (!eq || !eq.custom) err(`${p}.equipmentId が登録可能な器具ではありません`);
    const n = V.validateExerciseName(e.name, []);
    if (!n.ok) err(`${p}.name: ${n.error}`);
    const t = V.validateTags(e.tags);
    if (!t.ok) err(`${p}.tags: ${t.error}`);
    if (!isIso(e.createdAt) || !isIso(e.updatedAt)) err(`${p}.createdAt/updatedAt が日時ではありません`);
    if (e.deletedAt !== null && e.deletedAt !== undefined && !isIso(e.deletedAt)) err(`${p}.deletedAt が日時でも null でもありません`);
    if (typeof e.id === 'string' && eq && n.ok && t.ok) {
      const o = { id: e.id, equipmentId: e.equipmentId, name: n.value, tags: t.value, createdAt: e.createdAt, updatedAt: e.updatedAt, deletedAt: e.deletedAt ?? null };
      exById.set(e.id, o); exOut.push(o);
    }
  });
  // 同じ器具内で、削除されていない種目の名前が重複していない
  const act = new Set();
  for (const e of exOut) {
    if (e.deletedAt) continue;
    const k = `${e.equipmentId}\u0000${e.name}`;
    if (act.has(k)) err(`登録種目「${e.name}」が重複しています`);
    act.add(k);
  }

  const checkTrack = (p, eqId, exId) => {
    const eq = typeof eqId === 'string' ? getEquipment(eqId) : null;
    if (!eq) { err(`${p}.equipmentId が種目マスタにありません(${JSON.stringify(eqId)})`); return null; }
    if (eq.custom) {
      const x = typeof exId === 'string' ? exById.get(exId) : null;
      if (!x || x.equipmentId !== eqId) { err(`${p}.exerciseId が登録種目に存在しません`); return null; }
    } else if (exId !== null && exId !== undefined) { err(`${p}.exerciseId は null にしてください`); return null; }
    return eq;
  };
  const num = (v) => (typeof v === 'number' ? v : NaN);

  // ---- baselines ----
  const baselines = {};
  obj.baselines.forEach((b, i) => {
    const p = `baselines[${i}]`;
    if (!isObj(b)) { err(`${p} がオブジェクトではありません`); return; }
    const eq = checkTrack(p, b.equipmentId, b.exerciseId);
    if (!eq) return;
    if (eq.recordType === 'dur') { err(`${p}: この器具には基準値がありません`); return; }
    const one = (q, x) => {
      if (!isObj(x)) { err(`${q} がオブジェクトではありません`); return null; }
      const w = V.validateWeight(x.weightKg === undefined ? '' : x.weightKg, { required: eq.recordType === 'wrs' });
      if (x.weightKg !== null && x.weightKg !== undefined && typeof x.weightKg !== 'number') err(`${q}.weightKg は数値または null にしてください`);
      else if (!w.ok) err(`${q}.weightKg: ${w.error}`);
      const r = V.validateReps(num(x.reps)); if (!r.ok) err(`${q}.reps: ${r.error}`);
      const s = V.validateSets(num(x.sets)); if (!s.ok) err(`${q}.sets: ${s.error}`);
      const k = V.validateReviewWeeks(num(x.reviewWeeks)); if (!k.ok) err(`${q}.reviewWeeks: ${k.error}`);
      if (!isIso(x.measuredAt)) err(`${q}.measuredAt が日時ではありません`);
      let ad = null;
      if (x.adoption !== null && x.adoption !== undefined) {
        const a = x.adoption;
        const bad = !isObj(a) || typeof a.incrementKg !== 'number' || !Number.isFinite(a.incrementKg) || typeof a.baseWeightKg !== 'number' || !Number.isFinite(a.baseWeightKg) || !isIso(a.adoptedAt);
        const rg = bad ? null : calcRange(a.baseWeightKg);
        if (bad) err(`${q}.adoption が不正です`);
        else if (w.ok && w.value !== null && Math.abs(a.baseWeightKg - w.value) > 1e-9) err(`${q}.adoption.baseWeightKg が基準重量と一致しません`);
        else if (w.ok && w.value === null) err(`${q}.adoption は重量のない基準値には付けられません`);
        else if (!rg || !rg.ok || !Number.isInteger(a.incrementKg) || a.incrementKg < rg.lo || a.incrementKg > rg.hi) err(`${q}.adoption.incrementKg が提案範囲(基準重量の2〜10%)の外です`);
        else ad = { incrementKg: a.incrementKg, baseWeightKg: a.baseWeightKg, adoptedAt: a.adoptedAt };
      }
      if (!(w.ok && r.ok && s.ok && k.ok && isIso(x.measuredAt))) return null;
      return { weightKg: w.value, reps: r.value, sets: s.value, measuredAt: x.measuredAt, reviewWeeks: k.value, adoption: ad };
    };
    const top = one(p, b);
    if (b.history !== undefined && !Array.isArray(b.history)) err(`${p}.history が配列ではありません`);
    const hist = Array.isArray(b.history) ? b.history.map((h, j) => one(`${p}.history[${j}]`, h)) : [];
    if (!top || hist.some((h) => !h)) return;
    const kk = key(b.equipmentId, b.exerciseId);
    if (baselines[kk]) { err(`${p} が重複しています(${kk})`); return; }
    baselines[kk] = {
      equipmentId: b.equipmentId, exerciseId: b.exerciseId ?? null, weightKg: top.weightKg, reps: top.reps, sets: top.sets,
      measuredAt: top.measuredAt, reviewWeeks: top.reviewWeeks, adoption: top.adoption,
      history: hist.map((h) => ({ weightKg: h.weightKg, reps: h.reps, sets: h.sets, measuredAt: h.measuredAt, reviewWeeks: h.reviewWeeks, adoption: h.adoption })),
    };
  });

  // ---- records ----
  const records = [];
  const ids = new Set();
  obj.records.forEach((r, i) => {
    const p = `records[${i}]`;
    if (!isObj(r)) { err(`${p} がオブジェクトではありません`); return; }
    if (typeof r.id !== 'string' || !r.id) err(`${p}.id がありません`);
    else if (ids.has(r.id)) err(`${p}.id が重複しています`);
    else ids.add(r.id);
    const eq = checkTrack(p, r.equipmentId, r.exerciseId);
    const d = V.validateDate(r.date); if (!d.ok) err(`${p}.date: ${d.error}`);
    if (!isIso(r.createdAt) || !isIso(r.updatedAt)) err(`${p}.createdAt/updatedAt が日時ではありません`);
    if (!eq) return;
    const nn = (v) => v === null || v === undefined;
    let val = null;
    if (eq.recordType === 'dur') {
      const du = V.validateDuration(typeof r.durationMin === 'number' ? r.durationMin : (nn(r.durationMin) ? '' : NaN));
      const di = V.validateDistance(typeof r.distanceKm === 'number' ? r.distanceKm : (nn(r.distanceKm) ? '' : NaN));
      if (!du.ok) err(`${p}.durationMin: ${du.error}`);
      if (!di.ok) err(`${p}.distanceKm: ${di.error}`);
      if (!nn(r.weightKg) || !nn(r.reps) || !nn(r.sets)) err(`${p}: ルームランナーの記録に重量・回数・セットは使えません`);
      if (du.ok && di.ok) val = { weightKg: null, reps: null, sets: null, durationMin: du.value, distanceKm: di.value };
    } else {
      const w = V.validateWeight(typeof r.weightKg === 'number' ? r.weightKg : (nn(r.weightKg) ? '' : NaN), { required: eq.recordType === 'wrs' });
      const re = V.validateReps(num(r.reps)); const se = V.validateSets(num(r.sets));
      if (!w.ok) err(`${p}.weightKg: ${w.error}`);
      if (!re.ok) err(`${p}.reps: ${re.error}`);
      if (!se.ok) err(`${p}.sets: ${se.error}`);
      if (!nn(r.durationMin) || !nn(r.distanceKm)) err(`${p}: この器具の記録に時間・距離は使えません`);
      if (w.ok && re.ok && se.ok) val = { weightKg: w.value, reps: re.value, sets: se.value, durationMin: null, distanceKm: null };
    }
    if (val && d.ok && isIso(r.createdAt) && isIso(r.updatedAt) && typeof r.id === 'string') {
      records.push({ id: r.id, date: d.value, equipmentId: r.equipmentId, exerciseId: r.exerciseId ?? null, ...val, createdAt: r.createdAt, updatedAt: r.updatedAt });
    }
  });

  // ---- plan(復元時は登録名の照合をしない。取り込み時点では有効だった可能性があるため) ----
  let plan = null;
  if (obj.plan !== null && obj.plan !== undefined) {
    const pv = validatePlan(obj.plan, null, { checkExercises: false, allowImportedAt: true });
    if (!pv.ok) pv.errors.forEach((m) => err(`plan: ${m}`));
    else plan = pv.plan;
  }

  // ---- meta ----
  let lastExportedAt = null;
  if (obj.meta !== undefined) {
    if (!isObj(obj.meta)) err('meta が不正です');
    else if (obj.meta.lastExportedAt !== null && obj.meta.lastExportedAt !== undefined) {
      if (!isIso(obj.meta.lastExportedAt)) err('meta.lastExportedAt が日時ではありません');
      else lastExportedAt = obj.meta.lastExportedAt;
    }
  }
  if (errors.length) return fail();

  const persistRequested = !!(currentState && currentState.meta && currentState.meta.persistRequested);
  const state = {
    schemaVersion: SCHEMA_VERSION,
    baselines,
    customExercises: exOut,
    records,
    plan,
    meta: { lastExportedAt, persistRequested },
  };
  return {
    ok: true, state,
    summary: { records: records.length, baselines: Object.keys(baselines).length, exercises: exOut.length, hasPlan: !!plan, exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : null },
  };
}

export function parseImportText(text, currentState) {
  if (tooLarge(text)) return { ok: false, errors: [`ファイルが大きすぎます(${Math.round(LIMITS.importMaxBytes / 1024 / 1024)}MBまで)`] };
  let obj;
  try { obj = JSON.parse(text); } catch (e) { return { ok: false, errors: ['JSONとして読めません'] }; }
  return validateImport(obj, currentState);
}
