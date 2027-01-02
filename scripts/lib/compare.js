/* Token Radar: model-first cost comparison; no third-party runtime. */
(function () {
  'use strict';
  const data = window.__DATA__;
  const byId = id => document.getElementById(id);
  if (!data || !byId('quick-compare')) return;
  const rows = data.rows.filter(r => !r.station.demo);
  const models = [...new Map(rows.map(r => [r.model.id, r.model])).values()]
    .sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));
  const quick = ['claude-sonnet-5-6', 'gpt-6.3-astra', 'deepseek-flash', 'kimi-k3-2-flash']
    .map(id => models.find(m => m.id === id)).filter(Boolean);
  const model = byId('qc-model'), query = byId('qc-search');
  const input = byId('qc-input'), output = byId('qc-output');
  const status = byId('qc-status'), results = byId('qc-results');
  let selected = quick[0]?.id || models[0]?.id || '';
  let mode = 'payg';
  let inputError = false;
  const share = byId('qc-share'), fallback = byId('qc-share-fallback'), shareStatus = byId('qc-share-status');
  const params = new URLSearchParams(window.location.search);
  const fromLink = params.get('model');
  if (models.some(m => m.id === fromLink)) {
    selected = fromLink;
    if (params.get('mode') === 'subscription') mode = 'subscription';
    for (const [key, el] of [['in', input], ['out', output]]) {
      const value = params.get(key);
      if (value && /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value)) {
        const n = Number(value);
        if (Number.isFinite(n) && n >= 0 && n <= Number(el.max)) el.value = n;
      }
    }
  }
  const numeric = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const format = (n, digits = 4) => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: digits }).format(n);
  const total = n => numeric(n) && n >= 0.01 ? '¥' + new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) : price(n);
  const price = n => numeric(n) ? '¥' + (n > 0 && n < 0.0001 ? n.toPrecision(3) : format(n)) : '未公布';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const link = (url, label, sponsored = false) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return '';
    return '<a href="' + esc(url) + '" target="_blank" rel="' + (sponsored ? 'sponsored nofollow noopener' : 'noopener') + '">' + esc(label) + '</a>';
  };
  const official = r => r.station.kind === 'official';
  const subscription = r => Boolean(r.station.subscription || /订阅/.test(r.station.billing_label || ''));
  const market = r => Boolean(r.station.pricing_mode === 'marketplace');
  // A manually copied public price or an API probe is not a measured debit.
  const measured = r => Boolean(r.station.billing_measured_at && r.billing_source === 'manual'
    && !r.station.risk_flags?.includes('unverified'));
  // Keep the visible input restriction and the ranking classifier in sync.
  const singleInputLimit = r => (r.note || '').match(
    /(?:适用(?:单轮|单次|单请求)?输入\s*(?:[:：]\s*)?(?:≤|<=|不超过)\s*)(\d[\d,]*(?:\.\d+)?\s*(?:[KM万]|tokens?)?)/i
  )?.[1]?.trim();
  const conditional = r => Boolean(r.conditional_quote || r.peak || r.group?.name || r.station.id === 'cczz2-xyz'
    || singleInputLimit(r) || /适用单轮输入|限时|专用|特惠|限分组/.test(r.note || ''));
  const estimate = (rate, qty) => rate && numeric(rate.input) && numeric(rate.output)
    ? (rate.input * qty.input + rate.output * qty.output) / 100 : null;
  const amount = (el, fallback) => {
    const n = el.valueAsNumber;
    if (!el.validity.valid || !numeric(n)) {
      inputError = true;
      return fallback;
    }
    return n;
  };
  function rates(r) {
    const p = r.effective || {};
    const peak = r.peak_cny || {};
    return '<dl class="qc-rates">' + [['输入', 'input'], ['输出', 'output'], ['缓存命中', 'cache_read']]
      .map(([name, key]) => '<div><dt>' + name + '</dt><dd>' + price(p[key])
        + (numeric(peak[key]) ? '<small>峰时 ' + price(peak[key]) + '</small>' : '') + '</dd></div>').join('') + '</dl>';
  }
  function conditions(r) {
    const items = [];
    if (r.quote_condition) items.push(r.quote_condition);
    if (r.station.id === 'cczz2-xyz') items.push('仅国模组');
    if (r.peak) items.push('有峰谷价，低价是谷时价');
    if (r.group?.name && r.station.id !== 'cczz2-xyz') items.push('分组：' + r.group.name);
    const inputLimit = singleInputLimit(r);
    if (inputLimit) items.push('适用单轮输入 ≤' + inputLimit);
    if (r.peak && !r.peak_cny) items.push('峰时数值请以价目页为准');
    if (market(r)) items.push('报价随卖家变化');
    return items.length ? '<p class="qc-condition">' + esc(items.join('；')) + '</p>' : '';
  }
  function card(r, qty) {
    const plan = r.station.subscription;
    const effective = estimate(r.effective, qty);
    const peak = estimate(r.peak_cny, qty);
    const evidence = official(r) ? (r.price_source === 'reference' ? 'OpenRouter 参考价' : '官方直购价')
      : measured(r) ? '有扣费记录' : subscription(r) ? '套餐折算，未实测'
        : r.price_source === 'auto' ? '自动抓取，未实测' : '公开报价，未实测';
    const source = link(r.pricing_url, '查看价格来源');
    const toSite = link(r.station.affiliate_url || r.station.homepage, r.station.affiliate_url ? '访问站点（推广链接）' : '访问站点', Boolean(r.station.affiliate_url));
    const note = [r.note, r.station.note].filter(Boolean).map(s => '<p>' + esc(s) + '</p>').join('');
    const calc = r.station.price_updated_at ? '报价记录于 ' + esc(r.station.price_updated_at) : '';
    const fee = plan && numeric(plan.cny_per_month) ? '¥' + format(plan.cny_per_month, 2)
      : plan && numeric(plan.usd_per_month) ? 'US$' + format(plan.usd_per_month, 2) : '见套餐价目';
    const result = market(r) ? '<strong>以实时成交价为准</strong>'
      : plan ? '<strong>' + fee + '</strong><span> / 月 · ' + esc(plan.plan || '订阅') + '</span>'
      : '<strong>' + total(effective) + '</strong><span> / 示例用量' + (r.peak ? '（谷时）' : '') + '</span>';
    return '<article class="qc-card' + (official(r) ? ' qc-official' : '') + '"><div class="qc-cardhead"><h3>'
      + esc(r.station.name) + '</h3><span class="qc-badge' + (measured(r) ? ' qc-measured' : '') + '">' + evidence
      + '</span></div><p class="qc-total">' + result + '</p>'
      + (numeric(peak) && !plan ? '<p class="qc-hint">同样用量，峰时约 ' + total(peak) + '</p>' : '')
      + (plan ? '<p class="qc-hint">以下单价按用满额度折算，不是按量成交价。</p>' : '')
      + (plan?.allowance_note ? '<p class="qc-allowance">' + esc(plan.allowance_note) + '</p>' : '')
      + conditions(r) + (market(r) ? '' : '<p class="qc-rateunit">人民币 / 百万 token</p>' + rates(r))
      + '<div class="qc-links">' + [source, toSite].filter(Boolean).join(' · ') + '</div>'
      + '<details><summary>计费细节</summary>' + note + (calc ? '<p>' + calc + '</p>' : '')
      + (r.recharge ? '<p>充值活动未计入示例估价。</p>' : '')
      + (!official(r) && !plan ? '<p>最低充值和支付条件，以站点结账页为准。</p>' : '')
      + '</details></article>';
  }
  function reference(r, qty) {
    const kind = r.reference_label || (r.price_source === 'reference' ? 'OpenRouter 参考价' : '官方直购价');
    const peak = estimate(r.peak_cny, qty);
    return '<div class="qc-ref"><span>' + esc(kind) + (r.peak ? '（谷时）' : '')
      + ' <strong>' + total(estimate(r.effective, qty)) + '</strong> / 示例用量'
      + (numeric(peak) ? '；峰时 ' + total(peak) : '') + '</span>'
      + link(r.pricing_url, '查看参考价来源') + (r.note ? '<p class="qc-hint">' + esc(r.note) + '</p>' : '') + '</div>'
      + (r.extra_references || []).filter(ref => ref.currency === 'CNY').map(ref =>
        '<div class="qc-ref"><span>' + esc(ref.label) + ' <strong>' + total(estimate(ref, qty)) + '</strong> / 示例用量</span>'
        + link(ref.pricing_url, '查看原币价目') + '<p class="qc-hint">人民币 / 百万 token：输入 ' + price(ref.input)
        + '，输出 ' + price(ref.output) + '，缓存命中 ' + price(ref.cache_read) + '。' + esc(ref.note || '') + '</p></div>').join('');
  }
  const group = (title, entries, qty, empty) => !entries.length && !empty ? '' :
    '<section class="qc-section"><h3>' + title + '</h3>' + (entries.length
      ? '<div class="qc-grid">' + entries.map(r => card(r, qty)).join('') + '</div>'
      : '<p class="qc-empty">' + empty + '</p>') + '</section>';
  function options() {
    const q = query.value.trim().toLowerCase();
    const compact = value => value.replace(/[^a-z0-9]/g, '');
    const matches = models.filter(m => {
      const text = (m.id + ' ' + m.label + ' ' + m.vendor).toLowerCase();
      return q.split(/\s+/).every(term => text.includes(term))
        || (compact(q).length > 0 && compact(text).includes(compact(q)))
        || (m.id === 'gpt-6.3-astra' && compact(q) === 'astra63');
    });
    const keep = matches.some(m => m.id === selected);
    if (!keep) selected = matches[0]?.id || '';
    model.replaceChildren(...matches.map(m => new Option(m.label, m.id)));
    model.disabled = !matches.length;
    model.value = selected;
    render();
  }
  function render() {
    inputError = false;
    const qty = { input: amount(input, 70), output: amount(output, 30) };
    byId('qc-usage-summary').textContent = '示例用量：' + format(qty.input) + ' 万输入 + ' + format(qty.output) + ' 万输出';
    byId('qc-usage').hidden = mode !== 'payg';
    for (const b of byId('qc-tabs').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    }
    byId('qc-shortcuts').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.model === selected)));
    const matching = rows.filter(r => r.model.id === selected);
    const chosen = models.find(m => m.id === selected);
    share.disabled = !chosen;
    shareStatus.hidden = fallback.hidden = true;
    if (!chosen) {
      status.textContent = '没找到这个型号。可缩短关键词，或在高级数据里查完整目录。';
      results.replaceChildren();
      return;
    }
    const fixed = matching.filter(r => !official(r) && !subscription(r) && !market(r));
    const sorted = rr => [...rr].sort((a, b) => (estimate(a.effective, qty) ?? Infinity) - (estimate(b.effective, qty) ?? Infinity)
      || a.station.name.localeCompare(b.station.name, 'zh-CN'));
    if (mode === 'subscription') {
      status.textContent = chosen.label + ' · 只看订阅套餐，不参与按量排序。';
      results.innerHTML = group('订阅套餐', matching.filter(subscription), qty, '暂未收录这个型号的订阅套餐。');
      return;
    }
    const nOrdinary = new Set(fixed.filter(r => !conditional(r)).map(r => r.station.id)).size;
    const nConditional = new Set(fixed.filter(conditional).map(r => r.station.id)).size;
    status.textContent = chosen.label + ' · ' + nOrdinary + ' 家普通按量报价，' + nConditional + ' 家有条件报价。人民币估算，不是账单。'
      + (!fixed.some(measured) ? ' 本型号暂无中转站扣费实测。' : '')
      + (inputError ? ' 有一栏用量无效，暂按默认值估算。' : '');
    results.innerHTML = matching.filter(official).map(r => reference(r, qty)).join('')
      + group('扣费记录已核对', sorted(fixed.filter(r => measured(r) && !conditional(r))), qty)
      + group('按公开报价排序', sorted(fixed.filter(r => !measured(r) && !conditional(r))), qty,
        fixed.some(conditional) ? '这个型号暂无可直接对比的普通报价；请看下方有条件报价。' : '暂未收录这个型号的普通按量报价。')
      + group('有条件的报价 · 不参与上方排序', sorted(fixed.filter(conditional)), qty)
      + group('浮动报价 · 不参与排序', matching.filter(market), qty);
  }
  byId('qc-shortcuts').replaceChildren(...quick.map(m => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.model = m.id;
    b.textContent = m.label;
    b.addEventListener('click', () => { query.value = ''; selected = m.id; options(); });
    return b;
  }));
  query.addEventListener('input', options);
  model.addEventListener('change', () => { selected = model.value; render(); });
  input.addEventListener('input', render);
  output.addEventListener('input', render);
  byId('qc-reset').addEventListener('click', () => { input.value = 70; output.value = 30; render(); });
  byId('qc-tabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]');
    if (b) { mode = b.dataset.mode; render(); }
  });
  share.addEventListener('click', async () => {
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set('model', selected);
    if (mode === 'subscription') url.searchParams.set('mode', mode);
    if (mode === 'payg') {
      const values = [['in', input, 70], ['out', output, 30]];
      for (const [key, el, initial] of values) {
        const n = el.valueAsNumber;
        if (el.validity.valid && numeric(n) && n !== initial) url.searchParams.set(key, n);
      }
    }
    const value = url.toString();
    try {
      await navigator.clipboard.writeText(value);
      fallback.hidden = true;
      shareStatus.textContent = '比价链接已复制。';
    } catch {
      fallback.value = value;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      shareStatus.textContent = '浏览器未能自动复制，请复制选中的链接。';
    }
    shareStatus.hidden = false;
  });
  const freeOffers = document.querySelectorAll?.('[data-free-expires]') || [];
  for (const el of freeOffers) {
    const expired = Date.now() >= Date.parse(el.dataset.freeExpires);
    if (expired) el.querySelector('[data-free-status]').textContent = '按已公布期限已结束，请核对是否有新活动';
  }
  options();
})();
