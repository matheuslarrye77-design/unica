const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ini=n=>String(n||'').split(' ').filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'??';
const COL=['#ece6ff','#ffe3ef','#dff4ff','#fff0d6','#dff7ee','#f3e4ff','#ffe9e0','#e3ecff'];
const colOf=n=>COL[[...String(n||'')].reduce((a,c)=>a+c.charCodeAt(0),0)%COL.length];
const I=(p,s=16)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const P={play:'<path d="M7 4.5v15l13-7.5z" fill="currentColor" stroke="none"/>',pause:'<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',aud:'<path d="M4 10v4M8 6v12M12 3v18M16 8v8M20 11v2"/>',reply:'<path d="M5 4v7a3 3 0 0 0 3 3h11M15 10l4 4-4 4"/>',chev:'<path d="m6 9 6 6 6-6"/>',smile:'<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',send:'<path d="M21 3 3 10l7 3 3 7z"/><path d="m10 13 11-10"/>'};
function pastedTopics(data){
  const plain=String(data&& (data.getData('text/plain')||data.getData('text'))||'').replace(/\r\n/g,'\n').replace(/\r/g,'\n');
  const html=String(data&&data.getData('text/html')||'');
  if(!html||!/<(ul|ol|li)\b|mso-list|MsoList/i.test(html)) return plain;
  const doc=new DOMParser().parseFromString(html,'text/html');
  const lines=[];
  const bullet=/^[\u2022\u00b7\u25cf\u25cb\u25aa\u25e6\u2043\-*]\s*/;
  const walk=(node, depth)=>{
    if(!node) return;
    if(node.nodeType===1&&(node.tagName==='UL'||node.tagName==='OL')){
      let n=1;
      [...node.children].forEach(child=>{
        if(child.tagName!=='LI'){walk(child, depth); return}
        const nested=[...child.children].filter(item=>item.tagName==='UL'||item.tagName==='OL');
        const body=[...child.childNodes].filter(item=>!(item.nodeType===1&&(item.tagName==='UL'||item.tagName==='OL'))).map(item=>item.textContent||'').join('').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim().replace(bullet,'');
        lines.push('  '.repeat(depth)+(node.tagName==='OL'?n+'. ':'• ')+body);
        n+=1;
        nested.forEach(list=>walk(list, depth+1));
      });
      return;
    }
    if(node.nodeType===1&&(node.tagName==='P'||node.tagName==='DIV')&&/mso-list|MsoList/i.test((node.className||'')+' '+(node.getAttribute('style')||''))){
      const body=String(node.textContent||'').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim().replace(bullet,'');
      if(body) lines.push('• '+body);
      return;
    }
    [...(node.childNodes||[])].forEach(child=>walk(child, depth));
  };
  walk(doc.body, 0);
  const listed=lines.join('\n').trim();
  const score=text=>(String(text).match(/(^|\n)\s*(?:[•●○▪▫‣⁃*-]|\d+[.)])\s+\S/g)||[]).length;
  if(listed&&(score(listed)>score(plain)||!plain.trim())) return listed;
  return plain;
}
function mentionNames(){
  const names=new Set(Object.keys(photoByName||{}));
  (msgs||[]).forEach(message=>{
    if(message&&message.a) names.add(message.a);
    walkReplies(message&&message.rep, reply=>{ if(reply&&reply.a) names.add(reply.a); });
  });
  return [...names].filter(Boolean).sort((a,b)=>b.length-a.length);
}
function markMentions(escaped){
  let html=escaped;
  mentionNames().forEach(name=>{
    const safe=esc(name);
    if(!safe) return;
    const pattern=safe.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    html=html.replace(new RegExp('(^|\\s)@'+pattern+'(?=\\s|$|[.,!?;:])','g'), '$1<span class="mn">@'+safe+'</span>');
  });
  return html.replace(/(^|\s)(@[\p{L}\p{N}_]+)(?![^<]*<\/span>)/gu,'$1<span class="mn">$2</span>');
}
function FMT(t){
  return markMentions(esc(t)).replace(/(?:\p{Regional_Indicator}{2})|(?:[#*0-9]\uFE0F?\u20E3)|(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?(?:\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Component})(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?)*)/gu,emoji=>emojiImg(emoji));
}
function emojiCodes(emoji){
  const points=[...emoji].map(ch=>ch.codePointAt(0)||0).filter(point=>point!==0xfe0e);
  const hex=list=>list.map(point=>point.toString(16).padStart(4,'0')).join('-');
  const stripped=points.filter(point=>point!==0xfe0f);
  const codes=[hex(points), hex(stripped)];
  if(stripped.length===1&&!points.includes(0xfe0f)) codes.push(hex([stripped[0],0xfe0f]));
  if(stripped.at(-1)===0x20e3&&!points.includes(0xfe0f)) codes.push(hex([...stripped.slice(0,-1),0xfe0f,0x20e3]));
  return [...new Set(codes.filter(Boolean))];
}
function emojiUrls(emoji, large){
  const codes=emojiCodes(emoji);
  const urls=[];
  codes.forEach(code=>{
    if(large) urls.push(`https://cdn.jsdelivr.net/gh/iamcal/emoji-data@15.1.2/img-apple-160/${code}.png`);
    urls.push(`https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/${code}.png`);
    urls.push(`https://cdn.jsdelivr.net/npm/emoji-datasource-apple@16.0.0/img/apple/64/${code}.png`);
  });
  return [...new Set(urls)];
}
function emojiSrc(emoji, large, index){
  return emojiUrls(emoji, large)[index||0]||'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/2753.png';
}
function emojiFail(img){
  if(!img) return;
  const urls=emojiUrls(img.alt||'', img.dataset.large==='1');
  const next=Number(img.dataset.emojiIndex||'0')+1;
  if(next<urls.length){
    img.dataset.emojiIndex=String(next);
    img.src=urls[next];
    return;
  }
  const span=document.createElement('span');
  span.className='em';
  span.textContent=img.alt||'';
  img.replaceWith(span);
}
function emojiImg(emoji, large){
  return `<img class="em" src="${emojiSrc(emoji, large, 0)}" alt="${esc(emoji)}" draggable="false"${large?' data-large="1"':''} onerror="emojiFail(this)">`;
}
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
  return {id:'', name:''};
}
let who=person();
let ME=who.name;
let MY_ID=who.id;
const mineOf=item=>item&&((item.authorId&&item.authorId===MY_ID)||(!item.authorId&&item.a===ME)||(item.a===ME&&item.authorId===MY_ID));
async function syncIdentity(){
  try{
    const response=await fetch('/api/session',{credentials:'include', headers:apiHeaders()});
    if(!response.ok) return;
    const data=await response.json();
    const user=data&&data.user;
    if(!user||!user.id||!user.name) return;
    who={id:String(user.id), name:String(user.name)};
    ME=who.name;
    MY_ID=who.id;
    try{localStorage.setItem('unica-user', JSON.stringify(user))}catch(_){}
    syncGestaoUi();
  }catch(_){}
}
let photoById={}, photoByName={};
function rememberFaces(photos, people, patches){
  photoById={};
  photoByName={};
  Object.entries(photos||{}).forEach(([id,url])=>{ if(id&&url) photoById[id]=String(url); });
  (people||[]).forEach(person=>{
    if(!person) return;
    const id=String(person.id||''), name=String(person.name||''), avatar=String(person.avatar||'');
    if(id&&avatar&&!photoById[id]) photoById[id]=avatar;
    if(name&& (photoById[id]||avatar)) photoByName[name]=photoById[id]||avatar;
  });
  Object.entries(patches||{}).forEach(([id,patch])=>{
    const avatar=patch&&patch.avatar?String(patch.avatar):'';
    if(id&&avatar) photoById[id]=avatar;
  });
  (people||[]).forEach(person=>{
    if(person&&person.name&&person.id&&photoById[person.id]) photoByName[person.name]=photoById[person.id];
  });
}
function liveFace(id, name){
  try{
    const mine=localStorage.getItem('unica-profile-photo')||'';
    const user=JSON.parse(localStorage.getItem('unica-user')||'null');
    if(mine&&user&&((id&&user.id===id)||(name&&user.name===name))) return mine;
  }catch(_){}
  if(id&&photoById[id]) return photoById[id];
  if(name&&photoByName[name]) return photoByName[name];
  return '';
}
function faceHTML(id, name, cls){
  const src=liveFace(id, name);
  if(src) return `<span class="${cls} haspic"><img src="${esc(src)}" alt=""></span>`;
  return `<span class="${cls}" style="--c:${colOf(name)}">${esc(ini(name))}</span>`;
}
async function loadFaces(){
  try{
    const [photoRes, teamRes]=await Promise.all([
      fetch('/api/profile-photos',{credentials:'include', headers:apiHeaders()}),
      fetch('/api/colleagues',{credentials:'include', headers:apiHeaders()}),
    ]);
    const photos=photoRes.ok?((await photoRes.json()).photos||{}):{};
    const team=teamRes.ok?await teamRes.json():{};
    rememberFaces(photos, team.colleagues||[], team.patches||{});
  }catch(_){}
}
function pollCloseTime(value){
  const text=String(value||'').trim();
  if(!text) return NaN;
  if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(?:\.\d+)?)?$/.test(text)) return new Date(text).getTime();
  return Date.parse(text);
}
function pollClosePast(value){
  if(!value) return false;
  const time=pollCloseTime(value);
  return Number.isFinite(time)&&time<=Date.now();
}
function localPollMin(){
  const local=new Date(Date.now()-new Date().getTimezoneOffset()*60000);
  return local.toISOString().slice(0,16);
}
let pollCloseOriginal='';
function isGestao(){
  try{
    const saved=JSON.parse(localStorage.getItem('unica-user')||'null');
    return /admin|líder|lider|supervis|coordena|diret|vp\b|chief|head|gerente/i.test(String(saved&&saved.role||''));
  }catch(_){return false}
}
function gestao(){return isGestao()}
function syncGestaoUi(){
  const btn=$('btnBb');
  if(btn) btn.style.display=gestao()?'':'none';
}
function apiHeaders(){
  const headers={'Content-Type':'application/json'};
  const demo=localStorage.getItem('unica-demo-profile')||'matheus';
  if(demo==='helena'||demo==='matheus') headers['x-unica-demo']=demo;
  return headers;
}
const scroller=()=>document.querySelector('.wrap');
const atBottom=(m=140)=>{const el=scroller(); if(!el) return true; return el.scrollTop+el.clientHeight>=el.scrollHeight-m};
const toBottom=(smooth=true)=>{const el=scroller(); if(el) el.scrollTo({top:el.scrollHeight, behavior:smooth?'smooth':'auto'})};
const fitDock=()=>{const dock=document.querySelector('.dock'); const feed=$('feed'); const wrap=document.querySelector('.wrap'); if(wrap) document.documentElement.style.setProperty('--sbw', Math.max(0, wrap.offsetWidth-wrap.clientWidth)+'px'); if(dock&&feed) feed.style.paddingBottom=(dock.offsetHeight+8)+'px'};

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
function copyBlocks(blocks){
  if(!Array.isArray(blocks)||!blocks.length) return undefined;
  return blocks.flatMap(block=>{
    if(block.type==='text') return [{type:'text', text:block.text||''}];
    if(block.type==='image') return [{type:'image', url:block.url, ...(block.display?{display:block.display}:{})}];
    if(block.type==='video'||block.type==='audio'||block.type==='document') return [{type:block.type, url:block.url, name:block.name||'Arquivo', ...(typeof block.start==='number'?{start:block.start}:{}), ...(typeof block.duration==='number'?{duration:block.duration}:{})}];
    if(block.type==='poll') return [{type:'poll'}];
    return [];
  });
}
function copyPoll(item, out){
  const blocks=copyBlocks(item.blocks);
  if(blocks) out.blocks=blocks;
  if(item.poll) out.poll={q:item.poll.q, options:(item.poll.options||[]).map(option=>({id:option.id, label:option.label, votes:[...(option.votes||[])]}))};
  if(item.pollMultiple) out.pollMultiple=true;
  if(item.pollShowVoters) out.pollShowVoters=true;
  if(item.pollClosesAt) out.pollClosesAt=item.pollClosesAt;
  return out;
}
function stripReply(reply){
  const out={id:reply.id||('r'+(nid++)), authorId:reply.authorId||MY_ID, a:reply.a||ME, time:reply.time||'', text:reply.text||'', media:reply.media||[], rx:reply.rx||{}, kids:(reply.kids||[]).map(stripReply)};
  if(reply.sticker) out.sticker=reply.sticker;
  if(reply.gif) out.gif=reply.gif;
  if(reply.edited) out.edited=true;
  return copyPoll(reply, out);
}
function stripMsg(message){
  const out={id:message.id, authorId:message.authorId||MY_ID, a:message.a||ME, text:message.text||'', media:message.media||[], rx:message.rx||{}, rep:(message.rep||[]).map(stripReply)};
  if(message.edited) out.edited=true;
  if(message.sticker) out.sticker=message.sticker;
  if(message.gif) out.gif=message.gif;
  if(message.createdAt) out.createdAt=message.createdAt;
  return copyPoll(message, out);
}
function whenLabel(iso){
  const date=new Date(iso);
  if(!iso||Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
}
function headHTML(m){
  const when=whenLabel(m.createdAt);
  const stamp=when?`<time datetime="${esc(m.createdAt)}">${esc(when)}</time>`:'';
  if(m.mine) return stamp?`<div class="mh">${stamp}</div>`:'';
  return `<div class="mh"><b>${esc(m.a)}</b>${stamp}</div>`;
}
let pushTimer=0, pushing=false, due=false, serverSnap='', revision=0, pushTries=0;
const pendingIds=new Set(), droppedIds=new Set(), flushedRemoved=new Set();
let deleteFlushTimer=0;
const hold=id=>{const key=String(id); droppedIds.delete(key); flushedRemoved.delete(key); pendingIds.add(key)};
const dropId=id=>{
  const key=String(id);
  pendingIds.delete(key);
  droppedIds.add(key);
  clearTimeout(deleteFlushTimer);
  deleteFlushTimer=setTimeout(()=>{
    droppedIds.forEach(item=>flushedRemoved.add(item));
    schedulePush();
  }, 5200);
};
function flushDeletesNow(){
  clearTimeout(deleteFlushTimer);
  droppedIds.forEach(item=>flushedRemoved.add(item));
}
function walkReplies(list, visit){(list||[]).forEach(item=>{visit(item); walkReplies(item.kids, visit)})}
function mergePollVotes(local, remote){
  if(!remote) return local;
  if(!local||!local.options) return remote;
  return {...remote, options:(remote.options||[]).map(option=>{
    const mine=(local.options||[]).find(item=>item.id===option.id);
    const votes=(option.votes||[]).filter(name=>name!==ME);
    if((mine&&mine.votes||[]).includes(ME)) votes.push(ME);
    return {...option, votes};
  })};
}
function mergeRx(local, remote){
  const out={};
  const keys=new Set([...Object.keys(local||{}), ...Object.keys(remote||{})]);
  keys.forEach(emoji=>{
    const localNames=(local&&local[emoji])||[];
    const remoteNames=(remote&&remote[emoji])||[];
    const names=remoteNames.filter(name=>name!==ME);
    if(localNames.includes(ME)) names.push(ME);
    if(names.length) out[emoji]=names;
  });
  return out;
}
function snapshotIds(list){
  const ids=[];
  (list||[]).forEach(message=>{
    ids.push(String(message.id));
    walkReplies(message.rep, item=>ids.push(String(item.id)));
  });
  return ids;
}
function mergeReplyTree(local, remote){
  const remoteList=(remote||[]).filter(item=>!droppedIds.has(String(item.id)));
  const localList=local||[];
  const remoteIds=new Set(remoteList.map(item=>String(item.id)));
  const merged=remoteList.map(item=>{
    const mine=localList.find(reply=>String(reply.id)===String(item.id));
    return mine?{...item, rx:mergeRx(mine.rx, item.rx), poll:mergePollVotes(mine.poll, item.poll), kids:mergeReplyTree(mine.kids, item.kids)}:item;
  });
  localList.forEach(item=>{
    const id=String(item.id);
    if(remoteIds.has(id)||droppedIds.has(id)) return;
    if(pendingIds.has(id)) merged.push(item);
  });
  return merged;
}
let pushChain=Promise.resolve();
function schedulePush(){
  due=true;
  const rev=++revision;
  clearTimeout(pushTimer);
  pushTimer=setTimeout(()=>{
    pushTimer=0;
    pushChain=pushChain.then(()=>push(rev)).catch(()=>{});
  }, 280);
}
let confirmedIds=new Set();
let announceHold=0, announceTries=0;
function rememberConfirmed(list){confirmedIds=new Set(snapshotIds(list))}
function takeAnnouncement(next){
  if(!next) return;
  if(announceHold>Date.now()&&String(next.msg||'')!==String(bb.msg||'')) return;
  const same=JSON.stringify(next)===JSON.stringify(bb);
  bb=next;
  if(!same) drawBanner();
}
async function push(rev){
  if(rev!==revision) return;
  pushing=true;
  const sentMsg=String(bb.msg||'');
  try{
    const response=await fetch('/api/feedbacks',{method:'PUT', credentials:'include', headers:apiHeaders(), body:JSON.stringify({messages:msgs.map(stripMsg), removed:[...flushedRemoved], announcement:{on:!!bb.on, days:[...(bb.days||[])], dates:[...(bb.dates||[])], msg:sentMsg}})});
    if(!response.ok){
      due=true;
      if(pushTries<3){pushTries+=1; setTimeout(()=>schedulePush(), 2000)}
      else toast('Não foi possível guardar');
      return;
    }
    const data=await response.json();
    pushTries=0;
    if(rev!==revision) return;
    serverSnap=JSON.stringify(data.messages||[]);
    rememberConfirmed(data.messages||[]);
    applyServer(data, atBottom());
    if(data.announcement&&String(data.announcement.msg||'')===sentMsg) announceHold=0;
    else if(announceHold>Date.now()&&sentMsg&&announceTries<2){announceTries+=1; announceHold=Date.now()+20000; schedulePush()}
    takeAnnouncement(data.announcement);
    if(rev===revision) due=false;
  }catch(_){due=true; if(pushTries<3){pushTries+=1; setTimeout(()=>schedulePush(), 2000)}else toast('Não foi possível guardar')}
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
  for(const id of [...droppedIds]) if(!present.has(id)){droppedIds.delete(id); flushedRemoved.delete(id)}
  const localById=new Map(msgs.map(message=>[message.id, message]));
  const remoteIds=new Set(remote.map(message=>message.id));
  const merged=[];
  remote.forEach(message=>{
    if(droppedIds.has(String(message.id))) return;
    const local=localById.get(message.id);
    const next=local?{...message, rx:mergeRx(local.rx, message.rx), poll:mergePollVotes(local.poll, message.poll), rep:mergeReplyTree(local.rep, message.rep), saved:local.saved}:message;
    const hydrated=hydrate(next);
    if(local){hydrated.open=local.open; hydrated.replying=local.replying; hydrated.editing=local.editing}
    merged.push(hydrated);
  });
  msgs.forEach(message=>{if(!remoteIds.has(message.id)&&pendingIds.has(String(message.id))) merged.push(message)});
  msgs=merged;
  nid=msgs.reduce((max,message)=>Math.max(max, Number(message.id)||0), 0)+1;
  drawAll(); updSaved();
  if(scroll) toBottom(false);
}
async function pull(){
  if(due||pushing) return;
  const rev=revision;
  if(editing||replying) return;
  if($('pollov').classList.contains('open')||$('bbov').classList.contains('open')||$('trimov').classList.contains('open')) return;
  if(document.querySelector('.rcomp,[data-medit],[data-redit]')) return;
  if(rec&&rec.state==='recording') return;
  try{
    const response=await fetch('/api/feedbacks',{credentials:'include', headers:apiHeaders()});
    if(!response.ok||rev!==revision||due||pushing) return;
    const data=await response.json();
    chatError=false;
    const remoteIds=new Set(snapshotIds(data.messages||[]));
    if([...confirmedIds].some(id=>!remoteIds.has(id)&&pendingIds.has(id))) return;
    const next=JSON.stringify(data.messages||[]);
    if(next!==serverSnap){serverSnap=next; rememberConfirmed(data.messages||[]); applyServer(data, atBottom())}
    else if(!msgs.length) drawAll();
    takeAnnouncement(data.announcement);
  }catch(_){}
}
const byId=id=>msgs.find(m=>m.id===id);

const audios={},rates={};
function wave(seed,n=36){let h=0;for(const c of String(seed))h=(h*31+c.charCodeAt(0))>>>0;return Array.from({length:n},()=>{h=(h*1664525+1013904223)>>>0;return 6+(h>>>24)%22})}
function fitWave(el){
  const url=el.closest('.ap')?.dataset.au||'';
  const box=el.querySelector('.bars')||el;
  const width=el.clientWidth;
  if(width<24) return;
  let n=Math.round((width+2)/5);
  if(n*3>width) n=Math.floor(width/3);
  n=Math.max(4, n);
  if(Number(el.dataset.n)===n) return;
  el.dataset.n=String(n);
  box.innerHTML=wave(url,n).map(h=>`<i style="height:${h}px"></i>`).join('');
  if(url&&audios[url]) paintAp(url);
}
const waveObserver=new ResizeObserver(entries=>{for(const entry of entries) fitWave(entry.target)});
function watchWaves(root=document){
  root.querySelectorAll('.wv').forEach(el=>{
    fitWave(el);
    if(el.dataset.watch) return;
    el.dataset.watch='1';
    waveObserver.observe(el);
  });
}
function audHTML(url,dur){return `<div class="ap" data-au="${esc(url)}" data-dur="${Number(dur)||0}"><button type="button" class="plb" data-play aria-label="Reproduzir">${I(P.play,17)}</button><div class="wv" data-seek><span class="head"></span><span class="bars">${wave(url).map(h=>`<i style="height:${h}px"></i>`).join('')}</span></div><span class="t">${mmss(dur)}</span><button type="button" class="spd" data-spd aria-label="Velocidade">1x</button></div>`}
function finiteDur(value){return Number.isFinite(value)&&value>0&&value<1e7?value:0}
function spanOf(ap,a){
  const stored=Number(ap&&ap.dataset.dur)||0;
  const live=finiteDur(a&&a.duration);
  if(live>=0.5) return live;
  if(stored>0) return stored;
  return live;
}
function getAudio(url){
  if(audios[url])return audios[url];
  const a=new Audio(url);audios[url]=a;a.preload='metadata';
  a.onloadedmetadata=()=>{
    if(!finiteDur(a.duration)&&!a._probe){
      const known=[...document.querySelectorAll('.ap')].some(ap=>ap.dataset.au===url&&Number(ap.dataset.dur)>0);
      if(!known){
        a._probe=1;
        const unlock=()=>{
          a.removeEventListener('durationchange', unlock);
          if(finiteDur(a.duration)&&a.paused) a.currentTime=0;
          paintAp(url);
        };
        a.addEventListener('durationchange', unlock);
        try{a.currentTime=1e101}catch(_){}
      }
    }
    paintAp(url);
  };
  a.ontimeupdate=()=>paintAp(url);
  a.onended=()=>{a.currentTime=0;paintAp(url);setPlay(url,false)};
  return a;
}
function paintAp(url){
  const a=audios[url];
  if(!a) return;
  document.querySelectorAll('.ap').forEach(ap=>{
    if(ap.dataset.au!==url)return;
    const total=spanOf(ap,a);
    const ratio=total?Math.min(1,Math.max(0,a.currentTime/total)):0;
    const bars=ap.querySelectorAll('.wv i');
    const n=Math.round(ratio*bars.length);
    bars.forEach((b,i)=>b.classList.toggle('on',i<n));
    const head=ap.querySelector('.head');
    const wave=ap.querySelector('.wv');
    if(head) head.style.left=(ratio*100)+'%';
    if(wave) wave.classList.toggle('live', !a.paused||a.currentTime>0.05);
    const shown=(!a.paused||a.currentTime>0.05)?a.currentTime:(total||0);
    const label=ap.querySelector('.t');
    if(label&&Number.isFinite(shown)) label.textContent=mmss(shown);
  });
}
let waveFrame=0;
function followWave(){
  cancelAnimationFrame(waveFrame);
  let live=false;
  Object.keys(audios).forEach(url=>{if(audios[url]&&!audios[url].paused){live=true; paintAp(url)}});
  if(live) waveFrame=requestAnimationFrame(followWave);
}
function beginPlay(a, url){
  const start=()=>{a.playbackRate=rates[url]||1; a.play().catch(()=>toast('Não foi possível reproduzir o áudio')); setPlay(url,true)};
  if(Number.isFinite(a.currentTime)&&a.currentTime<=1e6){start(); return}
  const go=()=>{a.removeEventListener('seeked', go); start()};
  a.addEventListener('seeked', go);
  try{a.currentTime=0}catch(_){a.removeEventListener('seeked', go); start()}
}
function pauseOthers(url){
  Object.keys(audios).forEach(key=>{if(key!==url&&audios[key]&&!audios[key].paused){audios[key].pause();setPlay(key,false)}});
  document.querySelectorAll('video').forEach(video=>{if(!video.paused) video.pause()});
}
function setPlay(url,on){document.querySelectorAll('.ap').forEach(ap=>{if(ap.dataset.au===url)ap.querySelector('[data-play]').innerHTML=I(on?P.pause:P.play,17)}); if(on) followWave()}
function hydrateAudio(root=document){watchWaves(root); root.querySelectorAll('.ap').forEach(ap=>{const a=getAudio(ap.dataset.au);paintAp(ap.dataset.au);setPlay(ap.dataset.au,!a.paused);const r=rates[ap.dataset.au]||1;ap.querySelector('[data-spd]').textContent=(r===1?'1':String(r))+'x'})}
function mediaHTML(media){
  const imgs=(media||[]).filter(m=>m.kind==='img'),out=[];
  if(imgs.length)out.push(`<div class="imgs n${Math.min(imgs.length,2)}">${imgs.map((m,i)=>photoHTML(m.url, i)).join('')}</div>`);
  (media||[]).filter(m=>m.kind==='vid').forEach(m=>out.push(`<div class="vid"><video src="${m.url}" controls preload="metadata"></video></div>`));
  (media||[]).filter(m=>m.kind==='aud').forEach(m=>out.push(audHTML(m.url,m.dur||0)));
  return out.length?`<div class="media">${out.join('')}</div>`:'';
}

function foldEmoji(value){return value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()}
const EMOJI_CATS=[
  ['smileys_emotion','Sorrisos','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="M8.5 13.5a4 4 0 0 0 7 0"/><path d="M9 10h.01M15 10h.01" stroke-linecap="round"/></svg>'],
  ['hearts','Corações','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 19s-6-3.6-6-8a3.4 3.4 0 0 1 6-2 3.4 3.4 0 0 1 6 2c0 4.4-6 8-6 8Z"/></svg>'],
  ['people_body','Pessoas','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="3"/><path d="M6 19c1.2-3 3.2-4.5 6-4.5s4.8 1.5 6 4.5" stroke-linecap="round"/></svg>'],
  ['animals_nature','Animais','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6.5" cy="8" r="2"/><circle cx="17.5" cy="8" r="2"/><circle cx="8" cy="15" r="2"/><circle cx="16" cy="15" r="2"/><circle cx="12" cy="11.5" r="3"/></svg>'],
  ['food_drink','Comida','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20c4-1 6-4.5 6-8-2 0-3.2-1.2-4-2.5C13.2 10.8 12 12 10 12c0 3.5 2 7 2 8Z"/><path d="M12 7c0-2 1-3.5 1-3.5" stroke-linecap="round"/></svg>'],
  ['activities','Atividades','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 20h8M12 16v4M7 4h10v4a5 5 0 0 1-10 0V4Z"/><path d="M7 6H5a3 3 0 0 0 3 3M17 6h2a3 3 0 0 1-3 3" stroke-linecap="round"/></svg>'],
  ['travel_places','Lugares','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 16h16M6 16l1.5-5h9L18 16" stroke-linecap="round"/><circle cx="8" cy="17.5" r="1.5"/><circle cx="16" cy="17.5" r="1.5"/></svg>'],
  ['objects','Objetos','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18h6M10 21h4M8 14a5 5 0 1 1 8 0c-.7.8-1 1.6-1 2.5H9c0-.9-.3-1.7-1-2.5Z" stroke-linecap="round"/></svg>'],
  ['symbols','Símbolos','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 9h14M5 15h14M9 4l-2 16M17 4l-2 16" stroke-linecap="round"/></svg>'],
  ['flags','Bandeiras','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 21V4M6 5h10l-2 3.5L16 12H6" stroke-linecap="round" stroke-linejoin="round"/></svg>'],
];
const HEARTS=['❤️','🧡','💛','💚','💙','🩵','💜','🖤','🤍','🤎','🩷','🩶','💔','❣️','💕','💞','💓','💗','💖','💘','💝','💟','♥️','💌','❤️‍🔥','❤️‍🩹','🫶'];
function recentEmoji(){
  try{const list=JSON.parse(localStorage.getItem('unica-emoji-recent')||'[]'); return Array.isArray(list)?list.filter(item=>typeof item==='string').slice(0,32):[]}catch(_){return []}
}
function rememberEmoji(emoji){
  const next=[emoji,...recentEmoji().filter(item=>item!==emoji)].slice(0,32);
  localStorage.setItem('unica-emoji-recent', JSON.stringify(next));
}
function catBar(){
  const clock=['recent','Recentes','<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2" stroke-linecap="round"/></svg>'];
  return [clock,...EMOJI_CATS].map(([id,label,icon])=>`<button type="button" data-cat="${id}" aria-label="${esc(label)}">${icon}</button>`).join('');
}
function heartItems(){
  const named=new Map((window.EMOJI_LIBRARY||[]).flatMap(group=>group.items.map(item=>[item.e,item])));
  return HEARTS.map(emoji=>named.get(emoji)||{e:emoji,n:'coração'});
}
function emojiHTML(query, attr, cat){
  const needle=foldEmoji(query.trim());
  const lib=window.EMOJI_LIBRARY||[];
  let items=[];
  if(needle) items=lib.flatMap(group=>group.items.filter(item=>item.s.includes(needle)||item.e.includes(query.trim())));
  else if(cat==='recent') items=recentEmoji().map(emoji=>({e:emoji,n:emoji}));
  else if(cat==='hearts') items=heartItems();
  else{const group=lib.find(item=>item.id===cat)||lib[0]; items=group?group.items:[]}
  if(!items.length) return `<p class="gn">${cat==='recent'&&!needle?'Nenhum emoji usado recentemente':'Nenhum emoji encontrado'}</p>`;
  return `<div class="erow">${items.map(item=>`<button type="button" ${attr}="${item.e}" title="${esc(item.n)}" aria-label="${esc(item.n)}">${emojiImg(item.e)}</button>`).join('')}</div>`;
}
function paintEmojiBox(box, attr){
  const input=box.querySelector('.eq'), grid=box.querySelector('.eg'), cats=box.querySelector('.ecats');
  if(!grid) return;
  const query=input?input.value:'';
  const cat=box.dataset.cat||'smileys_emotion';
  grid.innerHTML=emojiHTML(query, attr, cat);
  if(cats){
    cats.hidden=!!query.trim();
    cats.querySelectorAll('[data-cat]').forEach(btn=>btn.classList.toggle('on', btn.dataset.cat===cat));
  }
  if(box.id==='pk') drawPk();
}
function bindEmojiBox(box, attr){
  const input=box.querySelector('.eq');
  const cats=box.querySelector('.ecats');
  if(cats && !cats.dataset.ready){cats.dataset.ready='1'; cats.innerHTML=catBar()}
  paintEmojiBox(box, attr);
  if(input && !input.dataset.bound){
    input.dataset.bound='1';
    input.addEventListener('input',()=>paintEmojiBox(box, attr));
  }
  if(cats && !cats.dataset.bound){
    cats.dataset.bound='1';
    cats.addEventListener('click',event=>{
      const btn=event.target.closest('[data-cat]');
      if(!btn) return;
      box.dataset.cat=btn.dataset.cat;
      if(input) input.value='';
      paintEmojiBox(box, attr);
    });
  }
}
const MAXCHIPS=10,showAll=new Set();
function rxHTML(t,key){
  const ems=Object.keys(t.rx||{}).filter(e=>t.rx[e].length).sort((a,b)=>{
    const mine=name=> (t.rx[name]||[]).includes(ME)?1:0;
    return mine(b)-mine(a) || t.rx[b].length-t.rx[a].length;
  });
  if(key.includes('.')){
    const h=t.rx['❤️']||[],mineH=h.includes(ME),others=ems.filter(e=>e!=='❤️'),open=pkKey===key&&$('pk').classList.contains('open');
    const all=showAll.has(key), shown=all?others:others.slice(0,MAXCHIPS), extra=others.length-MAXCHIPS;
    return `<div class="rx rr" data-key="${key}">
      <button type="button" class="act like ${mineH?'on':''}" data-r="❤️" aria-label="Curtir" aria-pressed="${mineH}">${I(HEART,15)}<span>${h.length}</span></button>
      <button type="button" class="act" data-reply data-top="${key.split('.')[1]}" data-mention="${esc(t.a)}">${I(P.reply,15)}Responder</button>
      ${shown.map(e=>`<button type="button" class="chip sm ${t.rx[e].includes(ME)?'mine':''}" data-r="${encodeURIComponent(e)}" title="${esc(t.rx[e].join(', '))}">${emojiImg(e)}<b>${t.rx[e].length}</b></button>`).join('')}
      ${extra>0?`<button type="button" class="chip more" data-more>${all?'Menos':'+'+extra}</button>`:''}
      <button type="button" class="act ico ${open?'on':''}" data-add aria-label="Reagir">${I(P.smile,15)}</button>
      <button type="button" class="act ico" data-rmore aria-label="Mais ações">${I(IC.dots,15)}</button></div>`;
  }
  const all=showAll.has(key),list=all?ems:ems.slice(0,MAXCHIPS),extra=ems.length-MAXCHIPS;
  return `<div class="rx" data-key="${key}">
    ${list.map(e=>`<button type="button" class="chip ${t.rx[e].includes(ME)?'mine':''}" data-r="${encodeURIComponent(e)}" title="${esc(t.rx[e].join(', '))}" aria-label="${esc(e)} ${t.rx[e].length}">${emojiImg(e)}<b>${t.rx[e].length}</b></button>`).join('')}
    ${extra>0?`<button type="button" class="chip more" data-more>${all?'Menos':'+'+extra}</button>`:''}
    <button type="button" class="add ${pkKey===key&&$('pk').classList.contains('open')?'on':''}" data-add aria-label="Adicionar reação">${I(P.smile,16)}</button>
    <span class="sp"></span>
    <button type="button" class="act ico ${t.saved?'sv':''}" data-save aria-label="${t.saved?'Remover dos salvos':'Salvar mensagem'}" aria-pressed="${!!t.saved}" title="${t.saved?'Remover dos salvos':'Salvar'}">${I(IC.mark,16)}</button>
    <button type="button" class="act ico" data-mmore aria-label="Mais ações" title="Mais ações">${I(IC.dots,16)}</button></div>`;
}
function find(key){
  const parts=String(key||'').split('.');
  const m=byId(Number(parts[0]));
  if(!m||parts.length<2) return m;
  let node=m.rep&&m.rep[Number(parts[1])];
  for(let i=2;i<parts.length&&node;i++) node=(node.kids||[])[Number(parts[i])];
  return node||null;
}
function rxOf(node){try{return decodeURIComponent(node.getAttribute('data-r')||'')}catch(_){return node.getAttribute('data-r')||''}}
function getR(m,path){const a=path.split('.').map(Number);return a.length===1?m.rep[a[0]]:m.rep[a[0]].kids[a[1]]}
function listOf(m,path){const a=path.split('.').map(Number);return a.length===1?m.rep:m.rep[a[0]].kids}
function updateRx(key,popEmoji){
  const found=find(key); if(!found) return;
  const sel=`.rx[data-key="${CSS.escape(String(key))}"]`;
  const el=document.querySelector(sel); if(!el) return;
  el.outerHTML=rxHTML(found,key);
  if(!popEmoji) return;
  const row=document.querySelector(sel); if(!row) return;
  row.querySelectorAll('[data-r]').forEach(node=>{if(rxOf(node)===popEmoji) node.classList.add('pop')});
}
function toggleReact(t,e){if(!t)return; t.rx=t.rx||{}; const l=(t.rx[e]=t.rx[e]||[]),i=l.indexOf(ME);i>=0?l.splice(i,1):l.push(ME);if(!l.length)delete t.rx[e]; schedulePush()}

function replyHTML(r,path,m,nested){
  const mine=mineOf(r),key=m.id+'.'+path;
  return `<div class="rp${nested?' nested':''}" data-path="${path}">${faceHTML(r.authorId, r.a, 'av')}
    <div class="rcol"><div class="rbub${mine?' mine':''}"><div class="rh"><b>${esc(r.a)}</b><time>${esc(r.time||'')}</time>${r.edited?'<span class="edtag">editado</span>':''}</div>
      ${flowHTML(r, path)}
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
    <div class="rrow"><button type="button" class="lnk" data-reply>${I(P.reply,16)}Responder</button></div>`;
}
function blocksOf(item){
  if(Array.isArray(item.blocks)&&item.blocks.length) return item.blocks;
  const blocks=[];
  if(item.text) blocks.push({type:'text', text:item.text});
  (item.media||[]).forEach(media=>{
    if(media.kind==='img') blocks.push({type:'image', url:media.url});
    else if(media.kind==='vid') blocks.push({type:'video', url:media.url, name:'Vídeo'});
    else if(media.kind==='aud') blocks.push({type:'audio', url:media.url, name:'Áudio', duration:media.dur});
  });
  if(item.sticker){
    if(String(item.sticker).startsWith('/')) blocks.push({type:'image', url:item.sticker, display:'sticker'});
    else blocks.push({type:'emoji', emoji:item.sticker});
  }
  if(item.gif){
    if(item.gif.url) blocks.push({type:'image', url:item.gif.url, display:'gif'});
    else blocks.push({type:'gifcard', titulo:item.gif.titulo, cores:item.gif.cores});
  }
  if(item.poll) blocks.push({type:'poll'});
  return blocks;
}
function plainText(item){
  return blocksOf(item).filter(block=>block.type==='text').map(block=>block.text).join('\n\n').trim()||item.text||'';
}
function pollClosed(item){
  if(!item.pollClosesAt) return false;
  const time=pollCloseTime(item.pollClosesAt);
  return Number.isFinite(time)&&time<=Date.now();
}
const pollVotesOpen=new Set();
function pollKey(item, path){return `${item.id||''}|${path||''}|${item.poll&&item.poll.q||''}`}
function pollHTML(item, path){
  if(!item.poll) return '';
  const closed=pollClosed(item);
  const mine=new Set(item.poll.options.filter(option=>(option.votes||[]).includes(ME)).map(option=>option.id));
  const total=item.poll.options.reduce((sum,option)=>sum+(option.votes||[]).length,0);
  const max=Math.max(1, ...item.poll.options.map(option=>(option.votes||[]).length));
  const people=new Set(item.poll.options.flatMap(option=>option.votes||[])).size;
  const closeAt=pollCloseTime(item.pollClosesAt);
  const closes=Number.isFinite(closeAt)?new Date(closeAt):null;
  const stamp=closes&&Number.isFinite(closes.getTime())?closes.toLocaleString('pt-BR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'';
  const prazo=stamp?`<span class="prazo"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${closed?'Encerrada em ':'Encerra '}${esc(stamp)}</span>`:'';
  const hint=closed?'Votação encerrada':item.pollMultiple?'Selecione uma ou mais opções':'Selecione uma opção';
  const faces=names=>!item.pollShowVoters?'':`<span class="faces">${names.slice(0,3).map(name=>{const src=liveFace('', name); return src?`<i class="haspic"><img src="${esc(src)}" alt=""></i>`:`<i style="background:${colOf(name)}">${esc(ini(name))}</i>`}).join('')}${names.length>3?`<i class="more">+${names.length-3}</i>`:''}</span>`;
  const key=pollKey(item, path);
  const open=pollVotesOpen.has(key);
  const votes=item.pollShowVoters?`<button type="button" class="morevotes" data-votes="${esc(key)}">${open?'Ocultar votos':'Ver votos'}</button>${open?`<div class="votes">${item.poll.options.map(option=>`<div>${esc(option.label)}: ${esc((option.votes||[]).join(', ')||'nenhum voto')}</div>`).join('')}</div>`:''}`:'';
  return `<div class="pollcard" data-poll data-path="${esc(path||'')}"><div class="titulo"><div class="pq">${esc(item.poll.q)}</div>${prazo}</div><p class="hint">${hint}</p><ul>${item.poll.options.map(option=>{
    const count=(option.votes||[]).length, pct=Math.round(count/max*100), on=mine.has(option.id);
    return `<li><button type="button" class="opt${on?' on':''}" data-opt="${esc(option.id)}" ${closed?'disabled':''} aria-pressed="${on}"><span class="row"><span class="check"></span><span class="label">${esc(option.label)}</span>${faces(option.votes||[])}<span class="n">${count}</span></span><span class="bar"><i style="width:${pct}%"></i></span></button></li>`;
  }).join('')}</ul><p class="info">${people} ${people===1?'pessoa votou.':'pessoas votaram.'}</p>${votes}</div>`;
}
function flowHTML(item, path){
  const blocks=blocksOf(item);
  let html='', row=[];
  const flush=()=>{if(!row.length)return; html+=`<div class="srow">${row.map(piece=>`<span class="stile"><img src="${esc(piece.url)}" alt="${piece.display==='gif'?'GIF':'Figurinha'}"></span>`).join('')}</div>`; row=[]};
  blocks.forEach((block, index)=>{
    if(block.type==='text'){
      const previous=blocks[index-1], next=blocks[index+1];
      let text=String(block.text||'').replace(/\r\n/g,'\n').replace(/\r/g,'\n');
      const beside=Boolean((previous&&previous.type!=='text')||(next&&next.type!=='text'));
      if(beside&&text&&!text.replace(/\n/g,'')){
        const breaks=(text.match(/\n/g)||[]).length;
        const blanks=Math.max(0, breaks-1);
        flush();
        if(blanks) html+=`<div class="flowgap" style="height:${blanks*22}px"></div>`;
        return;
      }
      if(previous&&previous.type!=='text') text=text.replace(/^\n/, '');
      if(next&&next.type!=='text') text=text.replace(/\n$/, '');
      if(!text.trim()){flush(); return}
      const solo=soloEmoji(text);
      flush(); html+=solo?`<div class="stk solo">${emojiImg(solo, true)}</div>`:`<p class="tx">${FMT(text)}</p>`; return;
    }
    if(block.type==='image'&&(block.display==='sticker'||block.display==='gif')){row.push(block); return}
    if(block.type==='emoji'){flush(); html+=`<div class="stk solo">${emojiImg(block.emoji, true)}</div>`; return}
    if(block.type==='gifcard'){flush(); html+=gifHTML(block); return}
    flush();
    if(block.type==='image') html+=photoHTML(block.url);
    else if(block.type==='video') html+=`<div class="vid"><video src="${esc(block.url)}" controls preload="metadata" playsinline></video></div>`;
    else if(block.type==='audio') html+=audHTML(block.url, block.duration||0);
    else if(block.type==='document') html+=item.mine&&path===undefined?`<button type="button" class="doc" data-doc="${esc(block.url)}" data-name="${esc(block.name||'Arquivo')}">${I('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',16)}<span>${esc(block.name||'Arquivo')}</span></button>`:`<a class="doc" href="${esc(block.url)}" download="${esc(block.name||'Arquivo')}">${I('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',16)}<span>${esc(block.name||'Arquivo')}</span></a>`;
    else if(block.type==='poll') html+=pollHTML(item, path||'');
  });
  flush();
  if(item.edited&&path===undefined) html+=`<span class="edtag">editado</span>`;
  return html?`<div class="flow">${html}</div>`:'';
}
function mtxHTML(m){return flowHTML(m)}
function drawMtx(m){
  const el=document.querySelector(`.msg[data-id="${m.id}"] [data-mtx]`);if(!el)return;
  el.innerHTML=mtxHTML(m);
  hydrateAudio(el);
}
function stickerHTML(value){
  if(!value) return '';
  if(String(value).startsWith('/figurinhas/')) return `<img class="stki" src="${esc(value)}" alt="">`;
  return `<div class="stk solo">${emojiImg(value, true)}</div>`;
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
    ${m.mine?headHTML(m):`<div class="who">${faceHTML(m.authorId, m.a, 'av')}${headHTML(m)}</div>`}
    <div class="mc">
      <div data-mtx>${mtxHTML(m)}</div>${rxHTML(m,String(m.id))}
    </div>
    <div class="foot">${footHTML(m)}</div>
  </article>`;
}
let viewSaved=false;
let chatQuery='';
function foldChat(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()}
function pollHaystack(item){
  if(!item||!item.poll) return '';
  return [item.poll.q, ...(item.poll.options||[]).map(option=>option.label)].join(' ');
}
function messageHaystack(message){
  const bits=[message.a, message.text, plainText(message), pollHaystack(message)];
  walkReplies(message.rep, reply=>bits.push(reply.a, reply.text, plainText(reply), pollHaystack(reply)));
  return foldChat(bits.join(' '));
}
let chatError=false;
function drawAll(){
  const needle=foldChat(chatQuery.trim());
  const base=viewSaved?msgs.filter(m=>m.saved):msgs;
  const list=needle?base.filter(message=>messageHaystack(message).includes(needle)):base;
  $('feed').innerHTML=list.length?list.map(m=>msgHTML(m)).join(''):(needle
    ?`<div class="empty"><b>Nenhuma mensagem encontrada</b>Tente outro termo da busca.</div>`
    :viewSaved
    ?`<div class="empty"><b>Nenhuma mensagem salva</b>Use o marcador de uma mensagem para guardá-la aqui.</div>`
    :chatError
    ?`<div class="empty"><b>Não foi possível carregar as mensagens</b>Tente de novo em instantes.</div>`
    :`<div class="empty"><b>Nenhuma mensagem ainda</b>Envie a primeira mensagem, foto, vídeo ou áudio.</div>`);
  hydrateAudio($('feed'));
  fitPhotos($('feed'));
  fitDock();
}
function updSaved(){const n=msgs.filter(m=>m.saved).length;$('cntSaved').textContent=n;$('cntSaved').classList.toggle('hide',!n);$('btnSaved').classList.toggle('on',viewSaved);$('btnSaved').setAttribute('aria-pressed',viewSaved)}
$('btnSaved').onclick=()=>{viewSaved=!viewSaved;updSaved();drawAll(); if(viewSaved) scroller().scrollTop=0; else toBottom(false)};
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
  fitPhotos($('feed').lastElementChild);
}

let pkKey=null,pkBtn=null;
bindEmojiBox($('pk'),'data-e');
function drawPk(){const t=pkKey&&find(pkKey); if(!t) return; document.querySelectorAll('#pk [data-e]').forEach(b=>b.classList.toggle('mine',((t.rx||{})[b.dataset.e]||[]).includes(ME)))}
function placePk(){
  if(!pkBtn||!document.body.contains(pkBtn))return;
  const r=pkBtn.getBoundingClientRect(),w=360;
  let left=Math.min(innerWidth-w-12,Math.max(12,r.left-8)),top=r.bottom+10;
  if(top+340>innerHeight)top=Math.max(12,r.top-348);
  $('pk').style.left=left+'px';$('pk').style.top=top+'px';
}
function openPk(btn,key){
  const was=$('pk').classList.contains('open')&&pkKey===key;
  closePk();if(was)return;
  pkKey=key;pkBtn=btn;btn.classList.add('on');drawPk();placePk();$('pk').classList.add('open');
  const eq=$('eq'); if(eq) eq.focus();
}
function closePk(){$('pk').classList.remove('open');document.querySelectorAll('.add.on').forEach(b=>b.classList.remove('on'));pkKey=null;pkBtn=null}
$('pk').onclick=e=>{
  const b=e.target.closest('[data-e]');if(!b||!pkKey)return;
  const key=pkKey,t=find(key),em=b.getAttribute('data-e');
  if(!t)return;
  rememberEmoji(em);
  toggleReact(t,em);updateRx(key,t.rx[em]?em:null);drawPk();
  pkBtn=document.querySelector(`.rx[data-key="${key}"] [data-add]`);if(pkBtn)pkBtn.classList.add('on');
};
document.addEventListener('mousedown',e=>{
  readPieces();
  if(!e.target.closest('#pk')&&!e.target.closest('[data-add]'))closePk();
  if(!e.target.closest('.tw')&&!e.target.closest('#menu')){$('menu').classList.remove('open');$('plus').classList.remove('on')}
  if(!e.target.closest('#rpk')&&!e.target.closest('[data-rpk]'))closeRpk();
  if(!e.target.closest('#rmenu')&&!e.target.closest('[data-rmore],[data-mmore]'))closeRmenu();
  if(e.target.closest('.rcomp,#rpk,#pk,#rmenu,[data-reply],[data-rpk],#comp,#menu,#pollov,.ov')) return;
  msgs.forEach(message=>{if(message.replying) closeComposer(message)});
  clearReply();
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
let replying=null, replyTag='';
function takeReplyTag(){
  if(!replyTag) return;
  readPieces();
  const piece=pieces.find(item=>item.type==='text'&&item.text.startsWith(replyTag));
  if(piece) piece.text=piece.text.slice(replyTag.length);
  replyTag='';
  tidyPieces();
}
function clearReply(){
  if(!replying) return;
  replying=null;
  takeReplyTag();
  drawPieces();
}
function openComposer(m,mention,ri){
  const name=mention||m.a;
  const tag=mention&&mention!==ME?'@'+mention+' ':'';
  readPieces();
  const host=focusedText();
  if(host&&replyTag&&host.text.startsWith(replyTag)){host.text=host.text.slice(replyTag.length); replyTag=''}
  replying={id:m.id, ri, name};
  replyTag='';
  if(host&&tag&&!host.text.startsWith('@')){host.text=tag+host.text; replyTag=tag}
  drawPieces();
  const field=pieceField(focusId);
  if(field){field.focus({preventScroll:true}); field.setSelectionRange(field.value.length, field.value.length); rememberCaret(field)}
  $('comp').scrollIntoView({block:'nearest', behavior:'smooth'});
}
function closeComposer(m){cancelRec();m.replying=false;if(replying&&replying.id===m.id) clearReply();rd={mid:null,files:[],aud:null};closeRpk()}
function hideReplies(m){m.open=false;if(m.replying)closeComposer(m);else drawFoot(m)}
function sendReply(m,extra={}){
  if(!MY_ID||!ME){toast('Entre de novo para enviar'); void syncIdentity(); return}
  const i=document.querySelector(`.msg[data-id="${m.id}"] [data-rin]`),text=i?i.value.trim():'';
  const media=rd.mid===m.id?rd.files.map(p=>({kind:p.kind,url:p.url})):[];
  if(rd.mid===m.id&&rd.aud)media.push({kind:'aud',url:rd.aud.url,dur:rd.aud.dur});
  if(!text&&!media.length&&!extra.sticker&&!extra.gif)return;
  cancelRec();
  const obj={id:'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,8), authorId:MY_ID, a:ME, time:hhmm(), text, media, rx:{}, kids:[], ...extra}, ri=rd.ri;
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
  for(const file of [...e.target.files]){
    if(file.type.startsWith('audio/')||/\.(mp3|wav|m4a|ogg|aac)$/i.test(file.name)) openTrim(file, 'reply');
    else{const item=await storeFile(file); if(item) rd.files.push(item)}
  }
  e.target.value=''; drawRPend();
};

const FIGS=[['Aplauso','/figurinhas/sticker-aplauso.png'],['Festa','/figurinhas/sticker-festa.png'],['Joinha','/figurinhas/sticker-joinha.png'],['Parabéns','/figurinhas/sticker-parabens.png'],['Risada','/figurinhas/sticker-risada.png'],['Surpresa','/figurinhas/sticker-surpresa.png'],['Vergonha','/figurinhas/sticker-vergonha.png'],['Desespero','/figurinhas/sticker-desespero.png']];
const GIFS=[['Parabéns!','#7c5cf5,#ec6fb0'],['Valeu!','#22b8a0,#3b82f6'],['Arrasou','#f2a33a,#e5484d'],['Palmas','#3b82f6,#7c5cf5'],['Boa!','#22b8a0,#84d05a'],['Uhuu!','#ec6fb0,#f2a33a']];
const SHELF_KEY='unica-sticker-shelf';
let savedStickers=[];
function orderedStickers(items){
  return [...items].sort((a,b)=>(Number(b.priority)||0)-(Number(a.priority)||0)||(Number(b.uses)||0)-(Number(a.uses)||0)||String(b.usedAt||'').localeCompare(String(a.usedAt||''))||String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
}
function readShelf(){
  try{
    const parsed=JSON.parse(localStorage.getItem(SHELF_KEY)||'[]');
    return Array.isArray(parsed)?parsed.filter(item=>item&&typeof item.url==='string'&&typeof item.id==='string'):[];
  }catch(_){return []}
}
function writeShelf(items){
  const next=orderedStickers(items).slice(0,40);
  try{localStorage.setItem(SHELF_KEY, JSON.stringify(next))}catch(_){}
  return next;
}
function mergeStickers(remote, local){
  const out=[], seen=new Set();
  [...remote, ...local].forEach(item=>{
    if(!item||!item.url||seen.has(item.url)||seen.has(item.id)) return;
    seen.add(item.url); if(item.id) seen.add(item.id);
    out.push(item);
  });
  return orderedStickers(out);
}
function loadShelfStickers(){
  savedStickers=mergeStickers(savedStickers, readShelf());
}
async function refreshStickers(){
  loadShelfStickers();
  try{
    const response=await fetch('/api/stickers',{credentials:'include', headers:apiHeaders()});
    if(!response.ok) return savedStickers;
    const data=await response.json();
    const remote=Array.isArray(data.stickers)?data.stickers:[];
    savedStickers=writeShelf(mergeStickers(remote, readShelf()));
  }catch(_){}
  return savedStickers;
}
function paintStickers(){
  if(rpkMode!=='s'||!$('rpk').classList.contains('open')) return;
  fillRpk('s'); bindStk(); repositionTools();
}
function figsHTML(attr){
  const plus=`<button type="button" class="stkplus" id="stkadd" aria-label="Enviar figurinha">${I('<path d="M12 5v14M5 12h14"/>',22)}</button>`;
  const saved=savedStickers.map(item=>`<button type="button" ${attr}="${esc(item.url)}" aria-label="Figurinha salva"><img src="${esc(item.url)}" alt=""><span class="xstk" data-forget="${esc(item.id)}">×</span></button>`).join('');
  return `<div class="sg">${plus}${FIGS.map(([label,src])=>`<button type="button" ${attr}="${esc(src)}" aria-label="${esc(label)}"><img src="${src}" alt=""></button>`).join('')}${saved}</div><input type="file" id="stkfile" hidden accept="image/png,image/jpeg,image/webp,image/gif">`;
}
function bindStk(){
  const add=$('stkadd'), file=$('stkfile');
  if(!add||!file) return;
  add.onclick=event=>{event.stopPropagation(); file.click()};
  file.onchange=async event=>{
    const picked=event.target.files&&event.target.files[0];
    event.target.value='';
    if(!picked) return;
    try{
      const bytes=new Uint8Array(await picked.arrayBuffer());
      let binary='';
      for(let index=0;index<bytes.length;index+=0x8000) binary+=String.fromCharCode(...bytes.subarray(index, index+0x8000));
      const response=await fetch('/api/stickers',{method:'POST', credentials:'include', headers:apiHeaders(), body:JSON.stringify({data:btoa(binary)})});
      if(!response.ok) throw new Error('file');
      const body=await response.json();
      if(body.sticker) savedStickers=writeShelf(mergeStickers([body.sticker], savedStickers));
      fillRpk('s'); bindStk();
    }catch(_){toast('Não foi possível guardar a figurinha')}
  };
}
function emojiGrid(){return `<input class="eq" placeholder="Buscar Emoji" aria-label="Buscar emoji"><div class="eg"></div><div class="ecats"></div>`}
let gifNote='';
async function buscarGifs(q){
  gifNote='';
  try{
    const response=await fetch('/api/gifs'+(q?`?q=${encodeURIComponent(q)}`:''),{credentials:'include', headers:apiHeaders()});
    const data=await response.json().catch(()=>({}));
    if(response.ok) return Array.isArray(data.gifs)?data.gifs.map(gif=>({titulo:gif.title||'GIF', url:gif.url, preview:gif.preview||gif.url})): [];
    gifNote=data.error==='config'?'A galeria de GIFs não está disponível.':data.error==='rate'?'Muitas buscas agora. Tente de novo em instantes.':data.error==='query'?'Use apenas letras e números na busca.':'Não foi possível buscar GIFs.';
  }catch(_){gifNote='Não foi possível buscar GIFs.'}
  return [];
}
function gifButtons(list){return list.length?list.map((gif,index)=>`<button type="button" class="hasimg" data-gg="${index}"><img src="${esc(gif.preview||gif.url)}" alt="${esc(gif.titulo)}"></button>`).join(''):`<p class="gn">${esc(gifNote||'Nenhum GIF encontrado')}</p>`}
let rpkM=null,rpkMode=null,toolFor='reply',toolAnchor=null;
function placeFixed(el,btn,w){
  const r=btn.getBoundingClientRect();
  const below=innerHeight-r.bottom-12, above=r.top-12;
  el.style.width=w+'px';
  el.style.maxHeight='none';
  el.style.height='auto';
  const natural=Math.max(el.scrollHeight||0, 320);
  const openAbove=below<300 && above>below;
  const room=Math.max(160, Math.floor(openAbove?above:below));
  const h=Math.min(Math.max(natural, Math.min(320, room)), room, 420);
  el.style.maxHeight=h+'px';
  const left=Math.min(innerWidth-w-12,Math.max(12,r.left-8));
  const top=openAbove?Math.max(8,r.top-h-10):r.bottom+10;
  el.style.left=left+'px';el.style.top=top+'px';
}
function repositionTools(){
  if(!$('rpk').classList.contains('open')||!toolAnchor) return;
  placeFixed($('rpk'),toolAnchor,parseInt($('rpk').style.width,10)||360);
}
function closeRpk(){$('rpk').classList.remove('open');rpkM=null;rpkMode=null}
async function drawRGifs(){const r=await buscarGifs($('rgq').value.trim());$('rgg')._r=r;$('rgg').innerHTML=gifButtons(r);repositionTools()}
function fillRpk(mode){
  $('rpk').innerHTML=mode==='e'?emojiGrid()
    :mode==='s'?figsHTML('data-ss')
    :`<input class="gq" id="rgq" placeholder="Buscar GIFs…" aria-label="Buscar GIFs"><div class="gg" id="rgg"></div>`;
}
function paintTools(mode){
  fillRpk(mode);
  if(mode==='g'){$('rpk').style.width='360px';drawRGifs();$('rgq').oninput=drawRGifs;$('rgq').focus()}
  else if(mode==='e'){$('rpk').style.width='360px'; bindEmojiBox($('rpk'),'data-ee'); const eq=$('rpk').querySelector('.eq'); if(eq) eq.focus()}
  else{$('rpk').style.width=''; if(mode==='s') bindStk()}
}
function showTools(btn,mode,width){
  toolAnchor=btn;
  paintTools(mode);
  $('rpk').classList.add('open');
  placeFixed($('rpk'),btn,width);
}
function openRpk(btn,mode,m){
  const was=$('rpk').classList.contains('open')&&rpkMode===mode&&rpkM===m.id&&toolFor==='reply';
  closeRpk();closePk();closeRmenu();if(was)return;
  toolFor='reply';rpkM=m.id;rpkMode=mode;
  const width=mode==='s'?312:360;
  if(mode==='s'){loadShelfStickers(); showTools(btn,mode,width); void refreshStickers().then(paintStickers); return}
  showTools(btn,mode,width);
}
function openMainTools(mode){
  const was=$('rpk').classList.contains('open')&&rpkMode===mode&&toolFor==='main';
  closeRpk();closePk();closeRmenu();if(was)return;
  toolFor='main';rpkM='main';rpkMode=mode;
  const width=mode==='s'?312:360;
  if(mode==='s'){loadShelfStickers(); showTools($('plus'),mode,width); void refreshStickers().then(paintStickers); return}
  showTools($('plus'),mode,width);
}
$('rpk').onclick=async e=>{
  const pin=e.target.closest('[data-pin]');
  const forget=e.target.closest('[data-forget]');
  if(pin||forget){
    e.preventDefault(); e.stopPropagation();
    const id=pin?pin.dataset.pin:forget.dataset.forget;
    const response=await fetch('/api/stickers',{method:'POST', credentials:'include', headers:apiHeaders(), body:JSON.stringify(pin?{priority:id}:{forget:id})});
    if(!response.ok){toast('Não foi possível atualizar a figurinha'); return}
    if(forget) savedStickers=writeShelf(savedStickers.filter(item=>item.id!==id));
    else{const item=savedStickers.find(entry=>entry.id===id); if(item){item.priority=(Number(item.priority)||0)+1; savedStickers=writeShelf(savedStickers)}}
    fillRpk('s'); bindStk();
    return;
  }
  const ee=e.target.closest('[data-ee]');
  const ss=e.target.closest('[data-ss]');
  const gg=e.target.closest('[data-gg]');
  if(toolFor==='main'){
    if(ee){rememberEmoji(ee.dataset.ee); insertEmoji(ee.dataset.ee); return}
    if(ss){insertBlocks([{type:'image', url:ss.dataset.ss, display:'sticker'}]); const found=/^\/api\/stickers\/(stk-[a-f0-9]{16})$/.exec(ss.dataset.ss); if(found) void fetch('/api/stickers',{method:'POST', credentials:'include', headers:apiHeaders(), body:JSON.stringify({use:found[1]})}); closeRpk(); return}
    if(gg){const g=$('rgg')._r[+gg.dataset.gg]; if(!g||!g.url){toast('Não foi possível carregar esse GIF'); return} insertBlocks([{type:'image', url:g.url, display:'gif'}]); closeRpk()}
    return;
  }
  const m=byId(rpkM);if(!m)return;
  if(ee){rememberEmoji(ee.dataset.ee); const i=document.querySelector(`.msg[data-id="${m.id}"] [data-rin]`);if(i){i.setRangeText(ee.dataset.ee,i.selectionStart,i.selectionEnd,'end');i.focus();updRSend()}return}
  if(ss){closeRpk();sendReply(m,{sticker:ss.dataset.ss});return}
  if(gg){const g=$('rgg')._r[+gg.dataset.gg]; if(!g||!g.url){toast('Não foi possível carregar esse GIF'); return} closeRpk();sendReply(m,{gif:g})}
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
  if(plainText(m))it.push({k:'copy',l:'Copiar texto'});
  if(m.mine){it.push({k:'edit',l:'Editar'});it.push({k:'del',l:'Excluir',d:1})}
  else if(gestao()) it.push({k:'del',l:'Excluir',d:1});
  openMenu(btn,it,{m:m.id});
}
function openRmenu(btn,m,path){
  const r=getR(m,path); if(!r) return; const mine=mineOf(r),it=[];
  if(plainText(r))it.push({k:'copy',l:'Copiar texto'});
  if(mine){it.push({k:'edit',l:'Editar'});it.push({k:'del',l:'Excluir',d:1})}
  else if(gestao()) it.push({k:'del',l:'Excluir',d:1});
  if(!it.length) return;
  openMenu(btn,it,{m:m.id,path});
}
$('rmenu').onclick=e=>{
  const b=e.target.closest('[data-k]');if(!b)return;
  const t=$('rmenu')._t,m=byId(t.m),k=b.dataset.k,obj=t.path!==undefined?getR(m,t.path):m;closeRmenu();
  if(!m||!obj) return;
  if(k==='copy')navigator.clipboard&&navigator.clipboard.writeText(plainText(obj)).then(()=>toast('Texto copiado'),()=>toast('Não foi possível copiar'));
  if(k==='save')toggleSave(m);
  if(k==='edit') startEdit(obj, t.path);
  if(k==='del')t.path===undefined?delMsg(m):delReply(m,t.path);
};

$('feed').onclick=e=>{
  const card=e.target.closest('.msg');if(!card)return;
  const m=byId(+card.dataset.id); if(!m) return;
  const votesBtn=e.target.closest('[data-votes]');
  if(votesBtn){
    const key=votesBtn.dataset.votes;
    if(pollVotesOpen.has(key)) pollVotesOpen.delete(key); else pollVotesOpen.add(key);
    const box=votesBtn.closest('[data-poll]');
    const path=box&&box.dataset.path;
    const target=path?getR(m,path):m;
    if(box&&target) box.outerHTML=pollHTML(target, path||'');
    return;
  }
  const opt=e.target.closest('[data-opt]');
  if(opt){
    const box=opt.closest('[data-poll]');
    const path=box&&box.dataset.path;
    const target=path?getR(m,path):m;
    if(!target||!target.poll||pollClosed(target)) return;
    const picked=target.poll.options.find(option=>option.id===opt.dataset.opt);
    if(!picked) return;
    if(!ME){ void syncIdentity().then(()=>{ if(ME) opt.click(); }); return; }
    const was=(picked.votes||[]).includes(ME);
    if(target.pollMultiple) picked.votes=(picked.votes||[]).filter(name=>name!==ME);
    else target.poll.options.forEach(option=>{option.votes=(option.votes||[]).filter(name=>name!==ME)});
    if(!was) picked.votes.push(ME);
    if(box) box.outerHTML=pollHTML(target, path||'');
    schedulePush();
    return;
  }
  const rx=e.target.closest('.rx'),key=rx&&rx.dataset.key;
  const ch=e.target.closest('[data-r]');
  if(ch){const t=find(key),em=rxOf(ch); if(!t||!em) return; toggleReact(t,em);updateRx(key,t.rx[em]?em:null);if(pkKey===key)drawPk();return}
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
    if(rv.dataset.rview==='a'){pauseOthers(''); const a=getAudio(rd.aud.url); beginPlay(a, rd.aud.url); return}
    const f=rd.files[+rv.dataset.rview],imgs=rd.files.filter(x=>x.kind==='img');
    f.kind==='img'?openV(imgs.map(x=>x.url),imgs.indexOf(f)):window.open(f.url,'_blank');return;
  }
  if(rv&&rv.dataset.rview==='a'){}
  const rm=e.target.closest('[data-rmore]');if(rm){openRmenu(rm,m,rm.closest('.rp').dataset.path);return}
  if(e.target.closest('[data-save]')){toggleSave(m);return}
  const mm=e.target.closest('[data-mmore]');if(mm){openMsgMenu(mm,m);return}
  const gal=e.target.closest('[data-gal]');
  if(gal){
    const photos=[...card.querySelectorAll('.flow .photo')].map(button=>button.dataset.gal);
    openV(photos.length?photos:[gal.dataset.gal], Math.max(0, photos.indexOf(gal.dataset.gal)));
    return;
  }
  const doc=e.target.closest('[data-doc]');
  if(doc){
    const url=doc.dataset.doc||'';
    const name=doc.dataset.name||'';
    if(/\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/i.test(url)||/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name)) openV([url],0);
    else window.open(url,'_blank','noopener');
    return;
  }
  const ap=e.target.closest('.ap');
  if(ap){
    const url=ap.dataset.au,a=getAudio(url);
    if(e.target.closest('[data-spd]')){const r=({1:1.5,1.5:2,2:1})[rates[url]||1];rates[url]=r;a.playbackRate=r;e.target.closest('[data-spd]').textContent=(r===1?'1':String(r))+'x';return}
    const sk=e.target.closest('[data-seek]');
    if(sk){const total=spanOf(ap,a); if(total){const r=sk.getBoundingClientRect();a.currentTime=Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))*total;paintAp(url)} return}
    if(e.target.closest('[data-play]')){
      if(a.paused){pauseOthers(url);beginPlay(a, url)}
      else{a.pause();setPlay(url,false)}
    }
  }
};
$('feed').addEventListener('input',e=>{if(e.target.matches('[data-rin]'))updRSend()});
$('feed').addEventListener('paste',e=>{
  if(!e.target.matches('[data-rin],[data-medit],[data-redit]')) return;
  const plain=String(e.clipboardData?.getData('text/plain')||'').replace(/\r\n/g,'\n');
  const text=pastedTopics(e.clipboardData);
  if(!text.trim()||text===plain) return;
  e.preventDefault();
  e.target.focus();
  if(!document.execCommand('insertText', false, text)){
    const start=e.target.selectionStart??e.target.value.length;
    const end=e.target.selectionEnd??start;
    e.target.setRangeText(text, start, end, 'end');
    e.target.dispatchEvent(new Event('input',{bubbles:true}));
  }
});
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

let vItems=[],vI=0,viewOpen=false;
function inFrame(){return window.parent&&window.parent!==window}
function tellView(open){
  const src=open&&vItems[vI]?vItems[vI]:'';
  try{parent.postMessage({type:'unica-view', open:!!open, src, index:vI, total:vItems.length}, location.origin)}catch(_){}
}
function openV(items,i){vItems=items;vI=i;viewOpen=true;drawV(); if(inFrame()){tellView(true); return} $('vw').classList.add('open');$('vw').setAttribute('aria-hidden','false')}
function closeV(){viewOpen=false;$('vw').classList.remove('open');$('vw').setAttribute('aria-hidden','true');$('vb').innerHTML='';tellView(false)}
function stepV(dir){if(!vItems.length) return; vI=(vI+dir+vItems.length)%vItems.length; drawV(); if(inFrame()) tellView(true)}
function drawV(){const multi=vItems.length>1;$('vb').innerHTML=`<img src="${vItems[vI]}" alt="">`;['vp','vn','vc'].forEach(id=>$(id).classList.toggle('hide',!multi));$('vc').textContent=(vI+1)+' / '+vItems.length}
$('vp').onclick=e=>{e.stopPropagation();stepV(-1)};
$('vn').onclick=e=>{e.stopPropagation();stepV(1)};
$('vx').onclick=closeV;$('vw').onclick=e=>{if(e.target===$('vw'))closeV()};
addEventListener('keydown',e=>{
  if(e.key==='Escape'){if($('trimov').classList.contains('open')){closeTrim();return}closeBb();closePoll();closeV();closePk();closeRpk();closeRmenu();$('menu').classList.remove('open');$('plus').classList.remove('on')}
  if(e.key===' '&&$('trimov').classList.contains('open')&&document.activeElement.tagName!=='BUTTON'){e.preventDefault();$('cutPlay').click()}
  if(viewOpen&&vItems.length>1){if(e.key==='ArrowLeft'){$('vp').click();return}if(e.key==='ArrowRight'){$('vn').click();return}}
});
addEventListener('message',e=>{
  if(e.origin!==location.origin||!e.data) return;
  if(e.data.type==='unica-search'){chatQuery=String(e.data.query||''); drawAll(); return}
  if(e.data.type!=='unica-view-nav') return;
  if(e.data.dir==='close'){closeV(); return}
  if(e.data.dir==='prev') stepV(-1);
  if(e.data.dir==='next') stepV(1);
});
addEventListener('play',event=>{
  const node=event.target;
  if(!node||node.tagName!=='VIDEO') return;
  pauseOthers('');
  document.querySelectorAll('video').forEach(video=>{if(video!==node&&!video.paused) video.pause()});
}, true);
addEventListener('pagehide',()=>{
  if(!droppedIds.size) return;
  flushDeletesNow();
  try{
    fetch('/api/feedbacks',{method:'PUT', credentials:'include', keepalive:true, headers:apiHeaders(), body:JSON.stringify({messages:msgs.map(stripMsg), removed:[...flushedRemoved], announcement:{on:!!bb.on, days:[...(bb.days||[])], dates:[...(bb.dates||[])], msg:String(bb.msg||'')}})});
  }catch(_){}
});

let pieceSeq=1, focusId='p0', editing=null, caret=null;
let pieces=[{id:'p0', type:'text', text:''}];
let savedAt=null;
function rememberCaret(field){
  if(!field||!field.dataset||!field.dataset.piece) return;
  savedAt={id:field.dataset.piece, at:field.selectionStart||0};
}
let pollCfg={q:'', options:[], multiple:false, showVoters:false, closes:''};
const pieceId=()=>'p'+(pieceSeq++);
function pieceField(id){return document.querySelector(`#comp [data-piece="${id}"]`)}
const FILE_SVG='<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>';
function readPieces(){
  document.querySelectorAll('#comp textarea[data-piece]').forEach(field=>{
    const piece=pieces.find(item=>item.id===field.dataset.piece);
    if(!piece||piece.type!=='text') return;
    const keep=Number(field.dataset.keepnl||0);
    piece.text=keep?('\n'.repeat(keep)+field.value.replace(/^\n+/, '')):field.value;
  });
}
function pieceReady(){
  return pieces.some(piece=>piece.type==='text'?(piece.text.trim()||piece.text.includes('\n')):true);
}
function upd(){if(!$('upbar')||$('upbar').classList.contains('hide')) $('send').disabled=!pieceReady()}
function mirrorHTML(value, hint){
  if(!value) return hint?`<span class="ph">${esc(hint)}</span>`:'';
  return FMT(value)+(value.endsWith('\n')?'\u200b':'');
}
function soloEmoji(text){
  const trimmed=String(text||'').trim();
  return /^\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*$/u.test(trimmed)?trimmed:'';
}
function paintLine(field){
  const box=field.parentElement;
  const mirror=box&&box.querySelector('.linemirror');
  if(!mirror) return;
  box.classList.toggle('has-emoji', /\p{Extended_Pictographic}/u.test(field.value));
  box.classList.toggle('solo-emoji', Boolean(soloEmoji(field.value)));
  mirror.innerHTML=mirrorHTML(field.value, field.dataset.hint||'');
}
function textPiece(piece, hint, tail){
  const value=piece.shown!==undefined?piece.shown:(piece.text||'');
  const emoji=/\p{Extended_Pictographic}/u.test(value);
  const solo=Boolean(soloEmoji(value));
  const keep=piece.keepnl?` data-keepnl="${piece.keepnl}"`:'';
  return `<div class="tfield${tail?' tail':''}${emoji?' has-emoji':''}${solo?' solo-emoji':''}" data-text-field="${piece.id}"><div class="linemirror" aria-hidden="true">${mirrorHTML(value, hint)}</div><textarea data-piece="${piece.id}"${keep} data-hint="${esc(hint||'')}" rows="1" maxlength="1500" spellcheck="true" aria-label="${replying?'Resposta':'Mensagem'}">${esc(value)}</textarea></div>`;
}
function care(piece){return caret&&caret.id===piece.id?' care-'+caret.rim:''}
function rimBtns(piece, sides){
  return sides.map(side=>`<button type="button" class="rim r-${side}" data-rim="${side}" data-rimid="${piece.id}" tabindex="-1" aria-label="${side==='left'||side==='top'?'Antes':'Depois'}"></button>`).join('');
}
function xBtn(id, label, extra){
  return `<button type="button" class="xbtn${extra?' '+extra:''}" data-rm="${id}" aria-label="${label}">×</button>`;
}
function inlineChip(piece){
  return `<div class="piece chipmedia${care(piece)}">${rimBtns(piece,['left','right'])}<img src="${esc(piece.url)}" alt=""><button type="button" class="xbtn" data-rm="${piece.id}" aria-label="Remover">×</button></div>`;
}
function blockPiece(piece){
  if(piece.type==='poll'){
    const n=(pollCfg.options||[]).length;
    return `<div class="pollrow${care(piece)}">${rimBtns(piece,['top','bottom'])}<button type="button" class="pollchip" data-editpoll><i>${I('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',18)}</i><span><b>${esc(pollCfg.q||'Enquete')}</b><small>Enquete · ${n} opções</small></span></button><button type="button" class="xbtn pollx" data-rmpoll aria-label="Remover enquete">×</button></div>`;
  }
  if(piece.type==='image') return `<div class="piece photo${care(piece)}">${rimBtns(piece,['top','bottom'])}<img src="${esc(piece.url)}" alt="Foto">${xBtn(piece.id,'Remover foto')}</div>`;
  if(piece.type==='video') return `<div class="piece vidprev${care(piece)}">${rimBtns(piece,['top','bottom'])}<video src="${esc(piece.url)}" controls preload="metadata" playsinline></video>${xBtn(piece.id,'Remover vídeo')}</div>`;
  if(piece.type==='audio') return `<div class="piece audprev${care(piece)}">${rimBtns(piece,['top','bottom'])}${audHTML(piece.url, piece.duration||0)}${xBtn(piece.id,'Remover áudio')}</div>`;
  return `<div class="piece docrow${care(piece)}">${rimBtns(piece,['top','bottom'])}${I(FILE_SVG,16)}<b>${esc(piece.name||'Arquivo')}</b>${xBtn(piece.id,'Remover documento')}</div>`;
}
function tidyPieces(){
  const next=[];
  pieces.forEach(piece=>{
    const prev=next[next.length-1];
    if(piece.type==='text'&&prev?.type==='text'){
      if(focusId===piece.id) focusId=prev.id;
      prev.text+=piece.text;
      return;
    }
    next.push(piece);
  });
  if(!next.length||next[next.length-1].type!=='text') next.push({id:pieceId(), type:'text', text:''});
  pieces=next;
  if(!pieces.some(piece=>piece.id===focusId)) focusId=([...pieces].reverse().find(piece=>piece.type==='text')||pieces[0]).id;
}
function drawPieces(keep){
  const hint=replying?'Escreva uma resposta…':'Escreva uma mensagem…';
  const lastText=[...pieces].reverse().find(piece=>piece.type==='text')||null;
  let html='', row=[], hold=null;
  const flush=()=>{
    if(!row.length&&!hold) return;
    const items=hold?[...row, hold]:row;
    html+=`<div class="irow">${items.map(piece=>piece.type==='text'?textPiece(piece, piece===lastText&&!piece.text?hint:'', true):inlineChip(piece)).join('')}</div>`;
    row=[];
    hold=null;
  };
  pieces.forEach((piece, index)=>{
    const next=pieces[index+1];
    if(piece.type==='image'&&piece.display){row.push(piece); return}
    if(piece.type==='text'){
      const prev=pieces[index-1];
      const beside=Boolean((prev&&prev.type==='image'&&prev.display)||(next&&next.type==='image'&&next.display));
      const onlyBreaks=Boolean(piece.text)&&!piece.text.replace(/\n/g,'');
      if(onlyBreaks&&beside){
        flush();
        const breaks=(piece.text.match(/\n/g)||[]).length;
        const blanks=Math.max(0, breaks-1);
        if(blanks) html+=`<div class="flowgap" style="height:${blanks*22}px"></div>`;
        hold={...piece, shown:'', keepnl:breaks};
        return;
      }
      const bare=!piece.text.replace(/\n/g,'');
      const gap=piece.text.includes('\n')||piece.id===focusId;
      if(bare&&!gap&&row.length&&next&&next.type==='image'&&next.display) return;
      if(piece.text.includes('\n')&&bare){flush(); html+=textPiece(piece, ''); return}
      if(bare&&!gap&&piece!==lastText) return;
      flush();
      html+=textPiece(piece, piece===lastText&&!piece.text?hint:'');
      return;
    }
    flush();
    html+=blockPiece(piece);
  });
  flush();
  if(!html) html=textPiece(lastText||pieces[0]||{id:focusId, type:'text', text:''}, hint);
  $('pieces').innerHTML=html;
  pieces.forEach(piece=>{
    if(piece.type!=='text') return;
    const field=pieceField(piece.id);
    const shown=field&&field.dataset.keepnl?'':(piece.text||'');
    if(field&&field.value!==shown) field.value=shown;
  });
  hydrateAudio($('pieces'));
  fitPhotos($('pieces'));
  if(caret){const box=$('caret'); if(box) box.focus()}
  else if(!keep){
    const field=pieceField(focusId);
    if(field){field.focus({preventScroll:true}); const end=field.value.length; field.setSelectionRange(end,end); rememberCaret(field)}
  }
  $('editnote').classList.toggle('hide',!editing);
  if(editing) $('editlabel').textContent=editing.path!==undefined?'Editando resposta':'Editando mensagem';
  $('replynote').classList.toggle('hide',!replying||!!editing);
  if(replying) $('replylabel').textContent='Respondendo '+replying.name;
  $('send').setAttribute('aria-label', editing?'Salvar':'Enviar');
  upd();
}
function focusCaret(id, rim){
  caret={id, rim};
  drawPieces();
}
function breakBefore(id){
  readPieces();
  const index=pieces.findIndex(piece=>piece.id===id);
  if(index<0) return;
  const previous=pieces[index-1];
  if(previous?.type==='text'){previous.text=(previous.text||'')+'\n'; focusId=previous.id}
  else{const text={id:pieceId(), type:'text', text:'\n'}; pieces.splice(index, 0, text); focusId=text.id}
  caret=null;
  tidyPieces();
  drawPieces();
}
function breakAfter(id){
  readPieces();
  const index=pieces.findIndex(piece=>piece.id===id);
  if(index<0) return;
  const following=pieces[index+1];
  if(following?.type==='text'){following.text='\n'+(following.text||''); focusId=following.id}
  else{const text={id:pieceId(), type:'text', text:'\n'}; pieces.splice(index+1, 0, text); focusId=text.id}
  caret=null;
  tidyPieces();
  drawPieces();
}
function writeAt(id, rim, text){
  readPieces();
  const index=pieces.findIndex(piece=>piece.id===id);
  if(index<0||!text) return;
  if(rim==='left'||rim==='top'){
    const previous=pieces[index-1];
    if(previous?.type==='text'){previous.text+=text; focusId=previous.id}
    else{const made={id:pieceId(), type:'text', text}; pieces.splice(index, 0, made); focusId=made.id}
  }else{
    const following=pieces[index+1];
    if(following?.type==='text'){following.text=text+following.text; focusId=following.id}
    else{const made={id:pieceId(), type:'text', text}; pieces.splice(index+1, 0, made); focusId=made.id}
  }
  caret=null;
  tidyPieces();
  drawPieces();
}
function focusedText(){
  return pieces.find(piece=>piece.id===focusId&&piece.type==='text')||[...pieces].reverse().find(piece=>piece.type==='text');
}
function insertEmoji(emoji){
  readPieces();
  const host=focusedText();
  const field=host&&pieceField(host.id);
  if(!field) return;
  field.setRangeText(emoji, field.selectionStart, field.selectionEnd, 'end');
  host.text=field.value;
  paintLine(field);
  field.focus();
  upd();
}
function insertBlocks(blocks){
  readPieces();
  const made=blocks.map(block=>({...block, id:pieceId()}));
  if(caret){
    const index=pieces.findIndex(piece=>piece.id===caret.id);
    const at=(caret.rim==='left'||caret.rim==='top')?index:index+1;
    pieces.splice(Math.max(0, at), 0, ...made);
    const after=pieces[Math.max(0, at)+made.length];
    if(after?.type==='text') focusId=after.id;
    else{const text={id:pieceId(), type:'text', text:''}; pieces.splice(Math.max(0, at)+made.length, 0, text); focusId=text.id}
    caret=null;
    drawPieces();
    return;
  }
  const host=focusedText();
  const field=host&&pieceField(host.id);
  const index=host?pieces.indexOf(host):-1;
  const keep=field?Number(field.dataset.keepnl||0):0;
  let at=host?host.text.length:0;
  if(field&&document.activeElement===field) at=(field.selectionStart||0)+keep;
  else if(savedAt&&host&&savedAt.id===host.id) at=Math.min(savedAt.at+keep, host.text.length);
  if(host&&(!host.text||at<=0)){
    pieces.splice(index, 0, ...made);
    focusId=host.id;
  }else if(host){
    const before=host.text.slice(0,at), after=host.text.slice(at);
    host.text=before;
    const next={id:pieceId(), type:'text', text:after};
    pieces.splice(index+1, 0, ...made, next);
    focusId=next.id;
  }else{
    const next={id:pieceId(), type:'text', text:''};
    pieces.push(...made, next);
    focusId=next.id;
  }
  drawPieces();
}
function resetPieces(){
  focusId=pieceId();
  pieces=[{id:focusId, type:'text', text:''}];
  pollCfg={q:'', options:[], multiple:false, showVoters:false, closes:''};
  editing=null;
  replying=null;
  replyTag='';
  drawPieces();
}
function blocksForEdit(item){
  const source=Array.isArray(item.blocks)&&item.blocks.length?item.blocks.map(block=>({...block})):blocksOf(item).flatMap(block=>{
    if(block.type==='emoji') return [{type:'text', text:block.emoji||''}];
    if(block.type==='gifcard') return block.titulo?[{type:'text', text:block.titulo}]:[];
    return [{...block}];
  });
  const list=source.map(block=>({...block, id:pieceId()}));
  if(!list.length) list.push({id:pieceId(), type:'text', text:''});
  if(list[0].type!=='text') list.unshift({id:pieceId(), type:'text', text:''});
  if(list[list.length-1].type!=='text') list.push({id:pieceId(), type:'text', text:''});
  return list;
}
function startEdit(item, path){
  if(!item) return;
  clearReply();
  editing={id:path!==undefined?byIdFrom(item):item.id, path, item};
  pieces=blocksForEdit(item);
  focusId=([...pieces].reverse().find(piece=>piece.type==='text')||pieces[0]).id;
  pollCfg=item.poll?{q:item.poll.q, options:item.poll.options.map(option=>({id:option.id, label:option.label, votes:[...(option.votes||[])]})), multiple:!!item.pollMultiple, showVoters:!!item.pollShowVoters, closes:item.pollClosesAt?String(item.pollClosesAt):''}:{q:'', options:[], multiple:false, showVoters:false, closes:''};
  drawPieces();
  $('comp').scrollIntoView({block:'nearest'});
}
function byIdFrom(item){
  for(const message of msgs){
    if(message===item) return message.id;
    let found=null;
    walkReplies(message.rep, reply=>{if(reply===item) found=message.id});
    if(found) return found;
  }
  return item.id;
}
function packedBlocks(){
  readPieces();
  const blocks=[];
  pieces.forEach(piece=>{
    if(piece.type==='text'){
      if(piece.text.trim()) blocks.push({type:'text', text:piece.text.replace(/^[ \t]+|[ \t]+$/g,'')});
      else if(piece.text.includes('\n')) blocks.push({type:'text', text:piece.text});
    }else if(piece.type==='image') blocks.push({type:'image', url:piece.url, ...(piece.display?{display:piece.display}:{})});
    else if(piece.type==='video'||piece.type==='audio'||piece.type==='document') blocks.push({type:piece.type, url:piece.url, name:piece.name||'Arquivo', ...(piece.duration?{duration:piece.duration}:{})});
    else if(piece.type==='poll') blocks.push({type:'poll'});
  });
  return blocks;
}
function absoluteStamp(value){
  if(!value) return '';
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'':date.toISOString();
}
function localStampInput(value){
  const stamp=absoluteStamp(value);
  if(!stamp) return '';
  const date=new Date(stamp);
  const local=new Date(date.getTime()-date.getTimezoneOffset()*60000);
  return local.toISOString().slice(0,16);
}
function pollPayload(){
  if(!pieces.some(piece=>piece.type==='poll')||!pollCfg.q) return {};
  const closes=absoluteStamp(pollCfg.closes);
  return {poll:{q:pollCfg.q, options:pollCfg.options.map(option=>({id:option.id, label:option.label, votes:[...(option.votes||[])]}))}, ...(pollCfg.multiple?{pollMultiple:true}:{}), ...(pollCfg.showVoters?{pollShowVoters:true}:{}), ...(closes?{pollClosesAt:closes}:{})};
}
function applyContent(target, blocks){
  target.text=blocks.filter(block=>block.type==='text').map(block=>block.text).join('\n\n');
  target.blocks=blocks;
  target.media=[];
  delete target.sticker;
  delete target.gif;
  delete target.poll; delete target.pollMultiple; delete target.pollShowVoters; delete target.pollClosesAt;
  Object.assign(target, pollPayload());
  target.edited=true;
}
function send(){
  if(!MY_ID||!ME){toast('Entre de novo para enviar'); void syncIdentity(); return}
  const blocks=packedBlocks();
  if(!blocks.length) return;
  if(blocks.some(block=>block.type==='poll')&&pollCfg.closes){
    const closeValue=localStampInput(pollCfg.closes);
    const original=editing?localStampInput((editing.path!==undefined?getR(byId(editing.id), editing.path):byId(editing.id))?.pollClosesAt||''):'';
    if(pollClosePast(closeValue)&&closeValue!==original){toast('A data de encerramento precisa ser no futuro'); return}
  }
  if(editing){
    const message=byId(editing.id);
    const target=editing.path!==undefined?getR(message, editing.path):message;
    if(!message||!target){resetPieces(); return}
    applyContent(target, blocks);
    const path=editing.path, fresh=message;
    resetPieces();
    if(path!==undefined) drawFoot(fresh); else drawMtx(fresh);
    schedulePush();
    return;
  }
  if(replying){
    const target=replying;
    const message=byId(target.id);
    if(!message){resetPieces(); return}
    const obj={id:'r'+Date.now().toString(36)+nid++, authorId:MY_ID, a:ME, time:hhmm(), text:'', media:[], rx:{}, kids:[]};
    applyContent(obj, blocks);
    delete obj.edited;
    hold(obj.id);
    if(target.ri!==undefined&&message.rep[target.ri]) (message.rep[target.ri].kids=message.rep[target.ri].kids||[]).push(obj);
    else message.rep.push(obj);
    message.open=true;
    resetPieces();
    drawFoot(message);
    const fresh=document.querySelector(`.msg[data-id="${message.id}"] .thread .rp:last-child`);
    if(fresh) fresh.scrollIntoView({block:'nearest', behavior:'smooth'});
    schedulePush();
    return;
  }
  const text=blocks.filter(block=>block.type==='text').map(block=>block.text).join('\n\n');
  const used=new Set(msgs.map(item=>Number(item.id)));
  let id=0;
  do{id=Math.floor(Math.random()*900000000)+1}while(used.has(id));
  if(id>=nid) nid=id+1;
  const message={id, mine:true, authorId:MY_ID, a:ME, text, blocks, media:[], rx:{}, rep:[], open:false, replying:false, createdAt:new Date().toISOString(), ...pollPayload()};
  hold(message.id);
  msgs.push(message);
  resetPieces();
  if(viewSaved||chatQuery.trim()){viewSaved=false;updSaved();drawAll()}else addMsg(message);
  requestAnimationFrame(()=>toBottom(true));
  schedulePush();
}
function demoHeader(){
  const headers={};
  const demo=localStorage.getItem('unica-demo-profile')||'matheus';
  if(demo==='helena'||demo==='matheus') headers['x-unica-demo']=demo;
  return headers;
}
function setProgress(ratio){
  const bar=$('upbar');
  if(!bar) return;
  if(ratio==null){bar.classList.add('hide'); upd(); return}
  bar.classList.remove('hide');
  $('uplabel').textContent=ratio<=0?'Preparando...':'Enviando '+Math.round(ratio*100)+'%';
  $('upfill').style.width=Math.round(Math.max(0, Math.min(1, ratio))*100)+'%';
  $('send').disabled=true;
}
function fileMime(file){
  const type=String(file.type||'').split(';')[0].trim().toLowerCase();
  if(type&&type!=='application/octet-stream') return type;
  const name=String(file.name||'').toLowerCase();
  if(name.endsWith('.jpg')||name.endsWith('.jpeg')) return 'image/jpeg';
  if(name.endsWith('.png')) return 'image/png';
  if(name.endsWith('.webp')) return 'image/webp';
  if(name.endsWith('.gif')) return 'image/gif';
  if(name.endsWith('.mp3')) return 'audio/mpeg';
  if(name.endsWith('.m4a')) return 'audio/mp4';
  if(name.endsWith('.aac')) return 'audio/aac';
  if(name.endsWith('.wav')) return 'audio/wav';
  if(name.endsWith('.ogg')) return 'audio/ogg';
  if(name.endsWith('.webm')) return 'video/webm';
  if(name.endsWith('.mp4')||name.endsWith('.m4v')) return 'video/mp4';
  if(name.endsWith('.mov')) return 'video/quicktime';
  if(name.endsWith('.mkv')) return 'video/x-matroska';
  if(name.endsWith('.3gp')) return 'video/3gpp';
  if(name.endsWith('.avi')) return 'video/x-msvideo';
  if(name.endsWith('.mpeg')||name.endsWith('.mpg')) return 'video/mpeg';
  if(name.endsWith('.pdf')) return 'application/pdf';
  return 'application/octet-stream';
}
function xhrSend(method, url, body, headers, onBytes){
  return new Promise((resolve, reject)=>{
    const xhr=new XMLHttpRequest();
    xhr.open(method, url);
    xhr.withCredentials=true;
    Object.entries(headers||{}).forEach(([key,value])=>{if(value) xhr.setRequestHeader(key, value)});
    xhr.upload.onprogress=event=>{if(event.lengthComputable&&onBytes) onBytes(event.loaded, event.total)};
    xhr.onload=()=>{
      let data={};
      try{data=JSON.parse(xhr.responseText||'{}')}catch(_){data={}}
      if(xhr.status===409&&Number.isFinite(Number(data.received))){resolve({conflict:true, received:Number(data.received)}); return}
      if(xhr.status<200||xhr.status>=300){reject(new Error('file')); return}
      resolve(data);
    };
    xhr.onerror=()=>reject(new Error('file'));
    xhr.send(body);
  });
}
async function confirmStored(result){
  if(!result||!result.url||!String(result.url).startsWith('/api/uploads/up-')) throw new Error('file');
  for(let attempt=0; attempt<4; attempt++){
    try{
      const response=await fetch(result.url,{credentials:'include', cache:'no-store', headers:{Range:'bytes=0-1'}});
      if(response.ok||response.status===206){
        const bytes=await response.arrayBuffer();
        if(bytes.byteLength) return result;
      }
    }catch(_){}
    await new Promise(resolve=>setTimeout(resolve, 250*(attempt+1)));
  }
  throw new Error('file');
}
async function uploadOnce(file, onProgress){
  const mime=fileMime(file);
  const demo=demoHeader();
  if(file.size<=4*1024*1024){
    if(onProgress) onProgress(0);
    return xhrSend('POST','/api/uploads', file, {'content-type':mime,'x-upload-direct':'1','x-upload-name':encodeURIComponent(file.name||'arquivo'), ...demo}, (loaded,total)=>onProgress&&onProgress(total?loaded/total:0));
  }
  const opened=await xhrSend('POST','/api/uploads', JSON.stringify({name:file.name||'arquivo', mime, size:file.size}), {'Content-Type':'application/json', ...demo});
  let offset=0;
  const chunk=opened.chunkSize||1536*1024;
  let done=null;
  if(onProgress) onProgress(0);
  while(offset<file.size){
    const slice=file.slice(offset, Math.min(file.size, offset+chunk));
    const body=await xhrSend('PUT', `/api/uploads/${opened.id}`, slice, {'x-upload-offset':String(offset), ...demo}, loaded=>{if(onProgress) onProgress(file.size?(offset+loaded)/file.size:1)});
    if(body.conflict){
      if(body.received==null||body.received<=offset) throw new Error('file');
      offset=body.received;
      if(onProgress) onProgress(file.size?offset/file.size:1);
      continue;
    }
    offset+=slice.size;
    if(onProgress) onProgress(file.size?offset/file.size:1);
    if(body.url) done=body;
  }
  if(done&&done.url) return done;
  return xhrSend('POST', `/api/uploads/${opened.id}`, null, demo);
}
async function uploadFile(file, onProgress){
  try{return await confirmStored(await uploadOnce(file, onProgress))}
  catch(_){return confirmStored(await uploadOnce(file, onProgress))}
}
function photoHTML(url, index){
  return `<button type="button" class="photo feedshot" data-gal="${esc(url)}" aria-label="Ampliar foto"><img src="${esc(url)}" alt="Foto" decoding="async"><span class="feedshot-more hide">Ver imagem completa</span></button>`;
}
function markPhotoFrame(btn){
  const img=btn&&btn.querySelector('img');
  const more=btn&&btn.querySelector('.feedshot-more');
  if(!img||!more) return;
  const check=()=>{
    if(img.naturalWidth<1||img.naturalHeight<1) return;
    const box=btn.getBoundingClientRect();
    if(box.width<2||box.height<2) return;
    const scale=Math.max(box.width/img.naturalWidth, box.height/img.naturalHeight);
    const shownW=box.width/scale, shownH=box.height/scale;
    const limited=img.naturalWidth-shownW>24||img.naturalHeight-shownH>24;
    more.classList.toggle('hide', !limited);
    btn.setAttribute('aria-label', limited?'Ver imagem completa':'Ampliar foto');
  };
  if(img.complete) check();
  else img.addEventListener('load', check, {once:true});
}
function fitPhoto(img){
  img.style.width='100%';
  img.style.maxWidth='100%';
  img.style.height='100%';
  img.style.maxHeight='100%';
  img.style.objectFit='cover';
  markPhotoFrame(img.closest('.photo'));
}
function fitPhotos(root){if(root) root.querySelectorAll('.photo img').forEach(fitPhoto)}
async function addFiles(files, forced){
  const batch=[];
  const audios=[];
  const list=[...files];
  try{
    for(const file of list){
      const name=String(file.name||'').toLowerCase();
      const type=String(file.type||'').toLowerCase();
      const kind=forced||(type.startsWith('audio/')?'audio':type.startsWith('image/')||/\.(png|jpe?g|gif|webp)$/.test(name)?'image':type.startsWith('video/')||/\.(mp4|m4v|mov|webm|mkv|3gp|avi|mpeg|mpg)$/.test(name)?'video':'document');
      if(kind==='audio'){audios.push(file); continue}
      try{
        setProgress(0);
        const saved=await uploadFile(file, setProgress);
        if(kind==='image') batch.push({type:'image', url:saved.url});
        else batch.push({type:kind, url:saved.url, name:saved.name||file.name||'Arquivo'});
      }catch(_){toast('Não foi possível enviar o arquivo')}
    }
  }finally{setProgress(null)}
  if(batch.length) insertBlocks(batch);
  audios.forEach(openTrim);
}
function placeMenu(){
  const menu=$('menu'), button=$('plus');
  if(!menu||!button) return;
  if(menu.parentElement!==document.body) document.body.appendChild(menu);
  const rect=button.getBoundingClientRect();
  menu.style.position='fixed';
  menu.style.zIndex='90';
  menu.style.left=Math.max(8, Math.min(rect.left, window.innerWidth-228))+'px';
  menu.style.right='auto';
  menu.style.width='220px';
  if(rect.top>240){
    menu.style.top='auto';
    menu.style.bottom=(window.innerHeight-rect.top+12)+'px';
  }else{
    menu.style.bottom='auto';
    menu.style.top=(rect.bottom+12)+'px';
  }
}
$('plus').onclick=e=>{
  e.stopPropagation();
  const open=$('menu').classList.toggle('open');
  $('plus').classList.toggle('on', open);
  if(open) placeMenu();
};
$('menu').onclick=e=>{
  const b=e.target.closest('[data-f]');if(!b)return;
  const kind=b.dataset.f;
  $('menu').classList.remove('open');$('plus').classList.remove('on');
  if(kind==='img'||kind==='vid'||kind==='aud'||kind==='doc'){$({img:'fImg',vid:'fVid',aud:'fAud',doc:'fDoc'}[kind]).click();return}
  if(kind==='emoji'){openMainTools('e');return}
  if(kind==='stk'){openMainTools('s');return}
  if(kind==='gif'){openMainTools('g');return}
  if(kind==='poll') openPoll();
};
Object.entries({fImg:'image', fVid:'video', fAud:'audio', fDoc:'document'}).forEach(([id,kind])=>{$(id).onchange=e=>{void addFiles(e.target.files, kind); e.target.value=''}});
$('comp').addEventListener('paste',e=>{
  if(!e.target.matches('textarea'))return;
  const plain=String(e.clipboardData?.getData('text/plain')||'').replace(/\r\n/g,'\n');
  const text=pastedTopics(e.clipboardData);
  if(text.trim()){
    if(text!==plain){
      e.preventDefault();
      e.target.focus();
      if(!document.execCommand('insertText', false, text)){
        const start=e.target.selectionStart??e.target.value.length;
        const end=e.target.selectionEnd??start;
        e.target.setRangeText(text, start, end, 'end');
        e.target.dispatchEvent(new Event('input',{bubbles:true}));
      }
    }
    return;
  }
  const fs=[...(e.clipboardData?.files||[])];
  if(fs.length){e.preventDefault(); void addFiles(fs)}
});
$('comp').addEventListener('input',e=>{
  if(!e.target.matches('textarea[data-piece]')) return;
  const piece=pieces.find(item=>item.id===e.target.dataset.piece);
  if(piece){
    const keep=Number(e.target.dataset.keepnl||0);
    piece.text=keep?('\n'.repeat(keep)+e.target.value.replace(/^\n+/, '')):e.target.value;
  }
  paintLine(e.target);
  rememberCaret(e.target);
  upd();
});
$('comp').addEventListener('focusin',e=>{
  if(e.target.id==='caret') return;
  if(e.target.matches('textarea[data-piece]')){caret=null; focusId=e.target.dataset.piece; rememberCaret(e.target)}
});
$('comp').addEventListener('focusout',e=>{
  if(e.target.matches&&e.target.matches('textarea[data-piece]')) rememberCaret(e.target);
});
document.addEventListener('selectionchange',()=>{
  const el=document.activeElement;
  if(el&&el.matches&&el.matches('textarea[data-piece]')) rememberCaret(el);
});
$('sheet').addEventListener('mousedown',e=>{
  if(e.target.closest('button,textarea,input,video,audio,a')) return;
  const zone=e.target.closest('[data-text-field]');
  if(zone){const field=zone.querySelector('textarea'); if(field) field.focus({preventScroll:true}); return}
  const y=e.clientY;
  const media=[...document.querySelectorAll('#pieces .photo,#pieces .vidprev,#pieces .audprev,#pieces .docrow,#pieces .pollrow')];
  let after=null;
  media.forEach(el=>{
    const rect=el.getBoundingClientRect();
    if(y>=rect.bottom-8&&y<=rect.bottom+36) after=el;
  });
  if(after){
    const rim=after.querySelector('[data-rim="bottom"]');
    if(rim){e.preventDefault(); focusCaret(rim.dataset.rimid,'bottom'); return}
  }
  const fields=[...document.querySelectorAll('#pieces textarea[data-piece]')];
  let best=null, bestDist=1e9;
  fields.forEach(field=>{
    const rect=field.getBoundingClientRect();
    const dist=y<rect.top?rect.top-y:y>rect.bottom?y-rect.bottom:0;
    if(dist<bestDist){bestDist=dist; best=field}
  });
  if(best) best.focus({preventScroll:true});
});
$('comp').addEventListener('keydown',e=>{
  if(e.target.id==='caret'&&caret){
    if(e.key==='Enter'){e.preventDefault(); if(caret.rim==='left'||caret.rim==='top') breakBefore(caret.id); else breakAfter(caret.id); return}
    if(e.key==='Backspace'||e.key==='Delete'){
      e.preventDefault();
      const id=caret.id;
      caret=null;
      readPieces();
      pieces=pieces.filter(piece=>piece.id!==id);
      tidyPieces();
      drawPieces();
      return;
    }
    if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault(); writeAt(caret.id, caret.rim, e.key)}
    return;
  }
  if(!e.target.matches('textarea[data-piece]')) return;
  if(e.key==='Enter'&&!e.isComposing&&e.target.closest('.tfield.tail')){
    requestAnimationFrame(()=>{
      readPieces();
      paintLine(e.target);
      rememberCaret(e.target);
    });
  }
  if(e.key==='Escape'&&editing){e.preventDefault(); resetPieces()}
  if(e.key==='Escape'&&replying){e.preventDefault(); clearReply()}
});
$('comp').onclick=e=>{
  const ap=e.target.closest('.ap');
  if(ap){
    const url=ap.dataset.au,a=getAudio(url);
    if(e.target.closest('[data-spd]')){const r=({1:1.5,1.5:2,2:1})[rates[url]||1];rates[url]=r;a.playbackRate=r;e.target.closest('[data-spd]').textContent=(r===1?'1':String(r))+'x';return}
    const sk=e.target.closest('[data-seek]');
    if(sk){const total=spanOf(ap,a); if(total){const rect=sk.getBoundingClientRect();a.currentTime=Math.min(1,Math.max(0,(e.clientX-rect.left)/rect.width))*total;paintAp(url)} return}
    if(e.target.closest('[data-play]')){
      if(a.paused){pauseOthers(url); beginPlay(a, url)}
      else{a.pause();setPlay(url,false)}
    }
    return;
  }
  const rim=e.target.closest('[data-rim]');
  if(rim){e.preventDefault(); focusCaret(rim.dataset.rimid, rim.dataset.rim); return}
  const remove=e.target.closest('[data-rm]');
  if(remove){readPieces(); caret=null; pieces=pieces.filter(piece=>piece.id!==remove.dataset.rm); tidyPieces(); drawPieces(); return}
  if(e.target.closest('[data-rmpoll]')){readPieces(); pieces=pieces.filter(piece=>piece.type!=='poll'); pollCfg={q:'', options:[], multiple:false, showVoters:false, closes:''}; drawPieces(); return}
  if(e.target.closest('[data-editpoll]')) openPoll();
};
['dragenter','dragover'].forEach(ev=>$('comp').addEventListener(ev,e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();$('comp').classList.add('drag')}}));
['dragleave','drop'].forEach(ev=>$('comp').addEventListener(ev,()=>$('comp').classList.remove('drag')));
$('comp').addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();void addFiles(e.dataTransfer.files)}});
$('send').onclick=send;
$('editcancel').onclick=()=>resetPieces();
$('replycancel').onclick=()=>clearReply();
drawPieces();

