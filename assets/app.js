{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd = v => '$' + v.toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2});
const pct = (v, d = 1) => (v > 0 ? '+' : '') + (v * 100).toFixed(d) + '%';
const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
const fmtDate = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d).toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric'}); };

async function get(path, type = 'json') {
  const r = await fetch(path + '?v=' + Date.now());
  if (!r.ok) throw new Error(path);
  return type === 'json' ? r.json() : r.text();
}

function parseCsv(t) {
  const [head, ...rows] = t.trim().split(/\r?\n/);
  const k = head.split(',');
  return rows.map(r => { const v = r.split(','); const o = {}; k.forEach((n, i) => o[n] = v[i]); return o; })
    .map(o => ({date:o.date, fund:+o.fund, spy:o.spy ? +o.spy : null})).filter(o => o.fund > 0);
}

function render(p, site, hist) {
  const pos = p.positions.map(x => ({...x, ret: x.price / x.cost - 1}));

  $('#scale').innerHTML = pos.map((x, i) =>
    `<div class="${i === 0 ? 'top1' : ''}" style="flex:${x.weight}" title="${esc(x.name)}"><b>${esc(x.ticker)}</b><span>${(x.weight*100).toFixed(1)}%</span></div>`).join('')
    + `<div class="cash" style="flex:${p.cash_weight}"><b>Cash</b><span>${(p.cash_weight*100).toFixed(1)}%</span></div>`;

  const first = hist[0], last = hist[hist.length - 1];
  const since = last && first ? last.fund / first.fund - 1 : null;
  const items = [
    since !== null ? [pct(since), 'fund return since ' + fmtDate(first.date)] : null,
    [pct(p.open_return), 'open return on stocks held'],
    [String(pos.length), 'stocks held'],
    [(p.cash_weight * 100).toFixed(0) + '%', 'in cash']
  ].filter(Boolean);
  $('#readout').innerHTML = items.map(([b, s]) => `<div><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('');

  if (since !== null) {
    let t = `Fund ${since < 0 ? 'down' : 'up'} ${Math.abs(since*100).toFixed(1)}% since ${fmtDate(first.date)}`;
    if (first.spy && last.spy) t += `, S&P 500 ${pct(last.spy / first.spy - 1)}`;
    $('#perf-title').textContent = t;
  }
  $('#asof').textContent = `Prices as of ${fmtDate(p.asof)} close (${p.source}). Holdings as of ${fmtDate(p.holdings_updated)}.`
    + (pos.some(x => x.manual) ? ' Solidcore trades on AIX in Astana; its price is entered by hand.' : '');

  $('#hold tbody').innerHTML = pos.map(x => `<tr>
    <td><b>${esc(x.ticker)}</b><small>${esc(x.name)}</small></td>
    <td>${esc(x.sector)}</td>
    <td class="n">${(x.weight*100).toFixed(1)}%</td>
    <td class="n">${usd(x.price)}</td>
    <td class="n">${usd(x.cost)}</td>
    <td class="n ${cls(x.ret)}">${pct(x.ret)}</td></tr>`).join('')
    + `<tr><td><b>Cash</b></td><td></td><td class="n">${(p.cash_weight*100).toFixed(1)}%</td><td></td><td></td><td></td></tr>`;

  $('#notes').innerHTML = pos.filter(x => x.note).map(x =>
    `<div><b>${esc(x.ticker)}</b>${esc(x.note)}${x.research ? ` <a href="${esc(x.research)}">Read the report</a>` : ''}</div>`).join('');

  $('#cards').innerHTML = site.research.map(r =>
    `<a href="${esc(r.file)}"><span class="tag">${esc(r.tag)}</span><h3>${esc(r.title)}</h3><span class="res">${esc(r.result)}</span></a>`).join('');
  $('#board').innerHTML = site.board.map(b => `<div><b>${esc(b.name)}</b><span>${esc(b.role)}</span></div>`).join('');
  $('#depts').innerHTML = site.departments.map(d =>
    `<div class="row"><span>${esc(d.name)}</span><div class="track">${Array.from({length:d.seats}, (_, i) => `<i class="seat${i >= d.filled ? ' open' : ''}"></i>`).join('')}</div><span>${d.seats - d.filled ? (d.seats - d.filled) + ' open' : 'full'}</span></div>`).join('');

  drawChart(hist);
}

function drawChart(hist) {
  const svg = $('#nav');
  const draw = () => {
    const W = svg.clientWidth, H = svg.clientHeight, L = 52, R = 70, T = 14, B = 26;
    if (!W || hist.length < 2) return;
    const t0 = new Date(hist[0].date).getTime(), t1 = new Date(hist[hist.length-1].date).getTime();
    const f = r => r.fund, g = r => r.spy, sb = hist.some(r => r.spy);
    const vals = hist.map(f).concat(sb ? hist.filter(r => r.spy).map(g) : []);
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * .15 || 1; lo -= pad; hi += pad;
    const x = d => L + (new Date(d).getTime() - t0) / (t1 - t0 || 1) * (W - L - R);
    const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const line = (rows, fn) => rows.map((r, i) => (i ? 'L' : 'M') + x(r.date).toFixed(1) + ',' + y(fn(r)).toFixed(1)).join('');
    const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
    const lab = v => v.toFixed(0);
    const ink = getComputedStyle(document.body).color;
    let s = ticks.map(v => `<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".12"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end">${lab(v)}</text>`).join('');
    s += `<text x="${L}" y="${H-6}">${fmtDate(hist[0].date)}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${fmtDate(hist[hist.length-1].date)}</text>`;
    const sp = hist.filter(r => r.spy);
    if (sb && sp.length > 1) {
      const l = sp[sp.length-1];
      s += `<path d="${line(sp, g)}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-dasharray="4 4" opacity=".6"/><text x="${x(l.date)+6}" y="${y(g(l))+4}">S&amp;P 500</text>`;
    }
    const l = hist[hist.length-1];
    s += `<path d="${line(hist, f)}" fill="none" stroke="#ff4f00" stroke-width="2.5"/>`
      + hist.map(r => `<circle cx="${x(r.date)}" cy="${y(f(r))}" r="${hist.length < 30 ? 3 : 0}" fill="#ff4f00"/>`).join('')
      + `<text x="${x(l.date)+6}" y="${y(f(l))+4}" style="fill:#ff4f00;font-weight:600">NUSIF</text>`;
    svg.innerHTML = s;
  };
  const ro = new ResizeObserver(draw); ro.observe(svg);
}

Promise.all([get('data/portfolio.json'), get('data/site.json'), get('data/nav_index.csv', 'text')])
  .then(([p, s, c]) => render(p, s, parseCsv(c)))
  .catch(e => { $('#readout').textContent = 'Could not load portfolio data.'; console.error(e); });
}
