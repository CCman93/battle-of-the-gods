// Website only: connects two-device play to Firebase (free plan). Loaded when somebody chooses "Another device".
// These settings are public by design, every visitor's browser needs them. What protects the matches is firestore.rules.
const V='13.5.1',B=`https://www.gstatic.com/firebasejs/${V}/firebase-`;
const CONFIG={apiKey:'AIzaSyA-Zt8NrxISX8PzAZ1vo4qPiHb75bjfch8',authDomain:'battle-of-the-gods-68b64.firebaseapp.com',projectId:'battle-of-the-gods-68b64',appId:'1:950357628903:web:5da03e90d89f83fbed0f42'};
const slow=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error('too slow')),ms))]);
// the other player's text is shown on this screen, so anything that could be page code is removed
const clean=v=>typeof v==='string'?v.replace(/[<>&"`]/g,'').slice(0,200):Array.isArray(v)?v.map(clean):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[clean(k),clean(x)])):v;
const read=r=>{const d=clean(JSON.parse(r.d));return{...d,status:r.status,seq:r.seq,toks:r.toks,at:r.at?.toMillis?.()??(+r.at||0),names:(d.names||[]).map(n=>String(n).slice(0,16))}};
export async function open(){
  const[A,U,F]=await slow(Promise.all(['app','auth','firestore'].map(m=>import(B+m+'.js'))),20000);
  const app=A.getApps()[0]||A.initializeApp(CONFIG),auth=U.initializeAuth(app,{persistence:[U.indexedDBLocalPersistence,U.browserLocalPersistence,U.inMemoryPersistence],popupRedirectResolver:U.browserPopupRedirectResolver});
  await slow(auth.authStateReady(),10000);let uid=(auth.currentUser||(await slow(U.signInAnonymously(auth),15000)).user).uid,db=F.getFirestore(app);
  // Moves are sent and checked with short separate requests. Some phones (Safari on iPhone) hold back data on Firebase's one
  // long-lived connection, so that connection is only used as a shortcut, never as the only way a move can arrive.
  const base=`https://firestore.googleapis.com/v1/projects/${CONFIG.projectId}/databases/(default)/documents`,name=p=>`projects/${CONFIG.projectId}/databases/(default)/documents/${p}`,
    bad=(code,m)=>Object.assign(new Error(m||code),{code}),
    call=async(url,o={})=>{let r;const t=await slow(auth.currentUser.getIdToken(),10000);try{r=await fetch(url,{cache:'no-store',...o,headers:{authorization:'Bearer '+t,...o.headers},signal:AbortSignal.timeout?.(9000)})}catch{throw bad('unavailable')}
      if(r.status===404)return null;if(r.status===403)throw bad('permission-denied');if(!r.ok)throw bad('unavailable','server '+r.status);return r.json()},
    plain=f=>({status:f.status.stringValue,seq:+f.seq.integerValue,toks:f.toks.arrayValue.values.map(v=>v.stringValue),at:Date.parse(f.at?.timestampValue)||0,d:f.d.stringValue}),
    snapOf=r=>({exists:!!r,data:()=>read(r),metadata:{fromCache:false}});
  // how far the server's clock is ahead of this device's, so both players see the same time left
  let ahead=null;const tell=t=>{t=Date.parse(t);if(t)ahead=t-Date.now();return t||Date.now()};
  let sent=null; // tells the open match that this device's own move has gone out
  const doc=path=>{const ref=F.doc(db,path),fetchRec=async()=>{if(ahead===null&&path.startsWith('matches/'))await call(base+':batchGet',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({documents:[name(path)]})}).then(r=>tell(r?.[0]?.readTime),()=>{});const r=await call(base+'/'+path);return r&&plain(r.fields)},get=async()=>snapOf(await fetchRec()),
    write=d=>call(base+':commit',{method:'POST',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({writes:[{update:{name:name(path),fields:{status:{stringValue:d.status},seq:{integerValue:d.seq},toks:{arrayValue:{values:d.toks.map(t=>({stringValue:t}))}},turn:{integerValue:d.G?.turn===1?1:0},quit:{integerValue:d.last?.quit?d.last.side:-1},d:{stringValue:JSON.stringify({...d,status:undefined,seq:undefined,toks:undefined})}}},updateTransforms:[{fieldPath:'at',setToServerValue:'REQUEST_TIME'}]}]})});
    return{get,delete:()=>call(base+'/'+path,{method:'DELETE'}),acquire:async()=>({acquired:true}),
      async set(d){try{const r=await write(d);sent?.(path,d);return tell(r?.commitTime)}catch(e){if(e?.code!=='permission-denied'||!d.G)throw e;
        // refused: either this exact record already arrived, or the other player wrote first
        const s=await get().catch(()=>null);if(!s?.exists)throw e;const n=s.data();if(!n.toks.includes(uid))throw e;if(n.seq===d.seq&&JSON.stringify(n.G)===JSON.stringify(clean(d.G))){sent?.(path,d);return n.at}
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
  // one record at a time, with the server's own clock on it
  const str=v=>({stringValue:v}),commit=w=>call(base+':commit',{method:'POST',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({writes:[w]})}),
    record=(path,fields)=>commit({update:{name:name(path),fields},updateTransforms:[{fieldPath:'at',setToServerValue:'REQUEST_TIME'}]}),gone=path=>call(base+'/'+path,{method:'DELETE'}),
    parse=v=>{try{const d=clean(JSON.parse(v));return d&&typeof d==='object'?d:{}}catch{return{}}};
  // The lobby: a small note for every board with a free half. It drops off the list after 30 minutes, whether or not its host is still there
  const FRESH=30*6e4,lobby={
    put:(id,d)=>record('lobby/'+id,{host:str(uid),d:str(JSON.stringify(d))}),drop:id=>gone('lobby/'+id),
    async list(){const q={from:[{collectionId:'lobby'}],orderBy:[{field:{fieldPath:'at'},direction:'DESCENDING'}],limit:20};
      if(ahead!==null)q.where={fieldFilter:{field:{fieldPath:'at'},op:'GREATER_THAN',value:{timestampValue:new Date(Date.now()+ahead-FRESH).toISOString()}}};
      const r=await call(base+':runQuery',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({structuredQuery:q})})||[],now=Date.parse(r[0]?.readTime);if(now)ahead=now-Date.now();const out=[];
      for(const x of r){const f=x.document?.fields;if(!f)continue;const id=x.document.name.split('/').pop(),age=now-Date.parse(f.at.timestampValue);if(age>FRESH){if(age>FRESH+6e4)gone('lobby/'+id).catch(()=>{});continue}out.push({...parse(f.d.stringValue),id,mine:f.host.stringValue===uid,age})}
      return out}};
  // Google sign-in. The game keeps the name the player types, never the one on their Google account or their email
  const isIn=()=>!!auth.currentUser?.providerData?.some(p=>p.providerId==='google.com'),fresh=async()=>{uid=auth.currentUser.uid;await auth.currentUser.getIdToken(true)};
  const account={isIn,
    // called straight from a click, so the browser lets the Google window open. A first sign-in keeps this device's seat in its matches
    async signIn(){const g=new U.GoogleAuthProvider();g.setCustomParameters({prompt:'select_account'});try{await(auth.currentUser?.isAnonymous?U.linkWithPopup(auth.currentUser,g):U.signInWithPopup(auth,g))}
      catch(e){const c=e?.code==='auth/credential-already-in-use'&&U.GoogleAuthProvider.credentialFromError(e);if(!c)throw e;await U.signInWithCredential(auth,c)}await fresh()},
    async signOut(){await U.signOut(auth);await U.signInAnonymously(auth);uid=auth.currentUser.uid},
    async load(){const r=await call(base+'/players/'+uid);return r?parse(r.fields.d.stringValue):null},
    save:d=>record('players/'+uid,{d:str(JSON.stringify(d))}),wipe:()=>gone('players/'+uid)};
  return{get uid(){return uid},now:()=>Date.now()+(ahead||0),doc,lobby,account}}
