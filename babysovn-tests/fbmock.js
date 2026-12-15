const store=window.__STORE=window.__STORE||{docs:new Map(Object.entries(window.__SEED||{})),listeners:new Set()};
const DEL={__del:true};
function merge(t,s){for(const[k,v]of Object.entries(s)){if(v===DEL)delete t[k];else if(v&&v.__arrU)t[k]=[...new Set([...(t[k]||[]),...v.__arrU])];else if(v&&v.__arrR)t[k]=(t[k]||[]).filter(x=>!v.__arrR.includes(x));else if(v&&typeof v==='object'&&!Array.isArray(v)){t[k]=t[k]&&typeof t[k]==='object'?t[k]:{};merge(t[k],v)}else t[k]=JSON.parse(JSON.stringify(v))}return t}
const notify=()=>store.listeners.forEach(l=>setTimeout(l,0));
export const initializeApp=(c,name)=>({name:name||'[DEFAULT]'});export const getAuth=app=>({__admin:!!(app&&app.name==='admin')});
export const onAuthStateChanged=(a,cb)=>{if(a&&a.__admin)return globalThis.__adminAuth(cb);setTimeout(()=>cb({uid:'u1'}),0);};export const signInAnonymously=async()=>{};
export const initializeFirestore=()=>({});export const persistentLocalCache=()=>({});export const persistentMultipleTabManager=()=>({});export const getFirestore=()=>({});
export const doc=(a,...p)=>{const base=a&&a.__col?a.path:a&&a.__doc?a.__doc:'';const path=[base,...p].filter(Boolean).join('/');return{__doc:path,id:p[p.length-1]};};
export const collection=(r,...n)=>({__col:true,path:[r&&r.__doc,...n].filter(Boolean).join('/')});export const query=(c,w)=>({...c,w});export const where=(f,op,v)=>({f,v});
export const deleteField=()=>DEL;export const arrayUnion=(...x)=>({__arrU:x});export const arrayRemove=(...x)=>({__arrR:x});
export const setDoc=async(r,d,o)=>{store.docs.set(r.__doc,merge(o&&o.merge?JSON.parse(JSON.stringify(store.docs.get(r.__doc)||{})):{},d));notify()};
export const updateDoc=async(r,d)=>{const cur=JSON.parse(JSON.stringify(store.docs.get(r.__doc)||{}));for(const[k,v]of Object.entries(d)){if(k.includes('.')){const[a,b]=k.split('.');cur[a]=cur[a]||{};if(v===DEL)delete cur[a][b];else cur[a][b]=JSON.parse(JSON.stringify(v));}else merge(cur,{[k]:v});}store.docs.set(r.__doc,cur);notify()};
export const getDocsFromServer=async col=>{const pre=col.path+'/';const docs=[];for(const[p,d]of store.docs)if(p.startsWith(pre)&&!p.slice(pre.length).includes('/'))docs.push({id:p.slice(pre.length),data:()=>JSON.parse(JSON.stringify(d))});return{forEach:f=>docs.forEach(f),docs}};
export const writeBatch=()=>{const ops=[];return{set:(r,d,m)=>ops.push(['s',r,d,m]),update:(r,d)=>ops.push(['s',r,d,{merge:true}]),delete:r=>ops.push(['d',r]),commit:async()=>{for(const[o,r,d,m]of ops){if(o==='s')store.docs.set(r.__doc,m&&m.merge?merge(JSON.parse(JSON.stringify(store.docs.get(r.__doc)||{})),d):JSON.parse(JSON.stringify(d)));else store.docs.delete(r.__doc);}notify()}}};
export const getDocs=col=>getDocsFromServer(col);
export const getDoc=async r=>{const d=store.docs.get(r.__doc);return{exists:()=>!!d,data:()=>d}};
export const onSnapshot=(ref,a,b)=>{const next=typeof a==='function'?a:b;const fire=()=>{if(ref.__doc){const d=store.docs.get(ref.__doc);next({exists:()=>!!d,data:()=>JSON.parse(JSON.stringify(d)),metadata:{fromCache:false}})}else{const pre=ref.path+'/';const docs=[];for(const[p,d]of store.docs)if(p.startsWith(pre)&&!p.slice(pre.length).includes('/')&&(!ref.w||d[ref.w.f]>=ref.w.v))docs.push({id:p.slice(pre.length),data:()=>JSON.parse(JSON.stringify(d))});next({forEach:f=>docs.forEach(f),metadata:{hasPendingWrites:false,fromCache:false}})}};store.listeners.add(fire);setTimeout(fire,0);return()=>store.listeners.delete(fire)};

// Transaktion som den rigtige Firebase: køres igen, hvis et læst dokument er ændret i mellemtiden.
export const runTransaction=async(db,fn)=>{for(let a=0;a<5;a++){const w=[],read=new Map();const tx={get:async r=>{await new Promise(x=>setTimeout(x,0));const d=store.docs.get(r.__doc);read.set(r.__doc,JSON.stringify(d));return{exists:()=>!!d,data:()=>JSON.parse(JSON.stringify(d))}},set:(r,d,o)=>{w.push([r,d,o])}};const res=await fn(tx);if([...read].some(([p,v])=>JSON.stringify(store.docs.get(p))!==v))continue;for(const[r,d,o]of w)await setDoc(r,d,o);return res;}throw{code:'aborted'};};

// Adminpanel: Google-login (testkonto) og sletning
const __G=globalThis.__ADMINAUTH=globalThis.__ADMINAUTH||{user:null,cbs:[]};// delt mellem modulerne (app, auth, firestore)
export class GoogleAuthProvider{}
export const signInWithPopup=async()=>{__G.user={uid:'admin1',email:'admin@test.dk',isAnonymous:false};for(const cb of __G.cbs)cb(__G.user);return{user:__G.user};};
export const signInWithRedirect=signInWithPopup;
export const getRedirectResult=async()=>null;
export const signOut=async()=>{__G.user=null;for(const cb of __G.cbs)cb(null);};
export const deleteDoc=async r=>{store.docs.delete(r.__doc);};
globalThis.__adminAuth=cb=>{__G.cbs.push(cb);setTimeout(()=>cb(__G.user),0);};
