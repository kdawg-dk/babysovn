// Arkene for redigering: HTML for en søvnperiode og for en opvågning, bygget ud fra de data, de får.
import { dtPicker } from './picker.js';
import { dayLabel, esc, fmtTime } from './util.js';

// Teksten under Lur/Nattesøvn: hvordan typen er valgt.
function edTypeHint(ed, s) {
  if (ed.fromButton) return `Tilføjes som ${s.type === 'nap' ? 'lur' : 'nattesøvn'}. Tryk for at ændre.`;
  return ed.typeTouched ? 'Valgt manuelt. <button class="link small p-0" data-act="edAuto">Vælg automatisk</button>' : 'Vælges automatisk ud fra tidspunktet. Tryk for at ændre.';
}
// Noten om nattens opvågninger (de rettes i listen; de slettes, hvis natten gemmes som lur).
function edWakeNote(s) {
  const n = (s.wakings || []).length;
  if (!n) return '';
  return s.type === 'night'
    ? `<p class="sub small mt-12 mr-2 mb-0 ml-2">${n} opvågning${n === 1 ? '' : 'er'} rettes direkte i listen under natten.</p>`
    : `<p class="err minh-0">Natten har ${n} opvågning${n === 1 ? '' : 'er'}. De slettes, hvis den gemmes som lur.</p>`;
}
// Arket for en søvnperiode. canOngoing = "Sover stadig" kan vælges; suggest = forslag til sluttid ('' = intet).
export function editorHTML(ed, { canOngoing, suggest }) {
  const s = ed.s,
    title = ed.id ? 'Ret søvn' : 'Tilføj søvn';
  return `<button class="back" data-act="edClose" aria-label="Luk"></button>
  <div class="card" role="dialog" aria-label="${title}"><div class="grab"></div><h2>${title}</h2>
    <div class="seg full"><button data-act="edType" data-v="nap" aria-pressed="${s.type === 'nap'}">Lur</button><button data-act="edType" data-v="night" aria-pressed="${s.type === 'night'}">Nattesøvn</button></div>
    <p class="sub small mt-6 mr-2 mb-0 ml-2">${edTypeHint(ed, s)}</p>
    <div class="field">Faldt i søvn${dtPicker('edStart', s.start)}</div>
    <div class="field">Vågnede${s.type === 'night' ? ' (op for dagen)' : ''}${dtPicker('edEnd', s.end, s.end == null)}</div>
    ${suggest ? `<p class="suggest">${suggest} Ret med −5/+5 eller tidsvælgeren.</p>` : ''}
    ${canOngoing ? `<label class="row small mt-10 gap-8"><input type="checkbox" id="edOngoing" ${s.end == null ? 'checked' : ''} class="box-22"> Sover stadig</label>` : ''}
    ${edWakeNote(s)}
    <div class="err" id="edErr">${esc(ed.err)}</div>
    <div class="actions"><button class="btn ghost" data-act="edClose">Annullér</button><button class="btn primary" data-act="edSave">Gem</button></div>
    ${ed.id ? '<button class="btn danger block mt-10" data-act="edDel">Slet registrering</button>' : ''}</div>`;
}
// Arket for en opvågning. flags fra wakeSheetFlags (editor-rules.js); suggest = forslag til sluttid ('' = intet).
export function wakeHTML(wk, night, { canOpen, canUpHere, suggest }) {
  const { k, orig, w, err, delArm } = wk,
    title = orig != null ? 'Ret opvågning' : 'Tilføj opvågning';
  return `<button class="back" data-act="edClose" aria-label="Luk"></button>
  <div class="card" role="dialog" aria-label="${title}"><div class="grab"></div>
    <h2 class="mb-2">${title}</h2>
    <p class="sub small mt-0 mr-2 mb-0 ml-2">Nattesøvn fra ${dayLabel(k).toLowerCase()} kl. ${fmtTime(night.start)}</p>
    <div class="field">Vågnede${dtPicker('wkStart', w.start)}</div>
    <div class="field">Sov igen${dtPicker('wkEnd', w.end ?? w.start, w.end == null)}</div>
    ${suggest ? `<p class="suggest">${suggest}</p>` : ''}
    ${canOpen ? `<label class="row small mt-10 gap-8"><input type="checkbox" id="wkOpen" ${w.end == null ? 'checked' : ''} class="box-22"> Stadig vågen</label>` : ''}
    <label class="srow sheetrow"><span>Amning</span><input type="checkbox" class="switch" id="wkFeedCb" ${w.feed ? 'checked' : ''}></label>
    <label class="srow sheetrow"><span>Faldt selv til ro<small class="shint">uden at vi greb ind</small></span><input type="checkbox" class="switch" id="wkSelfCb" ${w.self ? 'checked' : ''}></label>
    <div class="err" id="wkErr">${esc(err)}</div>
    ${canUpHere ? `<button class="link block mt-10" data-act="wkUpHere">Han sov ikke igen · op for dagen kl. ${fmtTime(orig)} ›</button>` : ''}
    <div class="actions"><button class="btn ghost" data-act="edClose">Annullér</button><button class="btn primary" data-act="wkSave">Gem</button></div>
    ${orig != null ? `<button class="btn danger block mt-10" data-act="wkDel">${delArm ? 'Tryk igen for at slette' : 'Slet opvågning'}</button>` : ''}</div>`;
}

// Bekræftelse af noget, der fjerner data: hvad der sker, i klar tekst. Knappen, der fjerner, er slået fra det
// første øjeblik (data-arm), så et dobbelttryk ikke kan bekræfte ved et uheld.
export function confirmHTML({ title, text, keep, keepAct, ok, okAct }) {
  return `<button class="back" data-act="${keepAct}" aria-label="Luk"></button>
  <div class="card" role="alertdialog" aria-label="${esc(title)}"><div class="grab"></div><h2>${esc(title)}</h2>
    <p class="confirm-text">${text}</p>
    <p class="sub small mt-6 mr-2 mb-0 ml-2">Kan gendannes under Indstillinger → Seneste ændringer.</p>
    <div class="actions"><button class="btn ghost" data-act="${keepAct}">${esc(keep)}</button><button class="btn danger" data-act="${okAct}" data-arm>${esc(ok)}</button></div></div>`;
}
