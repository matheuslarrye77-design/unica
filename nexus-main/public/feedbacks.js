const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ini=n=>String(n||'').split(' ').filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'??';
const COL=['#ece6ff','#ffe3ef','#dff4ff','#fff0d6','#dff7ee','#f3e4ff','#ffe9e0','#e3ecff'];
const colOf=n=>COL[[...String(n||'')].reduce((a,c)=>a+c.charCodeAt(0),0)%COL.length];
const I=(p,s=16)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const P={play:'<path d="M7 4.5v15l13-7.5z" fill="currentColor" stroke="none"/>',pause:'<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',aud:'<path d="M4 10v4M8 6v12M12 3v18M16 8v8M20 11v2"/>',reply:'<path d="M5 4v7a3 3 0 0 0 3 3h11M15 10l4 4-4 4"/>',chev:'<path d="m6 9 6 6 6-6"/>',smile:'<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',send:'<path d="M21 3 3 10l7 3 3 7z"/><path d="m10 13 11-10"/>'};
const EMOJI_RE=/\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*/gu;
function emojiSrc(emoji){
  const raw=[...emoji].map(ch=>(ch.codePointAt(0)||0).toString(16)).join('-');
  const code=emoji.includes('\u200D')?raw:raw.replace(/-fe0f/g,'');
  return `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/${code}.svg`;
}
function emojiImg(emoji){return `<img class="em" src="${emojiSrc(emoji)}" alt="${esc(emoji)}" draggable="false">`}
const FMT=t=>esc(t).replace(/(^|\s)(@[\p{L}\p{N}_]+)/gu,'$1<span class="mn">$2</span>').replace(EMOJI_RE,emoji=>emojiImg(emoji));
const HEART='<path d="M12 21s-8-5.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 11-8 11z"/>';
const IC={clip:'<path d="m21 11-9 9a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8l8.3-8.3"/>',stk:'<path d="M15 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h7l8-8V6a3 3 0 0 0-3-3zM13 21v-4a4 4 0 0 1 4-4h4M8.5 9h.01M13.5 9h.01M8 13.5a3 3 0 0 0 3 1"/>',gif:'<rect x="2.5" y="5" width="19" height="14" rx="3.5"/><path d="M9 10.5a2 2 0 1 0 0 3v-1.5H8M13 10v4M16 14v-4h3M16 12h2"/>',mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',stop:'<rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/>',dots:'<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>',mark:'<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>',trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'};
const hhmm=()=>{const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const mmss=s=>{s=Math.max(0,Math.round(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const size=b=>b<1048576?Math.max(1,Math.round(b/1024))+' KB':(b/1048576).toFixed(1)+' MB';
let tt;function toast(t,undo){
  const el=$('toast');el.innerHTML=esc(t)+(undo?'<button type="button" id="undo">Desfazer</button>':'');
  el.classList.toggle('act',!!undo);el.classList.add('show');
  if(undo)$('undo').onclick=undo;
  clearTimeout(tt);tt=setTimeout(()=>el.classList.remove('show'),undo?5000:2000);
}
function person(){
  try{
    const saved=JSON.parse(localStorage.getItem('unica-user')||'null');
    if(saved&&saved.id&&saved.name) return {id:String(saved.id), name:String(saved.name)};
  }catch(_){}
  if(localStorage.getItem('unica-demo-profile')==='helena') return {id:'helena', name:'Helena Duarte'};
  return {id:'1', name:'Matheus Larrie'};
}
const who=person();
const ME=who.name;
const MY_ID=who.id;
const mineOf=item=>item&&(item.authorId?item.authorId===MY_ID:item.a===ME);
function apiHeaders(){
  const headers={'Content-Type':'application/json'};
  const demo=localStorage.getItem('unica-demo-profile');
  if(demo==='helena'||demo==='matheus') headers['x-unica-demo']=demo;
  return headers;
}
const scroller=()=>$('feed');
const atBottom=(m=140)=>{const el=scroller(); if(!el) return true; return el.scrollTop+el.clientHeight>=el.scrollHeight-m};
const toBottom=(smooth=true)=>{const el=scroller(); if(el) el.scrollTo({top:el.scrollHeight, behavior:smooth?'smooth':'auto'})};

let msgs=[];
let nid=1;
const SAVED_KEY='unica-feedbacks-saved';
let savedSet=new Set();
try{const saved=JSON.parse(localStorage.getItem(SAVED_KEY)||'[]'); if(Array.isArray(saved)) savedSet=new Set(saved)}catch(_){}
function rememberSaved(){try{localStorage.setItem(SAVED_KEY, JSON.stringify([...savedSet]))}catch(_){}}
function hydrate(m){
  m.mine=mineOf(m);
  m.open=false; m.replying=false; m.editing=false;
  m.media=Array.isArray(m.media)?m.media:[];
  m.rx=m.rx||{};
  m.saved=savedSet.has(m.id);
  m.rep=(Array.isArray(m.rep)?m.rep:[]).map(reply=>{
    reply.media=Array.isArray(reply.media)?reply.media:[];
    reply.rx=reply.rx||{};
    reply.editing=false;
    reply.kids=(Array.isArray(reply.kids)?reply.kids:[]).map(kid=>({media:[],rx:{},kids:[],...kid,editing:false}));
    return reply;
  });
  return m;
}
function stripReply(reply){
  const out={id:reply.id||('r'+(nid++)), authorId:reply.authorId||MY_ID, a:reply.a||ME, time:reply.time||'', text:reply.text||'', media:reply.media||[], rx:reply.rx||{}, kids:(reply.kids||[]).map(stripReply)};
  if(reply.sticker) out.sticker=reply.sticker;
  if(reply.gif) out.gif=reply.gif;
  if(reply.edited) out.edited=true;
  return out;
}
function stripMsg(message){
  const out={id:message.id, authorId:message.authorId||MY_ID, a:message.a||ME, text:message.text||'', media:message.media||[], rx:message.rx||{}, rep:(message.rep||[]).map(stripReply)};
  if(message.edited) out.edited=true;
  if(message.sticker) out.sticker=message.sticker;
  if(message.gif) out.gif=message.gif;
  if(message.poll) out.poll={q:message.poll.q, options:(message.poll.options||[]).map(option=>({id:option.id, label:option.label, votes:[...(option.votes||[])]}))};
  return out;
}
let pushTimer=0, pushing=false, due=false, serverSnap='', revision=0;
const pendingIds=new Set(), droppedIds=new Set();
const hold=id=>{const key=String(id); droppedIds.delete(key); pendingIds.add(key)};
const dropId=id=>{const key=String(id); pendingIds.delete(key); droppedIds.add(key)};
function walkReplies(list, visit){(list||[]).forEach(item=>{visit(item); walkReplies(item.kids, visit)})}
function mergeReplyTree(local, remote){
  const remoteList=(remote||[]).filter(item=>!droppedIds.has(String(item.id)));
  const localList=local||[];
  const remoteIds=new Set(remoteList.map(item=>String(item.id)));
  const merged=remoteList.map(item=>{
    const mine=localList.find(reply=>String(reply.id)===String(item.id));
    return mine?{...item, kids:mergeReplyTree(mine.kids, item.kids)}:item;
  });
  localList.forEach(item=>{if(!remoteIds.has(String(item.id))&&pendingIds.has(String(item.id))) merged.push(item)});
  return merged;
}
function schedulePush(){
  due=true;
  const rev=++revision;
  clearTimeout(pushTimer);
  pushTimer=setTimeout(()=>{due=false; void push(rev)}, 280);
}
async function push(rev){
  pushing=true;
  try{
    const response=await fetch('/api/feedbacks',{method:'PUT', credentials:'include', headers:apiHeaders(), body:JSON.stringify({messages:msgs.map(stripMsg), announcement:bb})});
    if(!response.ok){toast('Não foi possível guardar'); return}
    const data=await response.json();
    if(rev!==revision) return;
    serverSnap=JSON.stringify(data.messages||[]);
    if(data.announcement){bb=data.announcement; drawBanner()}
  }catch(_){toast('Não foi possível guardar')}
  finally{pushing=false}
}
function applyServer(data, scroll){
  const remote=data.messages||[];
  const present=new Set();
  remote.forEach(message=>{
    present.add(String(message.id));
    walkReplies(message.rep, item=>present.add(String(item.id)));
  });
  for(const id of [...pendingIds]) if(present.has(id)) pendingIds.delete(id);
  for(const id of [...droppedIds]) if(!present.has(id)) droppedIds.delete(id);
  const localById=new Map(msgs.map(message=>[message.id, message]));
  const remoteIds=new Set(remote.map(message=>message.id));
  const merged=[];
  remote.forEach(message=>{
    if(droppedIds.has(String(message.id))) return;
    const local=localById.get(message.id);
    const next=local?{...message, rep:mergeReplyTree(local.rep, message.rep)}:message;
    const hydrated=hydrate(next);
    if(local){hydrated.open=local.open; hydrated.replying=local.replying; hydrated.editing=local.editing}
    merged.push(hydrated);
  });
  msgs.forEach(message=>{if(!remoteIds.has(message.id)&&pendingIds.has(String(message.id))) merged.push(message)});
  merged.sort((left,right)=>left.id-right.id);
  msgs=merged;
  nid=msgs.reduce((max,message)=>Math.max(max, Number(message.id)||0), 0)+1;
  drawAll(); updSaved();
  if(scroll) toBottom(false);
}
async function pull(){
  if(due||pushing) return;
  const rev=revision;
  if(document.querySelector('.rcomp,[data-medit],[data-redit]')) return;
  if(rec&&rec.state==='recording') return;
  try{
    const response=await fetch('/api/feedbacks',{credentials:'include', headers:apiHeaders()});
    if(!response.ok||rev!==revision||due||pushing) return;
    const data=await response.json();
    const next=JSON.stringify(data.messages||[]);
    if(next!==serverSnap){serverSnap=next; applyServer(data, atBottom())}
    if(data.announcement){
      const same=JSON.stringify(data.announcement)===JSON.stringify(bb);
      bb=data.announcement;
      if(!same) drawBanner();
    }
  }catch(_){}
}
const byId=id=>msgs.find(m=>m.id===id);

const audios={},rates={};
function wave(seed,n=36){let h=0;for(const c of String(seed))h=(h*31+c.charCodeAt(0))>>>0;return Array.from({length:n},()=>{h=(h*1664525+1013904223)>>>0;return 6+(h>>>24)%22})}
function audHTML(url,dur){return `<div class="ap" data-au="${esc(url)}"><button type="button" class="plb" data-play aria-label="Reproduzir">${I(P.play,17)}</button><div class="wv" data-seek>${wave(url).map(h=>`<i style="height:${h}px"></i>`).join('')}</div><span class="t">${mmss(dur)}</span><button type="button" class="spd" data-spd aria-label="Velocidade">1x</button></div>`}
function getAudio(url){
  if(audios[url])return audios[url];
  const a=new Audio(url);audios[url]=a;a.preload='metadata';
  a.onloadedmetadata=()=>paintAp(url);
  a.ontimeupdate=()=>paintAp(url);
  a.onended=()=>{a.currentTime=0;paintAp(url);setPlay(url,false)};
  return a;
}
function paintAp(url){
  const a=audios[url];document.querySelectorAll('.ap').forEach(ap=>{
    if(ap.dataset.au!==url)return;
    const bars=ap.querySelectorAll('.wv i'),n=a.duration?Math.round((a.currentTime/a.duration)*bars.length):0;
    bars.forEach((b,i)=>b.classList.toggle('on',i<n));
    const shown=(a.paused&&a.currentTime===0)?a.duration:a.currentTime;
    if(isFinite(shown))ap.querySelector('.t').textContent=mmss(shown);
  });
}
function setPlay(url,on){document.querySelectorAll('.ap').forEach(ap=>{if(ap.dataset.au===url)ap.querySelector('[data-play]').innerHTML=I(on?P.pause:P.play,17)})}
function hydrateAudio(root=document){root.querySelectorAll('.ap').forEach(ap=>{const a=getAudio(ap.dataset.au);paintAp(ap.dataset.au);setPlay(ap.dataset.au,!a.paused);const r=rates[ap.dataset.au]||1;ap.querySelector('[data-spd]').textContent=(r===1?'1':String(r))+'x'})}
function mediaHTML(media){
  const imgs=(media||[]).filter(m=>m.kind==='img'),out=[];
  if(imgs.length)out.push(`<div class="imgs n${Math.min(imgs.length,2)}">${imgs.map((m,i)=>`<button type="button" data-gal="${i}" aria-label="Ampliar foto ${i+1}"><img src="${m.url}" alt="Foto ${i+1}"></button>`).join('')}</div>`);
  (media||[]).filter(m=>m.kind==='vid').forEach(m=>out.push(`<div class="vid"><video src="${m.url}" controls preload="metadata"></video></div>`));
  (media||[]).filter(m=>m.kind==='aud').forEach(m=>out.push(audHTML(m.url,m.dur||0)));
  return out.length?`<div class="media">${out.join('')}</div>`:'';
}

const QUICK=['👍','❤️','😍','👏','🔥','🎉','😂','🥰'];
const EMO='😀😃😄😁😆😅😂🤣😊😇🙂😉😍🥰😘😋😎🤩🥳😏😌😴🤔🤗😮😢😭😤🥺😱👍👎🙌🙏💪👀✨💜💙💚💛🧡💯✅⭐🌟🏆🎁🚀🤝👋🤞✌️👌🎶☕🌈'.match(/\p{Extended_Pictographic}(\uFE0F)?/gu);
$('quick').innerHTML=QUICK.map(e=>`<button type="button" data-e="${e}">${emojiImg(e)}</button>`).join('');
$('eg').innerHTML=EMO.map(e=>`<button type="button" data-e="${e}">${emojiImg(e)}</button>`).join('');
const MAXCHIPS=6,showAll=new Set();
function rxHTML(t,key){
  const ems=Object.keys(t.rx||{}).filter(e=>t.rx[e].length);
  if(key.includes('.')){
    const h=t.rx['❤️']||[],mineH=h.includes(ME),others=ems.filter(e=>e!=='❤️'),open=pkKey===key&&$('pk').classList.contains('open');
    return `<div class="rx rr" data-key="${key}">
      <button type="button" class="act like ${mineH?'on':''}" data-r="❤️" aria-label="Curtir" aria-pressed="${mineH}">${I(HEART,15)}<span>${h.length}</span></button>
      <button type="button" class="act" data-reply data-top="${key.split('.')[1]}" data-mention="${esc(t.a)}">${I(P.reply,15)}Responder</button>
      ${others.map(e=>`<button type="button" class="chip sm ${t.rx[e].includes(ME)?'mine':''}" data-r="${e}" title="${esc(t.rx[e].join(', '))}">${emojiImg(e)}<b>${t.rx[e].length}</b></button>`).join('')}
      <button type="button" class="act ico ${open?'on':''}" data-add aria-label="Reagir">${I(P.smile,15)}</button>
      <button type="button" class="act ico" data-rmore aria-label="Mais ações">${I(IC.dots,15)}</button></div>`;
  }
  const all=showAll.has(key),list=all?ems:ems.slice(0,MAXCHIPS),extra=ems.length-MAXCHIPS;
  return `<div class="rx" data-key="${key}">
    ${list.map(e=>`<button type="button" class="chip ${t.rx[e].includes(ME)?'mine':''}" data-r="${e}" title="${esc(t.rx[e].join(', '))}" aria-label="${e} ${t.rx[e].length}">${emojiImg(e)}<b>${t.rx[e].length}</b></button>`).join('')}
    ${extra>0?`<button type="button" class="chip more" data-more>${all?'Menos':'+'+extra}</button>`:''}
    <button type="button" class="add ${pkKey===key&&$('pk').classList.contains('open')?'on':''}" data-add aria-label="Adicionar reação">${I(P.smile,16)}</button>
    <span class="sp"></span>
    <button type="button" class="act ico ${t.saved?'sv':''}" data-save aria-label="${t.saved?'Remover dos salvos':'Salvar mensagem'}" aria-pressed="${!!t.saved}" title="${t.saved?'Remover dos salvos':'Salvar'}">${I(IC.mark,16)}</button>
    <button type="button" class="act ico" data-mmore aria-label="Mais ações" title="Mais ações">${I(IC.dots,16)}</button></div>`;
}
function find(key){const a=key.split('.').map(Number),m=byId(a[0]);if(!m||a.length===1)return m;const r=m.rep[a[1]];return a.length===2?r:r&&r.kids[a[2]]}
function getR(m,path){const a=path.split('.').map(Number);return a.length===1?m.rep[a[0]]:m.rep[a[0]].kids[a[1]]}
function listOf(m,path){const a=path.split('.').map(Number);return a.length===1?m.rep:m.rep[a[0]].kids}
function updateRx(key,popEmoji){
  const el=document.querySelector(`.rx[data-key="${key}"]`);if(!el)return;
  const found=find(key); if(!found) return;
  el.outerHTML=rxHTML(found,key);
  if(popEmoji){const c=document.querySelector(`.rx[data-key="${key}"] [data-r="${popEmoji}"]`);c&&c.classList.add('pop')}
}
function toggleReact(t,e){if(!t)return; t.rx=t.rx||{}; const l=(t.rx[e]=t.rx[e]||[]),i=l.indexOf(ME);i>=0?l.splice(i,1):l.push(ME);if(!l.length)delete t.rx[e]; schedulePush()}

function replyHTML(r,path,m,nested){
  const mine=mineOf(r),key=m.id+'.'+path;
  const body=r.editing
    ?`<textarea class="redit" data-redit rows="2" maxlength="500">${esc(r.text||'')}</textarea><div class="edb"><button type="button" class="eb" data-rcancel>Cancelar</button><button type="button" class="eb pri" data-rsave>Salvar</button></div>`
    :`${r.text?`<p class="tx">${FMT(r.text)}</p>`:''}`;
  return `<div class="rp${nested?' nested':''}" data-path="${path}"><span class="av" style="--c:${colOf(r.a)}">${esc(ini(r.a))}</span>
    <div class="rcol"><div class="rbub${mine?' mine':''}"><div class="rh"><b>${esc(r.a)}</b><time>${esc(r.time||'')}</time>${r.edited?'<span class="edtag">editado</span>':''}</div>
      ${body}
      ${stickerHTML(r.sticker)}
      ${gifHTML(r.gif)}
      ${r.media&&r.media.length?mediaHTML(r.media):''}
    </div>${rxHTML(r,key)}</div></div>`;
}
function composerHTML(m){
  return `<div class="rcomp" data-id="${m.id}"><div class="rpend" data-rpend></div>
    <div class="rbar">
      <button type="button" class="ri rhide" data-rclip aria-label="Anexar foto, vídeo ou áudio">${I(IC.clip,18)}</button>
      <button type="button" class="ri rhide" data-rpk="e" aria-label="Emojis">${I(P.smile,18)}</button>
      <button type="button" class="ri rhide" data-rpk="s" aria-label="Figurinhas">${I(IC.stk,18)}</button>
      <button type="button" class="ri rhide" data-rpk="g" aria-label="GIFs">${I(IC.gif,18)}</button>
      <span class="vsep rhide"></span>
      <input class="rhide" data-rin placeholder="Escreva uma resposta…" maxlength="500" aria-label="Resposta">
      <div class="rrec"><button type="button" class="trash" data-rtrash aria-label="Descartar gravação">${I(IC.trash,14)}</button><span class="dot"></span><span class="tm rtm">0:00</span><div class="wave">${Array.from({length:30},(_,i)=>`<i style="animation-delay:${(i%9)*.11}s"></i>`).join('')}</div></div>
      <button type="button" class="ri" data-rmic aria-label="Gravar áudio">${I(IC.mic,18)}</button>
      <button type="button" class="sb" data-rsend disabled aria-label="Enviar resposta">${I(P.send,16)}</button>
    </div></div>`;
}
function footHTML(m){
  const n=m.rep.reduce((s,r)=>s+1+(r.kids||[]).length,0);
  return `<div class="sep"></div>
    ${n?`<button type="button" class="lnk tg" data-tog aria-expanded="${m.open}"><span class="ln"></span>${m.open?'Ocultar respostas':'Ver todas as respostas ('+n+')'}</button>`:''}
    ${m.open&&n?`<div class="thread">${m.rep.map((r,ri)=>replyHTML(r,String(ri),m,false)+((r.kids||[]).length?`<div class="kids">${r.kids.map((k,ki)=>replyHTML(k,ri+'.'+ki,m,true)).join('')}</div>`:'')).join('')}</div>`:''}
    ${m.replying?composerHTML(m):`<div class="rrow"><button type="button" class="lnk" data-reply>${I(P.reply,16)}Responder</button></div>`}`;
}
function mtxHTML(m){
  if(m.editing)return `<textarea class="medit" data-medit rows="2" maxlength="1500">${esc(m.text||'')}</textarea><div class="edb"><button type="button" class="eb" data-mcancel>Cancelar</button><button type="button" class="eb pri" data-msave>Salvar</button></div>`;
  return m.text?`<p class="tx">${FMT(m.text)}${m.edited?'<span class="edtag">editado</span>':''}</p>`:'';
}
function drawMtx(m){
  const el=document.querySelector(`.msg[data-id="${m.id}"] [data-mtx]`);if(!el)return;
  el.innerHTML=mtxHTML(m);
  const ta=el.querySelector('[data-medit]');if(ta){ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length)}
}
function pollHTML(m){
  if(!m.poll) return '';
  const total=m.poll.options.reduce((sum,option)=>sum+(option.votes||[]).length,0);
  return `<div class="poll" data-poll><b class="q">${esc(m.poll.q)}</b>${m.poll.options.map(option=>{
    const count=(option.votes||[]).length;
    const pct=total?Math.round(count/total*100):0;
    const mine=(option.votes||[]).includes(ME);
    return `<button type="button" class="opt${mine?' on':''}" data-opt="${esc(option.id)}"><span style="width:${pct}%"></span><em>${esc(option.label)}</em><b>${count}</b></button>`;
  }).join('')}</div>`;
}
function stickerHTML(value){
  if(!value) return '';
  if(String(value).startsWith('/figurinhas/')) return `<img class="stki" src="${esc(value)}" alt="">`;
  return `<div class="stk">${emojiImg(value)}</div>`;
}
function gifHTML(gif){
  if(!gif) return '';
  if(gif.url) return `<img class="gifimg" src="${esc(gif.url)}" alt="${esc(gif.titulo||'GIF')}">`;
  return `<div class="gifb" style="--g:linear-gradient(135deg,${gif.cores||'#7c5cf5,#ec6fb0'})">${esc(gif.titulo||'')}</div>`;
}
function extrasHTML(m){
  return `${stickerHTML(m.sticker)}${gifHTML(m.gif)}${pollHTML(m)}`;
}
function msgHTML(m,fresh){
  return `<article class="msg${m.mine?' me':''}${fresh?' fresh':''}" data-id="${m.id}">
    <div class="row">${m.mine?'':`<span class="av" style="--c:${colOf(m.a)}">${esc(ini(m.a))}</span>`}
      <div class="mc">${m.mine?'':`<div class="mh"><b>${esc(m.a)}</b></div>`}
        <div data-mtx>${mtxHTML(m)}</div>${mediaHTML(m.media)}${extrasHTML(m)}${rxHTML(m,String(m.id))}
      </div></div>
    <div class="foot">${footHTML(m)}</div>
  </article>`;
}
let viewSaved=false;
function drawAll(){
  const list=viewSaved?msgs.filter(m=>m.saved):msgs;
  $('feed').innerHTML=list.length?list.map(m=>msgHTML(m)).join(''):(viewSaved
    ?`<div class="empty"><b>Nenhuma mensagem salva</b>Use o marcador de uma mensagem para guardá-la aqui.</div>`
    :`<div class="empty"><b>Nenhuma mensagem ainda</b>Envie a primeira mensagem, foto, vídeo ou áudio.</div>`);
  hydrateAudio($('feed'));
}
function updSaved(){const n=msgs.filter(m=>m.saved).length;$('cntSaved').textContent=n;$('cntSaved').classList.toggle('hide',!n);$('btnSaved').classList.toggle('on',viewSaved);$('btnSaved').setAttribute('aria-pressed',viewSaved)}
$('btnSaved').onclick=()=>{viewSaved=!viewSaved;updSaved();drawAll();scroller().scrollTop=0};
function toggleSave(m){
  m.saved=!m.saved;
  if(m.saved) savedSet.add(m.id); else savedSet.delete(m.id);
  rememberSaved(); updSaved();
  if(viewSaved&&!m.saved){drawAll()}else updateRx(String(m.id));
  toast(m.saved?'Mensagem salva':'Removida dos salvos');
}
function drawFoot(m){
  const el=document.querySelector(`.msg[data-id="${m.id}"] .foot`);if(!el)return;
  const old=el.querySelector('[data-rin]'),val=old?old.value:'',foc=!!old&&document.activeElement===old;
  el.innerHTML=footHTML(m);
  const inp=el.querySelector('[data-rin]');
  if(inp){inp.value=val;if(foc)inp.focus();drawRPend();if(rec&&rec.state==='recording'&&recTarget==='reply')setRec(true)}
  hydrateAudio(el);
}
function addMsg(m){
  const e=$('feed').querySelector('.empty');if(e)e.remove();
  $('feed').insertAdjacentHTML('beforeend',msgHTML(m,true));
  hydrateAudio($('feed').lastElementChild);
}

let pkKey=null,pkBtn=null;
function drawPk(){const t=find(pkKey); if(!t) return; document.querySelectorAll('#pk [data-e]').forEach(b=>b.classList.toggle('mine',((t.rx||{})[b.dataset.e]||[]).includes(ME)))}
function placePk(){
  if(!pkBtn||!document.body.contains(pkBtn))return;
  const r=pkBtn.getBoundingClientRect(),w=312;
  let left=Math.min(innerWidth-w-12,Math.max(12,r.left-8)),top=r.bottom+10;
  if(top+340>innerHeight)top=Math.max(12,r.top-348);
  $('pk').style.left=left+'px';$('pk').style.top=top+'px';
}
function openPk(btn,key){
  const was=$('pk').classList.contains('open')&&pkKey===key;
  closePk();if(was)return;
  pkKey=key;pkBtn=btn;btn.classList.add('on');drawPk();placePk();$('pk').classList.add('open');
}
function closePk(){$('pk').classList.remove('open');document.querySelectorAll('.add.on').forEach(b=>b.classList.remove('on'));pkKey=null;pkBtn=null}
$('pk').onclick=e=>{
  const b=e.target.closest('[data-e]');if(!b||!pkKey)return;
  const key=pkKey,t=find(key),em=b.dataset.e;
  if(!t)return;
  toggleReact(t,em);updateRx(key,t.rx[em]?em:null);drawPk();
  pkBtn=document.querySelector(`.rx[data-key="${key}"] [data-add]`);if(pkBtn)pkBtn.classList.add('on');
};
document.addEventListener('mousedown',e=>{
  if(!e.target.closest('#pk')&&!e.target.closest('[data-add]'))closePk();
  if(!e.target.closest('.tw')){$('menu').classList.remove('open');$('plus').classList.remove('on')}
  if(!e.target.closest('#rpk')&&!e.target.closest('[data-rpk]'))closeRpk();
  if(!e.target.closest('#rmenu')&&!e.target.closest('[data-rmore],[data-mmore]'))closeRmenu();
  if(e.target.closest('.rcomp,#rpk,#pk,#rmenu,[data-reply],[data-rpk]')) return;
  msgs.forEach(message=>{if(message.replying) closeComposer(message)});
});

let rd={mid:null,files:[],aud:null};
const updRSend=()=>{const b=document.querySelector('.rcomp [data-rsend]'),i=document.querySelector('.rcomp [data-rin]');if(b&&i)b.disabled=!(i.value.trim()||rd.files.length||rd.aud)};
function drawRPend(){
  const el=document.querySelector('.rcomp [data-rpend]');if(!el)return;
  const out=rd.files.map((p,i)=>{
    const th=p.kind==='img'?`<span class="th" style="background-image:url('${p.url}')"></span>`:p.kind==='vid'?`<span class="th"><video src="${p.url}#t=0.5" preload="metadata" muted></video></span>`:`<span class="th">${I(P.aud,19)}</span>`;
    return `<span class="pc" data-rview="${i}">${th}<span class="nm"><span>${esc(p.f.name)}</span><small>${p.kind==='img'?'Foto':p.kind==='vid'?'Vídeo':'Áudio'} · ${size(p.f.size)}</small></span><button type="button" data-rf="${i}" aria-label="Remover">×</button></span>`;
  });
  if(rd.aud)out.push(`<span class="pc" data-rview="a"><span class="th">${I(P.aud,19)}</span><span class="nm"><span>Áudio gravado</span><small>${mmss(rd.aud.dur)}</small></span><button type="button" data-ra aria-label="Remover">×</button></span>`);
  el.innerHTML=out.join('');updRSend();
}
function openComposer(m,mention,ri){
  const tag=mention&&mention!==ME?'@'+mention.split(' ')[0]+' ':'';
  if(m.replying){
    const i=document.querySelector(`.msg[data-id="${m.id}"] [data-rin]`);rd.ri=ri;
    if(i){if(tag&&!i.value.startsWith(tag))i.value=tag+i.value.replace(/^@\S+\s/,'');i.focus();i.setSelectionRange(i.value.length,i.value.length);updRSend()}
    return;
  }
  msgs.forEach(x=>{if(x.replying){x.replying=false;cancelRec();drawFoot(x)}});
  rd={mid:m.id,files:[],aud:null,ri};m.replying=true;if(m.rep.length)m.open=true;drawFoot(m);
  const i=document.querySelector(`.msg[data-id="${m.id}"] [data-rin]`);
  if(i){i.value=tag;i.focus();i.setSelectionRange(i.value.length,i.value.length);updRSend()}
  const c=document.querySelector(`.msg[data-id="${m.id}"] .rcomp`);c&&c.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function closeComposer(m){cancelRec();m.replying=false;rd={mid:null,files:[],aud:null};closeRpk();drawFoot(m)}
function hideReplies(m){m.open=false;if(m.replying)closeComposer(m);else drawFoot(m)}
function sendReply(m,extra={}){
  const i=document.querySelector(`.msg[data-id="${m.id}"] [data-rin]`),text=i?i.value.trim():'';
  const media=rd.mid===m.id?rd.files.map(p=>({kind:p.kind,url:p.url})):[];
  if(rd.mid===m.id&&rd.aud)media.push({kind:'aud',url:rd.aud.url,dur:rd.aud.dur});
  if(!text&&!media.length&&!extra.sticker&&!extra.gif)return;
  cancelRec();
  const obj={id:'r'+nid++, authorId:MY_ID, a:ME, time:hhmm(), text, media, rx:{}, kids:[], ...extra}, ri=rd.ri;
  hold(obj.id);
  if(ri!==undefined&&m.rep[ri])(m.rep[ri].kids=m.rep[ri].kids||[]).push(obj);else m.rep.push(obj);
  m.replying=false;m.open=true;rd={mid:null,files:[],aud:null};closeRpk();drawFoot(m);
  schedulePush();
}
function readData(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result||''));
    reader.onerror=()=>reject();
    reader.readAsDataURL(file);
  });
}
async function storeFile(file){
  const kind=file.type.startsWith('image/')?'img':file.type.startsWith('video/')?'vid':file.type.startsWith('audio/')?'aud':null;
  if(!kind){toast('Envie apenas fotos, vídeos ou áudios'); return null}
  if(file.size>900000){toast('Esse arquivo é grande demais para guardar'); return null}
  try{return {f:file, kind, url:await readData(file)}}catch(_){toast('Não foi possível ler o arquivo'); return null}
}
$('fRep').onchange=async e=>{
  for(const file of [...e.target.files]){const item=await storeFile(file); if(item) rd.files.push(item)}
  e.target.value=''; drawRPend();
};

