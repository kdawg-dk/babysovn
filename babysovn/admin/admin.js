// Adminpanel for Babysøvn: invitationer, familier og enheder. Kræver login med den Google-konto, der står som admin
// i firestore.rules. Bruger sin egen Firebase-forbindelse ('admin'), så et Google-login her ikke erstatter appens
// anonyme login på samme telefon. Viser ikke søvndata.
import { firebaseConfig } from '../firebase-config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const [appM, authM, fs] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
const app = appM.initializeApp(firebaseConfig, 'admin'),
  auth = authM.getAuth(app),
  db = fs.getFirestore(app);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtCode = c => String(c).replace(/(.{4})(?=.)/g, '$1-');
const fmtDate = t => (t ? new Date(t).toLocaleString('da-DK', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
const APP_URL = new URL('../', location.href).href;
const DAY = 864e5;
let invites = [],
  families = [];

// Invitationskode: INV-XXXX-XXXX uden tegn, der kan forveksles (0/O, 1/I/L).
function newInviteCode() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
    r = crypto.getRandomValues(new Uint8Array(8));
  const x = [...r].map(n => A[n % A.length]).join('');
  return `INV-${x.slice(0, 4)}-${x.slice(4)}`;
}
function mailLink(inv) {
  const body = `Hej\n\nDu er inviteret til Babysøvn – appen til at registrere søvn.\n\n1. Åbn ${APP_URL} på din telefon (gerne "Føj til hjemmeskærm").\n2. Skriv barnets navn og invitationskoden: ${inv.code}\n3. Tryk "Opret familie".\n\nKoden kan kun bruges én gang. Vil din partner også bruge appen, deler I familiekoden inde i appen.\n`;
  return `mailto:${encodeURIComponent(inv.email || '')}?subject=${encodeURIComponent('Invitation til Babysøvn')}&body=${encodeURIComponent(body)}`;
}
function showErr(e) {
  $('err').textContent = e
    ? e.code === 'permission-denied'
      ? `Ingen adgang: kontoen ${auth.currentUser && auth.currentUser.email} står ikke som admin i firestore.rules (isAdmin).`
      : `Fejl: ${e.message || e.code || e}`
    : '';
}

async function load() {
  showErr('');
  try {
    const [iv, fm] = await Promise.all([fs.getDocs(fs.collection(db, 'invites')), fs.getDocs(fs.collection(db, 'families'))]);
    invites = [];
    iv.forEach(d => invites.push({ code: d.id, ...d.data() }));
    families = [];
    fm.forEach(d => families.push({ fid: d.id, ...d.data() }));
    invites.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    families.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch (e) {
    showErr(e);
  }
  draw();
}

function draw() {
  const famName = fid => {
    const f = families.find(x => x.fid === fid);
    return f ? (f.settings && f.settings.name) || 'uden navn' : 'slettet';
  };
  $('invites').innerHTML =
    invites
      .map(i => {
        const st = i.revoked ? '<span class="tag bad">trukket tilbage</span>' : i.used ? `<span class="tag ok">brugt ${fmtDate(i.usedAt)} · ${esc(famName(i.family))}</span>` : '<span class="tag">ubrugt</span>';
        const acts = !i.used && !i.revoked ? `<p class="row" style="margin:6px 0 0"><a class="btn" href="${mailLink(i)}">Send mail</a><button data-copy="${esc(i.code)}">Kopiér kode</button><button class="danger" data-revoke="${esc(i.code)}">Træk tilbage</button></p>` : '';
        return `<div class="item"><span class="code">${esc(i.code)}</span>${st}<p class="sub">${esc(i.note || '')}${i.email ? ` · ${esc(i.email)}` : ''} · oprettet ${fmtDate(i.createdAt)}</p>${acts}</div>`;
      })
      .join('') || '<p class="sub">Ingen invitationer endnu.</p>';
  const famHtml = f => {
    const devs = Object.entries(f.devices || {}).filter(([uid]) => (f.members || []).includes(uid));
    const inv = invites.find(i => i.code === f.invite);
    const origin = f.invite ? `inviteret med ${esc(f.invite)}${inv && inv.note ? ` (${esc(inv.note)})` : ''}` : f.rotatedFrom ? `ny kode for ${esc(fmtCode(f.rotatedFrom))}` : 'oprettet før invitationer';
    const last = Math.max(0, ...devs.map(([, d]) => d.lastSeen || 0));
    return `<div class="item"><span class="code">${esc(fmtCode(f.fid))}</span><span class="tag">${esc((f.settings && f.settings.name) || 'uden navn')}</span>
      <p class="sub">Oprettet ${fmtDate(f.createdAt)} · ${origin} · sidst aktiv ${fmtDate(last)}</p>
      ${devs.map(([uid, d]) => `<div class="dev"><span>${esc(d.os || 'Enhed')} · ${esc(d.app || '')} · sidst set ${fmtDate(d.lastSeen)}</span><button class="danger" data-dev="${esc(f.fid)}|${esc(uid)}">Fjern fra listen</button></div>`).join('') || '<p class="sub">Ingen enheder.</p>'}
      <p class="row" style="margin:6px 0 0"><button class="danger" data-del="${esc(f.fid)}">Slet familie</button></p></div>`;
  };
  $('families').innerHTML = families.filter(f => !f.closed).map(famHtml).join('') || '<p class="sub">Ingen familier.</p>';
  $('closed').innerHTML =
    families
      .filter(f => f.closed)
      .map(f => `<div class="item"><span class="code">${esc(fmtCode(f.fid))}</span><p class="row" style="margin:6px 0 0"><button class="danger" data-del="${esc(f.fid)}">Ryd op</button></p></div>`)
      .join('') || '<p class="sub">Ingen.</p>';
}

async function createInvite() {
  const inv = { code: newInviteCode(), note: $('invNote').value.trim(), email: $('invEmail').value.trim(), createdAt: Date.now(), used: false, revoked: false };
  try {
    const { code, ...data } = inv;
    await fs.setDoc(fs.doc(db, 'invites', code), data);
    $('invNote').value = $('invEmail').value = '';
    $('invNew').innerHTML = `<p style="margin:12px 0 4px">Ny invitation: <span class="code">${esc(inv.code)}</span></p><p class="row"><a class="btn primary" href="${mailLink(inv)}">Send mail</a><button data-copy="${esc(inv.code)}">Kopiér kode</button></p>`;
    await load();
  } catch (e) {
    showErr(e);
  }
}
// Sletter familiens dage efter dato (uden at læse dem) fra 2 år før oprettelsen til i morgen, og derefter familien.
async function deleteFamily(fid) {
  const f = families.find(x => x.fid === fid);
  if (!f || prompt(`Slet familien ${fmtCode(fid)}${f.settings && f.settings.name ? ` (${f.settings.name})` : ''} og alle dens data?\nSkriv familiekoden for at bekræfte:`)?.replace(/[^A-Za-z0-9]/g, '').toUpperCase() !== fid.toUpperCase()) return;
  try {
    const from = (f.createdAt || Date.now()) - 730 * DAY,
      keys = [];
    for (let t = from; t <= Date.now() + 2 * DAY; t += DAY) {
      const d = new Date(t);
      keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
    for (let i = 0; i < keys.length; i += 200) {
      const b = fs.writeBatch(db);
      for (const k of keys.slice(i, i + 200)) {
        b.delete(fs.doc(db, 'families', fid, 'days', k));
        b.delete(fs.doc(db, 'families', fid, 'history', k)); // ændringshistorikken (efter dato)
      }
      $('err').textContent = `Sletter … ${Math.min(i + 200, keys.length)} af ${keys.length} dage`;
      await b.commit();
    }
    const b = fs.writeBatch(db);
    b.delete(fs.doc(db, 'families', fid));
    await b.commit();
    $('err').textContent = '';
    await load();
  } catch (e) {
    showErr(e);
  }
}
async function removeDevice(fid, uid) {
  if (!confirm('Fjern enheden fra listen?\n\nEn telefon, der stadig har familiekoden, forbinder sig selv igen, næste gang appen åbnes. Skal den lukkes ude, skal familien skifte kode (Indstillinger → Forbundne enheder → Skift familiekode).')) return;
  try {
    await fs.updateDoc(fs.doc(db, 'families', fid), { members: fs.arrayRemove(uid), [`devices.${uid}`]: fs.deleteField() });
    await load();
  } catch (e) {
    showErr(e);
  }
}

document.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.id === 'login')
    authM.signInWithPopup(auth, new authM.GoogleAuthProvider()).catch(err => {
      if (err && /popup/.test(err.code || '')) authM.signInWithRedirect(auth, new authM.GoogleAuthProvider());
      else showErr(err);
    });
  else if (t.id === 'logout') authM.signOut(auth);
  else if (t.id === 'reload') load();
  else if (t.id === 'invCreate') createInvite();
  else if (t.dataset.copy) {
    try {
      await navigator.clipboard.writeText(t.dataset.copy);
      t.textContent = 'Kopieret';
    } catch {
      prompt('Kopiér koden:', t.dataset.copy);
    }
  } else if (t.dataset.revoke) {
    if (!confirm(`Træk invitationen ${t.dataset.revoke} tilbage?`)) return;
    try {
      await fs.updateDoc(fs.doc(db, 'invites', t.dataset.revoke), { revoked: true });
      await load();
    } catch (err) {
      showErr(err);
    }
  } else if (t.dataset.del) deleteFamily(t.dataset.del);
  else if (t.dataset.dev) removeDevice(...t.dataset.dev.split('|'));
});

authM.getRedirectResult(auth).catch(() => {});
authM.onAuthStateChanged(auth, u => {
  const ok = u && !u.isAnonymous;
  $('who').textContent = ok ? `Logget ind som ${u.email}` : 'Ikke logget ind.';
  $('out').classList.toggle('hidden', !!ok);
  $('in').classList.toggle('hidden', !ok);
  if (ok) load();
});
