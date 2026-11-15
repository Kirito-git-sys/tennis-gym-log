// 日付(端末ローカル)、ID、数値整形、ハッシュ解析。DOM非依存。
const pad = (n) => String(n).padStart(2, '0');

export function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isRealDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function parseLocal(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateStr, n) {
  const d = parseLocal(dateStr);
  d.setDate(d.getDate() + n);
  return localDateStr(d);
}

// b - a の日数(ローカル日付)。夏時間等の1時間ずれは Math.round で吸収
export function daysBetween(a, b) {
  return Math.round((parseLocal(b) - parseLocal(a)) / 86400000);
}

export function newId(prefix) {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return `${prefix}_${c.randomUUID()}`;
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

// 浮動小数の表示用整形。末尾の不要な0を除く(60.0→"60"、0.1+0.2→"0.3")
export function fmtNum(n, decimals = 1) {
  if (n === null || n === undefined || Number.isNaN(n)) return '';
  const f = Math.pow(10, decimals);
  return String(Math.round(n * f) / f);
}

// "#/entry/leg_press?ex=ex_1" → { name:'entry', param:'leg_press', query:{ex:'ex_1'} }
export function parseHash(hash) {
  const h = (hash || '').replace(/^#\/?/, '');
  const [path, qs = ''] = h.split('?');
  const [name = '', ...rest] = path.split('/');
  const query = {};
  for (const kv of qs.split('&')) {
    if (!kv) continue;
    const i = kv.indexOf('=');
    const k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
    query[k] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
  }
  return { name, param: rest.length ? decodeURIComponent(rest.join('/')) : null, query };
}
