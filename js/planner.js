// FR-14 アプリ内プラン作成(AIは使わない)。テーマ・曜日・器具数・セット数から週間プランを組む。DOM非依存。
// 作ったプランは取り込みプランと同じ形(plan.js の validatePlan を通る)。
import { EQUIPMENT, getEquipment, DISCLAIMER } from './master.js';
import { exercisesOf, latestRecord, trackKey, recordTags } from './logic.js';
import { calcRange } from './suggest.js';
import { addDays, localDateStr, fmtNum } from './util.js';

// 回数の根拠: ACSM 2009 の要旨(初心者の筋力は8〜12RM、筋持久力は15回超)
export const REPS_STRENGTH = { low: 8, high: 12, target: 10 };
export const REPS_ENDURANCE = { over: 15, target: 16 };

export const PLAN_SOURCE = 'ACSM 2009（回数・順番・2〜10%増の目安）、ACSM 2011（有酸素30分の目安）／テーマと器具の対応、自重の回数・秒数、短時間走とインターバルの時間はアプリの設定（出典なし）';

// primary=テーマの中心、secondary=残りの枠。器具の選び方は設計上の判断で、出典はない。
export const THEMES = [
  {
    id: 'core', label: '体幹強化',
    note: '体幹の器具と自重トレーニングを中心にします。ラケット競技の解析研究(2026, PMID 41663490)では体幹トレーニングでバランス・敏捷性・体幹持久力・球速などが改善しました。種目や回数の指定はありません。',
    primary: ['rotary_torso', 'abdominal', 'leg_press', 'seated_row', 'situp_bench', 'lat_pulldown'],
    secondary: ['chest_press', 'leg_curl', 'hip_abduction', 'rear_delt', 'hip_adduction', 'shoulder_press'],
  },
  {
    id: 'balance', label: '全身バランス',
    note: '全身をまんべんなく行います。テニスの総説(2026, PMID 42660526)は下肢・体幹・肩の筋力づくりを挙げています。',
    primary: ['leg_press', 'chest_press', 'seated_row', 'abdominal', 'lat_pulldown', 'leg_curl'],
    secondary: ['shoulder_press', 'rotary_torso', 'leg_extension', 'hip_abduction', 'rear_delt', 'hip_adduction', 'pec_fly', 'situp_bench'],
  },
  {
    id: 'serve', label: 'サーブ力',
    note: '下肢・体幹・肩と背中を中心にします。解析研究(2026, PMID 42730140)では筋力・体幹トレーニングがサーブ速度を高めました。鍛える筋肉や器具の指定はありません。',
    primary: ['leg_press', 'lat_pulldown', 'rotary_torso', 'shoulder_press', 'abdominal', 'chest_press'],
    secondary: ['seated_row', 'rear_delt', 'leg_curl', 'leg_extension', 'situp_bench', 'hip_abduction', 'pec_fly'],
  },
  {
    id: 'stroke', label: 'ストローク力（体幹の回旋）',
    note: '体幹の回旋を中心にします。13〜14歳女子の研究(2026, PMID 43083375)では体幹トレーニングで回旋の筋力が伸びました。球の威力は測っていません。',
    primary: ['rotary_torso', 'abdominal', 'leg_press', 'seated_row', 'chest_press', 'situp_bench'],
    secondary: ['hip_abduction', 'hip_adduction', 'pec_fly', 'rear_delt', 'lat_pulldown', 'leg_curl'],
  },
  {
    id: 'footwork', label: 'フットワーク（下半身）', run: 'interval',
    note: '下半身を中心にします。テニスの研究はジャンプや短距離走の練習が中心で、器具の筋トレでフットワークが良くなるかは確認していません。',
    primary: ['leg_press', 'leg_curl', 'hip_abduction', 'leg_extension', 'hip_adduction', 'abdominal'],
    secondary: ['rotary_torso', 'seated_row', 'chest_press', 'situp_bench', 'lat_pulldown', 'shoulder_press'],
  },
  {
    id: 'shoulder', label: '肩まわり（ケガ予防を意識）',
    note: '背中側と肩の後ろを多めにします。ケガを予防できるという根拠は確立していません。痛みがあるときは行わず、専門家に相談してください。',
    primary: ['rear_delt', 'seated_row', 'lat_pulldown', 'abdominal', 'rotary_torso', 'leg_press'],
    secondary: ['chest_press', 'shoulder_press', 'hip_abduction', 'leg_curl', 'pec_fly', 'situp_bench'],
  },
  {
    id: 'endurance', label: '持久力（長いラリー）', endurance: true, run: 'stamina',
    note: '全身を15回より多い回数で行います（ACSM 2009の筋持久力の目安）。ルームランナーは「おまかせ」なら体力づくりになります。',
    primary: ['leg_press', 'seated_row', 'abdominal', 'chest_press', 'rotary_torso', 'leg_curl'],
    secondary: ['lat_pulldown', 'shoulder_press', 'leg_extension', 'hip_abduction', 'rear_delt', 'hip_adduction', 'pec_fly', 'situp_bench'],
  },
];