let rec=null,stream=null,chunks=[],tmr=null,sec=0,cancelled=false,recTarget='main';
let trimFile=null, trimBusy=false, trimQueue=[], trimDest='main', trimBuffer=null;
let trimAC=null, trimDur=0, trimS=0, trimE=0, trimPeaks=[], trimPP=-1, trimVL=0, trimVR=0, trimSrc=null, trimT0=0, trimRaf=0;
function tellTrim(open){
  try{parent.postMessage({type:'unica-trim', open:!!open}, location.origin)}catch(_){}
}
function trimClamp(value, min, max){return Math.min(max, Math.max(min, value))}
function trimFmt(time){
  const safe=Math.max(0, time), minutes=Math.floor(safe/60), rest=safe-minutes*60;
  return minutes+':'+(rest<10?'0':'')+rest.toFixed(1);
}
function trimPill(length){
  if(length>=60) return trimFmt(length).replace(/\.\d$/,'');
  return length.toFixed(1).replace('.',',')+' s';
}
function encodeWav(buffer){
  const channels=buffer.numberOfChannels, rate=buffer.sampleRate, length=buffer.length;
  const data=channels*length*2;
  const out=new ArrayBuffer(44+data);
  const view=new DataView(out);
  const write=s=>{for(let i=0;i<s.length;i++) view.setUint8(p++, s.charCodeAt(i))};
  let p=0;
  write('RIFF'); view.setUint32(p,36+data,true); p+=4; write('WAVE'); write('fmt ');
  view.setUint32(p,16,true); p+=4; view.setUint16(p,1,true); p+=2; view.setUint16(p,channels,true); p+=2;
  view.setUint32(p,rate,true); p+=4; view.setUint32(p,rate*channels*2,true); p+=4; view.setUint16(p,channels*2,true); p+=2; view.setUint16(p,16,true); p+=2;
  write('data'); view.setUint32(p,data,true); p+=4;
  const chans=[];
  for(let c=0;c<channels;c++) chans.push(buffer.getChannelData(c));
  for(let i=0;i<length;i++){
    for(let c=0;c<channels;c++){
      const sample=Math.max(-1, Math.min(1, chans[c][i]||0));
      view.setInt16(p, sample<0?sample*0x8000:sample*0x7fff, true);
      p+=2;
    }
  }
  return new Blob([out],{type:'audio/wav'});
}
async function sliceAudio(file, start, duration){
  const ctx=new AudioContext();
  try{
    const buffer=trimBuffer||await ctx.decodeAudioData((await file.arrayBuffer()).slice(0));
    trimBuffer=buffer;
    const from=Math.max(0, Math.floor(start*buffer.sampleRate));
    const count=Math.max(1, Math.min(buffer.length-from, Math.floor(duration*buffer.sampleRate)));
    const cut=ctx.createBuffer(buffer.numberOfChannels, count, buffer.sampleRate);
    for(let c=0;c<buffer.numberOfChannels;c++) cut.getChannelData(c).set(buffer.getChannelData(c).subarray(from, from+count));
    return encodeWav(cut);
  }finally{await ctx.close()}
}
function trimLayout(){
  const wave=$('cutWave'), canvas=$('cutCv'), buffer=trimBuffer;
  if(!wave||!canvas||!buffer) return;
  const width=wave.clientWidth, count=Math.max(1, Math.floor(width/7));
  const data=buffer.getChannelData(0), block=Math.floor(data.length/count), step=Math.max(1, Math.floor(block/150));
  const next=[];
  let max=0;
  for(let index=0;index<count;index++){
    let peak=0;
    const from=index*block, to=index===count-1?data.length:(index+1)*block;
    for(let cursor=from;cursor<to;cursor+=step) peak=Math.max(peak, Math.abs(data[cursor]||0));
    next.push(peak);
    if(peak>max) max=peak;
  }
  trimPeaks=next.map(peak=>max?peak/max:0);
  trimPaint();
}
function trimPaint(){
  const wave=$('cutWave'), canvas=$('cutCv'), fill=$('cutFill'), sel=$('cutSel');
  const context=canvas&&canvas.getContext('2d');
  if(!wave||!context||!fill||!sel||!trimBuffer) return;
  const width=wave.clientWidth, height=wave.clientHeight, ratio=window.devicePixelRatio||1;
  canvas.width=Math.round(width*ratio); canvas.height=Math.round(height*ratio);
  context.setTransform(ratio,0,0,ratio,0,0);
  context.clearRect(0,0,width,height);
  const total=trimDur||1, span=Math.max(0.05, trimE-trimS);
  const audioWidth=((trimE-trimS)/total)*width, box=Math.max(audioWidth, 44);
  const left=trimClamp((trimS/total)*width-(box-audioWidth)/2, 0, Math.max(0, width-box));
  trimVL=left; trimVR=left+box;
  fill.style.left=left+'px'; fill.style.width=box+'px';
  sel.style.left=left+'px'; sel.style.width=box+'px';
  sel.classList.toggle('nr', audioWidth<70);
  const played=trimPP>=0?(trimPP-trimS)/span:-1;
  fill.style.setProperty('--r', played>=0?(100-played*100)+'%':'100%');
  $('cutStart').textContent=trimFmt(trimS);
  $('cutEnd').textContent=trimFmt(trimE);
  $('cutPill').textContent=trimPill(Math.max(0, trimE-trimS));
  $('cutLeft').setAttribute('aria-valuetext', trimFmt(trimS));
  $('cutRight').setAttribute('aria-valuetext', trimFmt(trimE));
  for(let index=0;index<trimPeaks.length;index++){
    const x=index*7+3.5, bar=Math.max(5, Math.pow(trimPeaks[index]||0, .7)*(height-30));
    const inside=x>=trimVL&&x<=trimVR;
    const done=inside&&played>=0&&(x-trimVL)/Math.max(1, trimVR-trimVL)<=played;
    context.fillStyle=!inside?'#d6d2e6':done?'#fff':'#6a3de0';
    context.beginPath();
    if(context.roundRect) context.roundRect(index*7+2, (height-bar)/2, 3, bar, 1.5);
    else context.rect(index*7+2, (height-bar)/2, 3, bar);
    context.fill();
  }
}
function trimStop(){
  cancelAnimationFrame(trimRaf);
  if(trimSrc){try{trimSrc.stop()}catch(_){} trimSrc=null}
  trimPP=-1;
  const play=$('cutPlay');
  if(play) play.classList.remove('on');
  if(trimBuffer) trimPaint();
}
function trimTick(){
  if(!trimSrc||!trimAC) return;
  const span=Math.max(0.05, trimE-trimS);
  trimPP=trimS+((trimAC.currentTime-trimT0)%span);
  trimPaint();
  trimRaf=requestAnimationFrame(trimTick);
}
function trimPlay(){
  if(!trimAC||!trimBuffer||trimE<=trimS) return;
  if(trimSrc){trimStop(); return}
  void trimAC.resume();
  trimSrc=trimAC.createBufferSource();
  trimSrc.buffer=trimBuffer;
  trimSrc.loop=true;
  trimSrc.loopStart=trimS;
  trimSrc.loopEnd=Math.max(trimS+0.05, trimE);
  trimSrc.connect(trimAC.destination);
  trimSrc.start(0, trimS);
  trimT0=trimAC.currentTime;
  $('cutPlay').classList.add('on');
  trimTick();
}
function trimDrag(mode, event){
  if(!trimDur) return;
  event.preventDefault();
  event.stopPropagation();
  trimStop();
  const node=event.currentTarget;
  node.setPointerCapture(event.pointerId);
  const originX=event.clientX, originStart=trimS, originEnd=trimE, width=$('cutWave').clientWidth||1;
  const min=Math.min(1, trimDur);
  const move=pointer=>{
    const delta=((pointer.clientX-originX)/width)*trimDur;
    if(mode==='l') trimS=trimClamp(originStart+delta, 0, originEnd-min);
    else if(mode==='r') trimE=trimClamp(originEnd+delta, originStart+min, trimDur);
    else{
      const length=originEnd-originStart;
      trimS=trimClamp(originStart+delta, 0, Math.max(0, trimDur-length));
      trimE=trimS+length;
    }
    trimPaint();
  };
  const up=()=>{node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', up)};
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', up);
}
async function openTrim(file, dest){
  if(!file) return;
  const target=dest||'main';
  if($('trimov').classList.contains('open')){trimQueue.push({file, dest:target}); return}
  trimFile=file;
  trimDest=target;
  trimStop();
  $('trimov').classList.add('open');
  $('trimov').setAttribute('aria-hidden','false');
  $('cutOk').disabled=true;
  $('cutPill').textContent='…';
  tellTrim(true);
  const context=new AudioContext();
  try{
    if(context.resume) await context.resume();
    const buffer=await context.decodeAudioData((await file.arrayBuffer()).slice(0));
    trimAC=context;
    trimBuffer=buffer;
    trimDur=buffer.duration;
    trimS=0;
    trimE=buffer.duration;
    $('cutOk').disabled=false;
    requestAnimationFrame(trimLayout);
    $('cutPlay').focus();
  }catch(_){
    try{await context.close()}catch(__){}
    toast('Não foi possível ler este áudio. Tente outro arquivo.');
    closeTrim();
  }
}
function closeTrim(){
  trimStop();
  $('trimov').classList.remove('open');
  $('trimov').setAttribute('aria-hidden','true');
  if(trimAC){const context=trimAC; trimAC=null; void context.close()}
  trimFile=null;
  trimBuffer=null;
  trimPeaks=[];
  trimDur=0;
  const next=trimQueue.shift();
  if(next) openTrim(next.file, next.dest);
  else tellTrim(false);
}
async function confirmTrim(){
  if(!trimFile||!trimBuffer||trimBusy) return;
  trimStop();
  trimBusy=true;
  const start=trimS, end=trimE, span=Math.max(0.2, end-start);
  const full=start<0.35&&Math.abs(span-trimDur)<0.35;
  const dest=trimDest;
  let file=trimFile;
  let name=trimFile.name||'Áudio';
  if(!full){
    try{
      const blob=await sliceAudio(trimFile, start, span);
      file=new File([blob], 'audio.wav', {type:'audio/wav'});
      name='Áudio';
    }catch(_){
      trimBusy=false;
      toast('Não foi possível recortar este trecho.');
      return;
    }
  }
  const duration=Math.round(full?trimDur:span);
  trimBusy=false;
  closeTrim();
  try{
    setProgress(0);
    const saved=await uploadFile(file, setProgress);
    if(dest==='reply'){rd.aud={url:saved.url, dur:duration}; drawRPend()}
    else insertBlocks([{type:'audio', url:saved.url, name, duration}]);
  }catch(_){toast('Não foi possível enviar o áudio')}
  setProgress(null);
}
$('cutWave').addEventListener('pointerdown',event=>{
  if(event.target.closest('#cutSel')||!trimDur) return;
  const rect=$('cutWave').getBoundingClientRect();
  const point=((event.clientX-rect.left)/rect.width)*trimDur;
  const length=trimE-trimS;
  trimStop();
  trimS=trimClamp(point-length/2, 0, Math.max(0, trimDur-length));
  trimE=trimS+length;
  trimPaint();
});
$('cutSel').addEventListener('pointerdown',event=>trimDrag('m', event));
$('cutLeft').addEventListener('pointerdown',event=>trimDrag('l', event));
$('cutRight').addEventListener('pointerdown',event=>trimDrag('r', event));
function trimKey(node, mode){
  node.addEventListener('keydown',event=>{
    const step=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
    if(!step||!trimDur) return;
    event.preventDefault();
    trimStop();
    const amount=step*(event.shiftKey?1:.1), min=Math.min(1, trimDur);
    if(mode==='l') trimS=trimClamp(trimS+amount, 0, trimE-min);
    else trimE=trimClamp(trimE+amount, trimS+min, trimDur);
    trimPaint();
  });
}
trimKey($('cutLeft'),'l');
trimKey($('cutRight'),'r');
$('cutPlay').onclick=trimPlay;
$('cutOk').onclick=()=>{void confirmTrim()};
$('cutClose').onclick=closeTrim;
$('cutCancel').onclick=closeTrim;
$('trimov').onmousedown=e=>{if(e.target===$('trimov')) closeTrim()};
addEventListener('resize',()=>{if(trimBuffer&&$('trimov').classList.contains('open')) trimLayout()});
$('wave').innerHTML=Array.from({length:72},(_,i)=>`<i style="animation-delay:${(i%9)*.11}s"></i>`).join('');
function setRec(on){
  if(recTarget==='main'){
    $('sheet').classList.toggle('hide', on);
    $('recbar').classList.toggle('hide', !on);
    $('plus').classList.toggle('hide', on);
    $('mic').classList.toggle('rec',on);
    $('mic').setAttribute('aria-label',on?'Parar gravação':'Gravar áudio');
    $('micIc').innerHTML=on?IC.stop:IC.mic;
    if(on){$('menu').classList.remove('open'); $('send').disabled=true}else upd();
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
    if(blob.size>80*1024*1024){toast('O áudio passa de 80 MB.'); return}
    const file=new File([blob], 'gravacao.webm', {type:blob.type||'audio/webm'});
    openTrim(file, recTarget==='main'?'main':'reply');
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
const saveBb=()=>{try{localStorage.setItem('unica-feedbacks-anuncio', JSON.stringify(bb))}catch(_){} announceHold=Date.now()+20000; announceTries=0; schedulePush()};
const bbActive=()=>{
  if(!bb.on) return false;
  const dates=(bb.dates||[]).filter(Boolean);
  if(dates.length) return dates.includes(dkey());
  return (bb.days||[]).some(day=>Number(day)===new Date().getDay());
};
const bbMin=()=>{try{return localStorage.getItem('unica-feedbacks-anmin_'+dkey())==='1'}catch(_){return bbMinMem}};
const setBbMin=v=>{bbMinMem=v;try{localStorage.setItem('unica-feedbacks-anmin_'+dkey(),v?'1':'0')}catch(_){}};
let bannerSig='';
function drawBanner(){
  const act=bbActive()&&!bbMin();
  const sig=act?`1|${bb.msg||''}|${(bb.days||[]).join(',')}|${(bb.dates||[]).join(',')}`:'off';
  if(sig===bannerSig) return;
  bannerSig=sig;
  document.querySelector('.top').classList.toggle('empty',!act);
  if(!act){$('bb').innerHTML='';return}
  $('bb').innerHTML=`<div class="an" role="status"><p class="t">${esc(bb.msg||'')}</p><button type="button" class="anb" data-anclose aria-label="Fechar anúncio">×</button></div>`;
}
$('bb').onclick=e=>{
  if(!e.target.closest('[data-anclose]')) return;
  setBbMin(true);
  bannerSig='';
  drawBanner();
};
let cfg=null;
function drawCfg(){
  $('bbOn').checked=cfg.on;
  $('bbDays').innerHTML=DIAS.map((d,i)=>`<button type="button" class="dc ${cfg.days.includes(i)?'on':''}" data-d="${i}" aria-pressed="${cfg.days.includes(i)}">${d}</button>`).join('');
  $('bbDates').innerHTML=cfg.dates.slice().sort().map(d=>`<span class="dt">${d.split('-').reverse().join('/')}<button type="button" data-rd="${d}" aria-label="Remover data">×</button></span>`).join('');
  const dates=cfg.dates||[];
  const act=cfg.on&&(dates.length?dates.includes(dkey()):cfg.days.includes(new Date().getDay()));
  $('bbSt').className='bbst'+(act?' ok':'');
  $('bbSt').textContent=!cfg.on?'O anúncio está desligado.':dates.length?(act?'Hoje o anúncio aparece no topo do chat.':'O anúncio aparece só nas datas escolhidas.'):(act?'Hoje o anúncio aparece no topo do chat.':'O anúncio aparece só nos dias da semana escolhidos.');
}
function openBb(){
  cfg=JSON.parse(JSON.stringify(bb));drawCfg();
  $('bbMsg').value=cfg.msg||'';
  $('bbov').classList.add('open');$('bbov').setAttribute('aria-hidden','false');$('bbMsg').focus();
}
function closeBb(){$('bbov').classList.remove('open');$('bbov').setAttribute('aria-hidden','true')}
syncGestaoUi();
$('btnBb').onclick=()=>{if(gestao())openBb()};$('bbx').onclick=closeBb;$('bbc').onclick=closeBb;
$('bbov').onmousedown=e=>{if(e.target===$('bbov'))closeBb()};
$('bbOn').onchange=()=>{cfg.on=$('bbOn').checked;drawCfg()};
$('bbDays').onclick=e=>{const b=e.target.closest('[data-d]');if(!b)return;const d=+b.dataset.d,i=cfg.days.indexOf(d);i>=0?cfg.days.splice(i,1):cfg.days.push(d);drawCfg()};
$('bbAdd').onclick=()=>{const v=$('bbDate').value;if(!v)return;if(!cfg.dates.includes(v))cfg.dates.push(v);$('bbDate').value='';drawCfg()};
$('bbDates').onclick=e=>{const b=e.target.closest('[data-rd]');if(!b)return;cfg.dates=cfg.dates.filter(x=>x!==b.dataset.rd);drawCfg()};
$('bbMsg').oninput=()=>{cfg.msg=$('bbMsg').value};
$('bbf').onsubmit=e=>{
  e.preventDefault();
  cfg.msg=$('bbMsg').value.trim();
  if((cfg.dates||[]).length) cfg.days=[];
  bb=cfg;saveBb();setBbMin(false);closeBb();drawBanner();toast('Anúncio salvo');
};

function jumpVis(){$('jump').classList.toggle('show',!atBottom(320))}
document.querySelector('.wrap').addEventListener('scroll',()=>{jumpVis();closeRpk();closeRmenu();if($('pk').classList.contains('open'))placePk()},{passive:true});
addEventListener('resize',()=>{fitDock();jumpVis();placePk()});
fitDock();
if(window.ResizeObserver){const dock=document.querySelector('.dock'); if(dock) new ResizeObserver(()=>fitDock()).observe(dock)}
$('jump').onclick=()=>toBottom(true);

let pollSlots=['',''];
function drawPollSlots(){
  $('pollOpts').innerHTML=pollSlots.map((value,index)=>`<div class="prow"><span class="pn">${index+1}</span><input class="f2" data-po="${index}" maxlength="60" placeholder="Opção ${index+1}" value="${esc(value)}">${pollSlots.length>2?`<button type="button" data-pr="${index}" aria-label="Remover opção ${index+1}">×</button>`:''}</div>`).join('');
  $('pollAdd').classList.toggle('hide', pollSlots.length>=6);
}
function openPoll(){
  pollSlots=(pollCfg.options||[]).map(option=>option.label);
  if(pollSlots.length<2) pollSlots=['',''];
  $('pollQ').value=pollCfg.q||'';
  $('pollMulti').checked=!!pollCfg.multiple;
  $('pollVoters').checked=!!pollCfg.showVoters;
  $('pollClose').value=localStampInput(pollCfg.closes);
  pollCloseOriginal=$('pollClose').value;
  $('pollClose').min=pollCloseOriginal&&pollClosePast(pollCloseOriginal)?'':localPollMin();
  $('pollCloseErr').classList.add('hide');
  drawPollSlots();
  $('pollov').classList.add('open');
  $('pollov').setAttribute('aria-hidden','false');
  $('pollQ').focus();
}
function closePoll(){$('pollov').classList.remove('open');$('pollov').setAttribute('aria-hidden','true')}
$('pollx').onclick=closePoll;$('pollc').onclick=closePoll;
$('pollov').onmousedown=e=>{if(e.target===$('pollov'))closePoll()};
$('pollAdd').onclick=()=>{if(pollSlots.length>=6)return; pollSlots.push(''); drawPollSlots()};
$('pollOpts').oninput=e=>{const input=e.target.closest('[data-po]'); if(input) pollSlots[+input.dataset.po]=input.value};
$('pollOpts').onclick=e=>{const button=e.target.closest('[data-pr]'); if(!button) return; pollSlots.splice(+button.dataset.pr,1); drawPollSlots()};
$('pollf').onsubmit=e=>{
  e.preventDefault();
  const question=$('pollQ').value.trim();
  const labels=pollSlots.map(item=>item.trim()).filter(Boolean);
  if(!question||labels.length<2){toast('Escreva a pergunta e pelo menos duas opções');return}
  if(new Set(labels.map(label=>label.toLowerCase())).size!==labels.length){toast('As opções da enquete não podem se repetir');return}
  const closeValue=$('pollClose').value;
  if(pollClosePast(closeValue)&&closeValue!==pollCloseOriginal){$('pollCloseErr').classList.remove('hide'); toast('A data de encerramento precisa ser no futuro'); return}
  $('pollCloseErr').classList.add('hide');
  const previous=pollCfg.options||[];
  const used=new Set();
  const nextOptions=labels.slice(0,6).map(label=>{
    const old=previous.find(option=>option.label===label&&!used.has(option.id));
    if(old){used.add(old.id); return {id:old.id, label, votes:[...(old.votes||[])]}}
    return {label, pending:true};
  });
  nextOptions.forEach((option, index)=>{
    if(!option.pending) return;
    const same=previous[index];
    if(same&&!used.has(same.id)){
      used.add(same.id);
      nextOptions[index]={id:same.id, label:option.label, votes:[...(same.votes||[])]};
      return;
    }
    nextOptions[index]={id:'o'+Math.random().toString(36).slice(2,8), label:option.label, votes:[]};
  });
  pollCfg={
    q:question,
    options:nextOptions,
    multiple:$('pollMulti').checked,
    showVoters:$('pollVoters').checked,
    closes:absoluteStamp($('pollClose').value),
  };
  closePoll();
  if(!pieces.some(piece=>piece.type==='poll')) insertBlocks([{type:'poll'}]);
  else drawPieces();
};

function syncBrand(){
  try{
    const color=getComputedStyle(window.parent.document.documentElement).getPropertyValue('--unica-brand').trim();
    if(color) document.documentElement.style.setProperty('--unica-brand', color);
  }catch(_){}
}
async function boot(){
  syncBrand();
  await syncIdentity();
  syncGestaoUi();
  await loadFaces();
  try{
    const response=await fetch('/api/feedbacks',{credentials:'include', headers:apiHeaders()});
    if(response.ok){
      const data=await response.json();
      chatError=false;
      serverSnap=JSON.stringify(data.messages||[]);
      msgs=(data.messages||[]).map(hydrate);
      nid=msgs.reduce((max,message)=>Math.max(max, Number(message.id)||0), 0)+1;
      if(data.announcement) bb=data.announcement;
      rememberConfirmed(data.messages||[]);
    }else chatError=true;
  }catch(_){chatError=true}
  drawAll(); drawBanner(); updSaved();
  loadShelfStickers(); void refreshStickers();
  requestAnimationFrame(()=>{fitDock(); toBottom(false); jumpVis()});
  setInterval(()=>{void pull()}, 8000);
  addEventListener('focus',()=>{void loadFaces().then(()=>{
    const playing=Object.values(audios).some(audio=>audio&&!audio.paused)||[...document.querySelectorAll('video')].some(video=>!video.paused);
    if(!playing&&!editing&&!replying) drawAll();
  })});
}
void boot();
