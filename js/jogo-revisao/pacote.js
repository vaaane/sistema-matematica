// Jogo de Revisão — o pacote da série (PROMPT-290). O LUGAR (mapas, ginásios, personagens, insígnias, pets) é fixo;
// o CONTEÚDO de cada ginásio é um bloco com nome. O pacote ativo (dados/jogo/conteudo/ativo.json → { pacote })
// diz qual bloco vai em cada ginásio: dados/jogo/conteudo/{pacote}.json → mapas[mapa][lado] = bloco.
// No navegador lê por fetch; no Node (scripts/checar-enunciados.js) lê direto dos arquivos.
const DIR = new URL('../../dados/jogo/conteudo/', import.meta.url);

export async function lerConteudo(nome) {
  const u = new URL(nome, DIR);
  if (u.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(u, 'utf8'));
  }
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${nome}: HTTP ${r.status}`);
  return r.json();
}

let pacote = { mapas: {}, nomes: {} };
try {
  const { pacote: id } = await lerConteudo('ativo.json');
  pacote = await lerConteudo(`${id}.json`);
  pacote.id = id;
} catch (e) {
  // sem pacote: nenhum ginásio tem bloco (portas "Em breve"), mas a página não quebra
  console.error('[jogo-revisao] pacote de conteúdo indisponível', e);
}
export const PACOTE = pacote;

// o bloco do ginásio (mapa 1…, lado 'A'/'B'); null = sem bloco no pacote (porta trancada, "Em breve")
export const blocoDe = (mapa, lado) => PACOTE.mapas?.[mapa]?.[lado] || null;
// os blocos do pacote, na ordem dos mapas: [{ mapa, lado, bloco }]
export const blocosDoPacote = () => Object.entries(PACOTE.mapas || {})
  .sort(([a], [b]) => Number(a) - Number(b))
  .flatMap(([m, g]) => ['A', 'B'].filter(l => g?.[l]).map(l => ({ mapa: Number(m), lado: l, bloco: g[l] })));
// nomes do pacote (opcionais): substituem o nome do lugar
export const nomeMapaPacote = (mapa) => PACOTE.nomes?.[mapa]?.mapa || null;
export const nomeGinasioPacote = (mapa, lado) => PACOTE.nomes?.[mapa]?.[lado] || null;

// ── o conteúdo do bloco (PROMPT-290): dados/jogo/conteudo/blocos/{bloco}.json → { conteudo, personagens: { fala, fala_vencido, falas… } }
const blocosLidos = {};
export const lerBloco = (id) => (blocosLidos[id] ||= lerConteudo(`blocos/${id}.json`)
  .catch(e => { console.warn(`[jogo-revisao] bloco ${id} indisponível`, e); return null; }));

// questoes/mapaN.json (o LUGAR: nomes, insígnias, interiores, sprites) + o texto dos blocos do pacote ativo
// → o mapa no formato de antes (ginasios[G].conteudo, personagens[p].fala…), para quem lê D.questoes continuar igual.
// ginasios[G].bloco = o bloco do pacote (null: sem bloco → porta "Em breve"). Os nomes do pacote (nomes[mapa].mapa / .A / .B),
// quando existem, substituem os do lugar (e com eles o nome no mapa, nas insígnias e na ficha).
export async function montarMapa(lugar) {
  const m = Number(lugar?.mapa), out = { ...lugar, nome: nomeMapaPacote(m) || lugar?.nome, ginasios: {} };
  await Promise.all(Object.entries(lugar?.ginasios || {}).map(async ([l, g]) => {
    const id = blocoDe(m, l), b = id ? await lerBloco(id) : null;
    const personagens = {};
    for (const [p, v] of Object.entries(g.personagens || {})) personagens[p] = { ...v, ...(b?.personagens?.[p] || {}) };
    out.ginasios[l] = { ...g, nome: nomeGinasioPacote(m, l) || g.nome, conteudo: b?.conteudo ?? null, bloco: id, personagens };
  }));
  // mesma ordem de ginásios do arquivo (A, B)
  out.ginasios = Object.fromEntries(Object.keys(lugar?.ginasios || {}).map(l => [l, out.ginasios[l]]));
  return out;
}

// { bloco: x } → { 'mapaN-G': x } (aulas, explicações, Quadro de Estudos): a visão por ginásio do pacote ativo
export function porGinasio(porBloco) {
  const o = {};
  for (const { mapa, lado, bloco } of blocosDoPacote()) if (porBloco && bloco in porBloco) o[`mapa${mapa}-${lado}`] = porBloco[bloco];
  return o;
}

// estudos.json → mapaN.mural (o lugar) + blocos.{bloco} (o conteúdo) → de novo mapaN.{ mural, A, B } pelo pacote ativo
export function estudosPorMapa(E) {
  if (!E) return null;
  const out = {};
  for (const [k, v] of Object.entries(E)) if (/^mapa\d+$/.test(k)) out[k] = { ...v };
  for (const [chave, c] of Object.entries(porGinasio(E.blocos))) { const [m, G] = chave.split('-'); (out[m] ||= {})[G] = c; }
  return out;
}