export const DEFAULT_OPTIONS = { themeId: 'core', weekdays: [1, 3, 5], count: 6, sets: 3, core: 3, run: 'auto' }; // weekdays: 0=日
export const CORE_CHOICES = [0, 2, 3, 5];

// 自重の体幹種目と目標(回数または秒数)。数値はアプリの設定で出典はない
const BODYWEIGHT = [
  { id: 'plank', reps: 30, how: 'ひじとつま先で体を一直線に保つ' },
  { id: 'dead_bug', reps: 10, how: 'あお向けで腰を床につけたまま、対角の手足を伸ばす（左右）' },
  { id: 'side_plank', reps: 20, how: '横向きで体を一直線に保つ（左右それぞれ）' },
  { id: 'bird_dog', reps: 10, how: '四つばいで対角の手足を伸ばし、腰を揺らさない（左右）' },
  { id: 'russian_twist', reps: 20, how: '座って上体を後ろに倒し、左右にひねる（往復の合計）' },
];

// ルームランナー。first=筋トレの前に行う
export const RUN_MODES = {
  warmup: { label: '筋力優先（走るのは準備運動だけ）', min: 5, first: true, reason: '筋トレ前の準備運動。軽く汗ばむ速さで（時間は設定値）' },
  stamina: { label: '体力づくり（持久力）', min: 30, reason: '筋トレの後に。会話ができる程度のややきつい速さで（ACSM 2011の中強度30分以上）' },
  interval: { label: '試合向け（インターバル走）', min: 16, reason: '筋トレの後に。速く30秒→ゆっくり90秒を8本（本数と時間は設定値）。慣れないうちは本数を減らす' },
};
export const RUN_CHOICES = [['auto', 'おまかせ（テーマに合わせる）'], ...Object.entries(RUN_MODES).map(([k, v]) => [k, v.label]), ['none', '提案しない']];
export const COUNT_CHOICES = [4, 6, 8];
export const SETS_CHOICES = [1, 2, 3, 4, 5];

export const getTheme = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

