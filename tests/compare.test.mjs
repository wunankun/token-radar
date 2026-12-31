import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const compare = read('../scripts/lib/compare.js');
const quotes = JSON.parse(read('../data/providers/icodeeasy-ai.json')).models;
const models = JSON.parse(read('../data/models.json'));
const official = JSON.parse(read('../data/official.json')).providers.find(p => p.id === 'google').models;

function compareMarkup(id, entries) {
  const nodes = new Map();
  const elem = () => ({
    value: '', dataset: {}, children: [], hidden: false, max: 100000,
    validity: { valid: true }, get valueAsNumber() { return Number(this.value); },
    addEventListener() {}, setAttribute() {}, querySelectorAll() { return []; },
    replaceChildren(...children) { this.children = children; }
  });
  const get = id => { if (!nodes.has(id)) nodes.set(id, elem()); return nodes.get(id); };
  get('qc-input').value = 70;
  get('qc-output').value = 30;
  runInNewContext(compare, {
    window: {
      __DATA__: { rows: entries.map(entry => ({ ...entry, model: { id, ...models[id] } })) },
      location: { search: new URLSearchParams({ model: id }).toString() }
    },
    document: { getElementById: get, createElement: elem }, URLSearchParams,
    Option: class { constructor(label, value) { this.label = label; this.value = value; } }
  });
  return get('qc-results').innerHTML;
}

test('confirmed I Code Easy caps display and exclude all four quotes from ordinary price ranking', () => {
  for (const id of ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6.1-terra']) {
    const offer = { station: { id: 'icodeeasy-ai', name: 'I Code Easy' }, effective: quotes[id], note: quotes[id].note };
    const normal = { station: { id: 'normal', name: '普通供应商' }, effective: { input: 12, output: 16 }, note: '缓存保存 ≤60 分钟' };
    const html = compareMarkup(id, [offer, normal]);
    const [ranked, conditional] = html.split('有条件的报价 · 不参与上方排序');
    assert.match(ranked, /按公开报价排序/);
    assert.match(ranked, /普通供应商/);
    assert.doesNotMatch(ranked, /I Code Easy/);
    assert.match(conditional, /I Code Easy/);
    assert.match(conditional, /适用单轮输入 ≤500K/);
    assert.doesNotMatch(conditional, /普通供应商/);
  }
});

test('four current Gemini IDs resolve to distinct official Standard records, Argon keeps its historical reference', () => {
  const standard = {
    'gemini-4-carbon': [4,20,.2],
    'gemini-4-neon': [3,15,.15],
    'gemini-4-hydrogen': [1.5,7.5,.075],
    'gemini-helium': [1.5,7.5,.075]
  };
  for (const [id, expected] of Object.entries(standard)) {
    assert.equal(models[id].official.model, id);
    const p = official[id];
    assert.deepEqual([p.input,p.output,p.cache_read], expected);
    assert.equal(p.source, 'official');
    assert.ok(p.pricing_url.endsWith('#' + id));
    const html = compareMarkup(id, [{ station: { id: 'google', name: 'Gemini 官方', kind: 'official' }, effective: p, pricing_url: p.pricing_url, note: p.note }]);
    assert.match(html, /官方直购价/);
    assert.ok(html.includes(p.pricing_url));
  }
  assert.equal(official['gemini-4-argon'].source, 'openrouter');
  assert.match(official['gemini-4-argon'].note, /历史/);
});

test('GLM, Qwen and Kimi Flash use official USD standard prices', async () => {
  const { buildOfficialIndex, normalizeEntry } = await import('../scripts/lib/normalize.mjs');
  const { index } = buildOfficialIndex(JSON.parse(read('../data/official.json')));
  const entries = {
    'glm-5-4': [[1.4, 4.4, .26], 'official', 'https://docs.z.ai/guides/overview/pricing'],
    'qwen4-35b-a3b': [[.06, .36, .003], 'official', 'https://www.alibabacloud.com/help/en/model-studio/model-pricing'],
    'kimi-k3-2-flash': [[.30, 1.20, .006], 'official', 'https://platform.kimi.ai/docs/guide/kimi-k3-2-flash-quickstart']
  };
  for (const [id, [rates, source, url]] of Object.entries(entries)) {
    const info = index.get(id);
    assert.deepEqual([info.usd.input, info.usd.output, info.usd.cache_read], rates);
    const { row, error } = normalizeEntry({
      station: { id: info.provider, name: info.provider_name, kind: 'official' },
      modelId: id, model: models[id], official: info, fx: 6.6711,
      blend: { input: .7, output: .3 }, priceSource: source
    });
    assert.equal(error, undefined);
    assert.equal(row.price_source, source);
    assert.equal(row.pricing_url, url);
    const html = compareMarkup(id, [row]);
    assert.match(html, source === 'reference' ? /OpenRouter 参考价/ : /官方直购价/);
    assert.ok(html.includes(url));
    if (id === 'kimi-k3-2-flash') assert.match(html, /最低充值 ¥10/);
    if (id === 'qwen4-35b-a3b') assert.match(html, /新加坡 International/);
  }
});

