import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { renderSite } from '../scripts/lib/render.mjs';

test('social preview source is a 1200x630 PNG and both metadata URLs use its content hash', () => {
  const img = readFileSync(new URL('../docs/social-card.png', import.meta.url));
  assert.equal(img.subarray(1, 4).toString(), 'PNG');
  assert.equal(img.readUInt32BE(16), 1200);
  assert.equal(img.readUInt32BE(20), 630);
  const version = createHash('sha256').update(img).digest('hex').slice(0, 12);
  const config = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)));
  const html = renderSite({ meta: { counts: {}, fx: config.fx, generated_at: '2026-12-30' }, rows: [], models: {}, config });
  const url = 'https://wunankun.github.io/token-radar/social-card.png?v=' + version;
  assert.ok(html.includes('<meta property="og:image" content="' + url + '">'));
  assert.ok(html.includes('<meta name="twitter:image" content="' + url + '">'));
});

test('free offer is a clearly sourced separate card, including expired state on rebuilding', () => {
  const config = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)));
  const free_offers = JSON.parse(readFileSync(new URL('../data/free-offers.json', import.meta.url)));
  const meta = {counts:{},fx:config.fx,generated_at:'2027-01-02T00:00:00Z',free_offers};
  const html = renderSite({meta,rows:[],models:{},config});
  assert.match(html,/id="free-offers"/);
  assert.match(html,/qiniu\/conatus-free/);
  assert.match(html,/非每 Key/);
  assert.match(html,/缓存命中输入均计量/);
  assert.match(html,/不自动扣费或切换收费模型/);
  assert.match(html,/2027-01-31 23:59/);
  assert.ok(html.includes(free_offers[0].source));
  const after = renderSite({meta:{...meta,generated_at:'2027-02-01T00:00:00Z'},rows:[],models:{},config});
  assert.match(after,/按已公布期限已结束/);
});
