import { addDays, dayLabel, dayStart, dm, fmtTime, keyOf, pad, round5, step5, todayKey } from './util.js';

// Tidsvælger med hjul for dag, time og minut i 5-minutters trin.
// Telefonernes egne vælgere viser altid hvert minut, så appen har sin egen.
// Feltet gemmer værdien (ms) i data-v; readDt(id) læser den.

const ITEM = 40; // højde pr. linje i hjulet (px)

function fieldLabel(ts) {
  const k = keyOf(ts),
    tk = todayKey();
  const d = k === tk ? 'I dag' : k === addDays(tk, -1) ? 'I går' : `${dayLabel(k)} ${dm(k)}`;
  return `${d} · ${fmtTime(ts)}`;
}

// Et tidsfelt med −5/+5 på hver side. Et tryk på feltet åbner hjulvælgeren.
export function dtPicker(id, ts, disabled) {
  const val = ts != null ? ts : Math.min(round5(Date.now()), Date.now());
  const dis = disabled ? ' disabled' : '';
  return `<div class="dt"><button type="button" class="nudge" data-act="nudge" data-t="${id}" data-d="-5" aria-label="5 minutter tidligere"${dis}>−5</button>
    <button type="button" class="dtf" id="${id}" data-act="pick5" data-t="${id}" data-v="${val}"${dis}>${fieldLabel(val)}</button>
    <button type="button" class="nudge" data-act="nudge" data-t="${id}" data-d="5" aria-label="5 minutter senere"${dis}>+5</button></div>`;
}

export function readDt(id) {
  const el = document.getElementById(id);
  if (!el) return null;
  const v = +el.dataset.v;
  return Number.isFinite(v) ? v : null;
}

function setDt(id, ts) {
  const el = document.getElementById(id);
  if (!el) return;
  el.dataset.v = String(ts);
  el.textContent = fieldLabel(ts);
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// −5/+5: første tryk runder til nærmeste hele 5 minutter i den retning.
export function nudge(id, dir) {
  const el = document.getElementById(id);
  if (!el || el.disabled) return;
  setDt(id, step5(readDt(id) ?? Date.now(), dir));
}

let current = null; // { id, el }

function wheel(name, opts, sel) {
  return `<div class="wheel" data-w="${name}" data-sel="${sel}" tabindex="0" aria-label="${name === 'd' ? 'Dag' : name === 'h' ? 'Time' : 'Minut'}">
    <div class="wpad"></div>${opts.map((o, i) => `<div class="wopt${i === sel ? ' on' : ''}" data-act="pkOpt" data-i="${i}" data-v="${o.v}">${o.l}</div>`).join('')}<div class="wpad"></div></div>`;
}

export function openPicker(id) {
  const field = document.getElementById(id);
  if (!field || field.disabled) return;
  const v = readDt(id) ?? Date.now();
  const d = new Date(v),
    vk = keyOf(v),
    tk = todayKey();
  const days = [];
  for (let k = addDays(vk, -3); k <= addDays(vk, 3) && k <= tk; k = addDays(k, 1)) days.push(k);
  if (!days.includes(vk)) days.push(vk);
  const dOpts = days.map(k => ({
    v: k,
    l: k === tk ? 'I dag' : k === addDays(tk, -1) ? 'I går' : `${dayLabel(k)} ${dm(k)}`,
  }));
  const hOpts = Array.from({ length: 24 }, (_, h) => ({ v: h, l: pad(h) }));
  // Alle minutter, så tiden kan sættes på minuttet (−5/+5 ved siden af går stadig i hele 5 minutter).
  const mOpts = Array.from({ length: 60 }, (_, m) => ({ v: m, l: pad(m) }));
  const label = (field.closest('.field') && field.closest('.field').firstChild.textContent.trim()) || 'Tidspunkt';
  let el = document.getElementById('picker');
  if (!el) {
    el = document.createElement('div');
    el.id = 'picker';
    el.className = 'sheet picker';
    document.body.appendChild(el);
  }
  el.innerHTML = `<button class="back" data-act="pkCancel" aria-label="Luk"></button>
    <div class="card" role="dialog" aria-label="${label}"><div class="grab"></div><h2>${label}</h2>
      <div class="wheels"><div class="wband"></div>
        ${wheel('d', dOpts, days.indexOf(vk))}${wheel('h', hOpts, d.getHours())}${wheel('m', mOpts, d.getMinutes())}
      </div>
      <div class="actions"><button class="btn ghost" data-act="pkCancel">Annullér</button><button class="btn primary" data-act="pkDone">Færdig</button></div></div>`;
  el.hidden = false;
  current = { id, el };
  el.querySelectorAll('.wheel').forEach(w => {
    w.scrollTop = +w.dataset.sel * ITEM;
    let t = null;
    w.addEventListener('scroll', () => {
      clearTimeout(t);
      t = setTimeout(() => selectIndex(w, Math.round(w.scrollTop / ITEM), false), 80);
    });
  });
}

function selectIndex(w, i, scroll) {
  const opts = w.querySelectorAll('.wopt');
  i = Math.max(0, Math.min(opts.length - 1, i));
  w.dataset.sel = String(i);
  opts.forEach((o, j) => o.classList.toggle('on', j === i));
  if (scroll) w.scrollTo ? w.scrollTo({ top: i * ITEM, behavior: 'smooth' }) : (w.scrollTop = i * ITEM);
}

export function pickOption(opt) {
  selectIndex(opt.closest('.wheel'), +opt.dataset.i, true);
}

export function closePicker(apply) {
  if (!current) return;
  const { id, el } = current;
  if (apply) {
    const get = n => {
      const w = el.querySelector(`.wheel[data-w="${n}"]`);
      return w.querySelectorAll('.wopt')[+w.dataset.sel].dataset.v;
    };
    const k = get('d'),
      h = +get('h'),
      m = +get('m');
    const d = new Date(dayStart(k));
    d.setHours(h, m, 0, 0);
    setDt(id, d.getTime());
  }
  el.hidden = true;
  el.innerHTML = '';
  current = null;
}
