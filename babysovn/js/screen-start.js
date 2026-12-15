// Startskærmen for en ny telefon: opret familie eller forbind med en familiekode.
import { S, ui } from './state.js';
import { esc, fmtCode, normCode } from './util.js';

export function renderGate() {
  if (S.phase === 'loading') return `<div class="onb"><h1>Babysøvn</h1><p class="sub">Starter…</p></div>`;
  if (S.phase === 'setup')
    return `<div class="onb"><h1>Babysøvn</h1><div class="card section"><h2>Appen mangler sin database</h2><p class="m-0">Indsæt jeres Firebase-oplysninger i filen <b>firebase-config.js</b> og læg filerne op igen. Se trin 2 i VEJLEDNING.md.</p></div></div>`;
  if (S.phase === 'error')
    return `<div class="onb"><h1>Babysøvn</h1><div class="card section"><h2>Appen kunne ikke starte</h2><p class="m-0">${esc(S.err)}</p><button class="btn primary block mt-14" data-act="reload">Prøv igen</button></div></div>`;
  const pre = normCode(new URLSearchParams(location.search).get('kode')) || S.lastCode || '';
  return `<div class="onb"><h1>Babysøvn</h1><p class="sub mt-6">Forbind jeres telefoner, så I begge kan registrere, og alt synkroniseres med det samme.</p>
  ${
    pre
      ? ''
      : `<div class="card section"><h2>Første telefon</h2><label class="field mt-0">Barnets navn<input id="obName" placeholder="Fx Alma" autocomplete="off"></label><label class="field">Invitationskode<input id="obInvite" value="${esc(ui.invite || '')}" placeholder="INV-XXXX-XXXX" autocomplete="off" autocapitalize="characters"></label><p class="sub small mt-6 mr-2 mb-0 ml-2">Du får koden af den, der har givet dig adgang til appen.</p>
    <button class="btn primary block mt-14" data-act="create" ${ui.busy ? 'disabled' : ''}>Opret familie</button>
    <label class="btn ghost block filebtn mt-8"><input type="file" id="obRestore" accept=".csv,text/csv,text/plain" hidden ${ui.busy ? 'disabled' : ''}>Opret familie fra sikkerhedskopi</label></div>
  <div class="divider">eller</div>`
  }
  <div class="card ${pre ? 'section' : ''}"><h2>Din partner har allerede oprettet</h2><label class="field mt-0">Familiekode<input id="obCode" value="${esc(fmtCode(pre))}" placeholder="ABCD-EFGH-JKLM" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
    <button class="btn ${pre ? 'primary' : ''} block mt-14" data-act="join" ${ui.busy ? 'disabled' : ''}>Deltag</button></div>
  <div class="err">${esc(S.err)}</div></div>`;
}
