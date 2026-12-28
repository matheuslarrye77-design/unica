import { teamRoster } from './team.ts';

export type GoalsTemplatePerson = {
  name?: string;
  funcao?: string;
};

const SERVICE = ['Chat', 'Ligação', 'E-mail'] as const;

const DESK_RESULTS = [
  '* Tickets resolvidos: [número]',
  '* Tickets transferidos: [número]',
  '* Primeira resposta: [número] minutos',
  '* Tempo médio de resolução: [número] minutos',
  '* Faltas sem atestado: [número]',
];

const CALL_RESULTS = [
  '* Ligações atendidas: [número]',
  '* Ligações perdidas sem resgate: [número]',
  '* Tempo de espera: [número] segundos',
  '* Duração da ligação: [número] minutos',
  '* Faltas sem atestado: [número]',
];

function foldName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function activePeople(people: GoalsTemplatePerson[], funcao: (typeof SERVICE)[number]) {
  if (!SERVICE.includes(funcao)) return [];
  return people
    .filter((person) => person.funcao === funcao && String(person.name ?? '').trim())
    .slice()
    .sort((left, right) => foldName(String(left.name)).localeCompare(foldName(String(right.name)), 'pt'));
}

function personBlock(index: number, name: string, lines: string[]) {
  return [`${index}. ${name}`, '', ...lines].join('\n');
}

function teamSection(title: string, people: GoalsTemplatePerson[], lines: string[], start: number) {
  if (!people.length) return { text: '', next: start };
  const blocks = people.map((person, offset) => personBlock(start + offset, String(person.name).trim(), lines));
  return {
    text: [`EQUIPE DE ${title}`, '', blocks.join('\n\n')].join('\n'),
    next: start + people.length,
  };
}

export function buildGoalsAssistantTemplate(people: GoalsTemplatePerson[] = teamRoster) {
  const chat = activePeople(people, 'Chat');
  const call = activePeople(people, 'Ligação');
  const mail = activePeople(people, 'E-mail');
  let index = 1;
  const chatSection = teamSection('CHAT', chat, DESK_RESULTS, index);
  index = chatSection.next;
  const callSection = teamSection('LIGAÇÃO', call, CALL_RESULTS, index);
  index = callSection.next;
  const mailSection = teamSection('E-MAIL', mail, DESK_RESULTS, index);
  const teams = [chatSection.text, callSection.text, mailSection.text].filter(Boolean);

  return `PÓDIO DE DESEMPENHO – [MÊS] DE [ANO]

1. METAS DO MÊS

CHAT E E-MAIL

Para os colaboradores que trabalham com Chat e E-mail, considere os seguintes indicadores:

1. Tickets resolvidos: quanto MAIOR o número, melhor o desempenho.
2. Tickets transferidos: quanto MENOR o número, melhor o desempenho.
3. Primeira resposta: quanto MENOR o tempo, melhor o desempenho.
4. Tempo médio de resolução: quanto MENOR o tempo, melhor o desempenho.
5. Faltas sem atestado: quanto MENOR o número, melhor o desempenho.

Metas de Chat e E-mail:
* Tickets resolvidos: pelo menos [número]
* Tickets transferidos: no máximo [número]
* Primeira resposta: no máximo [número] minutos
* Tempo médio de resolução: no máximo [número] minutos
* Faltas sem atestado: no máximo [número]

LIGAÇÃO

Para os colaboradores que trabalham com atendimento telefônico, considere:

1. Ligações atendidas: quanto MAIOR o número, melhor o desempenho.
2. Ligações perdidas sem resgate: quanto MENOR o número, melhor o desempenho.
3. Tempo de espera: quanto MENOR o tempo, melhor o desempenho.
4. Duração da ligação: quanto MENOR o tempo, melhor o desempenho.
5. Faltas sem atestado: quanto MENOR o número, melhor o desempenho.

Metas de Ligação:
* Ligações atendidas: pelo menos [número]
* Ligações perdidas sem resgate: no máximo [número]
* Tempo de espera: no máximo [número] minutos
* Duração da ligação: no máximo [número] minutos
* Faltas sem atestado: no máximo [número]

2. DADOS DOS COLABORADORES

${teams.join('\n\n')}

Não alterar o pódio.`;
}

export const GOALS_ASSISTANT_TEMPLATE = buildGoalsAssistantTemplate(teamRoster);