const FIGS=[['Aplauso','/figurinhas/sticker-aplauso.png'],['Festa','/figurinhas/sticker-festa.png'],['Joinha','/figurinhas/sticker-joinha.png'],['Parabéns','/figurinhas/sticker-parabens.png'],['Risada','/figurinhas/sticker-risada.png'],['Surpresa','/figurinhas/sticker-surpresa.png'],['Vergonha','/figurinhas/sticker-vergonha.png'],['Desespero','/figurinhas/sticker-desespero.png']];
const GIFS=[['Parabéns!','#7c5cf5,#ec6fb0'],['Valeu!','#22b8a0,#3b82f6'],['Arrasou','#f2a33a,#e5484d'],['Palmas','#3b82f6,#7c5cf5'],['Boa!','#22b8a0,#84d05a'],['Uhuu!','#ec6fb0,#f2a33a']];
function figsHTML(attr){return `<div class="sg">${FIGS.map(([label,src])=>`<button type="button" ${attr}="${esc(src)}" aria-label="${esc(label)}"><img src="${src}" alt=""></button>`).join('')}</div>`}
function emojiGrid(attr){return `<div class="eg">${EMO.map(emoji=>`<button type="button" ${attr}="${emoji}">${emojiImg(emoji)}</button>`).join('')}</div>`}
async function buscarGifs(q){
  try{
    const response=await fetch('/api/gifs'+(q?`?q=${encodeURIComponent(q)}`:''),{credentials:'include', headers:apiHeaders()});
    if(response.ok){
      const data=await response.json();
      if(Array.isArray(data.gifs)&&data.gifs.length) return data.gifs.map(gif=>({titulo:gif.title||'GIF', url:gif.url, preview:gif.preview||gif.url}));
    }
  }catch(_){}
  const term=String(q||'').toLowerCase();
  return GIFS.filter(gif=>gif[0].toLowerCase().includes(term)).map(gif=>({titulo:gif[0],cores:gif[1]}));
}
function gifButtons(list){return list.length?list.map((gif,index)=>gif.url?`<button type="button" class="hasimg" data-gg="${index}"><img src="${esc(gif.preview||gif.url)}" alt="${esc(gif.titulo)}"></button>`:`<button type="button" data-gg="${index}" style="--g:linear-gradient(135deg,${gif.cores||'#7c5cf5,#ec6fb0'})">${esc(gif.titulo)}</button>`).join(''):'<p class="gn">Nenhum GIF encontrado</p>'}
let rpkM=null,rpkMode=null,toolFor='reply';
function placeFixed(el,btn,w){
  const r=btn.getBoundingClientRect(),h=el.offsetHeight;
  let left=Math.min(innerWidth-w-12,Math.max(12,r.left-8)),top=r.bottom+10;
  if(top+h>innerHeight-8)top=Math.max(12,r.top-h-10);
  el.style.left=left+'px';el.style.top=top+'px';
}
function closeRpk(){$('rpk').classList.remove('open');rpkM=null;rpkMode=null}
async function drawRGifs(){const r=await buscarGifs($('rgq').value.trim());$('rgg')._r=r;$('rgg').innerHTML=gifButtons(r)}
function fillRpk(mode){
  $('rpk').innerHTML=mode==='e'?emojiGrid('data-ee')
    :mode==='s'?figsHTML('data-ss')
    :`<input class="gq" id="rgq" placeholder="Buscar GIFs…" aria-label="Buscar GIFs"><div class="gg" id="rgg"></div>`;
}
function openRpk(btn,mode,m){
  const was=$('rpk').classList.contains('open')&&rpkMode===mode&&rpkM===m.id&&toolFor==='reply';
  closeRpk();closePk();closeRmenu();if(was)return;
  toolFor='reply';rpkM=m.id;rpkMode=mode;fillRpk(mode);
  placeFixed($('rpk'),btn,312);$('rpk').classList.add('open');
  if(mode==='g'){drawRGifs();$('rgq').oninput=drawRGifs;$('rgq').focus()}
}
function openMainTools(mode){
  const was=$('rpk').classList.contains('open')&&rpkMode===mode&&toolFor==='main';
  closeRpk();closePk();closeRmenu();if(was)return;
  toolFor='main';rpkM='main';rpkMode=mode;fillRpk(mode);
  placeFixed($('rpk'),$('plus'),mode==='g'?360:312);$('rpk').classList.add('open');
  if(mode==='g'){$('rpk').style.width='360px';drawRGifs();$('rgq').oninput=drawRGifs;$('rgq').focus()}
  else $('rpk').style.width='';
}
$('rpk').onclick=e=>{
  const ee=e.target.closest('[data-ee]');
  const ss=e.target.closest('[data-ss]');
  const gg=e.target.closest('[data-gg]');
  if(toolFor==='main'){
    if(ee){const i=$('in');i.setRangeText(ee.dataset.ee,i.selectionStart,i.selectionEnd,'end');i.focus();upd();return}
    if(ss){draft.sticker=ss.dataset.ss;closeRpk();drawPend();return}
    if(gg){draft.gif=$('rgg')._r[+gg.dataset.gg];closeRpk();drawPend()}
    return;
  }
  const m=byId(rpkM);if(!m)return;
  if(ee){const i=document.querySelector(`.msg[data-id="${m.id}"] [data-rin]`);if(i){i.setRangeText(ee.dataset.ee,i.selectionStart,i.selectionEnd,'end');i.focus();updRSend()}return}
  if(ss){closeRpk();sendReply(m,{sticker:ss.dataset.ss});return}
  if(gg){const g=$('rgg')._r[+gg.dataset.gg];closeRpk();sendReply(m,{gif:g})}
};

