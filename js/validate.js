// 入力検証(02_design.md 4章)。戻り値: { ok:true, value } | { ok:false, error }。DOM非依存。
import { LIMITS, TAG_VOCABULARY } from './master.js';
import { isRealDate } from './util.js';

const ok = (value) => ({ ok: true, value });
const ng = (error) => ({ ok: false, error });
const NUM_RE = /^[+-]?(\d+(\.\d+)?|\.\d+)$/;

function isBlank(v) { return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); }

// 数値化。文字列は厳密な10進表記のみ許可("1e2"や"0x10"は拒否)
function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string') { const s = v.trim(); return NUM_RE.test(s) ? Number(s) : NaN; }
  return NaN;
}
function decimalsOk(v, max) {
  const f = Math.pow(10, max);
  return Math.abs(v * f - Math.round(v * f)) < 1e-7;
}

// 重量(kg): 0超・500以下・小数1桁まで。required=false なら空欄は null で可
export function validateWeight(v, { required = true } = {}) {
  if (isBlank(v)) return required ? ng('重量を入力してください') : ok(null);
  const n = toNumber(v);
  if (Number.isNaN(n)) return ng('重量は数値で入力してください');
  if (n <= 0) return ng('重量は0より大きい値にしてください');
  if (n > LIMITS.weightMax) return ng(`重量は${LIMITS.weightMax}kg以下にしてください`);
  if (!decimalsOk(n, LIMITS.weightDecimals)) return ng('重量は小数第1位までで入力してください');
  return ok(Math.round(n * 10) / 10);
}

function validateInt(v, min, max, label) {
  if (isBlank(v)) return ng(`${label}を入力してください`);
  const n = toNumber(v);
  if (Number.isNaN(n)) return ng(`${label}は数値で入力してください`);
  if (!Number.isInteger(n)) return ng(`${label}は整数で入力してください`);
  if (n < min || n > max) return ng(`${label}は${min}〜${max}の整数にしてください`);
  return ok(n);
}
export const validateReps = (v) => validateInt(v, LIMITS.repsMin, LIMITS.repsMax, '回数');
export const validateSets = (v) => validateInt(v, LIMITS.setsMin, LIMITS.setsMax, 'セット数');
export const validateReviewWeeks = (v) => validateInt(v, LIMITS.reviewWeeksMin, LIMITS.reviewWeeksMax, '見直し間隔(週)');

// 時間(分): 0超の数値。上限は未定義(要確認 #13)
export function validateDuration(v) {
  if (isBlank(v)) return ng('時間(分)を入力してください');
  const n = toNumber(v);
  if (Number.isNaN(n)) return ng('時間は数値で入力してください');
  if (n <= 0) return ng('時間は0より大きい値にしてください');
  if (n > LIMITS.durationMax) return ng(`時間は${LIMITS.durationMax}分以下にしてください`);
  return ok(n);
}

// 距離(km): 任意。入力するなら0超
export function validateDistance(v) {
  if (isBlank(v)) return ok(null);
  const n = toNumber(v);
  if (Number.isNaN(n)) return ng('距離は数値で入力してください');
  if (n <= 0) return ng('距離は0より大きい値にしてください');
  if (n > LIMITS.distanceMax) return ng(`距離は${LIMITS.distanceMax}km以下にしてください`);
  return ok(n);
}

// 種目名: 前後空白除去後1〜30文字、同器具内で重複不可。existingNames は削除済みを除いた同器具の名称配列
export function validateExerciseName(v, existingNames = []) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return ng('種目名を入力してください');
  if ([...s].length > LIMITS.nameMaxLen) return ng(`種目名は${LIMITS.nameMaxLen}文字以内にしてください`);
  if (existingNames.some((n) => typeof n === 'string' && n.trim() === s)) return ng('同じ名前の種目が既にあります');
  return ok(s);
}

// 部位タグ: 語彙内から1つ以上(重複は除去)
export function validateTags(tags) {
  if (!Array.isArray(tags) || tags.length === 0) return ng('部位タグを1つ以上選んでください');
  if (tags.some((t) => !TAG_VOCABULARY.includes(t))) return ng('部位タグが不正です');
  return ok([...new Set(tags)]);
}

export function validateDate(v) {
  if (typeof v !== 'string' || !isRealDate(v)) return ng('日付は実在する YYYY-MM-DD で入力してください');
  return ok(v);
}
