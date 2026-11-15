// 状態の保存/読込(localStorage 1キー)。storage は注入可能(テスト用)。DOM非依存。
import { LIMITS } from './master.js';

export const STATE_KEY = 'tgl.state';
export const BROKEN_KEY = 'tgl.state.broken';
export const SCHEMA_VERSION = 1;

export function initialState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    baselines: {},
    customExercises: [],
    records: [],
    plan: null,
    meta: { lastExportedAt: null, persistRequested: false },
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// 版1への移行と既定値補完。成功: {ok:true,state} / 失敗: {ok:false, code:'broken'|'too_new', error}
export function migrate(obj) {
  if (!isObj(obj)) return { ok: false, code: 'broken', error: '保存データがオブジェクトではありません' };
  const v = obj.schemaVersion;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
    return { ok: false, code: 'broken', error: 'schemaVersion が不正です' };
  }
  if (v > SCHEMA_VERSION) {
    return { ok: false, code: 'too_new', error: `新しい版(${v})のデータです。このアプリでは読み込めません` };
  }
  const base = initialState();
  if (obj.baselines !== undefined && !isObj(obj.baselines)) return { ok: false, code: 'broken', error: 'baselines が不正です' };
  for (const k of ['customExercises', 'records']) {
    if (obj[k] !== undefined && !Array.isArray(obj[k])) return { ok: false, code: 'broken', error: `${k} が配列ではありません` };
  }
  if (obj.meta !== undefined && !isObj(obj.meta)) return { ok: false, code: 'broken', error: 'meta が不正です' };
  const state = {
    ...obj,
    schemaVersion: SCHEMA_VERSION,
    baselines: obj.baselines ?? base.baselines,
    customExercises: obj.customExercises ?? base.customExercises,
    records: obj.records ?? base.records,
    plan: obj.plan ?? null,
    meta: { ...base.meta, ...(obj.meta || {}) },
  };
  return { ok: true, state };
}

// 起動時の読込。status: 'empty' | 'ok' | 'broken' | 'too_new'
// broken/too_new は元データを tgl.state に残したまま(上書きしない)、原文を退避キーへ複製する。
export function loadState(storage) {
  let raw;
  try { raw = storage.getItem(STATE_KEY); } catch (e) {
    return { status: 'broken', state: initialState(), error: '保存領域を読めません', raw: null };
  }
  if (raw === null || raw === undefined) return { status: 'empty', state: initialState() };
  let parsed;
  try { parsed = JSON.parse(raw); } catch (e) {
    backup(storage, raw);
    return { status: 'broken', state: initialState(), error: 'JSONとして読めません', raw };
  }
  const m = migrate(parsed);
  if (!m.ok) {
    backup(storage, raw);
    return { status: m.code, state: initialState(), error: m.error, raw };
  }
  return { status: 'ok', state: m.state };
}

// 退避。既に別内容の退避があれば上書きせず、時刻付きキーに保存する
function backup(storage, raw) {
  try {
    const cur = storage.getItem(BROKEN_KEY);
    if (cur === null || cur === undefined || cur === raw) storage.setItem(BROKEN_KEY, raw);
    else storage.setItem(`${BROKEN_KEY}.${Date.now()}`, raw);
  } catch (e) { /* 退避失敗でも元データは tgl.state に残る */ }
}

