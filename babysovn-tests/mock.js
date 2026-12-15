// Minimal in-memory Firestore/Auth mock shared across "devices"
const store = globalThis.__STORE || (globalThis.__STORE = { docs: new Map(), listeners: new Set() });
const DEL = { __del: true };
function deepMerge(t, s) { for (const [k, v] of Object.entries(s)) { if (v === DEL) delete t[k]; else if (v && typeof v === 'object' && !Array.isArray(v) && !v.__arrU && !v.__arrR) { t[k] = (t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) ? t[k] : {}; deepMerge(t[k], v); } else if (v && v.__arrU) { t[k] = Array.from(new Set([...(t[k] || []), ...v.__arrU])); } else if (v && v.__arrR) { t[k] = (t[k] || []).filter(x => !v.__arrR.includes(x)); } else t[k] = JSON.parse(JSON.stringify(v)); } return t; }
function notify() { for (const l of store.listeners) l(); }
module.exports = function makeFB(uid) {
  const fs = {
    doc: (a, b, c) => { if (typeof a === 'object' && a.__col) return { __doc: a.path + '/' + b, id: b }; return { __doc: b + '/' + c, id: c }; },
    collection: (ref, name) => ({ __col: true, path: ref.__doc + '/' + name }),
    query: (col, w) => ({ __col: true, path: col.path, w }),
    where: (f, op, v) => ({ f, op, v }),
    deleteField: () => DEL, arrayUnion: (...x) => ({ __arrU: x }), arrayRemove: (...x) => ({ __arrR: x }),
    initializeFirestore: () => ({}), persistentLocalCache: () => ({}), persistentMultipleTabManager: () => ({}), getFirestore: () => ({}),
    // Transaktion som den rigtige Firebase: læs serverens aktuelle data, saml skrivningerne, og gem dem samlet.
    // Er et læst dokument ændret i mellemtiden (fx af den anden telefon), køres transaktionen igen med de nye data.
    runTransaction: async function (db, fn) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const w = [], read = new Map();
        const tx = { get: async ref => { await new Promise(r => setTimeout(r, 0)); const d = store.docs.get(ref.__doc); read.set(ref.__doc, JSON.stringify(d)); return { exists: () => !!d, data: () => JSON.parse(JSON.stringify(d)) }; }, set: (ref, data, opt) => { w.push([ref, data, opt]); } };
        const r = await fn(tx);
        if ([...read].some(([p, v]) => JSON.stringify(store.docs.get(p)) !== v)) continue; // ændret imens: prøv igen
        for (const [ref, data, opt] of w) await this.setDoc(ref, data, opt);
        return r;
      }
      throw { code: 'aborted' };
    },
    setDoc: async (ref, data, opt) => { const cur = opt && opt.merge ? (store.docs.get(ref.__doc) || {}) : {}; store.docs.set(ref.__doc, deepMerge(JSON.parse(JSON.stringify(cur)), data)); notify(); },
    updateDoc: async (ref, data) => { const cur = store.docs.get(ref.__doc); if (!cur) throw { code: 'not-found' }; const d = JSON.parse(JSON.stringify(cur));
      for (const [k, v] of Object.entries(data)) { if (k.includes('.')) { const [a, b] = k.split('.'); d[a] = d[a] || {}; if (v === DEL) delete d[a][b]; else d[a][b] = v; } else deepMerge(d, { [k]: v }); }
      if (data.settings) d.settings = JSON.parse(JSON.stringify(data.settings));
      store.docs.set(ref.__doc, d); notify(); },
    getDocs: async col => fs.getDocsFromServer(col),
    getDocsFromServer: async col => { const pre = col.path + '/'; const docs = []; for (const [p, d] of store.docs) if (p.startsWith(pre) && !p.slice(pre.length).includes('/')) docs.push({ id: p.slice(pre.length), data: () => JSON.parse(JSON.stringify(d)) }); return { forEach: f => docs.forEach(f), docs, size: docs.length }; },
    writeBatch: () => { const ops = []; return { set: (r, d, o) => ops.push(['set', r, d, o]), update: (r, d) => ops.push(['upd', r, d]), delete: r => ops.push(['del', r]), commit: async () => { for (const [op, r, d, o] of ops) { if (op === 'set') store.docs.set(r.__doc, o && o.merge ? deepMerge(JSON.parse(JSON.stringify(store.docs.get(r.__doc) || {})), d) : JSON.parse(JSON.stringify(d))); else if (op === 'upd') { const cur = store.docs.get(r.__doc); if (!cur) throw { code: 'not-found' }; store.docs.set(r.__doc, { ...JSON.parse(JSON.stringify(cur)), ...JSON.parse(JSON.stringify(d)) }); } else store.docs.delete(r.__doc); } notify(); } }; },
    getDoc: async ref => { const d = store.docs.get(ref.__doc); return { exists: () => !!d, data: () => d, metadata: { fromCache: false } }; },
    onSnapshot: (ref, a, b, c) => { const opts = typeof a === 'object' && !(a instanceof Function) ? a : null; const next = opts ? b : a;
      // store.cacheFirst: som den rigtige Firebase med en gemt kopi på telefonen. Første svar kommer fra kopien
      // (fromCache: true); et svar fra serveren med uændrede data kommer kun med includeMetadataChanges.
      let fromCache = !!store.cacheFirst;
      const fire = () => { if (ref.__doc) { const d = store.docs.get(ref.__doc); next({ exists: () => !!d, data: () => JSON.parse(JSON.stringify(d)), metadata: { fromCache } }); fromCache = false; }
        else { const pre = ref.path + '/'; const docs = []; for (const [p, d] of store.docs) { if (p.startsWith(pre) && !p.slice(pre.length).includes('/')) { if (ref.w && !(d[ref.w.f] >= ref.w.v)) continue; docs.push({ id: p.slice(pre.length), data: () => JSON.parse(JSON.stringify(d)) }); } }
          next({ forEach: f => docs.forEach(f), metadata: { hasPendingWrites: false, fromCache: false } }); } };
      const l = () => setTimeout(fire, 0); store.listeners.add(l); setTimeout(fire, 0);
      if (store.cacheFirst && ref.__doc && opts && opts.includeMetadataChanges) setTimeout(fire, 30); // serveren bekræfter
      return () => store.listeners.delete(l); }
  };
  const authM = { getAuth: () => ({}), onAuthStateChanged: (a, cb) => setTimeout(() => cb({ uid }), 0), signInAnonymously: async () => {} };
  const appM = { initializeApp: () => ({}) };
  return { fs, authM, appM };
};