function closeRmenu(){$('rmenu').classList.remove('open')}
function delMsg(m){
  const i=msgs.indexOf(m); if(i<0) return; dropId(m.id); walkReplies(m.rep, item=>dropId(item.id)); msgs.splice(i,1);
  const el=document.querySelector(`.msg[data-id="${m.id}"]`);
  if(el){el.style.transition='opacity .22s,transform .22s';el.style.opacity='0';el.style.transform='scale(.96)'}
  setTimeout(()=>{drawAll();updSaved()},220);
  schedulePush();
  toast('Mensagem excluída',()=>{hold(m.id); walkReplies(m.rep, item=>hold(item.id)); msgs.splice(i,0,m);drawAll();updSaved();schedulePush();$('toast').classList.remove('show')});
}
function delReply(m,path){
  const arr=listOf(m,path),i=+path.split('.').pop(),r=arr.splice(i,1)[0];
  if(r){dropId(r.id); walkReplies(r.kids, item=>dropId(item.id))}
  if(!m.rep.length)m.open=false;drawFoot(m); schedulePush();
  toast('Resposta excluída',()=>{if(r){hold(r.id); walkReplies(r.kids, item=>hold(item.id))} arr.splice(i,0,r);m.open=true;drawFoot(m);schedulePush();$('toast').classList.remove('show')});
}
function openMenu(btn,items,t){
  closeRpk();closePk();closeRmenu();
  $('rmenu').innerHTML=items.map(it=>`<button type="button" data-k="${it.k}" class="${it.d?'d':''}">${it.l}</button>`).join('');
  $('rmenu')._t=t;
  const r=btn.getBoundingClientRect();
  $('rmenu').style.left=Math.min(innerWidth-190,Math.max(12,r.left-70))+'px';
  const h=$('rmenu').offsetHeight;
  $('rmenu').style.top=((r.bottom+6+h>innerHeight-8)?Math.max(12,r.top-h-6):r.bottom+6)+'px';
  $('rmenu').classList.add('open');
}
function openMsgMenu(btn,m){
  const it=[{k:'save',l:m.saved?'Remover dos salvos':'Salvar mensagem'}];
  if(m.text)it.push({k:'copy',l:'Copiar texto'});
  if(m.mine){it.push({k:'edit',l:'Editar'});it.push({k:'del',l:'Excluir',d:1})}
  openMenu(btn,it,{m:m.id});
}
function openRmenu(btn,m,path){
  const r=getR(m,path); if(!r) return; const mine=mineOf(r),it=[];
  if(r.text)it.push({k:'copy',l:'Copiar texto'});
  if(mine){it.push({k:'edit',l:'Editar'});it.push({k:'del',l:'Excluir',d:1})}
  if(!it.length) return;
  openMenu(btn,it,{m:m.id,path});
}
$('rmenu').onclick=e=>{
  const b=e.target.closest('[data-k]');if(!b)return;
  const t=$('rmenu')._t,m=byId(t.m),k=b.dataset.k,obj=t.path!==undefined?getR(m,t.path):m;closeRmenu();
  if(!m||!obj) return;
  if(k==='copy')navigator.clipboard&&navigator.clipboard.writeText(obj.text||'').then(()=>toast('Texto copiado'),()=>toast('Não foi possível copiar'));
  if(k==='save')toggleSave(m);
  if(k==='edit'){if(t.path===undefined){m.editing=true;drawMtx(m)}else{obj.editing=true;drawFoot(m);const ta=document.querySelector(`.msg[data-id="${m.id}"] .rp[data-path="${t.path}"] [data-redit]`);if(ta){ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length)}}}
  if(k==='del')t.path===undefined?delMsg(m):delReply(m,t.path);
};