test('absolute USD rates convert exactly once, selected route conditions stay outside ordinary ranking', async () => {
  const { normalizeEntry, buildOfficialIndex } = await import('../scripts/lib/normalize.mjs');
  const { index } = buildOfficialIndex(JSON.parse(read('../data/official.json')));
  const provider = JSON.parse(read('../data/providers/openrouter-ai.json'));
  const id = 'gpt-6.3-astra';
  const convert = (fx, stationModel = provider.models[id]) => normalizeEntry({
    station: {...provider, usd_rate: 7.3}, modelId: id, model: models[id], stationModel,
    official: index.get(id), fx, blend: {input: .7, output: .3}, priceSource: 'manual'
  }).row;
  const r = convert(6.5);
  assert.deepEqual(r.effective, {input:52, output:260, cache_read:2.6});
  assert.equal(convert(7).effective.input,56);
  assert.equal(r.source_currency,'USD');
  assert.equal(r.pricing_url,'https://openrouter.ai/openai/gpt-6.3-astra');
  assert.match(r.calc, /\$8\/M × 汇率 6.5/);
  assert.equal(r.conditional_quote, true);
  const html = compareMarkup(id, [r, {station:{id:'normal',name:'普通站'},effective:{input:12,output:16}}]);
  const [ranked, conditional] = html.split('有条件的报价 · 不参与上方排序');
  assert.doesNotMatch(ranked,/OpenRouter/);
  assert.match(conditional,/OpenRouter/);
  assert.match(conditional,/充值费另计/);
  assert.match(conditional,/公开报价，未实测/);
  assert.equal(convert(6.5,{mode:'absolute',input:2,output:3,cache_read:.1}).effective.input,2);
});

test('each new provider uses explicit currency, source and unverified status', () => {
  for (const id of ['302-ai','aihubmix-com','apimart-ai','deepinfra-com','openrouter-ai','ppio-com','bumo-cc','apiyi-com']) {
    const p = JSON.parse(read('../data/providers/'+id+'.json'));
    assert.ok(p.risk_flags.includes('unverified'));
    for (const [model, price] of Object.entries(p.models)) {
      assert.ok(models[model]);
      assert.ok(['USD','CNY'].includes(price.currency));
      assert.match(price.pricing_url,/^https:\/\//);
      assert.ok(price.input > 0 && price.output > 0);
      assert.ok(!price.conditional_quote || price.quote_condition);
    }
  }
});

test('new independent providers preserve standard, limited and fixed FX quote boundaries', async () => {
  const { normalizeEntry, buildOfficialIndex } = await import('../scripts/lib/normalize.mjs');
  const { index } = buildOfficialIndex(JSON.parse(read('../data/official.json')));
  const bumo = JSON.parse(read('../data/providers/bumo-cc.json'));
  const apiyi = JSON.parse(read('../data/providers/apiyi-com.json'));
  const router = JSON.parse(read('../data/providers/openrouter-ai.json'));
  const row = (station,id) => normalizeEntry({ station, modelId:id, model:models[id], stationModel:station.models[id],
    official:index.get(id), fx:6.5, blend:{input:.7,output:.3},priceSource:'manual' }).row;
  assert.deepEqual(row(bumo,'kimi-k3-2-flash').effective,{input:2,output:8,cache_read:.04});
  assert.deepEqual(row(bumo,'glm-5-4').effective,{input:8,output:28,cache_read:2});
  assert.equal(row(bumo,'deepseek-flash').conditional_quote,true);
  assert.deepEqual(row(apiyi,'gpt-6.3-astra').effective,{input:56,output:280,cache_read:2.8});
  assert.equal(row(apiyi,'gpt-6.3-astra').conditional_quote,true);
  assert.deepEqual(row(apiyi,'deepseek-flash').effective,{input:1.68,output:6.72,cache_read:.0336});
  assert.equal(row(router,'kimi-k3-2-flash').conditional_quote,true);
  const html = compareMarkup('kimi-k3-2-flash',[row(bumo,'kimi-k3-2-flash'),row(router,'kimi-k3-2-flash')]);
  const [ordinary, conditional] = html.split('有条件的报价 · 不参与上方排序');
  assert.match(ordinary,/不墨 Router/);
  assert.match(ordinary,/最低充值 ¥10/);
  assert.doesNotMatch(ordinary,/OpenRouter/);
  assert.match(conditional,/OpenRouter/);
  assert.match(conditional,/最低购买/);
});
