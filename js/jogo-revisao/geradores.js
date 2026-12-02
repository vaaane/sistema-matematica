// Jogo de Revisão — geração das perguntas com números sorteados.
// Uso: import { gerarQuestoes } from '/js/jogo-revisao/geradores.js';
//      gerarQuestoes(7, 'B', 'treinador2') ou gerarQuestoes('porcentagem_conta', 'treinador2')  →  [{ id, enunciado, resposta, erradas, explicacao?, dica, tabela? }, ...]
//      explicacao: a conta resolvida desta pergunta (quando existe); dica: lembrete geral do ginásio.
import { MAPAS_1_4, DIFICIL_1_4 } from './mapas1a4.js';
import { MAPAS_5_8, DIFICIL_5_8 } from './mapas5a8.js';
import { MAPAS_9_13, DIFICIL_9_13, perguntasTabela } from './mapas9a13.js';
import { blocoDe } from './pacote.js';
export { usarSemente, usarAleatorio } from './base.js';
export { blocoDe };   // PROMPT-290: compatibilidade — (mapa, lado) → bloco do pacote ativo

// PROMPT-290: BANCO, DIFICIL e DICAS por BLOCO (BANCO['porcentagem_calcular'].treinador1…).
// As funções aceitam o bloco ('porcentagem_calcular', personagem…) ou, como antes, (mapa, lado, personagem…):
// nesse caso o bloco vem do pacote ativo e o id das perguntas continua por mapa/ginásio (m7A-treinador1-3).
const BANCO = { ...MAPAS_1_4, ...MAPAS_5_8, ...MAPAS_9_13 };
// ⭐ faixa difícil (PROMPT-230): por ginásio, listas por personagem (sem revanche). Ginásio sem lista: as normais, com
// { dificil: true } passado a cada gerador (quem souber, endurece; quem não souber, ignora).
const DIFICIL = { ...DIFICIL_1_4, ...DIFICIL_5_8, ...DIFICIL_9_13 };
// (mapa, lado, …resto) ou (bloco, …resto) → { bloco, prefixo do id, resto }
function alvo(args) {
  if (typeof args[0] === 'string' && BANCO[args[0]] && !/^[AB]$/.test(args[1])) return { bloco: args[0], pre: args[0], resto: args.slice(1) };
  const [mapa, lado, ...resto] = args;
  return { bloco: blocoDe(mapa, lado), pre: `m${mapa}${lado}`, resto, nome: `${mapa}${lado}` };
}
export const temDificil = (...args) => { const { bloco } = alvo(args); return !!DIFICIL[bloco]; };
// as listas de tipos de um personagem: a difícil, se houver
const listaDe = (bloco, personagem, dificil) => (dificil && DIFICIL[bloco]?.[personagem]) || BANCO[bloco]?.[personagem];
// Lembrete geral de cada bloco (PROMPT-290: por bloco; antes '1A', '1B'…) (aparece quando o aluno erra, junto com a explicação).
export const DICAS = {
  // PROMPT-196: mapas 1 a 4 com dicas curtas (máx. ~6 palavras); no cartão do erro, a dica do tipo de conta vem de aulas-como.js (dicaCurta)
  expressoes_ordem: '× e ÷ antes de + e −',
  expressoes_parenteses: '( ) primeiro, depois [ ]',
  mult_div_por_10: 'Cada zero, uma casa da vírgula',
  medidas_conversao: 'Unidade menor, número maior',
  negativos_somar: 'Sinais diferentes: subtrai',
  negativos_multiplicar: 'Iguais +, diferentes −',
  fracoes: 'Mesma conta em cima e embaixo',
  decimais_operacoes: 'Vírgula embaixo de vírgula',
  potencias: 'O expoente diz quantas vezes a base se multiplica: 2³ = 2 × 2 × 2.',
  raizes: 'Raiz quadrada: qual número vezes ele mesmo dá o valor? Elevado a 0 dá 1.',
  multiplos: 'É múltiplo se a divisão não deixa sobra (está na tabuada).',
  divisores: 'É divisor se divide o número sem sobrar. 1 e o próprio número sempre são divisores.',
  porcentagem_calcular: '50% = metade; 25% = ÷ 4; 20% = ÷ 5; 10% = ÷ 10; 1% = ÷ 100.',
  porcentagem_conta: 'p% vira número decimal dividindo por 100. "De" vira vezes: 20% de 50 = 50 × 0,2.',
  valor_numerico: 'Troque a letra pelo número. 3x quer dizer 3 × x.',
  termos_semelhantes: 'Só junta termos com a mesma letra: some os números e repita a letra.',
  equacoes_resolver: 'O que está somando passa subtraindo; o que multiplica passa dividindo.',
  equacoes_montar: 'Mais é +, menos é −, dobro é 2x, metade é x ÷ 2.',
  regra_de_tres_calcular: 'Ache quanto vale 1 unidade e depois multiplique.',
  regra_de_tres_conta: 'Diretas: os dois aumentam (multiplica). Inversas: um aumenta e o outro diminui.',
  perimetro: 'Perímetro é a soma de todos os lados (o contorno).',
  area: 'Área do retângulo = comprimento × largura. Triângulo: base × altura ÷ 2.',
  coordenadas_ler: 'No ponto (x, y): primeiro o x (lados), depois o y (cima e baixo).',
  coordenadas_andar: 'Direita soma no x, esquerda subtrai; cima soma no y, baixo subtrai.',
  media_moda_mediana: 'Média: some e divida. Moda: o que mais aparece. Mediana: o do meio, em ordem.',
  tabelas: 'Leia a linha certa da tabela. "A mais" é subtração; "ao todo" é soma. Porcentagem: parte ÷ total × 100.',
};

