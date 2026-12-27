// Website only: connects two-device play to Firebase (free plan). Loaded when somebody chooses "Another device".
// These settings are public by design, every visitor's browser needs them. What protects the matches is firestore.rules.
const V='13.5.1',B=`https://www.gstatic.com/firebasejs/${V}/firebase-`;
const CONFIG={apiKey:'AIzaSyA-Zt8NrxISX8PzAZ1vo4qPiHb75bjfch8',authDomain:'battle-of-the-gods-68b64.firebaseapp.com',projectId:'battle-of-the-gods-68b64',appId:'1:950357628903:web:5da03e90d89f83fbed0f42'};
const slow=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error('too slow')),ms))]);
// the other player's text is shown on this screen, so anything that could be page code is removed
const clean=v=>typeof v==='string'?v.replace(/[<>&"`]/g,'').slice(0,200):Array.isArray(v)?v.map(clean):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[clean(k),clean(x)])):v;
const read=r=>{const d=clean(JSON.parse(r.d));return{...d,status:r.status,seq:r.seq,toks:r.toks,names:(d.names||[]).map(n=>String(n).slice(0,16))}};
export async function open(){
  const[A,U,F]=await slow(Promise.all(['app','auth','firestore'].map(m=>import(B+m+'.js'))),20000);
  const app=A.getApps()[0]||A.initializeApp(CONFIG),auth=U.initializeAuth(app,{persistence:[U.indexedDBLocalPersistence,U.browserLocalPersistence,U.inMemoryPersistence]});
  await slow(auth.authStateReady(),10000);const uid=(auth.currentUser||(await slow(U.signInAnonymously(auth),15000)).user).uid,db=F.getFirestore(app);
  // Moves are sent and checked with short separate requests. Some phones (Safari on iPhone) hold back data on Firebase's one
  // long-lived connection, so that connection is only used as a shortcut, never as the only way a move can arrive.
  const base=`https://firestore.googleapis.com/v1/projects/${CONFIG.projectId}/databases/(default)/documents`,name=p=>`projects/${CONFIG.projectId}/databases/(default)/documents/${p}`,
    bad=(code,m)=>Object.assign(new Error(m||code),{code}),
    call=async(url,o={})=>{let r;const t=await slow(auth.currentUser.getIdToken(),10000);try{r=await fetch(url,{cache:'no-store',...o,headers:{authorization:'Bearer '+t,...o.headers},signal:AbortSignal.timeout?.(9000)})}catch{throw bad('unavailable')}
      if(r.status===404)return null;if(r.status===403)throw bad('permission-denied');if(!r.ok)throw bad('unavailable','server '+r.status);return r.json()},
    plain=f=>({status:f.status.stringValue,seq:+f.seq.integerValue,toks:f.toks.arrayValue.values.map(v=>v.stringValue),d:f.d.stringValue}),
    snapOf=r=>({exists:!!r,data:()=>read(r),metadata:{fromCache:false}});
  let sent=null; // tells the open match that this device's own move has gone out
  const doc=path=>{const ref=F.doc(db,path),fetchRec=async()=>{const r=await call(base+'/'+path);return r&&plain(r.fields)},get=async()=>snapOf(await fetchRec()),
    write=d=>call(base+':commit',{method:'POST',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({writes:[{update:{name:name(path),fields:{status:{stringValue:d.status},seq:{integerValue:d.seq},toks:{arrayValue:{values:d.toks.map(t=>({stringValue:t}))}},turn:{integerValue:d.G?.turn===1?1:0},quit:{integerValue:d.last?.quit?d.last.side:-1},d:{stringValue:JSON.stringify({...d,status:undefined,seq:undefined,toks:undefined})}}},updateTransforms:[{fieldPath:'at',setToServerValue:'REQUEST_TIME'}]}]})});
    return{get,delete:()=>call(base+'/'+path,{method:'DELETE'}),acquire:async()=>({acquired:true}),
      async set(d){try{await write(d);sent?.(path,d)}catch(e){if(e?.code!=='permission-denied'||!d.G)throw e;
        // refused: either this exact record already arrived, or the other player wrote first
        const s=await get().catch(()=>null);if(!s?.exists)throw e;const n=s.data();if(!n.toks.includes(uid))throw e;if(n.seq===d.seq&&JSON.stringify(n.G)===JSON.stringify(clean(d.G)))return void sent?.(path,d);
        if(d.last?.quit&&n.status==='play')return write({...n,status:'over',seq:n.seq+1,last:d.last,G:{...n.G,win:d.G.win}});
        if(d.last?.quit&&n.status==='over')return;throw e}},
      onSnapshot(f,fail){let top=-1,pushed=-1,fast=0,held=false,mine=false,off=false,timer=0,busy=false,since=Date.now();
        const give=r=>{if(off)return;if(!r){f(snapOf(null));return}if(r.seq<top)return;if(r.seq>top)since=Date.now();top=r.seq;const s=snapOf(r),d=s.data();mine=d.status==='play'&&d.toks[d.G?.turn]===uid;f(s)},
          // while waiting for the other player: every 2 seconds, 1.5 if the connection is held back, 5 once it has proved quick;
          // every 10 on your own turn or after 3 quiet minutes
          next=()=>{clearTimeout(timer);if(!off)timer=setTimeout(look,mine||Date.now()-since>18e4?10000:held?1500:fast>2?5000:2000)},
          look=async()=>{if(off||busy)return;if(document.hidden)return next();busy=true;try{const r=await fetchRec();if(!r)give(null);else if(r.seq>top){const q=r.seq;give(r);setTimeout(()=>{if(pushed<q){held=true;fast=0}},1000)}}catch{}busy=false;next()},
          seen=()=>{if(!document.hidden)look()};
        const own=(p,d)=>{if(p!==path||d.seq<top)return;top=Math.max(top,d.seq);since=Date.now();mine=d.status==='play'&&d.toks[d.G?.turn]===uid;next()};sent=own;
        const stop=F.onSnapshot(ref,s=>{if(s.metadata.fromCache&&!s.exists())return;if(!s.exists())return give(null);const r=s.data();if(r.seq>top){fast++;held=false}pushed=Math.max(pushed,r.seq);give(r);next()},e=>{if(top<0&&e?.code==='permission-denied')fail(e)});
        document.addEventListener('visibilitychange',seen);addEventListener('online',seen);look();
        return()=>{off=true;if(sent===own)sent=null;clearTimeout(timer);stop();document.removeEventListener('visibilitychange',seen);removeEventListener('online',seen)}}}};
  return{uid,doc}}
