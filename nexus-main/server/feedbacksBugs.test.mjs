import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const api = fs.readFileSync(new URL('./extraApi.ts', import.meta.url), 'utf8');
const chat = fs.readFileSync(new URL('../public/feedbacks.js', import.meta.url), 'utf8');
const page = fs.readFileSync(new URL('../src/pages/FeedbacksChatPage.tsx', import.meta.url), 'utf8');
const search = fs.readFileSync(new URL('../src/lib/pageSearch.tsx', import.meta.url), 'utf8');

test('busca do cabecalho filtra o chat e a mencao usa o nome completo', () => {
  assert.equal(page.includes("type: 'unica-search'"), true);
  assert.equal(page.includes('/feedbacks.html?v=65'), true);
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
  assert.equal(pageHtml.includes('width:min(520px,92%)'), true);
  assert.equal(chat.includes('function pollHaystack('), true);
  assert.equal(chat.includes('if(viewSaved||chatQuery.trim())'), true);
  assert.equal(chat.includes('if(editing||replying) return;'), true);
  assert.equal(chat.includes('chatError'), true);
  assert.equal(chat.includes("if(block.type==='emoji') return [{type:'text', text:block.emoji||''}]"), true);
  assert.equal(chat.includes('nextOptions[index]={id:same.id, label:option.label, votes:[...(same.votes||[])]}'), true);
  assert.equal(chat.includes('function markMentions('), true);
  assert.equal(chat.includes('if(live>=0.5) return live;'), true);
  assert.equal(chat.includes('const people=new Set(item.poll.options.flatMap(option=>option.votes||[])).size;'), true);
  assert.equal(chat.includes('function pollCloseTime(value){'), true);
  assert.equal(api.includes('function chatNoticeMedia('), true);
  assert.equal(api.includes('function pollCloseTime('), true);
});
