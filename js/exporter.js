// 書き出しJSON(FR-07, 02_design.md 2.3)の生成と、ユーザー操作時の共有/ダウンロード。
// 外部への自動送信は行わない(Web Share / ダウンロードはボタン押下時のみ)。
import { EQUIPMENT, TAG_VOCABULARY, MASTER_VERSION, SUGGEST_RULE, getEquipment } from './master.js';
import { calcRange, suggestAvailability } from './suggest.js';
import { recordsOfTrack, trackKey } from './logic.js';
import { localDateStr, daysBetween } from './util.js';

export const EXPORT_DESCRIPTION = 'テニス筋トレ記録アプリの書き出し。baselines=器具ごとの初回計測(基準値。historyは過去の計測)、customExercises=登録種目(deletedAtがあるものは削除済み)、records=全記録、plan=現在の週間プラン、master=種目マスタ参照、derived=導出値(読み込み時は無視)。重量はkg。master.equipmentの repUnit が「秒」の種目は reps が保持秒数。';

const pad = (n) => String(n).padStart(2, '0');

// 端末ローカル時刻の tennis-gym-log_YYYYMMDD-HHmm.json
export function exportFileName(now = new Date()) {
  return `tennis-gym-log_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
}

const baselineOut = (b) => ({
  equipmentId: b.equipmentId, exerciseId: b.exerciseId ?? null, weightKg: b.weightKg ?? null, reps: b.reps, sets: b.sets,
  measuredAt: b.measuredAt, reviewWeeks: b.reviewWeeks, adoption: b.adoption ?? null,
  history: (b.history || []).map((h) => ({ weightKg: h.weightKg ?? null, reps: h.reps, sets: h.sets, measuredAt: h.measuredAt, reviewWeeks: h.reviewWeeks, adoption: h.adoption ?? null })),
});
const recordOut = (r) => ({
  id: r.id, date: r.date, equipmentId: r.equipmentId, exerciseId: r.exerciseId ?? null,
  weightKg: r.weightKg ?? null, reps: r.reps ?? null, sets: r.sets ?? null,
  durationMin: r.durationMin ?? null, distanceKm: r.distanceKm ?? null, createdAt: r.createdAt, updatedAt: r.updatedAt,
});
const exerciseOut = (e) => ({ id: e.id, equipmentId: e.equipmentId, name: e.name, tags: [...e.tags], createdAt: e.createdAt, updatedAt: e.updatedAt, deletedAt: e.deletedAt ?? null });

// derived.byTrack: 基準値または記録があるtrackごとの導出値(Claudeが再計算せずに読むため。読み込み時は無視)
export function deriveByTrack(state) {
  const tracks = new Map();
  const add = (equipmentId, exerciseId) => { const k = trackKey(equipmentId, exerciseId); if (!tracks.has(k)) tracks.set(k, { equipmentId, exerciseId: exerciseId || null }); };
  for (const b of Object.values(state.baselines)) add(b.equipmentId, b.exerciseId);
  for (const r of state.records) add(r.equipmentId, r.exerciseId);
  const order = (t) => EQUIPMENT.findIndex((e) => e.id === t.equipmentId);
  const list = [...tracks.values()].sort((a, b) => (order(a) - order(b)) || String(a.exerciseId || '').localeCompare(String(b.exerciseId || '')));
  return list.map((t) => {
    const key = trackKey(t.equipmentId, t.exerciseId);
    const b = state.baselines[key] || null;
    const latest = recordsOfTrack(state, t.equipmentId, t.exerciseId)[0] || null;
    const eq = getEquipment(t.equipmentId);
    let inc = null;
    if (b && eq && suggestAvailability({ equipment: eq, baseline: b }).show) {
      const r = calcRange(b.weightKg);
      if (r.ok) inc = { min: r.lo, max: r.hi };
    }
    return {
      equipmentId: t.equipmentId, exerciseId: t.exerciseId,
      baselineWeightKg: b ? (b.weightKg ?? null) : null,
      latestWeightKg: latest ? (latest.weightKg ?? null) : null,
      lastRecordDate: latest ? latest.date : null,
      suggestedIncrementKg: inc,
    };
  });
}

// 書き出しオブジェクト。now は Date
export function buildExport(state, now = new Date()) {
  const exportedAt = now.toISOString();
  const records = state.records.slice().sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0) : (a.date < b.date ? -1 : 1)));
  return {
    schemaVersion: 1,
    app: 'tennis-gym-log',
    description: EXPORT_DESCRIPTION,
    exportedAt,
    master: {
      masterVersion: MASTER_VERSION,
      tagVocabulary: [...TAG_VOCABULARY],
      equipment: EQUIPMENT.map((e) => ({ id: e.id, name: e.name, tags: [...e.tags], recordType: e.recordType, custom: e.custom, ...(e.repUnit ? { repUnit: e.repUnit } : {}) })),
    },
    customExercises: state.customExercises.map(exerciseOut),
    baselines: Object.values(state.baselines).map(baselineOut),
    records: records.map(recordOut),
    plan: state.plan ?? null,
    rules: {
      incrementPercent: { min: Math.round(SUGGEST_RULE.pctMin * 100), max: Math.round(SUGGEST_RULE.pctMax * 100) },
      source: SUGGEST_RULE.source,
      retrievedAt: SUGGEST_RULE.retrievedAt,
      rounding: '1kg刻み(四捨五入、最小1kg)',
      reviewIntervalNote: '見直し間隔(週)は本人設定・出典なし',
      disclaimer: SUGGEST_RULE.disclaimer,
    },
    derived: { byTrack: deriveByTrack(state) },
    meta: { lastExportedAt: exportedAt },
  };
}

// Blob + <a download>。ブラウザ専用(ユーザー操作の中で呼ぶ)
export function downloadText(fileName, text, doc = globalThis.document) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url; a.download = fileName; a.style.display = 'none';
  doc.body.append(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
}

// 共有→(非対応/取消以外の失敗なら)ダウンロード。
// 戻り値 status: 'shared' | 'downloaded' | 'cancelled'(AbortError。最終書き出し日時を更新しない) | 'failed'
// deps: { nav, File, download } を注入できる(テスト用)
export async function performExport(state, now = new Date(), deps = {}) {
  const nav = 'nav' in deps ? deps.nav : globalThis.navigator;
  const FileCtor = deps.File || globalThis.File;
  const download = deps.download || downloadText;
  const data = buildExport(state, now);
  const fileName = exportFileName(now);
  const text = JSON.stringify(data, null, 2);
  if (nav && typeof nav.canShare === 'function' && typeof nav.share === 'function' && FileCtor) {
    try {
      const file = new FileCtor([text], fileName, { type: 'application/json' });
      if (nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: 'テニス筋トレ記録の書き出し' });
        return { status: 'shared', fileName, exportedAt: data.exportedAt, data };
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return { status: 'cancelled', fileName };
      // 共有失敗(取消以外)はダウンロードへ切り替える
    }
  }
  try {
    download(fileName, text);
    return { status: 'downloaded', fileName, exportedAt: data.exportedAt, data };
  } catch (e) {
    return { status: 'failed', fileName, error: '書き出しに失敗しました' };
  }
}

// 成功時に最終書き出し日時を更新した新しい state
export function markExported(state, exportedAt) {
  return { ...state, meta: { ...state.meta, lastExportedAt: exportedAt } };
}

// S1/S3/設定の小表示。N=ローカル日付の差
export function exportStatusText(state, today = localDateStr()) {
  const at = state.meta && state.meta.lastExportedAt;
  if (!at) return 'まだ書き出していません';
  const n = daysBetween(localDateStr(new Date(at)), today);
  if (n <= 0) return '最終書き出し: 今日';
  return `最終書き出し: ${n}日前`;
}
