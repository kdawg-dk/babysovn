// Fanen Dage og dag-visningen (natten til dagen, dagens lure og natten til næste dag).
import { addButton, napRow, nightCard } from './lists.js';
import { MEASURES } from './metrics.js';
import { nightTo } from './model.js';
import { S, ctx, hasData, ui } from './state.js';
import { daySummary } from './stats.js';
import { addDays, dateLong, dayLabel, dayStart, dm, esc, fLong, fWd, fmtDur, nightStartOf, todayKey } from './util.js';
import { AXIS, LEGEND, barSVG, sleepRuleText } from './views.js';

export function renderDays() {
  const c = ctx(),
    tk = todayKey();
  const keys = Object.keys(S.days).filter(hasData).sort();
  const first = keys.length ? (keys[0] < tk ? keys[0] : tk) : tk;
  const list = [];
  let cur = tk;
  while (cur >= first && list.length < ui.daysShown) {
    list.push(cur);
    cur = addDays(cur, -1);
  }
  const more = cur >= first || S.liveFrom !== 'all';
  return `<h1>Dage</h1><p class="sub mt-4">Tryk på en dag for at rette tider eller skrive noter.</p>
  <div class="card mt-16">${list
    .map(k => {
      const note = (S.days[k] || {}).note;
      return `<button class="dayrow" data-act="openDay" data-k="${k}"><span class="dl"><b>${dayLabel(k)}${note ? ' ✎' : ''}</b>${dm(k)}${(S.days[k] || {}).excluded ? '<small class="extag">udeladt</small>' : ''}</span><span class="barbox">${barSVG(k, c, 22)}</span></button>`;
    })
    .join('')}
    ${AXIS.replace('class="axis"', 'class="axis ml-88"')}${LEGEND}</div>
  ${more ? '<button class="btn ghost block mt-14" data-act="moreDays">Vis flere dage</button>' : ''}`;
}
// En dag: natten til dagen, dagens lure og natten til næste dag.
// En nat, der krydser midnat, vises derfor både under dagen før og dagen efter.
export function renderDay() {
  const k = ui.dayKey,
    c = ctx(),
    s = daySummary(k, c),
    d = S.days[k] || {};
  const tk = todayKey(),
    next = addDays(k, 1);
  const nightsTo = c.all.filter(x => x.type === 'night' && nightTo(x) === k);
  const nightsFrom = c.all.filter(x => x.type === 'night' && nightTo(x) === next);
  const naps = c.all.filter(x => x.type === 'nap' && x.dayKey === k);
  const wd = key => fWd.format(new Date(dayStart(key))).replace('.', '');
  // Tomme nætter kan tilføjes, hvis de ikke ligger i fremtiden. toKey = dagen, natten fører ind i.
  const nights = (list, empty, toKey) =>
    list.length
      ? `<div class="list">${list.map(x => nightCard(x, c, x.dayKey !== k ? wd(x.dayKey) + '. ' : '')).join('')}</div>`
      : `<p class="empty-line">${empty}</p>${nightStartOf(toKey, S.settings.nightFrom) < c.now ? addButton('addNight', toKey, 'Tilføj nat') : ''}`;
  const toName = key => fLong.format(new Date(dayStart(key))).split(' ')[0];
  return `<div class="row between"><button class="link" data-act="back">‹ Dage</button>
    <div class="row"><button class="iconbtn" data-act="dayNav" data-v="-1" aria-label="Forrige dag">‹</button><button class="iconbtn" data-act="dayNav" data-v="1" aria-label="Næste dag" ${k >= tk ? 'disabled' : ''}>›</button></div></div>
  <h1 class="mt-8">${dateLong(k)}</h1>
  <div class="section mt-16"><div class="barbox tap" data-bar="${k}">${barSVG(k, c)}</div>${AXIS}${LEGEND}</div>
  ${dayStats(k, c, s)}
  <p class="sub small mt-8 mr-2 mb-0 ml-2">${sleepRuleText()}</p>
  <div class="section"><h2>Registreringer</h2>
    <h3 class="grp">Natten til ${toName(k)}</h3>${nights(nightsTo, 'Ingen nattesøvn registreret.', k)}
    <h3 class="grp">Dagen</h3>${naps.length ? `<div class="list">${naps.map(x => napRow(x, c)).join('')}</div>` : `<p class="empty-line">${k === tk ? 'Ingen lure endnu.' : 'Ingen lure registreret.'}</p>`}${addButton('addNap', k, 'Tilføj lur')}
    <h3 class="grp">Natten til ${toName(next)}</h3>${nights(nightsFrom, k === tk ? 'Ikke startet endnu.' : 'Ingen nattesøvn registreret.', next)}</div>
  <div class="section"><h2>Noter til dagen</h2><textarea id="note" data-k="${k}" placeholder="Fx: ude det meste af dagen, tænder, vaccination, besøg, sov i barnevogn…">${esc(d.note || '')}</textarea><div class="sub small mt-4" id="noteState">Gemmes og deles automatisk.</div>
</div>
  ${statsSection(k, tk, nightsTo, nightsFrom)}`;
}

// Afsnittet "Statistik" nederst i dagsvisningen: kontakter for, om dagen og dens nætter tæller med i Indsigt.
// Bruges, hvis registreringerne for en dag eller nat er ufuldstændige.
function statsSection(k, tk, nightsTo, nightsFrom) {
  // Samme rækkefølge som listerne: natten før, dagen, natten efter
  const nightRow = n =>
    n.end != null
      ? statRow('exNight', `data-k="${n.dayKey}" data-id="${n.id}"`, `Natten til ${wdName(nightTo(n))}`, !n.excluded)
      : '';
  const rows = [
    ...nightsTo.map(nightRow),
    k < tk ? statRow('exDay', `data-k="${k}"`, 'Dagen', !(S.days[k] || {}).excluded) : '',
    ...nightsFrom.map(nightRow),
  ].filter(Boolean);
  if (!rows.length) return '';
  // Forklaringen står under overskriften, så kontakterne kan have korte navne på én linje.
  return `<div class="section statsec"><h2>Statistik</h2>
    <p class="sub small mt-4 mr-2 mb-6 ml-2">Det, der er slået til, tæller med i Indsigt. Slå fra, hvis registreringerne er ufuldstændige; det står markeret i rapporten.</p>
    <div class="card setcard">${rows.join('')}</div></div>`;
}
function statRow(act, data, label, on) {
  return `<label class="srow"><span>${label}</span><span class="sctl end"><input type="checkbox" class="switch" data-act="${act}" ${data} ${on ? 'checked' : ''}></span></label>`;
}
const wdName = key => fLong.format(new Date(dayStart(key))).split(' ')[0];

// Dagens tal: de samme mål, som Indsigts overblik laver gennemsnit af (søvn, lur-søvn og vågentid om dagen).
function dayStats(k, c, s) {
  const awake = MEASURES.dayAwake.v(k, c);
  const t = [
    [fmtDur(s.sleep), 'Søvn i døgnet'],
    [fmtDur(s.nap), `Lur-søvn · ${s.napCount} lur${s.napCount === 1 ? '' : 'e'}`],
    [awake != null ? fmtDur(awake) : '–', 'Vågentid om dagen'],
  ];
  return `<div class="stats three mt-12">${t.map(([v, l]) => `<div class="stat"><span class="v">${v}</span><span class="l">${l}</span></div>`).join('')}</div>`;
}
