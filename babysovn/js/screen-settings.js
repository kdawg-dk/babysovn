// Fanen Indstillinger og dens ark: barn og nat, dagsrytme, skærm, familie, enheder og sikkerhedskopi.
import { lastError } from './errors.js';
import { RHYTHM_DEF, typicalAwake } from './forecast.js';
import { PLANS, appUrl, planSteps } from './plans.js';
import { ctx, S, rt, ui } from './state.js';
import { addDays, dm, esc, fmtCode, fmtDur, fmtMin, hapticsOn, hm, keyOf, MIN, todayKey } from './util.js';
import { sheet, themePref } from './views.js';

const THEMES = [
  ['nightauto', 'I nattetiden'],
  ['system', 'Følg telefonen'],
  ['dark', 'Altid'],
  ['light', 'Aldrig'],
];
// Hjælpetekst til "Tilsigtet vågentid": den typiske vågentid de seneste 14 dage.
function awakeHint() {
  let typ = null;
  try {
    typ = typicalAwake(ctx());
  } catch {
    typ = null;
  }
  return typ ? `i alt om dagen · typisk ${fmtDur(Math.round(typ / (5 * MIN)) * 5 * MIN)}` : 'i alt om dagen';
}
// Den seneste fejl på denne telefon (til fejlfinding), lige under versionsnummeret.
function errLine() {
  const e = lastError();
  if (!e) return '';
  const d = new Date(e.t);
  return `<p class="sub small appver errline">Seneste fejl ${d.getDate()}/${d.getMonth() + 1} kl. ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}: ${esc(e.msg)}</p>`;
}
export function renderSettings() {
  const r = { ...RHYTHM_DEF, ...S.settings };
  const s = S.settings,
    tp = themePref(),
    nDev = (S.memberIds || []).length;
  const opt = (list, cur) =>
    list.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`).join('');
  const micro = [
    [0, 'Fra'],
    [5, '5 min'],
    [10, '10 min'],
    [15, '15 min'],
    [20, '20 min'],
    [25, '25 min'],
    [30, '30 min'],
  ];
  const short = [30, 40, 45, 50, 60].map(m => [m, fmtDur(m * MIN)]);
  const long = [60, 75, 90, 105, 120, 150].filter(m => m > s.shortNap).map(m => [m, fmtDur(m * MIN)]);
  // Op for dagen: fra 15 min til 4 t før nattetiden slutter, vist som klokkeslæt
  const leads = Array.from({ length: 16 }, (_, i) => (i + 1) * 15).map(m => [
    m,
    `kl. ${fmtMin(hm(s.nightTo) - m)}`, // klokkeslæt direkte (også rigtigt på dage med 23 eller 25 timer)
  ]);
  return `<h1>Indstillinger</h1>
  <h2 class="grp mt-18">Barn og nat</h2>
  <div class="card setcard">
    <label class="srow"><span>Navn</span><input id="setName" value="${esc(s.name)}" placeholder="Fx Vincent" autocomplete="off"></label>
    <label class="srow"><span>Fødselsdato<small class="shint">til anbefalet søvn i Indsigt</small></span><input type="date" id="setBirth" value="${esc(s.birthDate || '')}" max="${todayKey()}"></label>
    <label class="srow"><span>Nattetid starter</span><input type="time" id="setFrom" value="${esc(s.nightFrom)}"></label>
    <label class="srow"><span>Nattetid slutter<small class="shint">foreslår lur eller nat og mørk skærm</small></span><input type="time" id="setTo" value="${esc(s.nightTo)}"></label>
    <label class="srow"><span>Op for dagen<small class="shint">langt tryk på cirklen virker fra</small></span><select id="setLead">${opt(leads, s.morningLead ?? 120)}</select></label>
    <label class="srow"><span>Kort lur er under</span><select id="setShort">${opt(short, s.shortNap)}</select></label>
    <label class="srow"><span>Lang lur er over<small class="shint">lure imellem er mellemlange</small></span><select id="setLong">${opt(long, s.longNap)}</select></label>
    <label class="srow"><span>Korte opvågninger<small class="shint">tæller som søvn op til</small></span><select id="setMicro">${opt(micro, s.microWake ?? 15)}</select></label>
    <label class="srow"><span>Saml opvågninger<small class="shint">med op til så meget søvn imellem</small></span><select id="setMerge">${opt([[0, 'Fra'], ...[1, 2, 3, 5, 10, 15, 20].map(m => [m, `${m} min`])], s.mergeWake ?? 5)}</select></label>
    <label class="srow"><span>Selv til ro tæller ikke<small class="shint">som opvågning, hvis den varer op til</small></span><select id="setSelfQ">${opt([[0, 'Fra'], ...Array.from({ length: 15 }, (_, i) => [i + 1, `${i + 1} min`])], s.selfQuiet ?? 5)}</select></label>
    <label class="srow"><span>Amning om natten<small class="shint">tæller som søvn</small></span><span class="sctl end"><input type="checkbox" class="switch" id="setFeedSleep" ${s.feedAsSleep !== false ? 'checked' : ''}></span></label>
  </div>
  <p class="sub small setnote">Reglerne bruges kun, når søvn og vågentid regnes ud. Alle opvågninger og amninger gemmes, som de er registreret.</p>
    <h2 class="grp mt-18">Dagsrytme</h2>
    <div class="card setcard">
    <label class="srow"><span>Tilsigtet vågentid<small class="shint">${awakeHint()}</small></span><select id="setAwakeT">${opt([[0, 'Fra'], ...rangeSteps(480, 780, 15).map(m => [m, fmtDur(m * MIN)])], r.awakeTarget || 0)}</select></label>
    <label class="srow"><span>Putning tidligst</span><input type="time" id="setBedE" value="${esc(r.bedEarly)}"></label>
    <label class="srow"><span>Putning tilsigtet</span><input type="time" id="setBedT" value="${esc(r.bedTarget)}"></label>
    <label class="srow"><span>Putning senest<small class="shint">overskrides aldrig</small></span><input type="time" id="setBedL" value="${esc(r.bedLate)}"></label>
    <label class="srow"><span>Korteste vågenvindue</span><select id="setMinWin">${opt(rangeSteps(60, 180, 15).map(m => [m, fmtDur(m * MIN)]), r.minWin)}</select></label>
    <label class="srow"><span>Sidste vindue før natten<small class="shint">mindst</small></span><select id="setMinLast">${opt(rangeSteps(120, 270, 15).map(m => [m, fmtDur(m * MIN)]), r.minLast)}</select></label>
    <label class="srow"><span>Sidste vindue før natten<small class="shint">højst</small></span><select id="setMaxLast">${opt(rangeSteps(180, 330, 15).map(m => [m, fmtDur(m * MIN)]), r.maxLast)}</select></label>
    <label class="srow"><span>Længste vågenvindue<small class="shint">før en lur</small></span><select id="setMaxWin">${opt(rangeSteps(150, 360, 15).map(m => [m, fmtDur(m * MIN)]), r.maxWin)}</select></label>
    <label class="srow"><span>Korteste lur<small class="shint">hvis vi vækker ham</small></span><select id="setMinNap">${opt(rangeSteps(15, 60, 5).map(m => [m, fmtDur(m * MIN)]), r.minNap)}</select></label>
    </div>
    ${ageGuide(s.birthDate)}
  <h2 class="grp">Planer</h2>
  <div class="card setcard">${['ritual', 'comfort'].map(k => `<button class="srow" data-act="planOpen" data-v="${k}"><span>${PLANS[k].title}</span><span class="srow-r muted">${planSteps(k).length ? `${planSteps(k).length} trin` : 'Ikke oprettet'} <span class="chev">›</span></span></button>`).join('')}</div>
  <h2 class="grp">Skærm</h2>
  <div class="card setcard"><label class="srow"><span>Mørk skærm</span><select id="setTheme">${opt(THEMES, tp)}</select></label>
    <label class="srow"><span>Vibration ved tryk</span><span class="sctl end"><input type="checkbox" class="switch" id="setHaptic" ${hapticsOn() ? 'checked' : ''}></span></label></div>
  <p class="sub small setnote">Gælder kun denne telefon.</p>
  <h2 class="grp">Familie og enheder</h2>
  <div class="card setcard">
    <button class="srow" data-act="famSheet"><span>Familiekode</span><span class="srow-r muted">${fmtCode(S.fid)} <span class="chev">›</span></span></button>
    <button class="srow" data-act="urlSheet"><span>App-adresse</span><span class="srow-r muted">${esc(
      appUrl()
        .replace(/^https?:\/\//, '')
        .replace(/\/$/, ''),
    )} <span class="chev">›</span></span></button>
    <button class="srow" data-act="devSheet"><span>Forbundne enheder</span><span class="srow-r muted">${nDev || ''} <span class="chev">›</span></span></button>
  </div>
  <h2 class="grp">Data</h2>
  <div class="card setcard"><button class="srow" data-act="backupSheet"><span>Sikkerhedskopi</span><span class="srow-r muted">${lastBackupShort()} <span class="chev">›</span></span></button><button class="srow" data-act="histSheet"><span>Seneste ændringer<small class="shint">gendan, hvis noget er slettet ved en fejl</small></span><span class="srow-r muted"><span class="chev">›</span></span></button></div>
  <div class="section"><button class="btn danger block" data-act="leave">${ui.leaveArm ? 'Tryk igen for at fjerne denne telefon' : 'Fjern denne telefon fra familien'}</button>
  <p class="sub small">Data bliver liggende og kan hentes igen med familiekoden.</p></div>
  <p class="sub small appver">Babysøvn version ${self.BABYSOVN_VERSION ?? '?'}${ui.updateReady ? ` · <button class="link small" data-act="reload">Ny version er hentet · Genindlæs</button>` : ''}</p>${errLine()}`;
}
export function sheetOpen(kind, label, inner) {
  rt.sheetKind = kind;
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button><div class="card" role="dialog" aria-label="${label}"><div class="grab"></div>${inner}</div>`;
  sheet.hidden = false;
}
export function openFamSheet() {
  sheetOpen(
    'fam',
    'Familiekode',
    `<h2>Familiekode</h2><div class="code" id="famCode">${fmtCode(S.fid)}</div>
    <p class="sub small m-0">Andre installerer appen og indtaster koden for at se og registrere det samme.</p>
    <div class="row mt-12"><button class="btn primary" data-act="shareCode">Del kode</button><button class="btn ghost" data-act="copyCode">Kopiér</button></div>
    <p class="sub small mt-12 mr-0 mb-0 ml-0"><b>Gem koden et sikkert sted</b>, fx i Noter. Den er nøglen til jeres data. Del den kun med dem, der skal have adgang.</p>`,
  );
}
export function openDevSheet() {
  sheetOpen('dev', 'Forbundne enheder', devicesCard());
}
export function openBackupSheet() {
  sheetOpen('backup', 'Sikkerhedskopi', backupCard());
}
// Forbundne enheder. Kun enheder, der ikke har været aktive i 30 dage, kan fjernes.
const DAY_MS = 24 * 3600000;
function seenText(t) {
  if (!t) return 'ikke set siden opdateringen';
  const k = keyOf(t),
    tk = todayKey();
  if (k === tk) return 'sidst aktiv i dag';
  if (k === addDays(tk, -1)) return 'sidst aktiv i går';
  return 'sidst aktiv ' + dm(k);
}
function devicesCard() {
  const ids = S.memberIds || [],
    dev = S.devices || {},
    now = Date.now();
  if (!ids.length) return '';
  const rows = ids
    .map(id => ({ id, d: dev[id] || null }))
    .sort((a, b) =>
      a.id === S.uid ? -1 : b.id === S.uid ? 1 : ((b.d && b.d.lastSeen) || 0) - ((a.d && a.d.lastSeen) || 0),
    )
    .map(({ id, d }) => {
      const name = d ? `${esc(d.os)}${d.app === 'app' ? '' : ' (browser)'}` : 'Ukendt enhed';
      const stale = !d || !d.lastSeen || now - d.lastSeen > 30 * DAY_MS;
      const armed = ui.devArm === id;
      const btn =
        id !== S.uid && stale
          ? `<button class="link small danger-list" data-act="devRemove" data-v="${esc(id)}">${armed ? 'Tryk igen' : 'Fjern'}</button>`
          : '';
      return `<div class="devrow"><span class="main"><span class="t">${name}${id === S.uid ? ' <span class="tag">denne</span>' : ''}</span><span class="d">${seenText(d && d.lastSeen)}</span></span>${btn}</div>`;
    })
    .join('');
  return `<h2>Forbundne enheder <span class="grp-m">· ${ids.length}</span></h2>${rows}
    <p class="sub small mt-10 mr-0 mb-0 ml-0">Hver telefon, og hver browser på en telefon, tæller som én enhed. Enheder, der ikke har været aktive i 30 dage, kan fjernes fra listen. En telefon, der stadig har koden, kommer selv tilbage næste gang, den åbner appen. Skal en telefon lukkes ude, så skift familiekode.</p>
    <button class="btn ghost block mt-12" data-act="rotateAsk">Skift familiekode</button>`;
}
export function openRotateSheet(state) {
  const busy = state === 'busy',
    done = typeof state === 'string' && state.length === 12;
  sheet.innerHTML = `<button class="back" data-act="${busy ? '' : 'edClose'}" aria-label="Luk"></button>
  <div class="card" role="dialog" aria-label="Skift familiekode"><div class="grab"></div>
    ${
      done
        ? `<h2>Ny familiekode</h2><div class="code">${fmtCode(state)}</div>
         <p class="m-0">Den gamle kode virker ikke længere. Del den nye kode med dem, der stadig skal have adgang.</p>
         <div class="actions"><button class="btn ghost" data-act="edClose">Luk</button><button class="btn primary" data-act="shareCode">Del kode</button></div>`
        : `<h2>Skift familiekode?</h2>
         <p class="m-0">Alle data flyttes til en ny kode, og den gamle holder op med at virke. Enheder med den gamle kode mister adgangen, også den anden forælders telefon, indtil den får den nye kode.</p>
         <p class="sub small">Gør det, når ingen andre registrerer. Det kræver internet og tager få sekunder.</p>
         <div class="err" id="rotErr"></div>
         <div class="actions"><button class="btn ghost" data-act="edClose"${busy ? ' disabled' : ''}>Annullér</button><button class="btn primary" data-act="rotateGo"${busy ? ' disabled' : ''}>${busy ? 'Flytter data…' : 'Skift kode'}</button></div>`
    }
  </div>`;
  sheet.hidden = false;
}
/* ---------- Sikkerhedskopi ---------- */
const LS_BACKUP = 'babysovn:lastBackup';
export function markBackup() {
  try {
    localStorage.setItem(LS_BACKUP, String(Date.now()));
  } catch {
    /* ingen lagring */
  }
}
function backupCard() {
  let last = null;
  try {
    last = +localStorage.getItem(LS_BACKUP) || null;
  } catch {
    /* ingen lagring */
  }
  const lastTxt = last
    ? `Seneste sikkerhedskopi fra denne telefon: ${keyOf(last) === todayKey() ? 'i dag' : dm(keyOf(last))}.`
    : 'Der er endnu ikke hentet en sikkerhedskopi fra denne telefon.';
  return `<h2>Sikkerhedskopi</h2>
    <p class="sub small m-0">Hent alle data som én CSV-fil, og gem den fx i Filer eller Google Drev. Filen kan indlæses igen her, også i en ny familie med en ny kode.</p>
    <p class="sub small mt-8 mr-0 mb-0 ml-0">${lastTxt}</p>
    <div class="row filerow mt-12"><button class="btn primary" data-act="backupDl">Gem sikkerhedskopi</button><button class="btn ghost" data-act="backupShare">Del…</button></div>
    <label class="btn ghost block filebtn mt-8"><input type="file" id="importFile" accept=".csv,text/csv,text/plain" hidden>Indlæs sikkerhedskopi</label>`;
}
function lastBackupShort() {
  let last = null;
  try {
    last = +localStorage.getItem(LS_BACKUP) || null;
  } catch {
    /* ingen lagring */
  }
  return last ? (keyOf(last) === todayKey() ? 'i dag' : dm(keyOf(last))) : 'aldrig';
}
// Forhåndsvisning før indlæsning. mode: 'family' (ind i denne familie) eller 'new' (ny familie).
// Tal med ental eller flertal: pl(1, 'nat', 'nætter') → "1 nat".
const pl = (x, one, many) => `${x} ${x === 1 ? one : many}`;
// Arket, når filen slet ikke kunne læses.
function importError(msg) {
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button><div class="card" role="dialog" aria-label="Indlæs"><div class="grab"></div>
      <h2>Filen kunne ikke læses</h2><p class="m-0">${esc(msg)}</p>
      <div class="actions"><button class="btn primary" data-act="edClose">Luk</button></div></div>`;
  sheet.hidden = false;
}
// Hvad sikkerhedskopien indeholder: nætter og lure, opvågninger, dagsnoter og planer.
function importCounts(plan) {
  const n = plan.counts;
  return [
    `${pl(n.nights, 'nat', 'nætter')} og ${pl(n.naps, 'lur', 'lure')}`,
    `${pl(n.wakings, 'opvågning', 'opvågninger')}${n.feeds ? ` (heraf ${pl(n.feeds, 'amning', 'amninger')})` : ''}`,
    pl(n.notes, 'dagsnote', 'dagsnoter'),
    ...((plan.exDays || []).length
      ? [pl(plan.exDays.length, 'dag udeladt fra statistikken', 'dage udeladt fra statistikken')]
      : []),
    ...[
      ['ritual', 'Putteritual'],
      ['comfort', 'Trøsteplan'],
    ]
      .filter(([k]) => ((plan.plans || {})[k] || []).length)
      .map(([k, t]) => `${t}: ${plan.plans[k].length} trin`),
  ];
}
// Rækker, der ikke kunne bruges (højst 12 vises), foldet sammen under en overskrift.
function importWarnings(warnings) {
  return warnings.length
    ? `<details class="small mt-10"><summary>${pl(warnings.length, 'række', 'rækker')} kunne ikke bruges</summary><ul class="mt-6 mr-0 mb-0 ml-0 pl-18">${warnings
        .slice(0, 12)
        .map(w => `<li>${esc(w)}</li>`)
        .join('')}${warnings.length > 12 ? `<li>… og ${warnings.length - 12} flere</li>` : ''}</ul></details>`
    : '';
}
export function openImportSheet(plan, mode, fileName, busy) {
  const close = busy ? '' : 'edClose';
  if (plan.error) return importError(plan.error);
  const n = plan.counts,
    nothing = !plan.sessions.length && !n.notes && !Object.values(plan.plans || {}).some(x => x.length);
  const lines = importCounts(plan);
  const warn = importWarnings(plan.warnings);
  sheet.innerHTML = `<button class="back" data-act="${close}" aria-label="Luk"></button><div class="card" role="dialog" aria-label="Indlæs sikkerhedskopi"><div class="grab"></div>
    <h2>${mode === 'new' ? 'Opret familie fra sikkerhedskopi' : 'Indlæs sikkerhedskopi'}</h2>
    <p class="sub small mt-0 mr-2 mb-0 ml-2">${esc(fileName)}${plan.from ? ` · ${dm(plan.from)} – ${dm(plan.to)}` : ''}</p>
    ${
      nothing
        ? `<p class="mt-14 mr-0 mb-0 ml-0">Der er intet nyt at indlæse.${plan.dup ? ` Alle ${pl(plan.dup, 'søvnperiode', 'søvnperioder')} findes allerede.` : ''}</p>`
        : `<ul class="implist">${lines.map(l => `<li>${l}</li>`).join('')}</ul>
         ${plan.dup ? `<p class="sub small mt-6 mr-2 mb-0 ml-2">${pl(plan.dup, 'søvnperiode', 'søvnperioder')} findes allerede og springes over.</p>` : ''}
         <p class="sub small mt-6 mr-2 mb-0 ml-2">${mode === 'new' ? 'Der oprettes en ny familie med en ny kode, og data lægges ind i den.' : 'Eksisterende registreringer bevares. Nye lægges til, og noter tilføjes.'}</p>`
    }
    ${warn}
    <div class="actions"><button class="btn ghost" data-act="${close}"${busy ? ' disabled' : ''}>${nothing ? 'Luk' : 'Annullér'}</button>${nothing ? '' : `<button class="btn primary" data-act="impGo"${busy ? ' disabled' : ''}>${busy ? 'Indlæser…' : mode === 'new' ? 'Opret og indlæs' : 'Indlæs'}</button>`}</div></div>`;
  sheet.hidden = false;
}

// Appens adresse læses fra den adresse, appen er åbnet fra, så den altid er den rigtige.
export function openUrlSheet() {
  sheetOpen(
    'url',
    'App-adresse',
    `<h2>App-adresse</h2><div class="code urlcode">${esc(appUrl())}</div>
    <p class="sub small m-0">Åbn adressen på en telefon for at installere appen igen. Brug derefter familiekoden under "Din partner har allerede oprettet".</p>
    <div class="row mt-12"><button class="btn primary" data-act="shareUrl">Del</button><button class="btn ghost" data-act="copyUrl">Kopiér</button></div>`,
  );
}

// Vejledning efter alder til Dagsrytme (vejledende; kilderne varierer).
function ageGuide(b) {
  if (!b) return '<p class="sub small setnote">Angiv fødselsdato under Barn og nat for at se en vejledning efter alder.</p>';
  const mo = Math.max(0, Math.floor((Date.now() - new Date(b + 'T12:00').getTime()) / (30.44 * 24 * 3600e3)));
  const g = [
    [4, '3–4 lure, vågenvinduer ca. 1–2 t'],
    [6, '3 lure, vågenvinduer ca. 1½–2½ t'],
    [9, '2–3 lure, vågenvinduer ca. 2–3½ t'],
    [12, '2 lure, vågenvinduer ca. 2½–4 t'],
    [18, '1–2 lure, vågenvinduer ca. 3–5 t'],
    [Infinity, '1 lur, vågenvinduer ca. 5–6 t'],
  ].find(([m]) => mo < m)[1];
  return `<p class="sub small setnote">Vejledende ved ${mo} mdr.: ${g}. Kilderne varierer, og hvert barn er forskelligt.</p>`;
}
const rangeSteps = (a, b, d) => Array.from({ length: Math.floor((b - a) / d) + 1 }, (_, i) => a + i * d);