$('feed').onclick=e=>{
  const card=e.target.closest('.msg');if(!card)return;
  const m=byId(+card.dataset.id); if(!m) return;
  const opt=e.target.closest('[data-opt]');
  if(opt&&m.poll){
    const picked=m.poll.options.find(option=>option.id===opt.dataset.opt);
    if(!picked) return;
    const was=(picked.votes||[]).includes(ME);
    m.poll.options.forEach(option=>{option.votes=(option.votes||[]).filter(name=>name!==ME)});
    if(!was) picked.votes.push(ME);
    const box=card.querySelector('[data-poll]');
    if(box) box.outerHTML=pollHTML(m);
    schedulePush();
    return;
  }
  const rx=e.target.closest('.rx'),key=rx&&rx.dataset.key;
  const ch=e.target.closest('[data-r]');
  if(ch){const t=find(key),em=ch.dataset.r; if(!t) return; toggleReact(t,em);updateRx(key,t.rx[em]?em:null);if(pkKey===key)drawPk();return}
  if(e.target.closest('[data-more]')){showAll.has(key)?showAll.delete(key):showAll.add(key);updateRx(key);return}
  const add=e.target.closest('[data-add]');if(add){closeRpk();closeRmenu();openPk(add,key);return}
  if(e.target.closest('[data-tog]')){if(m.open)hideReplies(m);else{m.open=true;drawFoot(m)}return}
  const rp=e.target.closest('[data-reply]');if(rp){openComposer(m,rp.dataset.mention,rp.dataset.top!==undefined?+rp.dataset.top:undefined);return}
  if(e.target.closest('[data-rclip]')){$('fRep').click();return}
  const rpkb=e.target.closest('[data-rpk]');if(rpkb){openRpk(rpkb,rpkb.dataset.rpk,m);return}
  if(e.target.closest('[data-rmic]')){if(rec&&rec.state==='recording'&&recTarget==='reply')rec.stop();else startRec('reply');return}
  if(e.target.closest('[data-rtrash]')){cancelRec();return}
  if(e.target.closest('[data-rsend]')){sendReply(m);return}
  const rf=e.target.closest('[data-rf]');if(rf){rd.files.splice(+rf.dataset.rf,1);drawRPend();return}
  if(e.target.closest('[data-ra]')){rd.aud=null;drawRPend();return}
  const rv=e.target.closest('[data-rview]');
  if(rv){
    if(rv.dataset.rview==='a'){const a=new Audio(rd.aud.url);a.play();return}
    const f=rd.files[+rv.dataset.rview],imgs=rd.files.filter(x=>x.kind==='img');
    f.kind==='img'?openV(imgs.map(x=>x.url),imgs.indexOf(f)):window.open(f.url,'_blank');return;
  }
  const rm=e.target.closest('[data-rmore]');if(rm){openRmenu(rm,m,rm.closest('.rp').dataset.path);return}
  if(e.target.closest('[data-save]')){toggleSave(m);return}
  const mm=e.target.closest('[data-mmore]');if(mm){openMsgMenu(mm,m);return}
  if(e.target.closest('[data-msave]')){
    const v=card.querySelector('[data-medit]').value.trim();
    if(!v&&!m.media.length){toast('A mensagem não pode ficar vazia');return}
    if(v!==(m.text||'')){m.text=v;m.edited=true}m.editing=false;drawMtx(m);schedulePush();return;
  }
  if(e.target.closest('[data-mcancel]')){m.editing=false;drawMtx(m);return}
  const rs=e.target.closest('[data-rsave]');
  if(rs){
    const el=rs.closest('.rp'),o=getR(m,el.dataset.path),v=el.querySelector('[data-redit]').value.trim();
    if(!o) return;
    if(!v&&!(o.media&&o.media.length)&&!o.sticker&&!o.gif){toast('A resposta não pode ficar vazia');return}
    if(v!==(o.text||'')){o.text=v;o.edited=true}o.editing=false;drawFoot(m);schedulePush();return;
  }
  const rcn=e.target.closest('[data-rcancel]');if(rcn){const o=getR(m,rcn.closest('.rp').dataset.path); if(o) o.editing=false; drawFoot(m);return}
  const gal=e.target.closest('[data-gal]');
  if(gal){openV(m.media.filter(x=>x.kind==='img').map(x=>x.url),+gal.dataset.gal);return}
  const ap=e.target.closest('.ap');
  if(ap){
    const url=ap.dataset.au,a=getAudio(url);
    if(e.target.closest('[data-spd]')){const r=({1:1.5,1.5:2,2:1})[rates[url]||1];rates[url]=r;a.playbackRate=r;e.target.closest('[data-spd]').textContent=(r===1?'1':String(r))+'x';return}
    const sk=e.target.closest('[data-seek]');
    if(sk&&a.duration){const r=sk.getBoundingClientRect();a.currentTime=Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))*a.duration;paintAp(url);return}
    if(e.target.closest('[data-play]')){
      if(a.paused){Object.keys(audios).forEach(k=>{if(k!==url&&!audios[k].paused){audios[k].pause();setPlay(k,false)}});a.playbackRate=rates[url]||1;a.play().catch(()=>toast('Não foi possível reproduzir o áudio'));setPlay(url,true)}
      else{a.pause();setPlay(url,false)}
    }
  }
};
$('feed').addEventListener('input',e=>{if(e.target.matches('[data-rin]'))updRSend()});
$('feed').addEventListener('keydown',e=>{
  if(e.target.matches('[data-medit],[data-redit]')){
    const box=e.target.closest('.msg');
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();(e.target.matches('[data-medit]')?box.querySelector('[data-msave]'):e.target.closest('.rp').querySelector('[data-rsave]')).click()}
    if(e.key==='Escape'){e.preventDefault();(e.target.matches('[data-medit]')?box.querySelector('[data-mcancel]'):e.target.closest('.rp').querySelector('[data-rcancel]')).click()}
    return;
  }
  if(!e.target.matches('[data-rin]'))return;
  const m=byId(+e.target.closest('.msg').dataset.id);
  if(e.key==='Enter'&&!e.isComposing&&(e.target.value.trim()||rd.files.length||rd.aud)){e.preventDefault();sendReply(m)}
  if(e.key==='Escape'){closeComposer(m)}
});

