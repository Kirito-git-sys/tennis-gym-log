// 起動、ハッシュルーター(S1/S2/S3)。外部URLへのアクセスなし。
import { createStore, requestPersist, STATE_KEY } from './store.js';
import { parseHash } from './util.js';
import { showBanner } from './ui.js';
import * as today from './views/today.js';
import * as entry from './views/entry.js';
import * as history from './views/history.js';
import * as settings from './views/settings.js';
import * as planner from './views/planner.js';

export const store = createStore(window.localStorage);
const ctx = { store };

const ROUTES = {
  today: { view: today, tab: 'today', title: '今日' },
  entry: { view: entry, tab: 'today', title: '器具別入力' },
  planner: { view: planner, tab: 'today', title: 'プラン作成' },
  history: { view: history, tab: 'history', title: '履歴・設定' },
  settings: { view: settings, tab: 'history', title: '履歴・設定' },
};

function render() {
  const route = parseHash(location.hash);
  const def = ROUTES[route.name] || ROUTES.today;
  if (!ROUTES[route.name]) { location.replace('#/today'); return; }
  const app = document.getElementById('app');
  app.textContent = '';
  document.getElementById('app-title').textContent = def.title;
  for (const t of document.querySelectorAll('.tab')) {
    if (t.dataset.tab === def.tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  }
  def.view.render(app, { ...ctx, route });
  window.scrollTo(0, 0);
}

// 別のタブ/ホーム画面アプリが保存した内容を取り込む(保存時のマージは store.commit が行う)。入力中の画面は描き直さない
function syncFromOtherTab() {
  if (!store.sync()) return;
  const name = parseHash(location.hash).name;
  if (name === 'today' || name === 'history') render();
}

function boot() {
  window.addEventListener('storage', (e) => { if (e.key === null || e.key === STATE_KEY) syncFromOtherTab(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncFromOtherTab(); });
  if (store.status === 'broken' || store.status === 'too_new') {
    showBanner('保存データを読み込めません。書き出しファイルから復元できます', { href: '#/settings', label: '設定を開く' });
  }
  window.addEventListener('hashchange', render);
  if (!location.hash) location.replace('#/today'); else render();
  requestPersist(navigator, store);
}
// オフライン対応(NFR-01)。登録できなくても本体は動く(失敗は無視。file:// や非対応ブラウザなど)
function registerServiceWorker() {
  try {
    if (!('serviceWorker' in navigator)) return;
    const reg = () => { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* 無視 */ } };
    if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
  } catch (e) { /* 無視 */ }
}

boot();
registerServiceWorker();
