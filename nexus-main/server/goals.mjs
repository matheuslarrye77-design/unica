import { createHash } from 'node:crypto';
import { CALL_FIELDS, CORE_FIELDS, FIELD_NAMES, SERVICE_FUNCOES, VALUE_FIELDS, fieldApplies } from './indicatorCatalog.mjs';

export const CHANNELS = ['Chat', 'E-mail', 'Ligação', 'Atendimento'];
export const INDICATORS = ['resolvidos', 'transferidos', 'primeira', 'resolucao'];

const DEFAULT_WEIGHTS = { resolvidos: 40, primeira: 25, resolucao: 35, floor: 70 };
const DEFAULT_TIE = ['resolvidos', 'primeira', 'resolucao'];

export function defaultCriterion() {
  return { mode: 'overall', indicator: 'resolvidos', templateId: '' };
}

export function emptyStore() {
  return {
    version: 1,
    aliases: {},
    weights: { ...DEFAULT_WEIGHTS },
    tieBreak: [...DEFAULT_TIE],
    templates: [],
    imports: [],
    criterion: defaultCriterion(),
    ledger: { records: [], ranking: [], applied: [] },
    managementGoals: [],
    centerFingerprints: [],
    overallReviews: [],
    evaluations: [],
    podiums: [],
    deletedIds: [],
  };
}

export function readCriterion(value) {
  const mode = value?.mode === 'custom' ? 'custom' : 'overall';
  const indicator = INDICATORS.includes(value?.indicator) ? value.indicator : 'resolvidos';
  return { mode, indicator, templateId: String(value?.templateId ?? '') };
}

export function applyCriterion(store, value, periodKey) {
  const criterion = readCriterion(value);
  const target = periodKey || latestPeriod(store);
  return {
    ...store,
    criterion,
    imports: store.imports.map((item) => item.periodKey === target ? { ...item, display: criterion } : item),
  };
}

export function subsetorOf(person) {
  const funcao = String(person?.funcao ?? '');
  return SERVICE_FUNCOES.includes(funcao) || funcao === 'Atendimento' ? funcao : '';
}

export function fold(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordsInOrder(query, name) {
  const wanted = fold(query).split(' ').filter(Boolean);
  const owned = fold(name).split(' ').filter(Boolean);
  if (wanted.length === 0 || wanted.length > owned.length) return false;
  let cursor = 0;
  for (const word of wanted) {
    const found = owned.findIndex((item, index) => index >= cursor && item === word);
    if (found < 0) return false;
    cursor = found + 1;
  }
  return true;
}

function tokenFits(token, word) {
  if (token === word) return true;
  if (/^\d+$/.test(token) || /^\d+$/.test(word)) return false;
  if (token.length === 1 && word.startsWith(token)) return true;
  return token.length >= 3 && token.length < word.length && word.startsWith(token);
}

function abbreviated(query, name) {
  const wanted = fold(query).split(' ').filter(Boolean);
  const owned = fold(name).split(' ').filter(Boolean);
  if (wanted.length === 0 || wanted.length > owned.length) return false;
  if (wanted.length < 2 && wanted.every((token) => token.length <= 2)) return false;
  let cursor = 0;
  for (const token of wanted) {
    const found = owned.findIndex((item, index) => index >= cursor && tokenFits(token, item));
    if (found < 0) return false;
    cursor = found + 1;
  }
  return true;
}

function personLabels(person) {
  return [person.name, ...(person.aliases ?? [])].filter(Boolean);
}

function extraIdentityScore(query, person) {
  const raw = String(query ?? '').trim().toLowerCase();
  if (!raw) return 0;
  const email = String(person.email ?? '').trim().toLowerCase();
  if (email && raw === email) return 100;
  if (email.includes('@')) {
    const local = fold(email.split('@')[0].replace(/[._-]+/g, ' '));
    if (local && fold(raw) === local) return 95;
  }
  const extras = [person.phone, person.ramal].map((value) => String(value ?? '').trim().toLowerCase()).filter((value) => value && value !== fold(person.name));
  return extras.includes(raw) ? 100 : 0;
}

function nameScore(query, label) {
  const text = fold(query);
  const owned = fold(label);
  if (!text || !owned) return 0;
  if (text === owned) return 100;
  if (wordsInOrder(text, label)) {
    const wanted = text.split(' ').filter(Boolean);
    const names = owned.split(' ').filter(Boolean);
    if (wanted.length === names.length) return 90;
    return wanted.length >= 2 ? 80 : 70;
  }
  if (abbreviated(text, label)) return 60;
  if (fuzzyName(text, label)) return 45;
  return 0;
}

function personScore(query, person) {
  let score = extraIdentityScore(query, person);
  for (const label of personLabels(person)) score = Math.max(score, nameScore(query, label));
  return score;
}

function editDistance(left, right) {
  const limit = Math.min(left.length, right.length) >= 8 ? 2 : 1;
  if (Math.abs(left.length - right.length) > limit) return limit + 1;
  const grid = [Array.from({ length: right.length + 1 }, (_, index) => index)];
  for (let i = 1; i <= left.length; i += 1) {
    grid[i] = [i];
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + cost);
    }
  }
  return grid[left.length][right.length];
}

function closeToken(token, word) {
  if (token === word) return true;
  if (/^\d+$/.test(token) || /^\d+$/.test(word)) return false;
  if (Math.min(token.length, word.length) < 5) return false;
  const limit = Math.min(token.length, word.length) >= 8 ? 2 : 1;
  return editDistance(token, word) <= limit;
}

function fuzzyName(query, name) {
  const wanted = fold(query).split(' ').filter(Boolean);
  const owned = fold(name).split(' ').filter(Boolean);
  if (!wanted.length || wanted.length > owned.length) return false;
  if (wanted.some((token) => token.length <= 2)) return false;
  let cursor = 0;
  let exact = 0;
  for (const token of wanted) {
    const found = owned.findIndex((item, index) => index >= cursor && closeToken(token, item));
    if (found < 0) return false;
    if (owned[found] === token) exact += 1;
    cursor = found + 1;
  }
  return wanted.length === 1 || exact >= 1;
}

export function matchPeople(query, people) {
  const raw = String(query ?? '').trim();
  if (!raw) return [];
  const scored = (people ?? []).map((person) => ({ person, score: personScore(raw, person) })).filter((item) => item.score > 0);
  if (!scored.length) return [];
  scored.sort((left, right) => right.score - left.score);
  const best = scored[0].score;
  const chosen = best >= 90
    ? scored.filter((item) => item.score >= 90)
    : scored.filter((item) => item.score >= best - 15);
  return chosen.map((item) => item.person);
}

function numberFrom(raw) {
  const text = String(raw ?? '').trim().replace(/\s/g, '').replace('%', '');
  if (!text) return null;
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function durationMinutes(text) {
  const source = String(text ?? '');
  const combo = source.match(/(\d+)\s*min(?:utos?)?\s*(\d+)\s*s(?:eg(?:undos?)?)?/i);
  if (combo) return Math.round((Number(combo[1]) + Number(combo[2]) / 60) * 100) / 100;
  const minutes = source.match(/([\d.,]+)\s*min/i);
  if (minutes) return numberFrom(minutes[1]);
  const seconds = source.match(/([\d.,]+)\s*(?:s|seg(?:undos?)?)\b/i);
  if (!seconds) return null;
  const value = numberFrom(seconds[1]);
  return value == null ? null : Math.round((value / 60) * 100) / 100;
}

function readToken(part) {
  const text = String(part ?? '').trim();
  if (!text) return null;
  const percent = text.match(/([\d.,]+)\s*%/);
  const minutes = durationMinutes(text);
  const tickets = text.match(/(\d[\d.]*)\s+tickets?/i);
  const leading = text.match(/^([\d.,]+)/);
  if (tickets) {
    return { count: countFrom(tickets[1]), ...(percent ? { percent: numberFrom(percent[1]) } : {}) };
  }
  if (leading && percent) {
    const count = numberFrom(leading[1]);
    const percentValue = numberFrom(percent[1]);
    return count === percentValue ? { percent: percentValue } : { count, percent: percentValue };
  }
  if (percent) return { percent: numberFrom(percent[1]) };
  if (minutes != null) return { minutes, ...(leading ? { count: numberFrom(leading[1]) } : {}) };
  if (leading) {
    const count = numberFrom(leading[1]);
    if (count >= 1900 && count <= 2100) return null;
    return { count };
  }
  return null;
}

export function metricOf(line) {
  const text = fold(line);
  if (/satisfa|\bcsat\b|\bnps\b/.test(text)) return 'satisfacao';
  if (/faltas?\s+sem\s+atestado|\bfaltas?\b/.test(text) && !/ticket/.test(text)) return 'faltas';
  if (/perdidas?\s+sem\s+resgate|ligac\w*\s+perdid/.test(text)) return 'perdidas';
  if (/ligac\w*\s+atendid|\batendidas\b/.test(text)) return 'atendidas';
  if (/tempo\s+de\s+espera|\bespera\b/.test(text) && !/primeira/.test(text)) return 'espera';
  if (/duracao(?:\s+da\s+ligacao)?/.test(text)) return 'duracao';
  if (/tickets?\s+transferid/.test(text)) return 'transferidos';
  if (/tickets?\s+resolvid/.test(text)) return 'resolvidos';
  if (/\btickets?\b/.test(text) && !/transferid/.test(text)) return 'resolvidos';
  if (/primeira\s+resposta|\btpr\b/.test(text)) return 'primeira';
  if (/tempo\s+medio|\btma\b|ate\s+resolu|media\s+ate\s+resolu|tempo\s+de\s+resolu/.test(text)) return 'resolucao';
  return '';
}

function channelOf(line) {
  const text = fold(line).replace(/:$/, '');
  if (text === 'chat' || text === 'equipe de chat') return 'Chat';
  if (text === 'e mail' || text === 'email' || text === 'equipe de e mail') return 'E-mail';
  if (text === 'ligacao' || text === 'equipe de ligacao') return 'Ligação';
  if (text === 'atendimento') return 'Atendimento';
  return '';
}

function sectionHeading(label) {
  const text = fold(numberedLabel(label));
  return Boolean(channelOf(numberedLabel(label)))
    || /^(chat e e mail|dados dos colaboradores|metas do mes|metas de |podio de desempenho|como ler)/.test(text);
}

function numberedLabel(value) {
  return String(value ?? '').replace(/^\d+[.)]\s*/, '').trim();
}