let vItems=[],vI=0;
function openV(items,i){vItems=items;vI=i;drawV();$('vw').classList.add('open');$('vw').setAttribute('aria-hidden','false')}
function closeV(){$('vw').classList.remove('open');$('vw').setAttribute('aria-hidden','true');$('vb').innerHTML=''}
function drawV(){const multi=vItems.length>1;$('vb').innerHTML=`<img src="${vItems[vI]}" alt="">`;['vp','vn','vc'].forEach(id=>$(id).classList.toggle('hide',!multi));$('vc').textContent=(vI+1)+' / '+vItems.length}
$('vp').onclick=e=>{e.stopPropagation();vI=(vI-1+vItems.length)%vItems.length;drawV()};
$('vn').onclick=e=>{e.stopPropagation();vI=(vI+1)%vItems.length;drawV()};
$('vx').onclick=closeV;$('vw').onclick=e=>{if(e.target===$('vw'))closeV()};
addEventListener('keydown',e=>{
  if(e.key==='Escape'){closeBb();closePoll();closeV();closePk();closeRpk();closeRmenu();$('menu').classList.remove('open');$('plus').classList.remove('on')}
  if($('vw').classList.contains('open')&&vItems.length>1){if(e.key==='ArrowLeft')$('vp').click();if(e.key==='ArrowRight')$('vn').click()}
});

