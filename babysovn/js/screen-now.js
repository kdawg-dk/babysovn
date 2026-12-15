// Fanen Nu: cirklen, søvnbåndet for i dag, felterne under det og "Seneste".
import { forecast } from './forecast.js';
import { addButton, group, napRow, nightCard } from './lists.js';
import { countedEpisodes, feedsOf, lastEnded, ongoing, openWaking, sessSleep, wakeText } from './model.js';
import { planSteps, ritualTime } from './plans.js';
import { S, ctx, inNight, shortName, ui } from './state.js';
import { autoType, currentDay, morningWindow, pickedType, staleNight, typicalFeedGap, typicalWake } from './stats.js';
import { tilesNow } from './tiles.js';
import { HOUR, MIN, dateLong, dayLabel, esc, fmtDur, fmtTime, hm, nb, round5, tod, todayKey } from './util.js';
import { AXIS, LEGEND, barSVG, syncPill } from './views.js';

// "Seneste": den seneste nat og dagens lure (eller gårsdagens, før første lur i dag).
// Hvad hører til de tre grupper lige nu? Natten før, dagens lure og en eventuel igangværende nat,
// samt fasen (morgen, dag eller nat), der afgør, hvilken gruppe der er foldet ud.
function recentState(c) {
  const { tk, on, before, naps, key: dk } = currentDay(c);
  const phase = on ? 'night' : naps.length ? 'day' : 'morning';
  // Fold-nøglen indeholder fasen, så egen foldning huskes, indtil fasen skifter.
  const pid = on ? `n${on.id}` : `${phase}${before ? before.id : '0'}`;
  return { tk, on, before, naps, dk, phase, pid };
}
function beforeGroup(st, c) {
  const { before, tk, pid, phase } = st;
  const meta = before
    ? `${fmtDur(sessSleep(before, c.now, c.settings))} · ${countedEpisodes(before.wakings, c.settings).length} opvågning${countedEpisodes(before.wakings, c.settings).length === 1 ? '' : 'er'}`
    : '';
  const body = before
    ? nightCard(before, c)
    : '<p class="empty-line">Ingen nat registreret.</p>' + addButton('addNight', tk, 'Tilføj nat');
  return group(`p:${pid}:before`, 'Natten før', meta, body, phase === 'morning');
}
function dayGroup(st, c) {
  const { naps, dk, pid, phase } = st;
  const total = naps.reduce((t, s) => t + sessSleep(s, c.now, c.settings), 0);
  const name = dayLabel(dk).toLowerCase();
  const meta = naps.length
    ? `${name} · ${naps.length} lur${naps.length === 1 ? '' : 'e'} · ${fmtDur(total)}`
    : `${name} · ingen lure endnu`;
  // Ældste øverst, som opvågningerne og listerne under Dage
  const body =
    (naps.length ? naps.map(s => napRow(s, c)).join('') : '<p class="empty-line">Ingen lure endnu.</p>') +
    addButton('addNap', dk, 'Tilføj lur');
  return group(`p:${pid}:day`, 'Dagen', meta, body, phase === 'day');
}
function nightGroup(st, c) {
  return st.on ? group(`p:${st.pid}:night`, 'I nat', `fra kl. ${fmtTime(st.on.start)}`, nightCard(st.on, c), true) : '';
}
// Seneste: tre grupper i fast rækkefølge – Natten før, Dagen og I nat.
// "I nat" vises først, når natten er startet. Gruppen med det seneste, der er sket, er foldet ud:
// natten i gang → I nat; dagen har lure → Dagen; morgen før første lur → Natten før.
function recentGroups(c) {
  const st = recentState(c);
  const hint = !c.all.length
    ? '<div class="empty card">Tryk på den store knap, når der sover. Du kan altid rette tiderne bagefter.</div>'
    : '';
  return hint + beforeGroup(st, c) + dayGroup(st, c) + nightGroup(st, c);
}
// Den store knap har tre tilstande. Hver funktion beskriver, hvad cirklen og området under den viser:
// cls/st/big/hint = cirklens klasse og tekstlinjer, typ/feedl = ekstra linjer, pstyle = ringens fremskridt,
// below = indhold under cirklen, longPress = om et langt tryk betyder "op for dagen".
function orbAwake(c, nm) {
  const now = c.now,
    le = lastEnded(c.all),
    type = pickedType(ui.pickType, ui.pickAt, c) || autoType(c),
    tw = le ? typicalWake(c) : null;
  const o = {
    cls: 'awake',
    st: le ? 'Vågen i' : 'Ingen søvn registreret',
    big: le ? fmtDur(now - le.end) : 'Start',
    hint: `Tryk når ${nm} sover`,
  };
  o.below = `<div class="seg" role="group" aria-label="Type søvn"><button data-act="pick" data-v="nap" aria-pressed="${type === 'nap'}">Lur</button><button data-act="pick" data-v="night" aria-pressed="${type === 'night'}">Nattesøvn</button></div>`;
  if (tw) {
    o.typ = `(typisk ${nb(fmtDur(tw))})`;
    o.cls += ' prog';
    o.pstyle = `--p:${Math.min(100, ((now - le.end) / tw) * 100).toFixed(1)}`;
  }
  // Forslag til næste lur og puttetid (vågentidsbudget); uden forslag (fx før op for dagen) som hidtil.
  const fc = forecast(c);
  if (fc) o.below += forecastLine(fc);
  else if (tw) {
    // Typisk tidspunkt for næste søvn = sidste opvågning + typisk vågenvindue.
    const at = round5(le.end + tw);
    const what = inNight(at) || (hm(S.settings.nightFrom) - tod(at) + 1440) % 1440 <= 90 ? 'puttetid' : 'lur';
    o.below +=
      at > now
        ? `<p class="nextline">${what === 'lur' ? 'Næste lur' : 'Puttetid'} typisk ca. <b>kl. ${fmtTime(at)}</b></p>`
        : `<p class="nextline">Typisk tidspunkt for ${what} var <b>kl. ${fmtTime(at)}</b></p>`;
  }
  // Om aftenen: putteritualet lige ved hånden
  if (planSteps('ritual').length && ritualTime(c))
    o.below += '<button class="chip plan" data-act="planOpen" data-v="ritual">Putteritual ›</button>';
  return o;
}
function orbNap(on, c, nm) {
  const o = {
    cls: 'nap sleeping',
    st: 'Lur siden ' + fmtTime(on.start),
    big: fmtDur(c.now - on.start),
    hint: `Tryk når ${nm} vågner`,
  };
  if (c.now - on.start >= 4 * HOUR)
    o.below = `<button class="link" data-act="edit" data-k="${on.dayKey}" data-id="${on.id}">Glemt at trykke? Ret tidspunktet</button>`;
  else {
    // Forslaget står også under en lur: hvornår han vågner (eller skal vækkes) og puttetiden. Tryk viser "Hvorfor?".
    const fc = forecast(c);
    if (fc) {
      const end = `ca. <b>kl. ${fmtTime(round5(fc.best.curEnd))}</b>`;
      o.below = fcButton(`${fc.best.cutNow ? `Væk ${nm} ${end}` : `Vågner ${end}`} · `, fcBed(fc.best.bed));
    }
  }
  return o;
}
// "Op for dagen" under en opvågning om morgenen: samme vindue som det lange tryk (Indstillinger → Op for dagen).
// Natten slutter, hvor opvågningen startede.
function upForDay(w, c) {
  return morningWindow(c) ? `<button class="upbtn" data-act="upNow">Op for dagen<small>fra kl. ${fmtTime(w.start)}, da han vågnede</small></button>` : '';
}
// Linjen under cirklen: næste lur og puttetid fra forslaget. Tryk viser "Hvorfor?".
function forecastLine(fc) {
  const p = fc.best,
    nx = p.steps[0];
  return nx
    ? fcButton(`Næste lur ca. <b>kl. ${fmtTime(round5(nx.start))}</b>${nx.cut ? ' (kort)' : ''} · `, fcBed(p.bed))
    : fcButton('', fcBed(p.bed, true));
}
// Puttetiden og pilen holdes samlet, så pilen aldrig står alene på en ny linje.
const fcBed = (t, first) => `<span class="nw">${first ? 'Puttetid' : 'puttetid'} ca. <b>kl. ${fmtTime(round5(t))}</b> <span class="chev" aria-hidden="true">›</span></span>`;
const fcButton = (lead, bed) => `<button class="nextline fcline" data-act="forecast">${lead}${bed}</button>`;
function orbNight(on, c, nm) {
  const now = c.now,
    w = openWaking(on);
  if (staleNight(on, c))
    return {
      cls: 'night',
      st: 'Nattesøvn siden ' + fmtTime(on.start),
      big: 'Op for dagen?',
      hint: 'Natten er ikke afsluttet. Tryk og vælg hvornår',
      below: `<button class="btn ghost" data-act="orbWake">Registrér en opvågning i stedet</button>`,
    };
  // Op for dagen: langt tryk på cirklen, kun om morgenen. Hjælpeteksten vises samtidig.
  const longPress = morningWindow(c);
  const holdHint = longPress ? `<p class="holdhint">Hold cirklen nede for <b>op for dagen</b></p>` : '';
  const done = (on.wakings || []).filter(x => x.end != null && x.end <= now);
  const lastSleepStart = before => done.reduce((t, x) => (x.end <= before && x.end > t ? x.end : t), on.start);
  const prevFeed = feedsOf(on)
    .filter(f => !(w && f.start === w.start))
    .pop();
  const tfg = prevFeed ? typicalFeedGap(c) : null;
  const o = { longPress, feedl: prevFeed ? `(ammet for ${nb(fmtDur(now - prevFeed.start))} siden)` : '' };
  if (w) {
    const prevStretch = w.start - lastSleepStart(w.start);
    Object.assign(o, {
      cls: 'waking',
      st: 'Vågen siden ' + fmtTime(w.start),
      big: fmtDur(now - w.start),
      hint: `Tryk når ${nm} sover igen`,
      below: `<div class="chiprow"><button class="chip${w.self ? ' on' : ''}" data-act="selfCalm" aria-pressed="${!!w.self}">${w.self ? '✓ ' : ''}Faldt selv til ro</button><button class="chip${w.feed ? ' on' : ''}" data-act="feed" aria-pressed="${!!w.feed}">${w.feed ? '✓ ' : ''}Amning</button></div>${upForDay(w, c)}${planSteps('comfort').length ? '<button class="link planlink" data-act="planOpen" data-v="comfort">Trøsteplan ›</button>' : ''}${holdHint}${prevStretch > MIN ? `<span class="sub">Sov ${fmtDur(prevStretch)} i træk før</span>` : ''}`,
    });
  } else {
    const since = lastSleepStart(now),
      n = countedEpisodes(on.wakings, c.settings).length;
    Object.assign(o, {
      cls: 'night sleeping',
      st: 'Sovet siden ' + fmtTime(since),
      big: fmtDur(now - since),
      hint: `Tryk når ${nm} vågner`,
      below: `${holdHint}<span class="sub">Nattesøvn siden ${fmtTime(on.start)} · ${n ? wakeText(on.wakings) : 'ingen opvågninger endnu'}</span>`,
    });
  }
  // Ringen fyldes mod det typiske interval mellem amninger.
  if (prevFeed && tfg) {
    o.cls += ' prog';
    o.pstyle = `--p:${Math.min(100, ((now - prevFeed.start) / tfg) * 100).toFixed(1)}`;
  }
  return o;
}
export function renderNow() {
  const c = ctx(),
    on = ongoing(c.all),
    nm = esc(shortName());
  const orb = !on ? orbAwake(c, nm) : on.type === 'nap' ? orbNap(on, c, nm) : orbNight(on, c, nm);
  const { cls, st, big, hint, below = '', typ = '', feedl = '', pstyle = '', longPress = false } = orb;
  const tk = todayKey();
  const note = (S.days[tk] || {}).note;
  return `<div class="row between"><div><h1>${esc(S.settings.name || 'Babysøvn')}</h1><div class="sub">${dateLong(tk)}</div>${syncPill()}</div>
  </div>
  <div class="orbwrap"><button class="orb ${cls}${Date.now() - (ui.flashAt || 0) < 700 ? ' flash' : ''}" data-act="orb" data-long="${longPress ? 1 : 0}" style="${pstyle}" aria-label="${esc(hint)}">${cls.includes('awake') ? '<canvas class="orbfx" aria-hidden="true"></canvas>' : ''}<span class="st">${st}</span><span class="big">${big}</span><span class="hint">${hint}</span>${typ ? `<span class="hint">${typ}</span>` : ''}${feedl ? `<span class="feedl">${feedl}</span>` : ''}</button><div class="orbactions">${below}</div></div>
  <div class="section"><div class="row between"><h2>I dag</h2><button class="link" data-act="openDay" data-k="${tk}">Se dagen</button></div>
    <div class="barbox tap" data-bar="${tk}">${barSVG(tk, c)}</div>${AXIS}${LEGEND}
    ${tilesNow(c)}</div>
  <div class="section"><h2>Seneste</h2>${recentGroups(c)}
    <div class="row mt-10"><button class="link" data-act="openDay" data-k="${tk}" data-focus="note">${note ? 'Dagens note' : '+ Note til i dag'}</button></div></div>`;
}
