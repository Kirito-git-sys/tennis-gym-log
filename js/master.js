// 種目マスタ(静的データ)。02_design.md 2.2 / 3章。note/source は初版では全て null(出典付き効果説明が未提供)。
export const MASTER_VERSION = 1;

export const TAG_VOCABULARY = ['肩', '胸', '背中', '腕', '体幹', '下肢', '有酸素'];

export const DISCLAIMER = '一般的な目安です。痛みがあれば中止。医療助言ではありません';

// recordType: wrs=重量×回数×セット / rs_optw=回数×セット(重量任意) / dur=時間(分)・距離(km任意)
// tags が空配列 + tagsByExercise:true は「種目による」(登録種目ごとに本人が部位タグを選ぶ)
const E = (id, name, tags, recordType, custom = false) => ({
  id, name, tags, recordType, custom,
  tagsByExercise: custom, note: null, source: null,
});

const B = (id, name, unit) => ({ ...E(id, name, ['体幹'], 'rs_optw'), bodyweight: true, repUnit: unit });

export const EQUIPMENT = [
  E('shoulder_press', 'ショルダープレス', ['肩', '腕'], 'wrs'),
  E('chest_press', 'チェストプレス', ['胸', '腕'], 'wrs'),
  E('lat_pulldown', 'ラットプルダウン', ['背中', '腕'], 'wrs'),
  E('seated_row', 'シーテッドロー', ['背中', '腕'], 'wrs'),
  E('pec_fly', 'ペックフライ', ['胸'], 'wrs'),
  E('rear_delt', 'リアデルト', ['肩', '背中'], 'wrs'),
  E('abdominal', 'アブドミナル', ['体幹'], 'wrs'),
  E('rotary_torso', 'ロータリートルソー', ['体幹'], 'wrs'),
  E('situp_bench', 'シットアップベンチ', ['体幹'], 'rs_optw'),
  E('leg_press', 'レッグプレス', ['下肢'], 'wrs'),
  E('hip_adduction', 'ヒップアダクション', ['下肢'], 'wrs'),
  E('hip_abduction', 'ヒップアブダクション', ['下肢'], 'wrs'),
  E('leg_curl', 'レッグカール', ['下肢'], 'wrs'),
  E('leg_extension', 'レッグエクステンション', ['下肢'], 'wrs'),
  E('functional_trainer', 'ファンクショナルトレーナー', [], 'wrs', true),
  E('dumbbell', 'ダンベル', [], 'wrs', true),
  E('treadmill', 'ルームランナー', ['有酸素'], 'dur'),
  // 器具を使わない体幹トレーニング。repUnit='秒' は回数欄を保持秒数として使う
  B('plank', 'プランク（自重）', '秒'),
  B('side_plank', 'サイドプランク（自重）', '秒'),
  B('dead_bug', 'デッドバグ（自重）', '回'),
  B('bird_dog', 'バードドッグ（自重）', '回'),
  B('russian_twist', 'ロシアンツイスト（自重）', '回'),
];

export function repUnit(eq) {
  return (eq && eq.repUnit) || '回';
}

export function getEquipment(id) {
  return EQUIPMENT.find((e) => e.id === id) || null;
}

// 提案ルール(出典はユーザー合意の ACSM 2009 の「2〜10%増」のみ)
export const SUGGEST_RULE = {
  pctMin: 0.02,
  pctMax: 0.10,
  step: 1,
  source: 'ACSM 2009 Position Stand（進行の目安）',
  retrievedAt: '2026-11-15',
  disclaimer: DISCLAIMER,
};

// 暫定値(02_design.md 要確認 #8/#10/#12/#13)。決定後はここだけ変える。
export const LIMITS = {
  weightMax: 500, weightDecimals: 1,
  repsMin: 1, repsMax: 100,
  setsMin: 1, setsMax: 20,
  nameMaxLen: 30,
  reviewWeeksMin: 1, reviewWeeksMax: 12,
  durationMax: 600, distanceMax: 100,   // ルームランナーの時間(分)・距離(km)の暫定上限(要確認 #13)
  importMaxBytes: 5 * 1024 * 1024,      // 読み込み/プラン取り込みのファイルサイズ上限(暫定)
};
export const WARN_RATIO = 0.10; // FR-09 暫定
export const UNDO_MS = 5000;    // 削除取消の猶予 暫定
