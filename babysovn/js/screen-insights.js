// Fanen Indsigt: periode, overblik, anbefaling efter alder, detaljeark og rapportarket.
import { group, isOpen } from './lists.js';
import { MEASURES, aggregate, dayParts, napPlan, periodUnits, series, sleepAdvice, spread, trend } from './metrics.js';
import { nightTo } from './model.js';
import { reportOpts } from './report-opts.js';
import { S, ctx, hasData, rt, ui } from './state.js';
import { computeStats, daySummary, napKind, periodKeys, qualify, rangeKeys } from './stats.js';
import { HOUR, MIN, addDays, dayLabel, dm, esc, fmtDur, fmtMin, fmtNum, fmtShort, fmtTime, todayKey } from './util.js';
import { sheet, sleepRuleText } from './views.js';

// Kort linje med antal døgn og en foldbar forklaring af, hvordan tallene regnes og hvilke dage der er udeladt.
function qualityNote(st) {
  const ex = st.excluded || [],
    open = isOpen('g:how', false);
  const head = st.days ? `${st.days} hele døgn` : 'Endnu ingen hele døgn med nat før og efter';
  const exN = st.exNights || [];
  const exTxt =
    (ex.length ? ` · ${ex.length} ${ex.length === 1 ? 'dag' : 'dage'} udeladt` : '') +
    (exN.length ? ` · ${exN.length} ${exN.length === 1 ? 'nat' : 'nætter'} udeladt af jer` : '');
  const body = open
    ? `<div class="card how">
      <p>Gennemsnit pr. døgn bygger på hele døgn med nat før og efter. I dag tæller ikke med.</p>
      <p>${sleepRuleText()} "Typisk" er medianen, så enkelte glemte registreringer ikke trækker tallet skævt.</p>
      <p>Dage og nætter kan udelades under Dage, fx hvis registreringerne er ufuldstændige. En udeladt nat tæller heller ikke med i søvn pr. døgn for de to dage, den strækker sig over.</p>
      ${exN.length ? `<div class="list mt-8">${exN.map(n => `<button class="item" data-act="openDay" data-k="${nightTo(n)}"><span class="main"><span class="t">Natten til ${dayLabel(nightTo(n)).toLowerCase()} ${dm(nightTo(n))}</span><span class="d d-block">Udeladt af jer</span></span><span class="chev">›</span></button>`).join('')}</div>` : ''}
      ${ex.length ? `<div class="list mt-8">${ex.map(e => `<button class="item" data-act="openDay" data-k="${e.k}"><span class="main"><span class="t">${dayLabel(e.k)} ${dm(e.k)}</span><span class="d d-block">${esc(e.why)}${e.full ? '. Tæller slet ikke med.' : '. Lure og nætter tæller stadig med.'}</span></span><span class="chev" aria-hidden="true">›</span></button>`).join('')}</div><p class="sub small mt-6 mr-0 mb-0 ml-0">Når en dag er rettet, tæller den automatisk med igen.</p>` : ''}
    </div>`
    : '';
  return `<p class="sub howline">${head}${exTxt} · <button class="link small p-0" data-act="fold" data-v="g:how" data-def="false" aria-expanded="${open}">Sådan regnes tallene ${open ? '▴' : '▾'}</button></p>${body}`;
}
// Antal for en enkelt dag eller nat vises som helt tal ("2"), gennemsnit med én decimal ("2,2").
const fmtVal = (kind, v) =>
  v == null
    ? '–'
    : kind === 'dur'
      ? fmtDur(v)
      : kind === 'time'
        ? fmtMin(Math.round(v))
        : kind === 'pct'
          ? `${Math.round(v)} %`
        : Number.isInteger(v)
          ? String(v)
          : fmtNum(v);
