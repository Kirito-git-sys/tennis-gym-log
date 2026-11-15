// 提案計算・FR-09判定(純関数、DOM非依存)。02_design.md 3章。
import { SUGGEST_RULE, WARN_RATIO } from './master.js';
import { addDays, localDateStr } from './util.js';

const EPS = 1e-9;
const MIN_BASE_KG = 1; // 基準重量の下限(これ未満は計算を拒否。要確認: 設計に明記なし)
const MAX_BASE_KG = 500;

// 増加幅の範囲。B=基準重量(kg)。式: lo=max(1,round(B*2%)), hi=max(lo,round(B*10%))
export function calcRange(B, rule = SUGGEST_RULE) {
  if (typeof B !== 'number' || !Number.isFinite(B) || B < MIN_BASE_KG || B > MAX_BASE_KG) {
    return { ok: false, reason: 'invalid_base' };
  }
  const st = rule.step;
  const lo = Math.max(st, Math.round(B * rule.pctMin / st + EPS) * st);
  const hi = Math.max(lo, Math.round(B * rule.pctMax / st + EPS) * st);
  return { ok: true, lo, hi, resultLo: B + lo, resultHi: B + hi, single: lo === hi };
}

// 表示可否。reason: ok | not_applicable | no_source | unmeasured
export function suggestAvailability({ equipment, baseline, rule = SUGGEST_RULE }) {
  const t = equipment && equipment.recordType;
  if (t === 'dur' || (t !== 'wrs' && t !== 'rs_optw')) return { show: false, reason: 'not_applicable' };
  if (t === 'rs_optw' && baseline && baseline.weightKg == null) return { show: false, reason: 'not_applicable' };
  if (!rule || !rule.source || !rule.retrievedAt) return { show: false, reason: 'no_source' };
  if (!baseline) return { show: false, reason: 'unmeasured' };
  return { show: true, reason: 'ok' };
}

// 見直し日(ローカル日付 YYYY-MM-DD)= 計測日時のローカル日付 + 週×7日
export function reviewDate(measuredAtIso, weeks) {
  return addDays(localDateStr(new Date(measuredAtIso)), weeks * 7);
}

// FR-09: 新重量が「直近の記録の重量 × 1.10」を超えたら警告。直近記録がなければ警告なし
export function checkJump(prevWeight, newWeight, ratio = WARN_RATIO) {
  if (typeof prevWeight !== 'number' || typeof newWeight !== 'number' || !(prevWeight > 0)) return { warn: false };
  return { warn: newWeight > prevWeight * (1 + ratio) + EPS };
}
