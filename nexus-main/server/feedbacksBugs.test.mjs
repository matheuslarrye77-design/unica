import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const api = fs.readFileSync(new URL('./extraApi.ts', import.meta.url), 'utf8');
const chat = fs.readFileSync(new URL('../public/feedbacks.js', import.meta.url), 'utf8');
const page = fs.readFileSync(new URL('../src/pages/FeedbacksChatPage.tsx', import.meta.url), 'utf8');
const search = fs.readFileSync(new URL('../src/lib/pageSearch.tsx', import.meta.url), 'utf8');

test('salvar o chat declara lideranca antes de usar', () => {
  const put = api.slice(api.indexOf("if (req.method === 'PUT' && url === '/api/feedbacks')"));
  const leaderAt = put.indexOf('const leader = isLeader(user);');
  const usedAt = put.indexOf('old.authorId === user.id || leader');
  assert.equal(leaderAt >= 0 && usedAt >= 0 && leaderAt < usedAt, true);
});

test('mensagem sem id valido nao ganha o indice como id', () => {
  assert.equal(api.includes('rawId : index + 1'), false);
  assert.equal(api.includes('if (!Number.isInteger(rawId) || rawId <= 0 || rawId >= 1_000_000_000) return null;'), true);
});

test('exclusao de resposta fica bloqueada e some da arvore', () => {
  assert.equal(api.includes('function stripDeletedReplies('), true);
  assert.equal(api.includes('walkChatReplies(old.rep'), true);
  assert.equal(api.includes('if (blocked.has(item.id)'), true);
  assert.equal(api.includes('rep: stripDeletedReplies(message.rep, blocked)'), true);
});

test('mensagem nova nao herda respostas com outro autor', () => {
  assert.equal(api.includes('rep: mergeReplyList(item.rep ?? [], [], user, removed, leader, blocked)'), true);
});

test('teto do chat guarda as mensagens mais novas', () => {
  assert.equal(api.includes('body.messages : []).slice(-800)'), true);
  assert.equal(api.includes('messages: merged.slice(-800)'), true);
});

test('resposta no chat notifica como comentario', () => {
  assert.equal(api.includes("action: 'respondeu sua mensagem em Feedbacks'"), true);
  assert.equal(api.includes('void notifyComment(dir, {'), true);
});

test('chat nao assume usuario de demonstracao e recalcula gestao', () => {
  assert.equal(chat.includes("name:'Matheus Larrie'"), false);
  assert.equal(chat.includes('function gestao(){return isGestao()}'), true);
  assert.equal(chat.includes('syncGestaoUi();'), true);
  assert.equal(chat.includes("if(!MY_ID||!ME){toast('Entre de novo para enviar')"), true);
});

test('sincronizacao aceita exclusao remota e segura falha de gravacao', () => {
  assert.equal(chat.includes('pendingIds.has(id)'), true);
  assert.equal(chat.includes('[...confirmedIds].some(id=>!remoteIds.has(id))) return;'), false);
  assert.equal(chat.includes('removed:[...flushedRemoved]'), true);
  assert.equal(chat.includes('function mergePollVotes('), true);
});

test('busca do cabecalho filtra o chat e a mencao usa o nome completo', () => {
  assert.equal(page.includes("type: 'unica-search'"), true);
  assert.equal(page.includes('/feedbacks.html?v=67'), true);
  assert.equal(search.includes("pathname.startsWith('/feedbacks')"), true);
  assert.equal(chat.includes("e.data.type==='unica-search'"), true);
  assert.equal(chat.includes("'@'+mention+' '"), true);
  assert.equal(chat.includes("mention.split(' ')[0]"), false);
});

test('audio e video do chat pausam a reproducao anterior', () => {
  assert.equal(chat.includes('function pauseOthers(url)'), true);
  assert.equal(chat.includes("node.tagName!=='VIDEO'"), true);
  assert.equal(chat.includes('pauseOthers(url);beginPlay(a, url)'), true);
});

test('o chat preserva voto, busca, edicao e o tamanho do cartao', () => {
  const pageHtml = fs.readFileSync(new URL('../public/feedbacks.html', import.meta.url), 'utf8');
  assert.equal(pageHtml.includes('width:min(520px,50%)'), false);
  assert.equal(pageHtml.includes('min-height:217px'), false);
  assert.equal(pageHtml.includes('width:min(520px,78%)'), true);
  assert.equal(chat.includes('function pollHaystack('), true);
  assert.equal(chat.includes('if(viewSaved||chatQuery.trim())'), true);
  assert.equal(chat.includes('if(editing||replying) return;'), true);
  assert.equal(chat.includes("chatError"), true);
  assert.equal(chat.includes("if(block.type==='emoji') return [{type:'text', text:block.emoji||''}]"), true);
  assert.equal(chat.includes('nextOptions[index]={id:same.id, label:option.label, votes:[...(same.votes||[])]}'), true);
  assert.equal(chat.includes('function markMentions('), true);
  assert.equal(chat.includes('if(live>=0.5) return live;'), true);
  assert.equal(chat.includes('const people=new Set(item.poll.options.flatMap(option=>option.votes||[])).size;'), true);
  assert.equal(api.includes('function chatNoticeMedia('), true);
  assert.equal(api.includes('function pollCloseTime('), true);
});