let pend=[],pendAud=null,prevAud=null,draft={};
$('plus').onclick=e=>{e.stopPropagation();const o=$('menu').classList.toggle('open');$('plus').classList.toggle('on',o)};
$('menu').onclick=e=>{
  const b=e.target.closest('[data-f]');if(!b)return;
  const kind=b.dataset.f;
  $('menu').classList.remove('open');$('plus').classList.remove('on');
  if(kind==='img'||kind==='vid'||kind==='aud'){$({img:'fImg',vid:'fVid',aud:'fAud'}[kind]).click();return}
  if(kind==='emoji'){openMainTools('e');return}
  if(kind==='stk'){openMainTools('s');return}
  if(kind==='gif'){openMainTools('g');return}
  if(kind==='poll') openPoll();
};
async function addFiles(files){
  for(const file of [...files]){const item=await storeFile(file); if(item) pend.push(item)}
  drawPend();
}
Object.entries({fImg:1,fVid:1,fAud:1}).forEach(([id])=>{$(id).onchange=e=>{void addFiles(e.target.files);e.target.value=''}});
$('in').addEventListener('paste',e=>{const fs=[...(e.clipboardData?.files||[])];if(fs.length){e.preventDefault();void addFiles(fs)}});
['dragenter','dragover'].forEach(ev=>$('comp').addEventListener(ev,e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();$('comp').classList.add('drag')}}));
['dragleave','drop'].forEach(ev=>$('comp').addEventListener(ev,()=>$('comp').classList.remove('drag')));
$('comp').addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();void addFiles(e.dataTransfer.files)}});