export function normalizeOptions(o = {}) {
  const days = Array.isArray(o.weekdays) ? [...new Set(o.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : null;
  return {
    themeId: getTheme(o.themeId).id,
    weekdays: days || DEFAULT_OPTIONS.weekdays.slice(),
    count: COUNT_CHOICES.includes(o.count) ? o.count : DEFAULT_OPTIONS.count,
    sets: SETS_CHOICES.includes(o.sets) ? o.sets : DEFAULT_OPTIONS.sets,
    core: CORE_CHOICES.includes(o.core) ? o.core : DEFAULT_OPTIONS.core,
    run: RUN_CHOICES.some(([k]) => k === o.run) ? o.run : DEFAULT_OPTIONS.run,
  };
}

const weekdayOf = (dateStr) => { const [y, m, d] = dateStr.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };

// 順番(ACSM 2009: 大きい筋群→小さい筋群、多関節→単関節)。小さいほど先
const ORDER = ['leg_press', 'lat_pulldown', 'seated_row', 'chest_press', 'shoulder_press', 'leg_extension', 'leg_curl',
  'hip_abduction', 'hip_adduction', 'pec_fly', 'rear_delt', 'functional_trainer', 'dumbbell', 'rotary_torso', 'abdominal', 'situp_bench'];

const cand = (equipmentId, ex = null) => {
  const eq = getEquipment(equipmentId);
  return { equipmentId, exerciseId: ex ? ex.id : null, exerciseName: ex ? ex.name : null, tags: ex ? ex.tags : eq.tags };
};

// 重量と一言。重量は基準値〜基準値+10%の範囲だけ(未計測・範囲外は null)
export function targetFor(state, c, theme) {
  const eq = getEquipment(c.equipmentId);
  const reps = theme.endurance ? REPS_ENDURANCE.target : REPS_STRENGTH.target;
  const aim = theme.endurance ? `${REPS_ENDURANCE.over}回より多く続けられる重さで` : `${REPS_STRENGTH.low}〜${REPS_STRENGTH.high}回できる重さで`;
  const out = { reps, weightKg: null, reason: aim };
  const b = state.baselines[trackKey(c.equipmentId, c.exerciseId)];
  if (!b || typeof b.weightKg !== 'number') {
    if (eq.recordType !== 'rs_optw') out.reason = `${aim}。先に初回計測してください`;
    return out;
  }
  const range = calcRange(b.weightKg);
  if (!range.ok) return out;
  const last = latestRecord(state, c.equipmentId, c.exerciseId);
  const cur = last && typeof last.weightKg === 'number' ? last.weightKg : b.weightKg;
  if (cur < b.weightKg || cur > range.resultHi) {
    out.reason = `${aim}。前回の重さが基準値の範囲外なので、初回計測のやり直しがおすすめ`;
    return out;
  }
  const lastReps = last ? last.reps : b.reps;
  if (theme.endurance) {
    if (lastReps > REPS_ENDURANCE.over) out.weightKg = cur;
    else out.reason = `${aim}（前回は${lastReps}回なので、基準値より軽くしてよい）`;
    return out;
  }
  out.weightKg = cur;
  if (lastReps > REPS_STRENGTH.high) {
    if (cur + range.lo <= range.resultHi) {
      out.weightKg = cur + range.lo;
      out.reason = `${aim}。前回${lastReps}回できたので+${fmtNum(range.lo)}kg`;
    } else {
      out.reason = `${aim}。上限に届いたので初回計測のやり直しがおすすめ`;
    }
    if (lastReps >= REPS_STRENGTH.high * 1.5) out.reason += '（回数がかなり多いので、重さの測り直しもおすすめ）';
  } else if (lastReps < REPS_STRENGTH.low) {
    out.reason = `${aim}。前回は${lastReps}回なので、きつければ軽くする`;
  }
  return out;
}

// 自重の体幹メニュー。日ごとに順番にずらす。前回の方が多ければその値を目標にする
function coreItems(state, dayIndex, count, sets) {
  return Array.from({ length: count }, (_, k) => {
    const x = BODYWEIGHT[(dayIndex * count + k) % BODYWEIGHT.length];
    const last = latestRecord(state, x.id, null);
    const reps = last && last.reps > x.reps ? last.reps : x.reps;
    return { equipmentId: x.id, sets, reps, weightKg: null, reason: `${x.how}。余裕があれば少しずつ増やす` };
  });
}

// 連日で行くときの分け方。2つの組は部位が重ならない(中1日以上あく日は分けずに全身から選ぶ)
const SPLIT = { upper: ['肩', '胸', '背中', '腕'], lower: ['下肢', '体幹'] };
const otherGroup = (g) => (g === 'upper' ? 'lower' : 'upper');

// 続けて行く期間の初日の組。前日の実績があればそれを避け、なければテーマの中心から始める
function startGroup(yesterdayTags, theme) {
  const did = (g) => SPLIT[g].some((t) => yesterdayTags.has(t));
  if (did('upper') !== did('lower')) return did('upper') ? 'lower' : 'upper';
  return SPLIT.lower.some((t) => getEquipment(theme.primary[0]).tags.includes(t)) ? 'lower' : 'upper';
}

// 1日分の器具を選ぶ。blocked=前日に使う/使った部位(その部位を含む器具は外す)
function pickDay(pools, dayIndex, count, blocked) {
  const free = (c) => !c.tags.some((t) => blocked.has(t));
  const picked = [];
  const take = (list, n, offset) => {
    for (let i = 0; i < list.length && n > 0; i++) {
      const c = list[(offset + i) % list.length];
      if (free(c) && !picked.includes(c)) { picked.push(c); n--; }
    }
  };
  const main = Math.ceil((count * 2) / 3);
  take(pools.primary, main, dayIndex * 2);
  take(pools.secondary, count - picked.length, dayIndex * (count - main));
  take(pools.primary, count - picked.length, 0);
  take(pools.fallback, count - picked.length, 0);
  return picked.sort((a, b) => ORDER.indexOf(a.equipmentId) - ORDER.indexOf(b.equipmentId));
}

// 今日から7日間のうち、選んだ曜日の分を作る。返り値: { ok, plan, warnings } | { ok:false, errors }
export function generatePlan(state, options, { now = new Date() } = {}) {
  const opt = normalizeOptions(options);
  if (!opt.weekdays.length) return { ok: false, errors: ['ジムに行く曜日を1つ以上選んでください'] };
  const theme = getTheme(opt.themeId);
  const custom = EQUIPMENT.filter((e) => e.custom).flatMap((e) => exercisesOf(state, e.id).map((ex) => cand(e.id, ex)));
  const pools = { primary: theme.primary.map((id) => cand(id)), secondary: [...theme.secondary.map((id) => cand(id)), ...custom] };
  // 連日で部位を分けた日に数が足りないときだけ、テーマ外の器具で補う
  const used = new Set([...theme.primary, ...theme.secondary]);
  const rest = ORDER.filter((id) => !used.has(id) && !getEquipment(id).custom).map((id) => cand(id));

  const today = localDateStr(now);
  const dates = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(today, n)).filter((d) => opt.weekdays.includes(weekdayOf(d)));
  const warnings = [];
  const days = [];
  let prev = null;
  dates.forEach((date, i) => {
    const before = addDays(date, -1);
    // 連日は同じ部位を避ける(本人指定)。前日の予定と、前日に実際に記録した部位の両方を見る
    const blocked = new Set(state.records.filter((r) => r.date === before).flatMap((r) => recordTags(state, r)));
    if (prev && prev.date === before) prev.focus.forEach((t) => blocked.add(t));
    blocked.delete('有酸素');
    // 連日(前か次の日も予定)なら、上半身と下半身・体幹を交互にする
    const follows = prev !== null && prev.date === before;
    const leads = dates.includes(addDays(date, 1));
    const group = follows ? otherGroup(prev.group) : leads ? startGroup(blocked, theme) : null;
    if (group) SPLIT[otherGroup(group)].forEach((t) => blocked.add(t));
    const picked = pickDay({ ...pools, fallback: group ? rest : [] }, i, opt.count, blocked);
    if (picked.length < opt.count) warnings.push(`${date}: 連日の部位を分けたため${picked.length}種類です`);
    const core = blocked.has('体幹') ? [] : coreItems(state, i, opt.core, opt.sets);
    if (opt.core && !core.length && group !== 'upper') warnings.push(`${date}: 前日に体幹をしたため、自重の体幹は入れていません`);
    // おまかせ: 筋トレが入らない日(連日で全部位を避けた日)は準備運動ではなく体力づくりにする
    const auto = picked.length || core.length ? theme.run || 'warmup' : 'stamina';
    const mode = opt.run === 'auto' ? auto : opt.run;
    const run = RUN_MODES[mode] || null;
    const runItem = run ? [{ equipmentId: 'treadmill', durationMin: run.min, reason: run.reason }] : [];
    const day = {
      date,
      focus: [...new Set([...picked.flatMap((c) => c.tags), ...(core.length ? ['体幹'] : []), ...(run ? ['有酸素'] : [])])],
      items: picked.map((c) => {
        const t = targetFor(state, c, theme);
        const item = { equipmentId: c.equipmentId };
        if (c.exerciseName) item.exerciseName = c.exerciseName;
        return { ...item, sets: opt.sets, reps: t.reps, weightKg: t.weightKg, reason: t.reason };
      }),
    };
    day.items = [...(run && run.first ? runItem : []), ...day.items, ...core, ...(run && !run.first ? runItem : [])];
    days.push(day);
    prev = { date, focus: day.focus, group };
  });
  const iso = now.toISOString();
  const plan = {
    schemaVersion: 1, weekStart: today, createdAt: iso, source: PLAN_SOURCE, disclaimer: DISCLAIMER,
    days, importedAt: iso,
  };
  return { ok: true, plan, warnings };
}
