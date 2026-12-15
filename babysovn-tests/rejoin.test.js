const {JSDOM,fs,makeFB,B,js,html,device,sleep,openAll,ST,H,M,key,hhmm,ok,reset,family,put,setSettings,flush,until,sess,done}=require('./harness');
(async()=>{
 console.log('1b. Mislykket genforbindelse beholder koden');
 reset();const {A,code}=await family();
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://x.test/'});const w=dom.window;w.scrollTo=()=>{};
 w.__fb=makeFB('uD');w.__fb.fs.getDoc=async()=>{throw {code:'permission-denied'}};w.localStorage.setItem('babysovn:family',code);
 w.eval('(async()=>{'+js+'})()');
 // Vent på forbind-skærmen i stedet for en fast tid (genforbindelsen kører i flere trin)
 const shown=await until(()=>{const i=w.document.getElementById('obCode');return !!i&&i.value.replace(/-/g,'')===code;},3000);
 const inp=w.document.getElementById('obCode');
 ok('viser forbind-skærm med koden udfyldt',shown,inp&&inp.value);
 ok('koden er stadig gemt på telefonen',w.localStorage.getItem('babysovn:family')===code);
 done();})();