// 他のタブ/画面(Safariのタブとホーム画面アプリ等)が先に保存した内容を失わないための3者マージ。
// base=この画面が最後に同期した状態、mine=この画面が保存しようとする状態、theirs=保存領域の最新。
// 記録・登録種目は id 単位(自分の追加・変更・削除だけを theirs に反映)、基準値は track 単位(計測の和集合)、プランは自分が変更したときだけ置換。
// 比較はキー順に依存しない(canon で整列してから文字列化)。
const canon = (v) => (Array.isArray(v) ? v.map(canon)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const approx = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9;
const byTime = (p, q) => (p < q ? -1 : p > q ? 1 : 0);

// 基準値(1 track)のマージ: 計測を measuredAt で和集合(古い順)にし、最新を基準値、残りを history にする。
// 採用(adoption)は、基準重量と baseWeightKg が一致するもののうち最新だけを載せる。
function mergeBaseline(m, t) {
  const meas = (x) => ({ weightKg: x.weightKg ?? null, reps: x.reps, sets: x.sets, measuredAt: x.measuredAt, reviewWeeks: x.reviewWeeks, adoption: x.adoption ?? null });
  const all = new Map();
  for (const src of [t, m]) for (const x of [...(src.history || []), src]) if (!all.has(x.measuredAt)) all.set(x.measuredAt, meas(x));
  const list = [...all.values()].sort((p, q) => byTime(p.measuredAt, q.measuredAt));
  const top = list.pop();
  const cands = [top.adoption, m.adoption, t.adoption].filter((a) => a && approx(a.baseWeightKg, top.weightKg));
  top.adoption = cands.sort((p, q) => byTime(p.adoptedAt, q.adoptedAt)).pop() || null;
  return { equipmentId: m.equipmentId, exerciseId: m.exerciseId ?? null, ...top, history: list };
}

// 同じ器具内で、削除されていない種目の名前が重複したら、後から作られた側に「(2)」等を付けて残す(データは失わない)
function dedupeExerciseNames(list) {
  const seen = new Set();
  const order = list.filter((e) => !e.deletedAt).sort((p, q) => byTime(p.createdAt, q.createdAt) || byTime(p.id, q.id));
  const rename = new Map();
  for (const e of order) {
    const k = `${e.equipmentId}\u0000${e.name}`;
    if (!seen.has(k)) { seen.add(k); continue; }
    let n = 2, nm;
    do {
      const suf = `(${n++})`;
      nm = [...e.name].slice(0, Math.max(1, LIMITS.nameMaxLen - suf.length)).join('') + suf;
    } while (seen.has(`${e.equipmentId}\u0000${nm}`));
    seen.add(`${e.equipmentId}\u0000${nm}`); rename.set(e.id, nm);
  }
  return rename.size ? list.map((e) => (rename.has(e.id) ? { ...e, name: rename.get(e.id) } : e)) : list;
}

export function mergeStates(base, mine, theirs) {
  // theirsDeletedWins: 相手側で論理削除(deletedAt)された項目は、古い画面の編集で復活させない
  const mergeList = (bl, ml, tl, theirsDeletedWins = false) => {
    const b = new Map(bl.map((x) => [x.id, x])), m = new Map(ml.map((x) => [x.id, x])), t = new Set(tl.map((x) => x.id));
    const out = [];
    for (const x of tl) {
      if (b.has(x.id) && !m.has(x.id)) continue;                 // 自分が削除した
      const mx = m.get(x.id), bx = b.get(x.id);
      const mineChanged = mx && bx && !same(mx, bx);
      out.push(mineChanged && !(theirsDeletedWins && x.deletedAt) ? mx : x); // 自分が変更した
    }
    for (const x of ml) if (!b.has(x.id) && !t.has(x.id)) out.push(x); // 自分が追加した
    return out;
  };
  const baselines = {};
  for (const k of new Set([...Object.keys(theirs.baselines), ...Object.keys(mine.baselines)])) {
    const mk = mine.baselines[k], tk = theirs.baselines[k];
    if (mk && tk && !same(mk, base.baselines[k])) baselines[k] = mergeBaseline(mk, tk);   // 両方にあり、自分が変更した
    else if (mk && !tk) baselines[k] = mk;                                                 // 自分だけ(新規)
    else if (tk) baselines[k] = tk;                                                        // 自分は未変更
  }
  const a = base.meta.lastExportedAt, b2 = mine.meta.lastExportedAt, c = theirs.meta.lastExportedAt;
  const lastExportedAt = [a === b2 ? c : b2, c].filter(Boolean).sort().pop() || null; // 新しい方
  return {
    ...theirs,
    schemaVersion: SCHEMA_VERSION,
    baselines,
    customExercises: dedupeExerciseNames(mergeList(base.customExercises, mine.customExercises, theirs.customExercises, true)),
    records: mergeList(base.records, mine.records, theirs.records),
    plan: same(mine.plan, base.plan) ? theirs.plan : mine.plan,
    meta: { lastExportedAt, persistRequested: !!(mine.meta.persistRequested || theirs.meta.persistRequested) },
  };
}

// 保存領域の生文字列を state にする(退避はしない)。ok:false なら読めない
function parseRaw(raw) {
  let parsed;
  try { parsed = JSON.parse(raw); } catch (e) { return { ok: false }; }
  return migrate(parsed);
}

// 状態保持。commit は「setItem成功後にメモリ差し替え」。失敗時は旧状態を保持。
// 保存領域が自分の最後の読み書きと違う(=他の画面が保存した)場合は、その最新を土台にマージしてから保存する。
export function createStore(storage) {
  const loaded = loadState(storage);
  let state = loaded.state;
  let status = loaded.status;
  let readOnly = status === 'broken' || status === 'too_new';
  let lastRaw = loaded.status === 'empty' ? null : (loaded.raw ?? (() => { try { return storage.getItem(STATE_KEY); } catch (e) { return null; } })());
  const readCur = () => { try { return { ok: true, raw: storage.getItem(STATE_KEY) }; } catch (e) { return { ok: false }; } };
  return {
    get status() { return status; },
    error: loaded.error || null,
    raw: loaded.raw ?? null,
    getState: () => state,
    // 他の画面の保存を取り込む(メモリのstateだけ更新)。変更があれば true
    sync() {
      if (readOnly) return false;
      const cur = readCur();
      if (!cur.ok || cur.raw === null || cur.raw === lastRaw) return false;
      const p = parseRaw(cur.raw);
      if (!p.ok) return false;
      state = p.state; lastRaw = cur.raw;
      return true;
    },
    // restore:true は「データの読み込み(復元)」専用。読めない状態(broken/too_new)でも置き換えを許し、マージしない。
    // 元の壊れたデータは読込時に tgl.state.broken へ退避済み。
    commit(next, { restore = false } = {}) {
      if (readOnly && !restore) return { ok: false, error: '保存データを読み込めない状態のため保存できません' };
      if (!restore) {
        const cur = readCur();
        if (!cur.ok) return { ok: false, error: '保存できませんでした' };
        if (cur.raw !== null && cur.raw !== lastRaw) {
          const p = parseRaw(cur.raw);
          if (!p.ok) return { ok: false, error: '他の画面が保存したデータを読み込めないため保存できませんでした' };
          next = mergeStates(state, next, p.state);
        }
      }
      let json;
      try { json = JSON.stringify(next); } catch (e) { return { ok: false, error: '保存できませんでした' }; }
      try { storage.setItem(STATE_KEY, json); } catch (e) { return { ok: false, error: '保存できませんでした' }; }
      state = next; lastRaw = json;
      if (readOnly && restore) { status = 'ok'; readOnly = false; }
      return { ok: true, state: next };
    },
  };
}

// 起動時に1回だけ persist() を要求(保証はない)。結果は meta.persistRequested に記録。
// await の間に他の保存があっても消さないよう、commit 直前に最新の state を取り直す
export async function requestPersist(nav, store) {
  if (store.getState().meta.persistRequested) return { requested: false };
  if (!nav || !nav.storage || typeof nav.storage.persist !== 'function') return { requested: false };
  let granted = null;
  try { granted = await nav.storage.persist(); } catch (e) { granted = null; }
  const s = store.getState();
  store.commit({ ...s, meta: { ...s.meta, persistRequested: true } });
  return { requested: true, granted };
}