const hasDraft=()=>!!(draft.sticker||draft.gif||draft.poll);
const upd=()=>$('send').disabled=!($('in').value.trim()||pend.length||pendAud||hasDraft());
function grow(){const t=$('in');t.style.height='auto';t.style.height=Math.min(t.scrollHeight+2,132)+'px'}
$('in').oninput=()=>{grow();upd()};
function drawPend(){
  const out=pend.map((p,i)=>{
    const th=p.kind==='img'?`<span class="th" style="background-image:url('${p.url}')"></span>`:p.kind==='vid'?`<span class="th"><video src="${p.url}#t=0.5" preload="metadata" muted></video></span>`:`<span class="th">${I(P.aud,19)}</span>`;
    return `<span class="pc" data-view="${i}">${th}<span class="nm"><span>${esc(p.f.name)}</span><small>${p.kind==='img'?'Foto':p.kind==='vid'?'Vídeo':'Áudio'} · ${size(p.f.size)}</small></span><button type="button" data-rf="${i}" aria-label="Remover">×</button></span>`;
  });
  if(pendAud)out.push(`<span class="pc" data-view="a"><span class="th">${I(P.aud,19)}</span><span class="nm"><span>Áudio gravado</span><small>${mmss(pendAud.dur)}</small></span><button type="button" data-ra aria-label="Remover">×</button></span>`);
  if(draft.sticker)out.push(`<span class="pc"><span class="th">${String(draft.sticker).startsWith('/figurinhas/')?`<img src="${esc(draft.sticker)}" alt="" style="width:40px;height:40px;object-fit:contain">`:emojiImg(draft.sticker)}</span><span class="nm"><span>Figurinha</span></span><button type="button" data-dx="sticker" aria-label="Remover">×</button></span>`);
  if(draft.gif)out.push(`<span class="pc"><span class="th">${draft.gif.url?`<img src="${esc(draft.gif.preview||draft.gif.url)}" alt="" style="width:40px;height:40px;object-fit:cover">`:''}</span><span class="nm"><span>${esc(draft.gif.titulo||'GIF')}</span><small>GIF</small></span><button type="button" data-dx="gif" aria-label="Remover">×</button></span>`);
  if(draft.poll)out.push(`<span class="pc"><span class="nm"><span>${esc(draft.poll.q)}</span><small>Enquete · ${draft.poll.options.length} opções</small></span><button type="button" data-dx="poll" aria-label="Remover">×</button></span>`);
  $('pend').innerHTML=out.join('');upd();
}
$('pend').onclick=e=>{
  const b=e.target.closest('button');
  if(b){if(b.dataset.rf!==undefined)pend.splice(+b.dataset.rf,1);if('ra' in b.dataset){pendAud=null;prevAud&&prevAud.pause()}if(b.dataset.dx)delete draft[b.dataset.dx];drawPend();return}
  const v=e.target.closest('[data-view]');if(!v)return;
  if(v.dataset.view==='a'){
    if(!prevAud||prevAud._u!==pendAud.url){prevAud&&prevAud.pause();prevAud=new Audio(pendAud.url);prevAud._u=pendAud.url}
    prevAud.paused?prevAud.play():prevAud.pause();return;
  }
  const p=pend[+v.dataset.view],imgs=pend.filter(x=>x.kind==='img');
  p.kind==='img'?openV(imgs.map(x=>x.url),imgs.indexOf(p)):window.open(p.url,'_blank');
};
$('send').onclick=send;
$('in').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!$('send').disabled)send()}};
function send(){
  const media=pend.map(p=>({kind:p.kind,url:p.url}));
  if(pendAud)media.push({kind:'aud',url:pendAud.url,dur:pendAud.dur});
  const text=$('in').value.trim();
  if(!text&&!media.length&&!hasDraft()) return;
  const m={id:nid++,mine:true,authorId:MY_ID,a:ME,text,media,rx:{},rep:[],open:false,replying:false,...draft};
  hold(m.id);
  msgs.push(m);pend=[];pendAud=null;draft={};$('in').value='';grow();drawPend();
  if(viewSaved){viewSaved=false;updSaved();drawAll()}else addMsg(m);
  requestAnimationFrame(()=>toBottom(true));
  schedulePush();
}

let rec=null,stream=null,chunks=[],tmr=null,sec=0,cancelled=false,recTarget='main';
$('wave').innerHTML=Array.from({length:50},(_,i)=>`<i style="animation-delay:${(i%9)*.11}s"></i>`).join('');
function setRec(on){
  if(recTarget==='main'){
    $('in').classList.toggle('hide',on);$('recbar').classList.toggle('hide',!on);
    $('mic').classList.toggle('rec',on);$('mic').setAttribute('aria-label',on?'Parar gravação':'Gravar áudio');
    $('micIc').innerHTML=on?IC.stop:IC.mic;
  }else{
    const c=document.querySelector('.rcomp');if(!c)return;
    c.classList.toggle('recording',on);
    const mic=c.querySelector('[data-rmic]');mic.classList.toggle('rec',on);mic.innerHTML=I(on?IC.stop:IC.mic,18);
  }
}
const tmEl=()=>recTarget==='main'?$('tm'):document.querySelector('.rcomp .rtm');
function cancelRec(){if(rec&&rec.state==='recording'){cancelled=true;rec.stop()}}
async function startRec(target){
  if(!navigator.mediaDevices||!window.MediaRecorder){toast('Seu navegador não permite gravar áudio');return}
  if(rec&&rec.state==='recording')return;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}catch(_){toast('Permita o uso do microfone para gravar');return}
  recTarget=target;chunks=[];cancelled=false;rec=new MediaRecorder(stream);
  rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);
  rec.onstop=()=>{
    stream.getTracks().forEach(t=>t.stop());clearInterval(tmr);setRec(false);
    if(cancelled||!chunks.length)return;
    const blob=new Blob(chunks,{type:rec.mimeType||'audio/webm'}), dur=sec;
    if(blob.size>900000){toast('Esse áudio é grande demais para guardar'); return}
    readData(blob).then(url=>{
      const aud={url,dur};
      if(recTarget==='main'){pendAud=aud;drawPend()}else{rd.aud=aud;drawRPend()}
    }).catch(()=>toast('Não foi possível guardar o áudio'));
  };
  sec=0;if(tmEl())tmEl().textContent='0:00';setRec(true);rec.start();
  tmr=setInterval(()=>{sec++;const t=tmEl();if(t)t.textContent=mmss(sec)},1000);
}
$('mic').onclick=()=>{if(rec&&rec.state==='recording'&&recTarget==='main')rec.stop();else startRec('main')};
$('trash').onclick=()=>cancelRec();