function blankGoal() {
  return {
    resolvidos: null,
    transferidos: null,
    primeira: null,
    resolucao: null,
    transferidosMode: 'info',
  };
}

function copyGoal(goal) {
  return { ...blankGoal(), ...goal };
}

function readTarget(metric, line) {
  const meta = line.split('|').slice(1).join('|') || line;
  const lower = /<=|até|ate|maximo|máximo|no maximo|no máximo/.test(fold(meta));
  const higher = /minimo|mínimo|maior/.test(fold(meta));
  const percent = meta.match(/([\d.,]+)\s*%/);
  const minutes = meta.match(/([\d.,]+)\s*min/i);
  if (metric === 'resolvidos') {
    const value = percent ? numberFrom(percent[1]) : null;
    return value === null ? null : { target: value, direction: 'higher', unit: 'percent' };
  }
  if (metric === 'primeira' || metric === 'resolucao') {
    const value = minutes ? numberFrom(minutes[1]) : numberFrom((meta.match(/([\d.,]+)/) ?? [])[1]);
    return value === null ? null : { target: value, direction: 'lower', unit: 'minutes' };
  }
  if (metric === 'transferidos') {
    const competitive = lower || higher || /meta/.test(fold(line));
    const value = numberFrom((meta.match(/([\d.,]+)/) ?? [])[1]);
    if (!competitive || value === null || /informativ/.test(fold(line))) return { target: null, direction: 'info', unit: 'count' };
    return { target: value, direction: lower ? 'lower' : 'higher', unit: 'count' };
  }
  return null;
}

function applyMetric(goal, metric, token, target) {
  if (!token) return;
  if (metric === 'resolvidos') {
    if (token.percent !== undefined) goal.resolvidos = { ...(goal.resolvidos ?? {}), value: token.percent, count: token.count ?? goal.resolvidos?.count ?? null };
    else if (token.count !== undefined) goal.resolvidos = { ...(goal.resolvidos ?? {}), count: token.count, value: goal.resolvidos?.value ?? null };
  } else if (metric === 'transferidos' && token.count !== undefined) {
    goal.transferidos = { value: token.count };
  } else if ((metric === 'primeira' || metric === 'resolucao') && token.minutes !== undefined) {
    goal[metric] = { value: token.minutes };
  }
  if (target) goal.targets = { ...(goal.targets ?? {}), [metric]: target };
}

function personFromGreeting(line) {
  const match = line.match(/ol[áa]\s*,\s*([^!?.\n]+)/i);
  return match ? match[1].trim() : '';
}

function isoWeekParts(date) {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return { year: utc.getUTCFullYear(), week };
}

export function isoWeekKey(date) {
  const parts = isoWeekParts(date);
  return `${parts.year}-W${String(parts.week).padStart(2, '0')}`;
}

export function weekRange(key) {
  const match = /^(\d{4})-W(\d{2})$/.exec(key ?? '');
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const january = new Date(Date.UTC(year, 0, 1));
  const day = january.getUTCDay() || 7;
  const monday = new Date(january);
  const offsetToWeek1Monday = day <= 4 ? 1 - day : 8 - day;
  monday.setUTCDate(january.getUTCDate() + offsetToWeek1Monday + (week - 1) * 7);
  const end = new Date(monday);
  end.setUTCDate(monday.getUTCDate() + 6);
  return { start: monday, end };
}

export function weekLabel(key) {
  const range = weekRange(key);
  if (!range) return key || '';
  const format = (date) => date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', timeZone: 'UTC' }).replace('.', '');
  return `${format(range.start)} – ${format(range.end)}`;
}

const MONTH_TITLES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export function formatPeriodLabel(key) {
  const month = /^(?:month:)?(\d{4})-(\d{2})$/.exec(String(key ?? ''));
  if (month) {
    const name = MONTH_TITLES[Number(month[2]) - 1];
    return name ? `${name}/${month[1]}` : 'Período a confirmar';
  }
  if (/^\d{4}-W\d{2}$/.test(String(key ?? ''))) return weekLabel(key);
  return 'Período a confirmar';
}

function periodFromText(text) {
  const dates = [...text.matchAll(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/g)].map((match) => {
    const year = match[3] ? Number(match[3].length === 2 ? `20${match[3]}` : match[3]) : new Date().getFullYear();
    return new Date(year, Number(match[2]) - 1, Number(match[1]));
  }).filter((date) => !Number.isNaN(date.getTime()));
  if (dates.length === 0) return '';
  return isoWeekKey(dates[0]);
}

