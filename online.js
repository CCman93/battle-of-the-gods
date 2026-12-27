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
  const doc=path=>{const ref=F.doc(db,path),snap=s=>({exists:s.exists(),data:()=>read(s.data()),metadata:s.metadata}),
    write=d=>F.setDoc(ref,{status:d.status,seq:d.seq,toks:d.toks,turn:d.G?.turn===1?1:0,quit:d.last?.quit?d.last.side:-1,at:F.serverTimestamp(),d:JSON.stringify({...d,status:undefined,seq:undefined,toks:undefined})}),
    get=async()=>snap(await F.getDocFromServer(ref));
    return{get,delete:()=>F.deleteDoc(ref),acquire:async()=>({acquired:true}),
      async set(d){try{await write(d)}catch(e){if(e?.code!=='permission-denied'||!d.G)throw e;
        // refused: either this exact record already arrived, or the other player wrote first
        const s=await get().catch(()=>null);if(!s?.exists)throw e;const n=s.data();if(!n.toks.includes(uid))throw e;if(n.seq===d.seq&&JSON.stringify(n.G)===JSON.stringify(clean(d.G)))return;
        if(d.last?.quit&&n.status==='play')return write({...n,status:'over',seq:n.seq+1,last:d.last,G:{...n.G,win:d.G.win}});
        if(d.last?.quit&&n.status==='over')return;throw e}},
      // only what the server has confirmed, never this device's own unconfirmed write
      onSnapshot:(f,bad)=>F.onSnapshot(ref,{includeMetadataChanges:true},s=>{if(!s.metadata.hasPendingWrites)f(snap(s))},bad)}};
  return{uid,doc}}