const dkey=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const DIAS=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
let bb={on:true,days:[new Date().getDay()],dates:[],msg:'Quem enviar um feedback hoje ganha um bombom.'};
let bbMinMem=false;
const saveBb=()=>{try{localStorage.setItem('unica-feedbacks-anuncio', JSON.stringify(bb))}catch(_){} schedulePush()};
const bbActive=()=>!!bb.on&&((bb.days||[]).some(day=>Number(day)===new Date().getDay())||(bb.dates||[]).includes(dkey()));
const bbMin=()=>{try{return localStorage.getItem('unica-feedbacks-anmin_'+dkey())==='1'}catch(_){return bbMinMem}};
const setBbMin=v=>{bbMinMem=v;try{localStorage.setItem('unica-feedbacks-anmin_'+dkey(),v?'1':'0')}catch(_){}};
let bannerSig='';
function drawBanner(){
  const act=bbActive();
  const mn=act&&bbMin();
  const sig=act?`${mn?'1':'0'}|${bb.msg||''}|${(bb.days||[]).join(',')}|${(bb.dates||[]).join(',')}`:'off';
  if(sig===bannerSig) return;
  bannerSig=sig;
  document.querySelector('.top').classList.toggle('empty',!act);
  if(!act){$('bb').innerHTML='';return}
  $('bb').innerHTML=`<div class="an${mn?' min':''}" role="status"><p class="t">${esc(bb.msg||'')}</p><button type="button" class="anb" data-antog aria-expanded="${!mn}" aria-label="${mn?'Expandir anúncio':'Minimizar anúncio'}">${I('<path d="m6 9 6 6 6-6"/>',16)}</button></div>`;
}
$('bb').onclick=e=>{
  const an=e.target.closest('.an');if(!an)return;
  if(!an.classList.contains('min')&&!e.target.closest('[data-antog]'))return;
  const mn=!an.classList.contains('min');
  an.classList.toggle('min',mn);setBbMin(mn);
  bannerSig=`${mn?'1':'0'}|${bb.msg||''}|${(bb.days||[]).join(',')}|${(bb.dates||[]).join(',')}`;
  const b=an.querySelector('[data-antog]');b.setAttribute('aria-expanded',!mn);b.setAttribute('aria-label',mn?'Expandir anúncio':'Minimizar anúncio');
};
let cfg=null;
function drawCfg(){
  $('bbOn').checked=cfg.on;
  $('bbDays').innerHTML=DIAS.map((d,i)=>`<button type="button" class="dc ${cfg.days.includes(i)?'on':''}" data-d="${i}" aria-pressed="${cfg.days.includes(i)}">${d}</button>`).join('');
  $('bbDates').innerHTML=cfg.dates.slice().sort().map(d=>`<span class="dt">${d.split('-').reverse().join('/')}<button type="button" data-rd="${d}" aria-label="Remover data">×</button></span>`).join('');
  const act=cfg.on&&(cfg.days.includes(new Date().getDay())||cfg.dates.includes(dkey()));
  $('bbSt').className='bbst'+(act?' ok':'');
  $('bbSt').textContent=!cfg.on?'O anúncio está desligado.':act?'Hoje o anúncio aparece no topo do chat.':'Hoje o anúncio não aparece. Ele aparece só nos dias escolhidos.';
}
function openBb(){
  cfg=JSON.parse(JSON.stringify(bb));drawCfg();
  $('bbMsg').value=cfg.msg||'';
  $('bbov').classList.add('open');$('bbov').setAttribute('aria-hidden','false');$('bbMsg').focus();
}
function closeBb(){$('bbov').classList.remove('open');$('bbov').setAttribute('aria-hidden','true')}
$('btnBb').onclick=openBb;$('bbx').onclick=closeBb;$('bbc').onclick=closeBb;
$('bbov').onmousedown=e=>{if(e.target===$('bbov'))closeBb()};
$('bbOn').onchange=()=>{cfg.on=$('bbOn').checked;drawCfg()};
$('bbDays').onclick=e=>{const b=e.target.closest('[data-d]');if(!b)return;const d=+b.dataset.d,i=cfg.days.indexOf(d);i>=0?cfg.days.splice(i,1):cfg.days.push(d);drawCfg()};
$('bbAdd').onclick=()=>{const v=$('bbDate').value;if(!v)return;if(!cfg.dates.includes(v))cfg.dates.push(v);$('bbDate').value='';drawCfg()};
$('bbDates').onclick=e=>{const b=e.target.closest('[data-rd]');if(!b)return;cfg.dates=cfg.dates.filter(x=>x!==b.dataset.rd);drawCfg()};
$('bbMsg').oninput=()=>{cfg.msg=$('bbMsg').value};
$('bbf').onsubmit=e=>{
  e.preventDefault();
  cfg.msg=$('bbMsg').value.trim();
  bb=cfg;saveBb();setBbMin(false);closeBb();drawBanner();toast('Anúncio salvo');
};

function jumpVis(){$('jump').classList.toggle('show',!atBottom(320))}
$('feed').addEventListener('scroll',()=>{jumpVis();closeRpk();closeRmenu();if($('pk').classList.contains('open'))placePk()},{passive:true});
addEventListener('resize',()=>{jumpVis();placePk()});
$('jump').onclick=()=>toBottom(true);

let pollSlots=['',''];
function drawPollSlots(){
  $('pollOpts').innerHTML=pollSlots.map((value,index)=>`<input class="f2" data-po="${index}" maxlength="40" placeholder="Opção ${index+1}" value="${esc(value)}">`).join('');
}
function openPoll(){
  pollSlots=['',''];
  $('pollQ').value='';
  drawPollSlots();
  $('pollov').classList.add('open');
  $('pollov').setAttribute('aria-hidden','false');
  $('pollQ').focus();
}
function closePoll(){$('pollov').classList.remove('open');$('pollov').setAttribute('aria-hidden','true')}
$('pollx').onclick=closePoll;$('pollc').onclick=closePoll;
$('pollov').onmousedown=e=>{if(e.target===$('pollov'))closePoll()};
$('pollAdd').onclick=()=>{if(pollSlots.length>=6)return;pollSlots.push('');drawPollSlots()};
$('pollOpts').oninput=e=>{const input=e.target.closest('[data-po]');if(input)pollSlots[+input.dataset.po]=input.value};
$('pollf').onsubmit=e=>{
  e.preventDefault();
  const question=$('pollQ').value.trim();
  const labels=pollSlots.map(item=>item.trim()).filter(Boolean);
  if(!question||labels.length<2){toast('Escreva a pergunta e pelo menos duas opções');return}
  draft.poll={q:question, options:labels.slice(0,6).map((label,index)=>({id:'o'+(index+1), label, votes:[]}))};
  closePoll();drawPend();
};

async function boot(){
  try{
    const response=await fetch('/api/feedbacks',{credentials:'include', headers:apiHeaders()});
    if(response.ok){
      const data=await response.json();
      serverSnap=JSON.stringify(data.messages||[]);
      msgs=(data.messages||[]).map(hydrate);
      nid=msgs.reduce((max,message)=>Math.max(max, Number(message.id)||0), 0)+1;
      if(data.announcement) bb=data.announcement;
    }
  }catch(_){}
  msgs.forEach(message=>{if((message.rep||[]).length) message.open=true});
  drawAll(); drawPend(); grow(); drawBanner(); updSaved();
  requestAnimationFrame(()=>{toBottom(false); jumpVis()});
  setInterval(()=>{void pull()}, 4000);
}
void boot();