export function monthKey(now = new Date()) {
  return `month:${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

const MONTH_NUMBERS = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};

export function readGoalPeriod(text, now = new Date()) {
  const folded = fold(text);
  const named = folded.match(/\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+de)?[\s\/\-](\d{4})\b/)
    || folded.match(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[\s\/\-](\d{4})\b/)
    || folded.match(/\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
  const monthWord = /\b(?:no|neste|deste|do|durante o)\s+mes\b|\bmensal\b/.test(folded);
  const weekWord = /\bsemana\b|\bsemanal\b/.test(folded);
  if (named && weekWord) return { ok: false, reason: 'conflict' };
  if (monthWord && weekWord) return { ok: false, reason: 'conflict' };
  if (named) {
    const month = MONTH_NUMBERS[named[1]];
    const year = named[2] ? Number(named[2]) : now.getFullYear();
    const key = `month:${year}-${String(month).padStart(2, '0')}`;
    return { ok: true, period: 'month', periodKey: key, periodLabel: formatPeriodLabel(key) };
  }
  if (monthWord) {
    const key = monthKey(now);
    return { ok: true, period: 'month', periodKey: key, periodLabel: 'mês' };
  }
  if (weekWord) {
    return { ok: true, period: 'week', periodKey: isoWeekKey(now), periodLabel: 'semana' };
  }
  return { ok: false, reason: 'missing' };
}

export function mentionedPeriods(text, now = new Date()) {
  const folded = fold(text);
  const found = [];
  const named = readGoalPeriod(text, now);
  if (named.ok && named.period === 'month') found.push(named.periodKey);
  else if (/\b(?:no|neste|deste|do)\s+mes\b|\bdurante o mes\b|\bmensal\b/.test(folded)) found.push(monthKey(now));
  const dated = periodFromText(text);
  if (dated) found.push(dated);
  else if (/\b(?:na|nesta|esta|dessa)\s+semana\b/.test(folded)) found.push(isoWeekKey(now));
  return [...new Set(found)];
}

function fingerprint(text) {
  return createHash('sha256').update(fold(text)).digest('hex');
}

function pushValue(bag, metric, token) {
  if (!token) return;
  if (metric === 'resolvidos') {
    bag.resolvidos = token.percent ?? bag.resolvidos ?? null;
    bag.resolvidosCount = token.count ?? bag.resolvidosCount ?? null;
  } else if (metric === 'transferidos') bag.transferidos = token.count ?? bag.transferidos ?? null;
  else if (metric === 'primeira' && token.minutes !== undefined) bag.primeira = token.minutes;
  else if (metric === 'resolucao' && token.minutes !== undefined) bag.resolucao = token.minutes;
  else if (metric === 'satisfacao' && token.percent !== undefined) bag.satisfacao = token.percent;
  else if ((metric === 'espera' || metric === 'duracao') && (token.minutes !== undefined || token.count !== undefined)) bag[metric] = token.minutes ?? token.count;
  else if ((metric === 'atendidas' || metric === 'perdidas' || metric === 'faltas') && (token.count !== undefined || token.minutes !== undefined)) bag[metric] = token.count ?? token.minutes;
}

function splitValues(text) {
  const parts = [];
  let current = '';
  const source = String(text);
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === ',' && /\d/.test(source[index - 1] ?? '') && /\d/.test(source[index + 1] ?? '')) {
      current += char;
      continue;
    }
    if (char === ',') {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function cleanLine(line) {
  return String(line ?? '').replace(/^[\s*•●▪◦\u2022\u00b7]+/, '').replace(/^[-–—]\s+/, '').trim();
}

function cleanName(value) {
  return String(value ?? '').replace(/^[\s*•●▪◦\u2022\u00b7\-–—"“”'‘’]+|[\s*•●▪◦\u2022\u00b7\-–—"“”'‘’]+$/g, '').trim();
}

function countFrom(raw) {
  return numberFrom(String(raw ?? '').replace(/\./g, ''));
}

function phraseHint(text) {
  const folded = fold(text);
  if (/satisfa|\bcsat\b|\bnps\b/.test(folded)) return 'satisfacao';
  if (/transferid/.test(folded)) return 'transferidos';
  if (/primeira|\btpr\b/.test(folded)) return 'primeira';
  if ((/tempo\s+medio|\btma\b|ate\s+resolu|media\s+ate|medio\s+de\s+(?:resolu|atendimento)|tempo\s+de\s+(?:resolu|atendimento)|\bresolucao\b/.test(folded)) && !/tickets?\s+resolvid/.test(folded)) return 'resolucao';
  if (/tickets?\s+resolvid/.test(folded) || (/\btickets?\b/.test(folded) && !/transferid/.test(folded))) return 'resolvidosCount';
  if (/taxa\s+de\s+resol|percentual/.test(folded) && /resolvid/.test(folded)) return 'resolvidos';
  if (/faltas?\s+sem\s+atestado|\bfaltas?\b/.test(folded) && !/ticket/.test(folded)) return 'faltas';
  if (/perdidas?\s+sem\s+resgate|ligac\w*\s+perdid/.test(folded)) return 'perdidas';
  if (/ligac\w*\s+atendid|\batendidas\b/.test(folded)) return 'atendidas';
  if (/tempo\s+de\s+espera/.test(folded) || (/\bespera\b/.test(folded) && !/primeira/.test(folded))) return 'espera';
  if (/duracao(?:\s+da\s+ligacao)?/.test(folded)) return 'duracao';
  return '';
}

function applyPhrase(values, phrase) {
  const text = String(phrase ?? '').replace(/\s+e\s+(?=\d)/gi, ', ');
  const unlabeled = { percents: [], minutes: [], counts: [] };
  for (const part of splitValues(text)) {
    const token = readToken(part);
    const hint = phraseHint(part);
    if (hint === 'satisfacao' && token?.percent !== undefined) {
      values.satisfacao = token.percent;
      continue;
    }
    if (hint === 'transferidos') {
      const count = token?.count ?? countFrom((String(part).match(/(\d[\d.]*)/) ?? [])[1]);
      if (count !== null && count !== undefined) values.transferidos = count;
      continue;
    }
    const foldedPart = fold(part);
    if (/primeira/.test(foldedPart) && /tempo\s+medio|medio\s+de\s+resolu|\btma\b|tempo\s+de\s+resolu/.test(foldedPart)) {
      const mins = [...String(part).matchAll(/([\d.,]+)\s*min/gi)].map((item) => numberFrom(item[1])).filter((item) => item !== null);
      if (mins[0] !== undefined) values.primeira = mins[0];
      if (mins[1] !== undefined) values.resolucao = mins[1];
      continue;
    }
    if (hint === 'primeira' && (token?.minutes !== undefined || token?.count !== undefined)) {
      values.primeira = token.minutes ?? token.count;
      continue;
    }
    if (hint === 'resolucao') {
      const value = token?.minutes ?? token?.count ?? numberFrom((String(part).match(/(\d[\d.]*)/) ?? [])[1]);
      if (value !== null && value !== undefined) values.resolucao = value;
      continue;
    }
    if (hint === 'resolvidosCount') {
      const tickets = String(part).match(/(\d[\d.]*)\s+tickets?/i) || String(part).match(/(\d[\d.]*)/);
      if (tickets) values.resolvidosCount = countFrom(tickets[1]);
      if (token?.percent !== undefined) values.resolvidos = token.percent;
      continue;
    }
    if (hint === 'resolvidos' && token?.percent !== undefined) {
      values.resolvidos = token.percent;
      continue;
    }
    if ((hint === 'espera' || hint === 'duracao') && (token?.minutes !== undefined || token?.count !== undefined)) {
      values[hint] = token.minutes ?? token.count;
      continue;
    }
    if ((hint === 'atendidas' || hint === 'perdidas' || hint === 'faltas') && (token?.count !== undefined || token?.minutes !== undefined)) {
      values[hint] = token.count ?? token.minutes;
      continue;
    }
    if (!token) {
      if (/\b(?:19|20)\d{2}\b/.test(part)) continue;
      const mins = [...String(part).matchAll(/([\d.,]+)\s*(?:min|minuto)/gi)].map((item) => numberFrom(item[1])).filter((item) => item !== null);
      if (mins.length) {
        unlabeled.minutes.push(...mins);
        continue;
      }
      const raw = String(part).match(/(\d[\d.,]*)/);
      const value = raw ? numberFrom(raw[1]) : null;
      if (value === null) continue;
      if (/%/.test(part)) unlabeled.percents.push(value);
      else unlabeled.counts.push(value);
      continue;
    }
    if (token.percent !== undefined) unlabeled.percents.push(token.percent);
    else if (token.minutes !== undefined) {
      const mins = [...String(part).matchAll(/([\d.,]+)\s*(?:min|minuto)/gi)].map((item) => numberFrom(item[1])).filter((item) => item !== null);
      unlabeled.minutes.push(...(mins.length ? mins : [token.minutes]));
    } else if (token.count !== undefined) unlabeled.counts.push(token.count);
  }
  const whole = fold(text);
  const satisfactionPhrase = /satisfa|\bcsat\b|\bnps\b/.test(whole);
  for (const percent of unlabeled.percents) {
    if (satisfactionPhrase) {
      if (values.satisfacao == null) values.satisfacao = percent;
    } else if (values.resolvidos == null) values.resolvidos = percent;
  }
  if (/resolu|\btma\b|tempo\s+medio/.test(whole) && !/primeira/.test(whole) && unlabeled.minutes.length === 1 && values.resolucao == null) {
    values.resolucao = unlabeled.minutes[0];
  } else {
    if (values.primeira == null && unlabeled.minutes[0] !== undefined) values.primeira = unlabeled.minutes[0];
    if (values.resolucao == null && unlabeled.minutes[1] !== undefined) values.resolucao = unlabeled.minutes[1];
    else if (values.resolucao == null && values.primeira != null && unlabeled.minutes[0] !== undefined && unlabeled.minutes[0] !== values.primeira) {
      values.resolucao = unlabeled.minutes[0];
    }
  }
  const callPhrase = /ligac|atendid|perdid|espera|duracao/.test(whole) && !/\btickets?\b/.test(whole);
  for (const count of unlabeled.counts) {
    if (callPhrase) break;
    if (values.resolvidosCount == null && /\btickets?\b/.test(whole)) values.resolvidosCount = count;
    else if (values.transferidos == null && /transferid/.test(whole)) values.transferidos = count;
  }
  if (!callPhrase && values.resolvidos != null && values.transferidos == null && unlabeled.counts.length === 1) {
    values.transferidos = unlabeled.counts[0];
  }
}

function personValues(line) {
  const cleaned = cleanLine(line);
  const named = cleaned.match(/^([^:]{2,80}):\s*(.+)$/);
  const dashed = named ? null : cleaned.match(/^(.{2,60}?)\s+[—–-]\s+(\d[\d.,]*.+)$/);
  const label = cleanName(numberedLabel(named?.[1] ?? dashed?.[1] ?? ''));
  const phrase = named?.[2] ?? dashed?.[2] ?? '';
  if (!label || !phrase || metricOf(label) || /metas?\b|resultados?\b|indicador|validade|nov\/|ficam assim/i.test(label)) return null;
  if (fold(label).length < 2 || fold(label).split(' ').filter(Boolean).length > 6) return null;
  const values = {};
  applyPhrase(values, phrase);
  const fields = VALUE_FIELDS;
  if (!fields.some((field) => values[field] !== undefined && values[field] !== null)) return null;
  return { name: label, values };
}

function escapeRegExp(value) {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function nameFinder(label) {
  const pattern = escapeRegExp(String(label ?? '').trim()).replace(/ /g, '\\s+').replace(/[A-Za-z]/g, (letter) => ({
    a: '[aáàâã]', A: '[AÁÀÂÃ]', e: '[eéê]', E: '[EÉÊ]', i: '[ií]', I: '[IÍ]', o: '[oóôõ]', O: '[OÓÔÕ]', u: '[uú]', U: '[UÚ]', c: '[cç]', C: '[CÇ]',
  }[letter] ?? letter));
  return new RegExp(`(^|[^A-Za-zÀ-ÿ])(${pattern})(?=$|[^A-Za-zÀ-ÿ])`, 'gi');
}

export function extractPersonSpans(text, people) {
  const source = String(text ?? '');
  const hits = [];
  for (const person of people ?? []) {
    const labels = [...new Set([person.name, ...(person.aliases ?? [])].filter((label) => fold(label).split(' ').filter(Boolean).length >= 2))];
    const first = uniqueFirstName(person.name.split(/\s+/)[0] ?? '', people);
    if (first === person.name) labels.push(person.name.split(/\s+/)[0]);
    for (const label of labels) {
      const matcher = nameFinder(label);
      let match = matcher.exec(source);
      while (match) {
        hits.push({
          start: match.index + match[1].length,
          end: match.index + match[0].length,
          person,
          label: match[2],
        });
        match = matcher.exec(source);
      }
    }
  }
  hits.sort((left, right) => left.start - right.start || (right.end - right.start) - (left.end - left.start));
  const chosen = [];
  for (const hit of hits) {
    if (chosen.some((item) => hit.start < item.end && hit.end > item.start)) continue;
    const clash = hits.filter((item) => item.start === hit.start && item.person.id !== hit.person.id);
    if (clash.length) continue;
    chosen.push(hit);
  }
  return chosen.map((hit, index) => {
    const stop = chosen[index + 1]?.start ?? source.length;
    return { ...hit, slice: source.slice(hit.start, stop), person: hit.person, sourceName: hit.label };
  });
}

export function blankPersonSpans(text, people) {
  const source = String(text ?? '');
  const spans = extractPersonSpans(source, people).sort((left, right) => right.start - left.start);
  let next = source;
  for (const span of spans) next = `${next.slice(0, span.start)}${' '.repeat(Math.max(span.slice.length, 1))}${next.slice(span.start + span.slice.length)}`;
  return next;
}

function personRowFromValues(sourceName, person, values) {
  const fields = VALUE_FIELDS;
  const filled = Object.fromEntries(fields.map((field) => [field, values[field] ?? null]));
  if (!fields.some((field) => filled[field] !== null)) return null;
  return {
    sourceName,
    userId: person?.id ?? '',
    name: person?.name ?? '',
    subsetor: person ? subsetorOf(person) : '',
    ambiguous: [],
    values: filled,
    goal: blankGoal(),
  };
}

export function parsePeopleFromText(text, people) {
  const report = parseReport(text, people);
  const rows = new Map(report.rows.map((row) => [fold(row.userId || row.sourceName), row]));
  for (const span of extractPersonSpans(text, people)) {
    const values = {};
    applyPhrase(values, span.slice.replace(span.sourceName, ' '));
    const row = personRowFromValues(span.sourceName, span.person, values);
    if (!row) continue;
    const key = fold(span.person.id || span.person.name);
    const current = rows.get(key) || rows.get(fold(span.sourceName));
    if (current) {
      for (const field of VALUE_FIELDS) {
        if ((current.values[field] === null || current.values[field] === undefined) && row.values[field] !== null) current.values[field] = row.values[field];
      }
      if (!current.userId && span.person.id) {
        current.userId = span.person.id;
        current.name = span.person.name;
        current.subsetor = subsetorOf(span.person);
      }
      rows.set(key, current);
    } else {
      rows.set(key, row);
    }
  }
  return { ...report, rows: [...rows.values()] };
}

function compareRowToRules(row, rules) {
  const list = Array.isArray(rules) ? rules : [];
  const seen = new Set();
  const items = [];
  for (const rule of list) {
    const value = row.values?.[rule.indicator];
    const met = value === null || value === undefined ? null : passesRules(row.values, [rule]);
    seen.add(rule.indicator);
    items.push({ indicator: rule.indicator, value: value ?? null, target: rule.value, op: rule.op, met });
  }
  for (const field of VALUE_FIELDS) {
    if (seen.has(field)) continue;
    const value = row.values?.[field];
    if (value === null || value === undefined) continue;
    items.push({ indicator: field, value, target: null, op: '', met: null });
  }
  return items;
}

function describeIndicatorLine(item) {
  const names = {
    resolvidosCount: 'Tickets resolvidos',
    resolvidos: 'Tickets resolvidos (%)',
    satisfacao: 'Satisfação',
    primeira: 'Primeira resposta',
    resolucao: 'Tempo médio de resolução',
    transferidos: 'Tickets transferidos',
  };
  const units = { resolvidos: '%', satisfacao: '%', primeira: ' min', resolucao: ' min' };
  const status = item.met === true ? 'Atingiu' : item.met === false ? 'Não atingiu' : 'Sem meta';
  const shown = item.value === null ? '—' : `${item.value}${units[item.indicator] ?? ''}`;
  return `${names[item.indicator] ?? item.indicator}: ${shown} — ${status}`;
}

export function isGoalsConferenceTalk(text) {
  const folded = fold(text);
  return /conferir|confira|confere|conferencia|antes de salvar|antes de gravar|nao salvar|nao gravar|nao alterar o podio|nao mude o podio|nao mexa no podio|nao mexe no podio|metas gerais|metas da gestao|definir as metas|compara(?:r|cao)? os resultados|banco dos relatorios/.test(folded);
}

export function understandGoalsMessage(text, people) {
  const source = String(text ?? '').trim();
  if (!source) return { kind: 'unknown' };
  const peopleParsed = parsePeopleFromText(source, people);
  const rows = peopleParsed.rows.filter((row) => VALUE_FIELDS.some((field) => row.values[field] !== null && row.values[field] !== undefined));
  const goals = parseCustomRequest(blankPersonSpans(source, people));
  const hold = isGoalsConferenceTalk(source);
  if (!goals.ok && !rows.length) return { kind: 'unknown' };
  if (goals.ok && !rows.length) {
    return {
      kind: 'proposal',
      ok: true,
      period: goals.period,
      periodKey: goals.periodKey,
      periodLabel: goals.periodLabel,
      rules: goals.rules.map((rule) => ({ ...rule, period: goals.period })),
      combine: 'all',
      subsetor: '',
      weights: null,
      questions: [],
      explanation: 'Estas são as metas da gestão, não os resultados dos colaboradores.',
    };
  }
  if (rows.length && !goals.ok && !hold) return { kind: 'ingest', rows };
  return buildGoalsReview({
    source,
    rules: goals.ok ? goals.rules : [],
    rows,
    period: goals.ok ? goals.period : '',
    periodKey: goals.ok ? goals.periodKey : '',
    periodLabel: goals.ok ? goals.periodLabel : '',
  });
}

export function buildGoalsReview({ source, rules, rows, period, periodKey, periodLabel }) {
  const list = Array.isArray(rules) ? rules : [];
  const peopleRows = Array.isArray(rows) ? rows : [];
  const comparisons = peopleRows.map((row) => ({
    userId: row.userId,
    name: row.name || row.sourceName,
    sourceName: row.sourceName,
    values: row.values,
    indicators: compareRowToRules(row, list),
  }));
  const lines = ['Conferência. Nada foi salvo e o pódio não foi alterado.'];
  if (list.length) {
    lines.push('', `Metas da gestão — ${periodLabel || 'período a confirmar'}`);
    for (const rule of list) {
      const unit = rule.indicator === 'satisfacao' || rule.indicator === 'resolvidos' ? '%' : rule.indicator === 'primeira' || rule.indicator === 'resolucao' ? ' min' : '';
      const sign = rule.op === 'gte' ? '>=' : rule.op === 'lte' ? '<=' : rule.op;
      lines.push(`• ${rule.indicator === 'resolvidosCount' ? 'Tickets resolvidos' : rule.indicator === 'satisfacao' ? 'Satisfação' : rule.indicator === 'primeira' ? 'Primeira resposta' : rule.indicator === 'resolucao' ? 'Tempo médio de resolução' : rule.indicator} | ${rule.value}${unit} | ${sign} | ${periodLabel}`);
    }
  }
  if (comparisons.length) {
    lines.push('', 'Resultados individuais');
    for (const person of comparisons) {
      lines.push(`${person.name}${person.userId ? ' — cadastro da Equipe' : ' — aguardando identificação'}`);
      const shown = person.indicators.filter((entry) => entry.value !== null);
      for (const item of shown.length ? shown : person.indicators) lines.push(`• ${describeIndicatorLine(item)}`);
    }
  }
  lines.push('', 'Escreva Confirmar para gravar no Banco dos relatórios. O pódio permanece como está.');
  return {
    kind: 'review',
    reply: lines.join('\n'),
    period: period || '',
    periodKey: periodKey || '',
    periodLabel: periodLabel || '',
    rules: list,
    rows: peopleRows,
    comparisons,
    sourceText: source,
    persist: false,
    combine: 'all',
    subsetor: '',
    weights: null,
  };
}

function uniqueFirstName(label, people) {
  const token = fold(label).split(' ').filter(Boolean)[0] ?? '';
  if (!token || token.length < 3) return '';
  const matches = (people ?? []).filter((person) => fold(person.name).split(' ').filter(Boolean)[0] === token);
  return matches.length === 1 ? matches[0].name : '';
}

function personHeading(line, people = []) {
  const cleaned = numberedLabel(cleanLine(line));
  if (!cleaned) return '';
  const named = cleaned.match(/^([^:]{2,80}):\s*(.*)$/);
  const label = cleanName(named ? named[1] : cleaned);
  if (!label || metricOf(label) || sectionHeading(label) || /metas?\b|resultados?\b|indicador|validade|nov\//i.test(label)) return '';
  if (named && String(named[2] ?? '').trim()) return '';
  if (/\d/.test(label)) return '';
  const words = fold(label).split(' ').filter(Boolean);
  if (words.length === 1) return uniqueFirstName(label, people);
  if (words.length < 2 || words.length > 6) return '';
  if (channelOf(label)) return '';
  return label;
}

export function parseReport(text, people) {
  const lines = String(text ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const goals = { '*': blankGoal() };
  let channel = '*';
  let currentName = '';
  const found = new Map();
  const warnings = [];
  let sawGoal = false;

  function ensure(name) {
    const key = fold(name);
    if (!found.has(key)) found.set(key, { name, values: {} });
    return found.get(key);
  }

  for (const line of lines) {
    const header = channelOf(line.replace(/^[#*\-•]\s*/, ''));
    if (header && fold(line).length < 32) {
      channel = header;
      goals[channel] = goals[channel] ?? blankGoal();
      continue;
    }
    if (/quanto\s+(maior|menor)/.test(fold(line)) || sectionHeading(numberedLabel(cleanLine(line)))) continue;
    const greeting = personFromGreeting(line);
    if (greeting) {
      currentName = cleanName(greeting);
      ensure(currentName);
      continue;
    }
    if (/crie uma meta|monte o podio|\breconhec/.test(fold(line))) currentName = '';
    const heading = personHeading(line, people);
    if (heading) {
      currentName = heading;
      ensure(currentName);
      continue;
    }
    const personLine = personValues(line);
    if (personLine) {
      const entry = ensure(personLine.name);
      for (const field of VALUE_FIELDS) {
        if (personLine.values[field] !== undefined && personLine.values[field] !== null) entry.values[field] = personLine.values[field];
      }
      currentName = personLine.name;
      continue;
    }
    const metric = metricOf(line);
    if (metric) {
      const main = line.split('|')[0];
      const token = readToken(main.split(':').slice(1).join(':')) ?? readToken(cleanLine(line));
      const target = readTarget(metric, line);
      const bucket = currentName ? ensure(currentName) : null;
      if (bucket) {
        applyPhrase(bucket.values, cleanLine(line));
        pushValue(bucket.values, metric, token);
        if (target) bucket.ownTargets = { ...(bucket.ownTargets ?? {}), [metric]: target };
      } else if (target) {
        sawGoal = true;
        const goal = goals[channel] ?? blankGoal();
        goal[metric] = target.target === null && metric === 'transferidos' ? goal[metric] : target;
        if (metric === 'transferidos') goal.transferidosMode = target.direction === 'info' ? 'info' : target.direction;
        if (metric === 'transferidos' && target.direction === 'info') goal.transferidos = { target: null, direction: 'info', unit: 'count' };
        goals[channel] = goal;
      }
      continue;
    }
  }

  if (!sawGoal) {
    for (const entry of found.values()) {
      if (!entry.ownTargets) continue;
      const goal = goals['*'];
      for (const metric of INDICATORS) {
        if (entry.ownTargets[metric] && !goal[metric]) goal[metric] = entry.ownTargets[metric];
      }
    }
  }

  const rows = [...found.values()].map((entry) => {
    const matches = matchPeople(entry.name, people);
    const person = matches.length === 1 ? matches[0] : null;
    const subsetor = person ? subsetorOf(person) : '';
    const goal = copyGoal(goals[subsetor] ?? goals['*']);
    for (const metric of INDICATORS) {
      if (entry.ownTargets?.[metric]) goal[metric] = entry.ownTargets[metric];
    }
    if (goal.transferidos?.direction) goal.transferidosMode = goal.transferidos.direction;
    return {
      sourceName: entry.name,
      userId: person?.id ?? '',
      name: person?.name ?? '',
      subsetor,
      ambiguous: matches.length > 1 ? matches.map((item) => ({ id: item.id, name: item.name, subsetor: subsetorOf(item) })) : [],
      values: Object.fromEntries(VALUE_FIELDS.map((field) => [field, entry.values[field] ?? null])),
      goal,
    };
  });

  if (rows.length === 0) warnings.push('Nenhum colaborador foi identificado no texto.');
  if (rows.some((row) => !row.userId && row.ambiguous.length === 0)) warnings.push('Há nomes que não foram encontrados na equipe.');
  if (rows.some((row) => row.ambiguous.length > 0)) warnings.push('Há nomes parecidos. Escolha o colaborador certo.');
  if (rows.some((row) => row.userId && !row.subsetor)) warnings.push('Há colaboradores sem subsetor de atendimento.');

  return {
    periodKey: periodFromText(text),
    goals,
    rows,
    warnings,
  };
}

export function fulfillment(metric, value, target) {
  if (value === null || value === undefined || target === null || target === undefined || target === 0) return null;
  if (metric === 'resolvidos') return Math.min(100, (value / target) * 100);
  if (metric === 'primeira' || metric === 'resolucao') return Math.min(100, (target / value) * 100);
  return null;
}

export function goalState(metric, value, goal) {
  const rule = goal?.[metric];
  if (!rule || rule.direction === 'info' || rule.target === null || rule.target === undefined) {
    return value === null || value === undefined ? 'pending' : 'info';
  }
  if (value === null || value === undefined) return 'pending';
  const met = rule.direction === 'lower' ? value <= rule.target : value >= rule.target;
  return met ? 'met' : 'miss';
}

export function overallScore(values, goal, weights = DEFAULT_WEIGHTS) {
  const parts = ['resolvidos', 'primeira', 'resolucao'].map((metric) => {
    const target = goal?.[metric]?.target;
    const score = fulfillment(metric, values[metric], target);
    return score === null ? null : { metric, score, weight: weights[metric] ?? 0 };
  });
  if (parts.some((part) => !part)) return null;
  const weight = parts.reduce((sum, part) => sum + part.weight, 0);
  if (weight !== 100) return null;
  const weighted = parts.reduce((sum, part) => sum + (part.score * part.weight) / 100, 0);
  const floor = weights.floor ?? 70;
  const worst = Math.min(...parts.map((part) => part.score));
  return Math.round((worst < floor ? Math.min(weighted, worst) : weighted) * 10) / 10;
}

function compareMetric(metric, left, right, goal) {
  const direction = goal?.[metric]?.direction === 'lower' || metric === 'primeira' || metric === 'resolucao' ? 'lower' : 'higher';
  const a = left.values[metric];
  const b = right.values[metric];
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return direction === 'lower' ? a - b : b - a;
}

export function rankRows(rows, options) {
  const tie = [...(options.tieBreak ?? DEFAULT_TIE), 'name'];
  const scored = rows.map((row) => ({
    ...row,
    overall: overallScore(row.values, row.goal, options.weights),
  }));
  const eligible = options.mode === 'overall'
    ? scored.filter((row) => row.overall !== null && row.userId)
    : scored.filter((row) => row.userId && row.values[options.indicator] !== null && row.values[options.indicator] !== undefined && (options.indicator !== 'transferidos' || row.goal.transferidosMode !== 'info'));
  eligible.sort((left, right) => {
    if (options.mode === 'overall' && left.overall !== right.overall) return right.overall - left.overall;
    if (options.mode === 'preset') {
      const diff = compareMetric(options.indicator, left, right, left.goal);
      if (diff !== 0) return diff;
    }
    for (const metric of tie) {
      if (metric === 'name') return fold(left.name).localeCompare(fold(right.name), 'pt');
      const diff = compareMetric(metric, left, right, left.goal);
      if (diff !== 0) return diff;
    }
    return 0;
  });
  return eligible.map((row, index) => ({ ...row, place: index + 1 }));
}

export function passesRules(values, rules) {
  return rules.every((rule) => {
    const value = rule.indicator === 'resolvidosCount' ? values.resolvidosCount : values[rule.indicator];
    if (value === null || value === undefined) return false;
    if (rule.op === 'gt') return value > rule.value;
    if (rule.op === 'gte') return value >= rule.value;
    if (rule.op === 'lt') return value < rule.value;
    if (rule.op === 'lte') return value <= rule.value;
    if (rule.op === 'eq') return value === rule.value;
    if (rule.op === 'between') return value >= rule.value && value <= rule.valueTo;
    return false;
  });
}

function clauseOp(folded, raw = '') {
  if (/>=|≥/.test(raw) || /maior ou igual/.test(folded)) return 'gte';
  if (/<=|≤/.test(raw) || /menor ou igual/.test(folded)) return 'lte';
  if (/entre\s+[\d.,]+\s+e\s+[\d.,]+/.test(folded)) return 'between';
  if (/>/.test(raw) && !/>=/.test(raw)) return 'gt';
  if (/</.test(raw) && !/<=/.test(raw)) return 'lt';
  const hits = [];
  const add = (op, pattern) => {
    const copy = new RegExp(pattern.source, 'gi');
    let match = copy.exec(folded);
    while (match) {
      hits.push({ op, index: match.index });
      match = copy.exec(folded);
    }
  };
  add('gte', /\bpelo menos\b|\bno minimo\b|\bminima de\b|\bminimo de\b|\bminimo\b|\bminima\b|\bacima de\b/);
  add('lte', /\bno maximo\b|\bmaxima de\b|\bmaximo de\b|\bmaximo\b|\bmaxima\b|\babaixo de\b|\bate\s+[\d.,]+/);
  add('gt', /\bmaior que\b|\bmais de\b/);
  add('lt', /\bmenor que\b|\bmenos de\b/);
  add('eq', /\bigual\b/);
  if (!hits.length) return '';
  hits.sort((left, right) => left.index - right.index);
  return hits[hits.length - 1].op;
}

function clauseIndicator(folded, raw) {
  if (/satisfa|\bcsat\b|\bnps\b/.test(folded)) return 'satisfacao';
  if (/transferid/.test(folded)) return 'transferidos';
  if (/primeira|\btpr\b/.test(folded)) return 'primeira';
  if ((/tempo\s+medio|\btma\b|medio\s+(de\s+)?(?:resolu|atendimento)|tempo\s+de\s+(?:resolu|atendimento)|ate\s+resolu|\bresolucao\b/.test(folded)) && !/tickets?\s+resolvid/.test(folded)) return 'resolucao';
  if (/tickets?\s+resolvid/.test(folded) || (/\btickets?\b/.test(folded) && !/satisfa/.test(folded) && !/transferid/.test(folded))) {
    return /%/.test(raw) && !/\d[\d.]*\s+tickets?/.test(folded) ? 'resolvidos' : 'resolvidosCount';
  }
  if (/(?:percentual|taxa)\s+de\s+resolvid/.test(folded)) return 'resolvidos';
  if (/ligac\w*\s+atendid|\batendidas\b/.test(folded)) return 'atendidas';
  if (/perdidas?\s+sem\s+resgate|ligac\w*\s+perdid/.test(folded)) return 'perdidas';
  if (/tempo\s+de\s+espera|\bespera\b/.test(folded) && !/primeira/.test(folded)) return 'espera';
  if (/duracao(?:\s+da\s+ligacao)?/.test(folded)) return 'duracao';
  if (/faltas?\s+sem\s+atestado|\bfaltas?\b/.test(folded)) return 'faltas';
  return '';
}

function mentionedIndicators(text) {
  const folded = fold(text);
  const found = [];
  if (/satisfa|\bcsat\b|\bnps\b/.test(folded)) found.push('satisfacao');
  if (/transferid/.test(folded) && !/de fora|nao entra|exclu|nao (?:usar|incluir|avaliar)/.test(folded)) found.push('transferidos');
  if (/primeira|\btpr\b/.test(folded)) found.push('primeira');
  if (/tempo\s+medio|\btma\b|medio\s+(de\s+)?(?:resolu|atendimento)|tempo\s+de\s+(?:resolu|atendimento)|\bresolucao\b/.test(folded)) found.push('resolucao');
  if (/tickets?\s+resolvid/.test(folded) || ((/\b\d[\d.]*\s+tickets?\b|\btickets?\b/.test(folded)) && !/transferid/.test(folded))) found.push('resolvidosCount');
  if (/(?:percentual|taxa)\s+de\s+resolvid/.test(folded)) found.push('resolvidos');
  if (/ligac\w*\s+atendid|\batendidas\b/.test(folded)) found.push('atendidas');
  if (/perdidas?\s+sem\s+resgate|ligac\w*\s+perdid/.test(folded)) found.push('perdidas');
  if (/tempo\s+de\s+espera|\bespera\b/.test(folded)) found.push('espera');
  if (/duracao(?:\s+da\s+ligacao)?/.test(folded)) found.push('duracao');
  if (/faltas?\s+sem\s+atestado|\bfaltas?\b/.test(folded)) found.push('faltas');
  return [...new Set(found)];
}

function isPersonResultLine(line) {
  const cleaned = cleanLine(line);
  const label = cleanName((cleaned.match(/^([^:]{2,80}):/) ?? [])[1] ?? '');
  if (!label) return false;
  if (metricOf(label) || /metas?\b|resultados?\b|indicador|validade|ficam assim/i.test(label)) return false;
  if (fold(label).split(' ').filter(Boolean).length > 6) return false;
  return /^.{2,80}:\s*\d/.test(cleaned) || /^.{2,60}\s+[—–-]\s+\d/.test(cleaned);
}

function splitGoalClauses(text) {
  return String(text ?? '')
    .split(/\n+|;\s+|\*\s+|,\s+(?=[A-Za-zÀ-ÿ*•])|\s+e\s+(?=(?:o\s+)?(?:tempo|tma|satisfa|primeira|tickets|csat|tpr|quantidade|ligac|faltas|duracao|espera))/i)
    .map((line) => cleanLine(line))
    .filter((line) => line.length > 2 && !isPersonResultLine(line));
}

const INDICATOR_SPAN = /satisfa(?:ção|cao)?|\bcsat\b|\bnps\b|tickets?\s+transferid\w*|quantidade\s+de\s+tickets?|tickets?\s+resolvid\w*|\btickets?\b|primeira\s+resposta|\btpr\b|tempo\s+m[eé]dio(?:\s+de\s+(?:resolu[cç][aã]o|atendimento))?|\btma\b|tempo\s+(?:m[eé]dio\s+)?(?:at[eé]\s+)?resolu[cç][aã]o|\bresolu[cç][aã]o\b|liga[cç][oõ]es?\s+atendidas?|\batendidas\b|liga[cç][oõ]es?\s+perdidas?|perdidas?\s+sem\s+resgate|tempo\s+de\s+espera|\bespera\b|dura[cç][aã]o(?:\s+da\s+liga[cç][aã]o)?|faltas?\s+sem\s+atestado|\bfaltas?\b/gi;

function clauseWindows(clause) {
  const matches = [...String(clause).matchAll(INDICATOR_SPAN)];
  if (matches.length === 0) return [clause];
  return matches.map((match, index) => {
    const from = match.index;
    const to = matches[index + 1]?.index ?? clause.length;
    const prevEnd = index === 0 ? 0 : matches[index - 1].index + matches[index - 1][0].length;
    const prefixFrom = Math.max(prevEnd, from - 48);
    const prefix = String(clause).slice(prefixFrom, from);
    return `${prefix}${String(clause).slice(from, to)}`;
  });
}

function clauseValue(indicator, raw) {
  const source = String(raw ?? '').replace(/\b(?:19|20)\d{2}\b/g, ' ');
  const tickets = source.match(/(\d[\d.]*)\s+tickets?/i);
  if (indicator === 'resolvidosCount' && tickets) return countFrom(tickets[1]);
  const percent = source.match(/([\d.,]+)\s*%/);
  const minutes = durationMinutes(source);
  const seconds = source.match(/([\d.,]+)\s*(?:s|seg(?:undos?)?)\b/i);
  const afterOp = source.match(/(?:>=|<=|≥|≤|pelo menos|no m[ií]nimo|no m[aá]ximo|at[eé]|maior ou igual(?: a)?|menor ou igual(?: a)?|acima de|abaixo de|m[ií]nim[oa](?:\s+de)?|m[aá]xim[oa](?:\s+de)?)\s*([.,]*\d[\d.,]*)/i);
  const count = afterOp?.[1] ?? (source.match(/(\d[\d.]*)/) ?? [])[1];
  if (indicator === 'satisfacao' || indicator === 'resolvidos') return percent ? numberFrom(percent[1]) : (afterOp ? numberFrom(afterOp[1]) : null);
  if (indicator === 'primeira' || indicator === 'resolucao' || indicator === 'espera' || indicator === 'duracao') {
    const pivot = source.search(indicator === 'primeira' ? /primeira|\btpr\b/i : indicator === 'espera' ? /espera/i : indicator === 'duracao' ? /duracao/i : /resolu|\btma\b|tempo\s+m[eé]dio/i);
    const tail = pivot >= 0 ? source.slice(pivot) : source;
    const afterLimit = tail.match(/(?:at[eé]|no m[aá]ximo|no maximo|m[aá]xim[oa](?:\s+de)?)\s*([\d.,]+)/i);
    if (afterLimit) return numberFrom(afterLimit[1]);
    const tailMinutes = durationMinutes(tail);
    if (tailMinutes != null) return tailMinutes;
    if (minutes != null) return minutes;
    if (seconds) {
      const value = numberFrom(seconds[1]);
      return value == null ? null : Math.round((value / 60) * 100) / 100;
    }
    return count ? numberFrom(count) : null;
  }
  return count ? countFrom(count) : null;
}

export function parseCustomRequest(text) {
  const original = String(text ?? '').trim();
  const source = splitGoalClauses(original).join('\n') || original;
  const wanted = mentionedIndicators(source);
  const rules = [];
  const seen = new Set();
  for (const clause of splitGoalClauses(source)) {
    for (const window of clauseWindows(clause)) {
      const folded = fold(window);
      const indicator = clauseIndicator(folded, window);
      if (!indicator || seen.has(indicator)) continue;
      const op = clauseOp(folded, window);
      const between = window.match(/entre\s+([\d.,]+)\s+e\s+([\d.,]+)/i);
      if (between) {
        seen.add(indicator);
        rules.push({ indicator, op: 'between', value: numberFrom(between[1]), valueTo: numberFrom(between[2]) });
        continue;
      }
      const value = clauseValue(indicator, window);
      if (!op || value === null) continue;
      seen.add(indicator);
      rules.push({ indicator, op, value });
    }
  }
  const period = readGoalPeriod(original);
  const missing = wanted.filter((item) => !rules.some((rule) => rule.indicator === item || (item === 'resolvidosCount' && rule.indicator === 'resolvidos')));
  if (rules.length === 0 || rules.some((rule) => rule.value === null)) {
    return { ok: false, rules };
  }
  if (!period.ok) {
    return { ok: false, rules, message: period.reason === 'conflict' ? 'O texto cita semana e mês. Diga qual período vale para estas metas. Nada foi aplicado.' : 'Diga se as metas são da semana ou do mês. Nada foi aplicado.' };
  }
  if (missing.length) {
    return { ok: false, rules, period: period.period, periodKey: period.periodKey, periodLabel: period.periodLabel, message: 'Faltou algum indicador pedido. Confirme indicador, valor, se deve ser maior ou menor, e o período. Nada foi aplicado.' };
  }
  return { ok: true, period: period.period, periodKey: period.periodKey, periodLabel: period.periodLabel, rules };
}

export function aggregateMonth(imports, monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  const chosen = imports.filter((item) => {
    const range = weekRange(item.periodKey);
    return range && range.start.getUTCFullYear() === year && range.start.getUTCMonth() + 1 === month;
  });
  const byUser = new Map();
  for (const item of chosen) {
    for (const row of item.rows) {
      if (!row.userId) continue;
      const current = byUser.get(row.userId) ?? { ...row, samples: { resolvidos: [], resolvidosCount: [], transferidos: [], primeira: [], resolucao: [] }, goal: row.goal };
      for (const metric of ['resolvidos', 'resolvidosCount', 'transferidos', 'primeira', 'resolucao']) {
        if (row.values[metric] !== null && row.values[metric] !== undefined) current.samples[metric].push(row.values[metric]);
      }
      current.goal = row.goal;
      current.name = row.name;
      current.subsetor = row.subsetor;
      byUser.set(row.userId, current);
    }
  }
  return [...byUser.values()].map((row) => {
    const average = (list) => list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
    const sum = (list) => list.length ? list.reduce((total, value) => total + value, 0) : null;
    return {
      userId: row.userId,
      name: row.name,
      subsetor: row.subsetor,
      goal: row.goal,
      values: {
        resolvidos: average(row.samples.resolvidos),
        resolvidosCount: sum(row.samples.resolvidosCount),
        transferidos: sum(row.samples.transferidos),
        primeira: average(row.samples.primeira),
        resolucao: average(row.samples.resolucao),
      },
    };
  });
}

function materialGoals(parsed) {
  const used = new Map();
  for (const row of parsed.rows) {
    if (!row.subsetor) continue;
    used.set(row.subsetor, row.goal);
  }
  return [...used.entries()].map(([subsetor, goal]) => ({ subsetor, goal }));
}

export function buildApproval(store, payload, people, actor) {
  const parsed = parseReport(payload.text, people.map((person) => ({
    ...person,
    aliases: [...(person.aliases ?? []), ...(store.aliases[person.id] ?? [])],
  })));
  const periodKey = payload.periodKey || parsed.periodKey;
  if (!String(payload.text ?? '').trim() || parsed.rows.length === 0) return { error: 'review' };
  if (!periodKey) return { error: 'period' };
  const corrections = new Map((payload.rows ?? []).map((row) => [fold(row.sourceName), row]));
  const rows = parsed.rows.map((row) => {
    const correction = corrections.get(fold(row.sourceName));
    const userId = correction?.userId || row.userId;
    const person = people.find((item) => item.id === userId);
    if (!person) return { ...row, userId: '' };
    const values = { ...row.values, ...(correction?.values ?? {}) };
    return {
      ...row,
      userId: person.id,
      name: person.name,
      subsetor: subsetorOf(person),
      ambiguous: [],
      values,
      goal: row.goal,
    };
  });
  if (rows.some((row) => !row.userId || !row.subsetor)) return { error: 'review' };
  if (rows.some((row) => ['resolvidos', 'primeira', 'resolucao'].some((metric) => row.values[metric] === null || row.values[metric] === undefined))) {
    return { error: 'review' };
  }
  const hash = fingerprint(payload.text);
  const sameText = store.imports.find((item) => item.fingerprint === hash);
  if (sameText && !(payload.replace && sameText.periodKey === periodKey)) return { error: 'duplicate' };
  const samePeriod = store.imports.find((item) => item.periodKey === periodKey);
  if (samePeriod && !payload.replace) return { error: 'period' };
  const approvedAt = payload.approvedAt || new Date().toISOString();
  const record = {
    id: samePeriod?.id ?? `meta-${Date.now()}`,
    periodKey,
    fingerprint: hash,
    text: String(payload.text),
    goals: materialGoals({ rows }),
    rows: rows.map((row) => ({
      userId: row.userId,
      name: row.name,
      subsetor: row.subsetor,
      values: row.values,
      goal: row.goal,
    })),
    display: payload.display ?? store.criterion ?? defaultCriterion(),
    weights: { ...store.weights },
    tieBreak: [...store.tieBreak],
    approvedBy: actor?.name ?? '',
    approvedById: actor?.id ?? '',
    approvedAt,
  };
  const imports = samePeriod
    ? store.imports.map((item) => item.periodKey === periodKey ? record : item)
    : [...store.imports, record];
  return { store: { ...store, imports }, record };
}

export function latestPeriod(store) {
  return [...store.imports].filter((item) => item.rows?.length).sort((left, right) => right.periodKey.localeCompare(left.periodKey))[0]?.periodKey ?? '';
}

function rankCustom(store, item, template) {
  const range = weekRange(item.periodKey);
  const monthKey = range ? `${range.start.getUTCFullYear()}-${String(range.start.getUTCMonth() + 1).padStart(2, '0')}` : '';
  const needsMonth = template.period === 'month' || template.rules.some((rule) => rule.period === 'month');
  const monthRows = needsMonth && monthKey ? aggregateMonth(store.imports, monthKey) : [];
  const combine = template.combine === 'any' ? 'any' : 'all';
  const selected = (template.period === 'month' && !template.rules.some((rule) => rule.period && rule.period !== 'month') ? monthRows : item.rows).filter((row) => {
    if (template.subsetor && row.subsetor !== template.subsetor) return false;
    const checks = template.rules.map((rule) => {
      const period = rule.period || template.period || 'week';
      const source = period === 'month' ? monthRows.find((entry) => entry.userId === row.userId) ?? (template.period === 'month' ? row : null) : row;
      return source ? passesRules(source.values, [rule]) : false;
    });
    return combine === 'any' ? checks.some(Boolean) : checks.every(Boolean);
  });
  const rule = template.rules[0];
  const lower = rule && (rule.op === 'lt' || rule.op === 'lte');
  const metric = rule?.indicator === 'resolvidosCount' ? 'resolvidosCount' : rule?.indicator;
  const weights = template.weights && template.weights.resolvidos + template.weights.primeira + template.weights.resolucao === 100
    ? { ...template.weights, floor: 0 }
    : null;
  return selected.sort((left, right) => {
    if (weights) {
      const a = overallScore(left.values, left.goal, weights);
      const b = overallScore(right.values, right.goal, weights);
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      if (a !== b) return b - a;
    }
    if (!metric) return 0;
    const a = left.values[metric];
    const b = right.values[metric];
    if (a === null || a === undefined) return 1;
    if (b === null || b === undefined) return -1;
    return lower ? a - b : b - a;
  }).map((row, index) => ({ ...row, place: index + 1 }));
}

export function podiumFor(store, periodKey, display, people) {
  const item = store.imports.find((entry) => entry.periodKey === periodKey);
  if (!item) return [];
  const mode = display?.mode ?? item.display?.mode ?? 'overall';
  if (mode === 'custom') {
    const template = store.templates.find((entry) => entry.id === display?.templateId);
    if (!template?.rules?.length) return [];
    return rankCustom(store, item, template);
  }
  return rankRows(item.rows, {
    mode: mode === 'preset' ? 'preset' : 'overall',
    indicator: display?.indicator ?? item.display?.indicator ?? 'resolvidos',
    weights: item.weights ?? store.weights,
    tieBreak: item.tieBreak ?? store.tieBreak,
  });
}

function ledgerValues(values) {
  const next = {};
  for (const field of VALUE_FIELDS) next[field] = values?.[field] ?? null;
  for (const [field, value] of Object.entries(values ?? {})) {
    if (!(field in next) && value != null) next[field] = value;
  }
  return next;
}

export function relinkLedger(ledger, people) {
  const source = ledger && typeof ledger === 'object' ? ledger : { records: [], ranking: [], applied: [] };
  const records = Array.isArray(source.records) ? source.records : [];
  return {
    ...source,
    records: records.map((record) => {
      if (record.userId) {
        const person = (people ?? []).find((item) => item.id === record.userId);
        return { ...record, name: person?.name || record.name, pending: false, subsetor: record.subsetor || person?.funcao || '' };
      }
      const matches = matchPeople(record.sourceName || record.name, people ?? []);
      if (matches.length === 1) {
        return { ...record, userId: matches[0].id, name: matches[0].name, pending: false, note: '', candidates: [] };
      }
      return { ...record, pending: true };
    }),
  };
}

export function presentLedger(store) {
  const source = store?.ledger ?? {};
  const records = Array.isArray(source.records) ? source.records : [];
  const ranking = Array.isArray(source.ranking) ? source.ranking : [];
  return {
    records: records.map((record) => ({
      id: String(record.id ?? ''),
      identity: String(record.identity ?? ''),
      userId: String(record.userId ?? ''),
      sourceName: String(record.sourceName ?? ''),
      name: String(record.name ?? ''),
      periodKey: String(record.periodKey ?? ''),
      periodLabel: String(record.periodLabel ?? ''),
      values: ledgerValues(record.values),
      changes: record.changes ?? {},
      updatedAt: String(record.updatedAt ?? ''),
      pending: !record.userId,
      note: String(record.note ?? ''),
      candidates: Array.isArray(record.candidates) ? record.candidates.map((item) => ({ id: String(item.id ?? ''), name: String(item.name ?? '') })) : [],
      history: (record.history ?? []).slice(-20).map((item) => ({ at: String(item.at ?? ''), values: ledgerValues(item.values) })),
    })),
    ranking: ranking.map((row) => ({
      place: row.place,
      userId: String(row.userId ?? ''),
      name: String(row.name ?? ''),
      values: ledgerValues(row.values),
      count: ledgerValues(row.values).resolvidosCount ?? ledgerValues(row.values).resolvidos ?? '',
    })),
    applied: (Array.isArray(source.applied) ? source.applied : []).map((row) => ({
      place: row.place,
      userId: String(row.userId ?? ''),
      name: String(row.name ?? ''),
      values: ledgerValues(row.values),
      count: ledgerValues(row.values).resolvidosCount ?? ledgerValues(row.values).resolvidos ?? '',
    })),
  };
}

export function monthBucketOf(key) {
  const month = /^(?:month:)?(\d{4})-(\d{2})$/.exec(String(key ?? ''));
  if (month) return `${month[1]}-${month[2]}`;
  const range = weekRange(key);
  if (!range) return '';
  return `${range.start.getUTCFullYear()}-${String(range.start.getUTCMonth() + 1).padStart(2, '0')}`;
}

const BANK_FIELDS = VALUE_FIELDS.map((field) => [field, FIELD_NAMES[field]]);

export function reportBankSnapshot(store) {
  const managed = Array.isArray(store?.managementGoals) ? store.managementGoals : [];
  const templates = Array.isArray(store?.templates) ? store.templates : [];
  const records = Array.isArray(store?.ledger?.records) ? store.ledger.records : [];
  const goalSource = managed.length ? managed : templates;
  const buckets = [...new Set([
    ...goalSource.map((item) => monthBucketOf(item.periodKey)).filter(Boolean),
    ...records.map((item) => monthBucketOf(item.periodKey)).filter(Boolean),
  ])].sort().reverse();
  return {
    periods: buckets.map((bucket) => {
      const label = formatPeriodLabel(bucket);
      const goals = goalSource
        .filter((item) => monthBucketOf(item.periodKey) === bucket)
        .flatMap((item) => (item.rules ?? []).map((rule) => ({
          indicator: rule.indicator,
          name: BANK_FIELDS.find(([field]) => field === rule.indicator)?.[1] ?? rule.name ?? rule.indicator,
          value: rule.value,
          op: rule.op,
          periodLabel: item.periodLabel || label,
        })));
      const fields = [...BANK_FIELDS, ...goals.filter((goal) => !BANK_FIELDS.some(([field]) => field === goal.indicator)).map((goal) => [goal.indicator, goal.name])];
      const people = records.filter((record) => record.userId && monthBucketOf(record.periodKey) === bucket).map((record) => ({
        userId: record.userId,
        name: record.name || record.sourceName,
        periodKey: record.periodKey,
        periodLabel: record.periodLabel || label,
        pending: false,
        history: record.history ?? [],
        indicators: fields.map(([field, name]) => {
          const value = record.values?.[field];
          if (value === null || value === undefined) return null;
          if (record.subsetor === 'Ligação' && (CORE_FIELDS.includes(field) || field === 'resolvidos')) return null;
          if ((record.subsetor === 'Chat' || record.subsetor === 'E-mail') && CALL_FIELDS.includes(field)) return null;
          const rule = goals.find((item) => item.indicator === field);
          const met = rule ? passesRules({ ...record.values, [field]: value }, [{ indicator: field, op: rule.op, value: rule.value, valueTo: rule.valueTo }]) : null;
          return { field, name, value, met, target: rule?.value ?? null, op: rule?.op ?? '' };
        }).filter(Boolean),
      }));
      const pending = records.filter((record) => !record.userId && (monthBucketOf(record.periodKey) === bucket || (!record.periodKey && !bucket))).map((record) => ({
        id: record.id,
        sourceName: record.sourceName || record.name,
        periodLabel: record.periodLabel || label,
        pending: true,
        indicators: BANK_FIELDS.map(([field, name]) => {
          const value = record.values?.[field];
          if (value === null || value === undefined) return null;
          return { field, name, value, met: null };
        }).filter(Boolean),
      }));
      const overall = (Array.isArray(store?.overallReviews) ? store.overallReviews : [])
        .filter((item) => monthBucketOf(item.periodKey) === bucket)
        .at(-1) ?? null;
      const notes = managed
        .filter((item) => monthBucketOf(item.periodKey) === bucket)
        .flatMap((item) => (Array.isArray(item.notes) ? item.notes : []).filter((note) => String(note?.text ?? '').trim()));
      return { key: bucket, label, goals, people, pending, overall, notes };
    }),
  };
}

function presentMetric(item) {
  const source = item && typeof item === 'object' ? item : {};
  const metric = {
    id: String(source.id ?? ''),
    name: String(source.name ?? ''),
    value: source.value == null ? null : Number(source.value),
    unit: String(source.unit ?? ''),
    shown: source.shown == null ? '' : String(source.shown),
  };
  if (source.weight != null) metric.weight = Number(source.weight);
  if (source.contribution != null) metric.contribution = Number(source.contribution);
  if (source.eligible === true || source.eligible === false) metric.eligible = source.eligible;
  if (source.met === true || source.met === false || source.met === null) metric.met = source.met;
  if (source.reason) metric.reason = String(source.reason);
  if (source.condition) metric.condition = String(source.condition);
  if (source.target != null) metric.target = Number(source.target);
  return metric;
}

function presentPodium(item) {
  const source = item && typeof item === 'object' ? item : {};
  const basis = source.basis && typeof source.basis === 'object' ? source.basis : {};
  return {
    periodKey: String(source.periodKey ?? ''),
    periodLabel: String(source.periodLabel ?? ''),
    mode: source.mode === 'custom' ? 'custom' : source.mode === 'manual' ? 'manual' : 'overall',
    modeLabel: String(source.modeLabel ?? ''),
    channel: source.channel === 'Ligação' || source.channel === 'Chat' || source.channel === 'E-mail' ? source.channel : '',
    selected: Array.isArray(source.selected) ? source.selected.map((id) => String(id)) : [],
    weights: source.weights && typeof source.weights === 'object' ? source.weights : {},
    detailsAvailable: source.detailsAvailable !== false,
    ranking: (Array.isArray(source.ranking) ? source.ranking : []).slice(0, 3).map((row) => ({
      place: Number(row.place) || 0,
      userId: String(row.userId ?? ''),
      name: String(row.name ?? ''),
      score: row.score == null ? null : Number(row.score),
      displayScore: row.displayScore == null ? (row.score == null ? '' : String(row.score)) : String(row.displayScore),
      detailsAvailable: row.detailsAvailable !== false,
      voided: String(row.voided ?? ''),
      description: String(row.description ?? ''),
      metrics: Array.isArray(row.metrics) ? row.metrics.map(presentMetric) : [],
    })),
    basis: {
      origin: String(basis.origin ?? ''),
      periodLabel: String(basis.periodLabel ?? ''),
      modeLabel: String(basis.modeLabel ?? ''),
      summary: String(basis.summary ?? ''),
      indicators: Array.isArray(basis.indicators) ? basis.indicators.map((entry) => ({
        id: String(entry.id ?? ''),
        name: String(entry.name ?? ''),
        condition: String(entry.condition ?? ''),
        weight: entry.weight == null ? null : Number(entry.weight),
      })) : [],
    },
    computedAt: String(source.computedAt ?? ''),
  };
}

export function publicStore(store) {
  const criterion = readCriterion(store.criterion);
  return {
    weights: store.weights,
    tieBreak: store.tieBreak,
    aliases: store.aliases,
    templates: store.templates,
    criterion,
    ledger: presentLedger(store),
    bank: reportBankSnapshot(store),
    podiums: Array.isArray(store.podiums) ? store.podiums.map((item) => presentPodium(item)) : [],
    currentKey: latestPeriod(store),
    currentPodiumKey: Array.isArray(store.podiums) && store.podiums[0]?.periodKey ? store.podiums[0].periodKey : '',
    imports: store.imports.map((item) => ({
      id: item.id,
      periodKey: item.periodKey,
      label: weekLabel(item.periodKey),
      goals: item.goals,
      rows: item.rows.map((row) => ({
        ...row,
        overall: overallScore(row.values, row.goal, item.weights ?? store.weights),
        states: Object.fromEntries(INDICATORS.map((metric) => [metric, goalState(metric, row.values[metric], row.goal)])),
      })),
      display: item.display,
      ranking: podiumFor(store, item.periodKey, item.display ?? criterion).slice(0, 3),
      approvedBy: item.approvedBy,
      approvedAt: item.approvedAt,
    })),
  };
}

export function looksLikeReport(text) {
  const folded = fold(text);
  const hasMetric = /tickets?\s+resolvid|tickets?\s+transferid|primeira\s+resposta|tempo medio|ate resolu/.test(folded);
  const lines = String(text ?? '').split(/\n+/);
  const hasPeople = /ola |resultados da semana|resultados do mes/.test(folded)
    || lines.some((line) => isPersonResultLine(line) || personHeading(line));
  return hasMetric && hasPeople;
}

function assistantPreview(store, text, people) {
  const parsed = parseReport(text, people);
  return {
    periodKey: parsed.periodKey,
    warnings: parsed.warnings,
    rows: parsed.rows.map((row) => ({
      ...row,
      states: Object.fromEntries(INDICATORS.map((metric) => [metric, goalState(metric, row.values[metric], row.goal)])),
      overall: row.userId ? overallScore(row.values, row.goal, store.weights) : null,
    })),
  };
}

function currentImport(store, periodKey) {
  return store.imports.find((item) => item.periodKey === periodKey) ?? store.imports.find((item) => item.periodKey === latestPeriod(store));
}

export function runAssistant({ text, store, people, preview, periodKey, intent }) {
  const source = String(text ?? '').trim();
  if (!source) return { kind: 'ask', reply: 'Cole o relatório ou escreva o que precisa. Não invento números que não vieram no texto.' };

  const understood = understandGoalsMessage(source, people);
  if ((understood.kind === 'review' || understood.kind === 'proposal') && (!looksLikeReport(source) || isGoalsConferenceTalk(source))) return understood;

  const folded = fold(source);
  const item = currentImport(store, periodKey);
  const rows = preview?.rows ?? item?.rows ?? [];
  if (intent === 'custom' && !looksLikeReport(source)) {
    return { kind: 'defer', reply: 'Esse pedido precisa da interpretação da IA e só entra no pódio depois da sua confirmação.' };
  }

  if (/^(aprovar|confirmar|salvar)( a | a importacao| importacao| os resultados| esta importacao)?$/.test(folded) || folded.includes('aprovar importacao') || folded.includes('confirmar importacao')) {
    if (!preview?.rows?.length) return { kind: 'ask', reply: 'Ainda não há conferência aberta. Cole o relatório primeiro.' };
    return { kind: 'approve', reply: 'Vou gravar estes resultados e atualizar o pódio desta semana. Semanas anteriores continuam como estão.' };
  }

  if (/^(cancelar|descartar)( a conferencia| conferencia| importacao)?$/.test(folded)) {
    return { kind: 'cancel', reply: 'Descartei a conferência. Nada foi salvo no histórico.' };
  }

  if (looksLikeReport(source)) {
    const next = assistantPreview(store, source, people);
    if (next.rows.length === 0) return { kind: 'ask', reply: 'Não encontrei nome e indicador neste texto. Exemplo: Felipe Costa: 320 tickets resolvidos. Um nome sem correspondência segura fica pendente e não cria cadastro novo.' };
    const pending = next.rows.filter((row) => !row.userId).length;
    const week = next.periodKey ? weekLabel(next.periodKey) : 'semana a confirmar';
    return {
      kind: 'preview',
      preview: next,
      reply: pending
        ? `Identifiquei ${next.rows.length} colaborador(es) para ${week}. ${pending} nome(s) precisam da sua escolha antes de aprovar.`
        : `Identifiquei ${next.rows.length} colaborador(es) para ${week}. Confira a tabela e escreva Aprovar para gravar.`,
    };
  }

  const goalMatch = folded.match(/meta de (primeira resposta|tempo medio(?: ate resolucao)?|tickets resolvidos)(?: do | da | de )?(chat|e mail|email|ligacao|atendimento)?[^\d]{0,24}(\d+(?:[.,]\d+)?)/);
  if (goalMatch) {
    if (!preview?.rows?.length) return { kind: 'ask', reply: 'Para mudar uma meta, cole primeiro o relatório da semana. Metas de semanas já aprovadas não são alteradas.' };
    const metric = goalMatch[1].includes('primeira') ? 'primeira' : goalMatch[1].includes('resolvid') ? 'resolvidos' : 'resolucao';
    const channel = channelOf(goalMatch[2] ?? '');
    const target = numberFrom(goalMatch[3]);
    return {
      kind: 'goal',
      metric,
      channel,
      target,
      reply: channel
        ? `Vou usar ${target}${metric === 'resolvidos' ? '%' : ' min'} como meta de ${metric} para ${channel} só nesta conferência.`
        : `Vou usar ${target}${metric === 'resolvidos' ? '%' : ' min'} como meta de ${metric} nesta conferência, sem mudar semanas anteriores.`,
    };
  }

  if (/podio personalizado|criterio personalizado|criar um podio/.test(folded) && !/predefinid|desempenho geral/.test(folded)) {
    return { kind: 'defer', reply: 'Esse pedido precisa da interpretação da IA e só entra no pódio depois da sua confirmação.' };
  }

  if (/desempenho geral|melhor desempenho|pontuacao geral/.test(folded)) {
    if (!rows.length) return { kind: 'ask', reply: 'Ainda não há resultados aprovados nesta semana. Cole o relatório para eu calcular o desempenho geral.' };
    const ranking = rankRows(rows, { mode: 'overall', weights: item?.weights ?? store.weights, tieBreak: item?.tieBreak ?? store.tieBreak });
    if (!ranking.length) return { kind: 'ask', reply: 'Ninguém completou as três metas com valor. Não invento pontuação para indicador ausente.' };
    const top = ranking.slice(0, 3).map((row) => `${row.place}º ${row.name} (${row.overall})`).join('; ');
    return { kind: 'ranking', ranking, reply: `Desempenho geral: ${top}.` };
  }

  if (/atingiu todas|bateu todas as metas|quem atingiu/.test(folded)) {
    if (!rows.length) return { kind: 'ask', reply: 'Não há resultados para conferir. Cole o relatório da semana.' };
    const names = rows.filter((row) => ['resolvidos', 'primeira', 'resolucao'].every((metric) => goalState(metric, row.values[metric], row.goal) === 'met')).map((row) => row.name);
    return { kind: 'met', reply: names.length ? `Atingiram as três metas: ${names.join(', ')}.` : 'Ninguém atingiu as três metas nesta semana.' };
  }

  if (/metas atuais|ver metas|mostre as metas|quais sao as metas/.test(folded)) {
    const goals = (preview?.rows ?? item?.rows ?? []).reduce((list, row) => {
      if (!row.subsetor || list.some((entry) => entry.subsetor === row.subsetor)) return list;
      return [...list, { subsetor: row.subsetor, goal: row.goal }];
    }, []);
    if (!goals.length) return { kind: 'ask', reply: 'Ainda não há metas gravadas para a semana. Elas entram junto com o relatório aprovado.' };
    const lines = goals.map((entry) => `${entry.subsetor}: resolvidos ${entry.goal.resolvidos?.target ?? '—'}%, primeira ${entry.goal.primeira?.target ?? '—'} min, resolução ${entry.goal.resolucao?.target ?? '—'} min`);
    return { kind: 'goals', reply: `Metas desta semana: ${lines.join('. ')}.` };
  }

  if (/identific|colaborador(es)? (foi|foram) identificado/.test(folded)) {
    if (!preview?.rows?.length) return { kind: 'ask', reply: 'Cole o relatório para eu cruzar os nomes com a Equipe.' };
    const pending = preview.rows.filter((row) => !row.userId);
    return { kind: 'ids', reply: pending.length ? `Faltam ${pending.length} identificação(ões): ${pending.map((row) => row.sourceName).join(', ')}.` : 'Todos os nomes desta conferência estão ligados a um cadastro da Equipe.' };
  }

  if (/\bpodio\b/.test(folded) && /primeira resposta|tickets resolvid|tempo medio|transferid/.test(folded) && /usar|predefinid|aplicar/.test(folded) && !/pelo menos|no maximo|no minimo|maior ou igual|menor ou igual/.test(folded)) {
    return { kind: 'ask', reply: 'Para mudar o pódio, confirme explicitamente: "Confirmar pódio com primeira resposta" (ou o indicador desejado). Nada foi alterado.' };
  }

  if (/^confirmar podio(?: com| usando)? (tickets resolvidos|primeira resposta|tempo medio(?: de resolucao)?|tickets transferidos)$/.test(folded)) {
    const indicator = /transferid/.test(folded) ? 'transferidos' : /primeira/.test(folded) ? 'primeira' : /resolu/.test(folded) && !/resolvid/.test(folded) ? 'resolucao' : 'resolvidos';
    return { kind: 'criterion', criterion: { mode: 'overall', indicator, templateId: '' }, reply: `Vou usar ${indicator} no desempenho geral do pódio.` };
  }

  return { kind: 'ask', reply: 'Não identifiquei esse pedido. Cole um relatório, peça as metas atuais, o desempenho geral ou descreva um pódio personalizado com números.' };
}
