// Nodeで同じテストを走らせる簡易ランナー: node tests/run-node.mjs [--fail]
import { createRunner } from './harness.js';
import { register } from './cases.js';

const { t, run } = createRunner();
register(t);
if (process.argv.includes('--fail')) t.test('(意図的に失敗するテスト)', () => { throw new Error('確認用の失敗'); });
const results = await run();
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.pass ? '' : '  -> ' + r.error}`);
const fails = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - fails}/${results.length} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