// Udvikling ift. perioden før: neutral pil (retningen vurderes ikke som god eller dårlig).
function fmtTrend(d) {
  if (d == null) return '';
  if (Math.abs(d) < 5 * MIN) return '= som før';
  return `${d > 0 ? '▲' : '▼'} ${fmtDur(Math.abs(d))}`;
}
// Indsigts grupper: Overblik, Nat, Dag og Rytme. Hvert kort er et mål fra metrics.js.
// tag kobler kortet til rapportens indholdsvalg (wake, wakings, feeds).
function insightGroups(keys, c, st) {
  const units = periodUnits(keys, c);
  const rows = id => series(id, keys, c, units);
  const val = id => (id === 'feedGap' ? st.feedGap : aggregate(id, rows(id)));
  const TAG = {
    dayAwake: 'wake',
    firstWin: 'wake',
    lastWin: 'wake',
    wakings: 'wakings',
    nightAwake: 'wakings',
    feeds: 'feeds',
    feedGap: 'feeds',
    firstFeed: 'feeds',
  };
  const card = (id, extra = {}) => ({
    id,
    value: fmtVal(MEASURES[id].kind, val(id)),
    label: MEASURES[id].name,
    tag: TAG[id],
    ...extra,
  });
  const sb = spread(rows('bed')),
    sm = spread(rows('morning'));
  return [
    {
      title: 'Overblik',
      cards: ['sleep', 'night', 'nap', 'dayAwake'].map(id => card(id, { trend: fmtTrend(trend(id, keys, c)) })),
    },
    {
      title: 'Nat',
      meta: `${fmtShort(st.nightLen)} · ${fmtNum(st.wakings)} opvågninger`,
      cards: ['stretch', 'wakings', 'nightAwake', ...(anySelf(c) ? ['selfPct'] : []), ...(st.anyFeed ? ['feeds', 'feedGap', 'firstFeed'] : [])].map(id =>
        card(id),
      ),
    },
    {
      title: 'Dag',
      meta: `${fmtNum(st.napCount)} lure · ${fmtShort(st.napTotal)}`,
      plan: napPlan(keys, c),
      cards: ['napCount', 'firstWin', 'lastWin'].map(id => card(id)),
    },
    {
      title: 'Rytme',
      meta: `${st.bed != null ? fmtMin(Math.round(st.bed)) : '–'} · ${st.morning != null ? fmtMin(Math.round(st.morning)) : '–'}`,
      cards: [
        card('bed', { sub: sb != null ? `± ${sb} min` : '' }),
        card('morning', { sub: sm != null ? `± ${sm} min` : '' }),
      ],
    },
  ];
}
// Rapportens valg (knapperne i rapportarket).
const REPORT_ITEMS = [
  ['key', 'Nøgletal'],
  ['band', 'Tidslinje'],
  ['naps', 'Dagslure'],
  ['wake', 'Vågentid'],
  ['night', 'Nattesøvn'],
  ['wakings', 'Opvågninger'],
  ['feeds', 'Amning'],
  ['notes', 'Noter'],
];
function reportChips() {
  const o = reportOpts();
  return `<div class="chips">${REPORT_ITEMS.map(([k, l]) => {
    const dis = (k === 'wakings' || k === 'feeds') && !o.night,
      on = o[k] && !dis;
    return `<button class="rchip${on ? ' on' : ''}" data-act="rpOpt" data-v="${k}" aria-pressed="${on}"${dis ? ' disabled' : ''}>${on ? '✓ ' : ''}${l}</button>`;
  }).join('')}</div>`;
}
export function insightKeys(c = ctx()) {
  return ui.period === 'custom' ? rangeKeys(ui.rpFrom, ui.rpTo) : periodKeys(ui.period, c);
}
export function renderInsights() {
  const c = ctx(),
    keys = insightKeys(c),
    st = computeStats(keys, c),
    tk = todayKey();
  if (!ui.rpTo) {
    ui.rpTo = tk;
    ui.rpFrom = addDays(tk, -13);
  }
  const P = [
    [7, '7 d'],
    [14, '14 d'],
    [30, '30 d'],
    ['all', 'Alt'],
    ['custom', 'Vælg'],
  ];
  const notes = keys.filter(k => (S.days[k] || {}).note).reverse();
  const noteList = notes
    .map(k => {
      const s = daySummary(k, c);
      const diff = st.sleep != null && st.fullSet.has(k) ? s.sleep - st.sleep : null;
      return `<button class="item" data-act="openDay" data-k="${k}"><span class="main"><span class="t">${dayLabel(k)} ${dm(k)}</span><span class="d note-preview d-block">${esc(S.days[k].note)}</span></span><span class="r">${diff == null ? '' : (diff >= 0 ? '+' : '−') + fmtDur(Math.abs(diff))}</span></button>`;
    })
    .join('');
  return `<h1>Indsigt</h1>
  <div class="seg full five mt-14" role="group" aria-label="Periode">${P.map(([v, l]) => `<button data-act="period" data-v="${v}" aria-pressed="${String(ui.period) === String(v)}">${l}</button>`).join('')}</div>
  ${ui.period === 'custom' ? `<div class="inline2"><label class="field">Fra<input type="date" id="rpFrom" value="${ui.rpFrom}" max="${tk}"></label><label class="field">Til<input type="date" id="rpTo" value="${ui.rpTo}" max="${tk}"></label></div>` : ''}
  ${qualityNote(st)}
  ${insightHTML(keys, c, st)}
  ${notes.length ? group('g:i-notes', 'Noter i perioden', String(notes.length), noteList + '<p class="sub small mt-0 mr-2 mb-0 ml-2">Tallet til højre viser dagens søvn sammenlignet med gennemsnittet.</p>', true) : ''}
  <button class="btn primary block mt-22" data-act="reportSheet">Lav rapport…</button>`;
}
// Rapport i eget ark: periode fra Indsigt, valg af indhold og de tre måder at få den på.
export function openReportSheet() {
  const keys = insightKeys();
  rt.sheetKind = 'report';
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button><div class="card" role="dialog" aria-label="Rapport"><div class="grab"></div>
    <h2>Rapport</h2><p class="sub small mt-0 mr-2 mb-0 ml-2">${keys.length ? `${dm(keys[0])} – ${dm(keys[keys.length - 1])}, ${keys.filter(hasData).length} dage med registreringer` : 'Ingen dage i perioden'}</p>
    <p class="t mt-14 mr-2 mb-0 ml-2 fw-600">Indhold</p>${reportChips()}
    <div class="list mt-14">
    <div class="row filerow"><button class="btn primary" data-act="dlHtml">Gem rapport</button><button class="btn ghost" data-act="shHtml">Del…</button></div>
    <button class="btn ghost block" data-act="print">Print eller gem som PDF</button>
    <div class="row filerow"><button class="btn ghost" data-act="dlCsv">Gem data til Excel (CSV)</button><button class="btn ghost" data-act="shCsv">Del…</button></div>
    <p class="sub small mt-4 mr-2 mb-0 ml-2">Gem lægger filen i telefonens Overførsler. Del åbner telefonens delingsmenu.</p></div></div>`;
  sheet.hidden = false;
}

// Et kort for ét mål. Tryk åbner detaljearket med én række pr. dag eller nat.
function metricCard(cd, extra = '', cls = '') {
  return `<button class="stat mcard${cls}" data-act="metric" data-v="${cd.id}"><span class="v">${cd.value}</span><span class="l">${cd.label}</span>${cd.sub ? `<span class="msub">${cd.sub}</span>` : ''}${cd.trend ? `<span class="msub">${cd.trend}</span>` : ''}${extra}<span class="mchev" aria-hidden="true">›</span></button>`;
}
// Anbefalet søvn efter alder som et lille bånd med en markering for barnets søvn.
function adviceHTML(sleepMs, c) {
  const a = sleepAdvice(S.settings.birthDate, c.now);
  if (!a) return '<span class="msub">Angiv fødselsdato i Indstillinger for at se anbefalingen</span>';
  if (!a.range)
    return `<span class="msub">Ingen anbefaling for ${a.months < 4 ? 'under 4 mdr.' : 'denne alder'}</span>`;
  const lo = 8,
    hi = 18,
    pos = h => Math.max(0, Math.min(100, ((h - lo) / (hi - lo)) * 100));
  const h = sleepMs != null ? sleepMs / HOUR : null;
  return `<span class="advice" aria-hidden="true"><em style="left:${pos(a.range[0])}%;width:${pos(a.range[1]) - pos(a.range[0])}%"></em>${h != null ? `<u style="left:${pos(h)}%"></u>` : ''}</span><span class="msub">anbefalet ${a.range[0]}–${a.range[1]} t (${a.label})</span>`;
}
// Typisk lurplan: lurene på én tidslinje (06–21) og en linje pr. lur.
function planHTML(plan) {
  if (!plan.slots.length)
    return '<div class="card plancard"><p class="sub small m-0">Ingen faste lure i perioden endnu.</p></div>';
  const x = m => Math.max(0, Math.min(100, ((m - 360) / 900) * 100));
  return `<button class="card plancard" data-act="metric" data-v="plan"><span class="pt">Typisk lurplan</span><span class="mchev" aria-hidden="true">›</span>
    <span class="planbar">${plan.slots.map(p => `<i style="left:${x(p.s)}%;width:${Math.max(1.5, x(p.e) - x(p.s))}%"></i>`).join('')}</span>
    <span class="planax"><span>06</span><span>09</span><span>12</span><span>15</span><span>18</span><span>21</span></span>
    ${plan.slots.map(p => `<span class="planrow"><span>${p.i}. lur${p.n < plan.days ? ` <small>(${p.n} af ${plan.days} dage)</small>` : ''}</span><span>${fmtMin(p.s)}–${fmtMin(p.e)} <small>· ${fmtShort(p.len)}</small></span></span>`).join('')}</button>`;
}
function insightHTML(keys, c, st) {
  return insightGroups(keys, c, st)
    .map(g => {
      const cards = g.cards.map(cd => metricCard(cd)).join('');
      if (g.title === 'Overblik') {
        // Søvn pr. døgn som bredt kort med anbefaling; de tre andre tal i en række under (som felterne på Nu)
        const [hero, ...rest] = g.cards;
        return `<div class="ovhead"><h2 class="m-0">Overblik</h2>${g.cards.some(cd => cd.trend) ? `<span class="sub small">udvikling ift. de ${keys.length} dage før</span>` : ''}</div>
          ${metricCard(hero, adviceHTML(st.sleep, c), ' mhero')}<div class="stats three mt-8">${rest.map(cd => metricCard(cd)).join('')}</div>`;
      }
      const body = (g.plan ? planHTML(g.plan) : '') + `<div class="stats${g.plan ? ' mt-10' : ''}">${cards}</div>`;
      return group('g:i-' + g.title.toLowerCase(), g.title, g.meta, body, false);
    })
    .join('');
}
// Detaljearket: én række pr. dag eller nat i perioden (nyeste øverst) med bjælke og typisk værdi.
export function openMetric(id, keys) {
  const c = ctx();
  rt.metric = { id, keys };
  if (id === 'plan') return openPlanDetail(keys, c);
  const m = MEASURES[id],
    rows = series(id, keys, c).filter(r => r.v != null);
  const typ = id === 'feedGap' ? computeStats(keys, c).feedGap : aggregate(id, rows);
  const vals = rows.map(r => r.v);
  const lo = m.kind === 'time' ? Math.min(...vals) - 30 : 0,
    hi = Math.max(...vals, typ || 0) || 1;
  const w = v => Math.max(2, ((v - lo) / (hi - lo || 1)) * 100);
  const lbl = r =>
    r.n
      ? `Natten til ${dayLabel(r.k).toLowerCase()} ${+r.k.slice(8)}/${+r.k.slice(5, 7)}`
      : `${dayLabel(r.k)} ${+r.k.slice(8)}/${+r.k.slice(5, 7)}`;
  const list = rows
    .slice()
    .reverse()
    .map(
      r =>
        `<button class="mrow" data-act="metricDay" data-k="${r.k}"><span class="ml">${lbl(r)}</span><span class="mb"><i style="width:${w(r.v)}%"></i>${typ != null ? `<b style="left:${w(typ)}%"></b>` : ''}</span><span class="mv">${fmtVal(m.kind, r.v)}</span></button>`,
    )
    .join('');
  const range = vals.length ? `${fmtVal(m.kind, Math.min(...vals))}–${fmtVal(m.kind, Math.max(...vals))}` : '–';
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button><div class="card" role="dialog" aria-label="${m.name}"><div class="grab"></div>
    <h2>${m.name}</h2><p class="sub small mt-0 mr-2 mb-0 ml-2">${keys.length} dage · ${m.agg === 'median' ? 'typisk' : 'gennemsnit'} ${fmtVal(m.kind, typ)} · spænd ${range}</p>
    ${m.help ? `<p class="sub small mt-6 mr-2 mb-0 ml-2">${m.help}</p>` : ''}
    <div class="mlist">${list || '<p class="empty-line">Ingen hele dage eller nætter i perioden.</p>'}</div>
    <p class="sub small mt-6 mr-2 mb-0 ml-2">Stregen viser ${m.agg === 'median' ? 'den typiske værdi' : 'gennemsnittet'}. Kun hele dage og nætter tæller med. Tryk på en række for at åbne dagen.</p>
    <div class="actions"><button class="btn primary" data-act="edClose">Luk</button></div></div>`;
  sheet.hidden = false;
}
// Tal med ental eller flertal: n1(1, 'kort', 'korte') → "1 kort".
const n1 = (x, one, many) => `${x} ${x === 1 ? one : many}`;
// Lurplanens detaljer: dagens lure for hver dag i perioden.
function openPlanDetail(keys, c) {
  const days = qualify(keys, c).events.filter(k => c.all.some(s => s.type === 'nap' && s.dayKey === k));
  const list = days
    .slice()
    .reverse()
    .map(k => {
      const naps = dayParts(k, c).naps;
      return `<button class="mrow" data-act="metricDay" data-k="${k}"><span class="ml">${dayLabel(k)} ${+k.slice(8)}/${+k.slice(5, 7)}</span><span class="mt">${naps.map(s => `${fmtTime(s.start)}–${fmtTime(s.end)}`).join(' · ') || 'ingen lure'}</span></button>`;
    })
    .join('');
  const st = computeStats(keys, c),
    kinds = { short: 0, mid: 0, long: 0 };
  st.napLens.forEach(l => kinds[napKind(l, c.settings)]++);
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button><div class="card" role="dialog" aria-label="Lurplan"><div class="grab"></div>
    <h2>Lure dag for dag</h2><p class="sub small mt-0 mr-2 mb-0 ml-2">Typisk lurlængde ${fmtDur(st.napLen)} · ${n1(kinds.short, 'kort', 'korte')}, ${n1(kinds.mid, 'mellemlang', 'mellemlange')} og ${n1(kinds.long, 'lang', 'lange')} lure</p>
    <div class="mlist">${list || '<p class="empty-line">Ingen hele dage i perioden.</p>'}</div>
    <div class="actions"><button class="btn primary" data-act="edClose">Luk</button></div></div>`;
  sheet.hidden = false;
}

// Er "faldt selv til ro" angivet for nogen opvågning? Ellers vises kortet ikke.
const anySelf = c => c.all.some(s => s.type === 'night' && (s.wakings || []).some(w => w.self != null));