export const PERSONAGENS = ['treinador1', 'treinador2', 'treinador3', 'lider', 'revanche'];
// PROMPT-209: treinadores 6 perguntas, líder 8, revanche 5. As listas de tipos (5 ou 3) ganham os tipos que faltam
// repetindo os da própria lista, na ordem (a 6ª pergunta é do tipo da 1ª, a 7ª da 2ª…), sem repetir a mesma questão.
export const N_PERGUNTAS = { treinador1: 6, treinador2: 6, treinador3: 6, lider: 8, revanche: 5 };
export const nPerguntas = (personagem) => N_PERGUNTAS[personagem] || 6;
// o tipo da posição `indice` (0 a n − 1) numa lista de tipos menor que n
const tipoDa = (fns, indice) => fns[indice % fns.length];
// Assunto de uma pergunta (PROMPT-97): o formato da conta, com os números trocados por # ("5 + 2 × 3" → "# + # × #").
// Os geradores não têm um tipo com nome; o formato é o mesmo para cada tipo de pergunta, com quaisquer números.
export const assuntoDe = (enunciado) => String(enunciado || '').replace(/[−-]?\d+(?:[.,]\d+)*/g, '#').replace(/\s+/g, ' ').trim().slice(0, 80);

// opções: dificil (⭐ PROMPT-230: as listas difíceis), n (quantas; padrão: nPerguntas do personagem)
// gerarQuestoes(mapa, lado, personagem, opções) ou gerarQuestoes(bloco, personagem, opções)
export function gerarQuestoes(...args) {
  const { bloco, pre, resto: [personagem, { dificil = false, n = nPerguntas(personagem) } = {}], nome } = alvo(args);
  const g = BANCO[bloco];
  if (!g) throw new Error(nome ? `Mapa ${nome} não existe` : `Bloco ${bloco} não existe`);
  let qs;
  const arg = { dificil };
  if (g === 'tabelas') qs = perguntasTabela(personagem, n);
  else {
    const fns = listaDe(bloco, personagem, dificil); if (!fns) throw new Error(`Personagem ${personagem} não existe em ${nome || bloco}`);
    const vistos = new Set(); qs = [];
    for (let i = 0; i < n; i++) {
      // o tipo da posição; se ele só tem uma pergunta (fixa) já usada, o próximo tipo da lista que ainda dê pergunta nova
      let q, k, tipo = i % fns.length;
      for (let d = 0; d < fns.length; d++) {
        const j = (i + d) % fns.length;
        for (let t = 0; t < 40; t++) { q = fns[j](arg); k = q.enunciado + '|' + q.resposta; if (!vistos.has(k)) break; }
        tipo = j;
        if (!vistos.has(k)) break;
      }
      vistos.add(k); qs.push(tipo === i % fns.length ? q : { ...q, tipoIndice: tipo });   // tipoIndice: para gerarUma repetir o mesmo tipo
    }
  }
  const dica = DICAS[bloco];
  return qs.map((q, i) => ({ id: `${pre}-${dificil ? 'd-' : ''}${personagem}-${i + 1}`, ...q, dica }));   // ⭐ "-d-": o id do Difícil não entra no treino nem no painel
}

// Gera UMA pergunta nova do mesmo tipo da posição `indice` (0 a n − 1: treinadores 0 a 5, líder 0 a 7, revanche 0 a 4).
// Use quando o aluno erra: a pergunta volta para o fim da fila com outros números.
// Retorna null no Mapa 13 B (tabelas): nesse caso, repita a mesma pergunta.
// gerarUma(mapa, lado, personagem, indice, opções) ou gerarUma(bloco, personagem, indice, opções)
export function gerarUma(...args) {
  const { bloco, pre, resto: [personagem, indice, { dificil = false } = {}] } = alvo(args);
  const g = BANCO[bloco];
  if (!g || g === 'tabelas') return null;
  const fns = listaDe(bloco, personagem, dificil); if (!fns?.length || !(indice >= 0)) return null;
  const f = tipoDa(fns, indice);
  return { id: `${pre}-${dificil ? 'd-' : ''}${personagem}-${indice + 1}`, ...f({ dificil }), dica: DICAS[bloco] };
}
