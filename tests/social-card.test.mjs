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
