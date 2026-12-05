/* efeitos.js — efeitos de clima/ambiente desenhados por cima dos mapas.
   Uso: const fx = Efeitos.criar(elementoDoMapa, listaDeEfeitos, {base:'pasta/'});
        fx.ligar(false); fx.destruir();
   Coordenadas sempre em fração da imagem (0–1). */
(function (global) {
  'use strict';
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[(Math.random() * a.length) | 0];

  // aparelho fraco => menos partículas
  const FRACO = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3;
  const FATOR = FRACO ? 0.5 : 1;

  // ---------- textura de névoa (tileável na horizontal) ----------
  function texturaNevoa(cor, seed) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    const g = c.getContext('2d');
    let s = seed || 1; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    // fiapos alongados com falhas entre eles: assim dá para ver a névoa andando
    for (let i = 0; i < 38; i++) {
      const x = r() * 1024, y = 40 + r() * 432, rad = 50 + r() * 110, a = 0.10 + r() * 0.22;
      for (const dx of [-1024, 0, 1024]) {
        g.save(); g.translate(x + dx, y); g.scale(2.6, 1);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, rad);
        gr.addColorStop(0, hexA(cor, a)); gr.addColorStop(0.6, hexA(cor, a * 0.45)); gr.addColorStop(1, hexA(cor, 0));
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rad, 0, TAU); g.fill(); g.restore();
      }
    }
    return c;
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }

  // ---------- estilos de partícula ----------
  const ESTILOS = {
    folha:    { cores: ['#5d9b3a', '#7bb04a', '#c08a3a', '#9a6a2a'], tam: [3, 5], vy: [12, 25], vx: [-6, 6], balanço: 18, gira: true, nasce: 'topo' },
    folhaVerde:{ cores: ['#3f8f3a', '#5fb04a', '#8bcf5a', '#2f7a30'], tam: [3, 5], vy: [12, 24], vx: [-6, 6], balanço: 18, gira: true, nasce: 'topo' },
    petala:   { cores: ['#e48ad0', '#b77de8', '#f2a6c8', '#9a7bf0'], tam: [2.5, 4], vy: [10, 20], vx: [-4, 8], balanço: 22, gira: true, nasce: 'topo' },
    neve:     { cores: ['#ffffff', '#f4f9ff'], tam: [3, 5.5], sombra: 'rgba(80,110,165,0.7)', vy: [18, 45], vx: [-8, 4], balanço: 10, nasce: 'topo' },
    cinza:    { cores: ['#6b6460', '#857c76', '#4e4844'], tam: [1.5, 3], vy: [8, 18], vx: [-4, 4], balanço: 12, nasce: 'topo' },
    brasa:    { cores: ['#ffcf4a', '#ff9a2a', '#ff6a1a'], tam: [1.5, 3], vy: [-40, -18], vx: [-6, 6], balanço: 14, brilha: true, vida: [2, 5], nasce: 'area' },
    vagalume: { cores: ['#e9ff8a', '#fff59a', '#c8ff7a'], tam: [1.8, 2.8], vy: [-6, 6], vx: [-6, 6], vaga: true, brilha: true, pisca: true, nasce: 'area' },
    vagalumeAzul:{ cores: ['#7fe8ff', '#a6f2ff'], tam: [1.6, 2.4], vy: [-5, 5], vx: [-5, 5], vaga: true, brilha: true, pisca: true, nasce: 'area' },
    poeira:   { cores: ['#b8733e', '#a4622f', '#f0c890', '#c98a55'], tam: [1.5, 3], vy: [-3, 3], vx: [10, 30], balanço: 4, nasce: 'esquerda', alfa: 0.6 },
    areia:    { cores: ['#c98f4a', '#b5793a', '#fff0c0', '#d9a860'], tam: [1.5, 3], vy: [-2, 4], vx: [25, 55], balanço: 3, nasce: 'esquerda', alfa: 0.55 },
    cristal:  { cores: ['#ffb8f0', '#a8f0ff', '#d8c0ff', '#ffffff'], tam: [1.2, 2.4], vy: [-5, -1], vx: [-3, 3], vaga: true, brilha: true, pisca: true, nasce: 'area' },
  };

  function criar(container, efeitos, opts) {
    opts = opts || {};
    const base = opts.base || '';
    const cv = document.createElement('canvas');
    cv.className = 'efeitos-canvas';
    Object.assign(cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: opts.zIndex || 2 });
    container.appendChild(cv);
    const ctx = cv.getContext('2d');
    let W = 0, H = 0, E = 1, ligado = true, raf = 0, t0 = performance.now(), last = t0;
    let vento = 0, ventoAlvo = 0, proxRajada = 4;
    const camadas = [];

    function medir() {
      const r = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = cv.width = Math.max(1, Math.round(r.width * dpr));
      H = cv.height = Math.max(1, Math.round(r.height * dpr));
      E = W / 1000; // escala: valores de tamanho/velocidade são "por 1000px de largura"
      camadas.forEach(c => c.redim && c.redim());
    }

    // ---------- construtores de camada ----------
    const FAB = {
      particulas(cfg) {
        const st = ESTILOS[cfg.estilo]; const n = Math.round((cfg.qtd || 30) * FATOR);
        const area = cfg.area || [0, 0, 1, 1]; const ps = [];
        const novo = (inicio) => {
          const p = {
            cor: pick(cfg.cores || st.cores), tam: rnd(st.tam[0], st.tam[1]),
            vx: rnd(st.vx[0], st.vx[1]), vy: rnd(st.vy[0], st.vy[1]),
            fase: rnd(0, TAU), vida: st.vida ? rnd(st.vida[0], st.vida[1]) : 1e9, idade: 0,
            alvo: { x: 0, y: 0 }
          };
          const [x0, y0, x1, y1] = area;
          if (st.nasce === 'topo') { p.x = rnd(x0, x1); p.y = inicio ? rnd(y0, y1) : y0 - 0.02; }
          else if (st.nasce === 'esquerda') { p.x = inicio ? rnd(x0, x1) : x0 - 0.02; p.y = rnd(y0, y1); }
          else { p.x = rnd(x0, x1); p.y = rnd(y0, y1); if (st.vida && inicio) p.idade = rnd(0, p.vida); }
          return p;
        };
        for (let i = 0; i < n; i++) ps.push(novo(true));
        return {
          z: 5, desenhar(dt, t) {
            const [x0, y0, x1, y1] = area;
            for (let i = 0; i < ps.length; i++) {
              const p = ps[i]; p.idade += dt;
              const rajada = (st.nasce === 'esquerda' || cfg.vento) ? vento : vento * 0.4;
              if (st.vaga) {
                p.fase += dt * 0.7;
                p.x += (Math.cos(p.fase) * p.vx * 0.06 + rajada * 0.02) * dt / 10;
                p.y += (Math.sin(p.fase * 1.3) * p.vy * 0.06 + (cfg.sobe || 0)) * dt / 10;
                if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) ps[i] = novo(false);
              } else {
                const bal = st.balanço ? Math.sin(t * 1.5 + p.fase) * st.balanço : 0;
                p.x += (p.vx + bal + rajada * 40) * E * dt / W;
                p.y += p.vy * E * dt / H * (cfg.vel || 1);
                if (p.y > y1 + 0.03 || p.y < y0 - 0.05 || p.x > x1 + 0.03 || p.x < x0 - 0.05 || p.idade > p.vida) ps[i] = novo(false);
              }
              let a = st.alfa || 1;
              if (st.vida) a *= Math.sin(Math.PI * Math.min(1, p.idade / p.vida));
              if (st.pisca) a *= 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + p.fase * 3));
              const s = Math.max(1, p.tam * E);
              const px = p.x * W, py = p.y * H;
              if (st.brilha) {
                const g = ctx.createRadialGradient(px, py, 0, px, py, s * 4);
                g.addColorStop(0, hexA(p.cor, 0.45 * a)); g.addColorStop(1, hexA(p.cor, 0));
                ctx.fillStyle = g; ctx.fillRect(px - s * 4, py - s * 4, s * 8, s * 8);
              }
              ctx.globalAlpha = a;
              if (st.sombra) { const o = Math.max(1, E); ctx.fillStyle = st.sombra; ctx.fillRect(px - s / 2 - o * 0.5, py - s / 2 - o * 0.5 + o, s + o, s + o); }
              ctx.fillStyle = p.cor;
              if (st.gira) { const w = s * Math.abs(Math.cos(t * 3 + p.fase)) + 1; ctx.fillRect(px - w / 2, py - s / 2, w, s); }
              else ctx.fillRect(px - s / 2, py - s / 2, s, s);
              ctx.globalAlpha = 1;
            }
          }
        };
      },

      nevoa(cfg) {
        const camadasN = (cfg.camadas || 3);
        const tex = []; for (let i = 0; i < camadasN; i++) tex.push(texturaNevoa(cfg.cor || '#c8d0dc', 7 + i * 13));
        const faixa = cfg.faixa || [0, 1];
        return {
          z: 9, desenhar(dt, t) {
            const y0 = faixa[0] * H, hh = (faixa[1] - faixa[0]) * H;
            for (let i = 0; i < camadasN; i++) {
              const vel = (cfg.vel || 12) * (0.6 + i * 0.45) * (i % 2 ? -1 : 1);
              const esc = hh / 512 * (1.2 - i * 0.15);
              const tw = 1024 * esc;
              let off = ((t * vel * E) % tw + tw) % tw;
              const yy = y0 + Math.sin(t * 0.15 + i) * hh * 0.04 + (hh - 512 * esc) / 2;
              ctx.globalAlpha = (cfg.densidade || 0.5) * (0.85 + 0.15 * Math.sin(t * 0.3 + i * 2));
              for (let x = -off; x < W; x += tw) ctx.drawImage(tex[i], x, yy, tw + 1, 512 * esc);
            }
            ctx.globalAlpha = 1;
          }
        };
      },

      luzes(cfg) {
        const CORES = { chama: '#ffb040', roxo: '#d060ff', ciano: '#70e8ff', brilho: '#ffffff' };
        const ps = (cfg.pontos || []).map(p => ({ x: p[0], y: p[1], t: p[2], f: rnd(0, TAU), r: p[3], ciclo: rnd(3, 7), fase: rnd(0, 1) }));
        return {
          z: 3, desenhar(dt, t) {
            ctx.globalCompositeOperation = 'lighter';
            for (const p of ps) {
              const cor = cfg.cor || CORES[p.t] || '#ffb040';
              let a, rad;
              if (p.t === 'brilho') {
                const ciclo = (t * 0.35 + p.f) % 3; // pisca de vez em quando
                a = ciclo < 0.5 ? Math.sin(ciclo / 0.5 * Math.PI) : 0;
                if (a <= 0) continue;
                rad = 9 * E;
                const px = p.x * W, py = p.y * H;
                ctx.globalAlpha = a; ctx.fillStyle = '#fff';
                ctx.fillRect(px - rad, py - E * 0.8, rad * 2, E * 1.6);
                ctx.fillRect(px - E * 0.8, py - rad, E * 1.6, rad * 2);
                ctx.globalAlpha = 1;
                continue;
              }
              const ritmo = cfg.ritmo || (p.t === 'chama' ? 'chama' : 'pulso');
              let esc = 1;
              if (ritmo === 'respira') {
                p.fase += dt / p.ciclo; if (p.fase >= 1) { p.fase -= 1; p.ciclo = rnd(3, 7); }
                const ativo = 0.65; // parte do ciclo acesa; o resto fica apagada
                const q = p.fase / ativo; if (q >= 1) continue;
                a = Math.sin(q * Math.PI); esc = 0.35 + 0.65 * a;
              } else if (ritmo === 'fixo') a = 0.75;
              else if (ritmo === 'lento') a = 0.6 + 0.3 * Math.sin(t * 1.1 + p.f) + 0.08 * Math.sin(t * 2.3 + p.f * 2);
              else if (ritmo === 'chama') a = 0.55 + 0.25 * Math.sin(t * 9 + p.f) + 0.15 * Math.sin(t * 23 + p.f * 2);
              else a = 0.45 + 0.3 * Math.sin(t * 1.6 + p.f);
              a *= cfg.forca || 1;
              rad = (p.r || cfg.raio || (p.t === 'chama' ? 28 : 22)) * E * esc * ((cfg.ritmo || 'chama') === 'chama' && p.t === 'chama' ? 1 + 0.06 * Math.sin(t * 13 + p.f) : 1);
              const px = p.x * W, py = p.y * H;
              const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
              g.addColorStop(0, hexA(cor, 0.55 * a)); g.addColorStop(0.4, hexA(cor, 0.22 * a)); g.addColorStop(1, hexA(cor, 0));
              ctx.fillStyle = g; ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
            }
            ctx.globalCompositeOperation = 'source-over';
          }
        };
      },

      agua(cfg) { // modo: 'cintilar' | 'ondular' | 'lava' | 'gelo'
        const img = new Image(); img.src = base + 'mascaras/' + cfg.mascara + '.png';
        const fx = document.createElement('canvas'); const g = fx.getContext('2d');
        let pts = [], pronta = false, alfa = null;
        const glints = [];
        img.onload = () => {
          fx.width = img.width; fx.height = img.height;
          const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
          const cg = c.getContext('2d'); cg.drawImage(img, 0, 0);
          const id = cg.getImageData(0, 0, c.width, c.height), d = id.data;
          for (let i = 0; i < d.length; i += 4 * 3) if (d[i] > 160) { const k = i / 4; pts.push([(k % c.width) / c.width, ((k / c.width) | 0) / c.height]); }
          // máscara em tons de cinza -> transparência (branco = área de água/lava)
          for (let i = 0; i < d.length; i += 4) { d[i + 3] = d[i]; d[i] = d[i + 1] = d[i + 2] = 255; }
          cg.putImageData(id, 0, 0); alfa = c;
          const n = Math.round((cfg.qtd || 60) * FATOR);
          for (let i = 0; i < n && pts.length; i++) glints.push(novoG());
          pronta = true;
        };
        const novoG = () => { const p = pick(pts); return { x: p[0], y: p[1], f: rnd(0, 1), v: rnd(0.25, 0.6), l: rnd(3, 8) }; };
        const dir = cfg.direcao || [1, 0];
        return {
          z: 1, desenhar(dt, t) {
            if (!pronta) return;
            const fw = fx.width, fh = fx.height, e = fw / 1000;
            g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, fw, fh);
            if (cfg.modo === 'lava') {
              // bolhas grandes de luz que escorrem + pulsação geral
              g.globalCompositeOperation = 'lighter';
              for (let i = 0; i < 26; i++) {
                const ph = i * 1.7;
                const x = ((i * 0.137 + 0.03 * Math.sin(t * 0.3 + ph)) % 1) * fw;
                const y = (((i * 0.211) + t * 0.018 * (1 + (i % 3) * 0.3)) % 1) * fh;
                const r = (30 + (i % 5) * 12) * e;
                const gr = g.createRadialGradient(x, y, 0, x, y, r);
                const a = 0.35 + 0.2 * Math.sin(t * 1.2 + ph);
                gr.addColorStop(0, `rgba(255,225,90,${a})`); gr.addColorStop(1, 'rgba(255,120,20,0)');
                g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
              }
              g.fillStyle = `rgba(255,140,40,${0.12 + 0.1 * Math.sin(t * 0.9)})`; g.fillRect(0, 0, fw, fh);
            } else {
              // faixas de reflexo que passam
              if (cfg.modo === 'ondular' || cfg.modo === 'cintilar') {
                g.strokeStyle = cfg.modo === 'ondular' ? 'rgba(160,200,255,0.10)' : 'rgba(255,255,255,0.10)';
                g.lineWidth = 2 * e;
                const passo = 22 * e, off = (t * 10 * e) % passo;
                g.beginPath();
                for (let y = -passo + off; y < fh + passo; y += passo) {
                  for (let x = 0; x < fw; x += 40 * e) {
                    const yy = y + Math.sin(x / (60 * e) + t * 1.4) * 3 * e;
                    if (((x / (40 * e)) | 0) % 3 === 0) { g.moveTo(x, yy); g.lineTo(x + 18 * e, yy); }
                  }
                }
                g.stroke();
              }
              // brilhinhos
              for (let i = 0; i < glints.length; i++) {
                const q = glints[i]; q.f += dt * q.v;
                if (q.f >= 1) { glints[i] = novoG(); continue; }
                const a = Math.sin(q.f * Math.PI);
                const x = (q.x + dir[0] * q.f * 0.01) * fw, y = (q.y + dir[1] * q.f * 0.02) * fh;
                g.fillStyle = cfg.modo === 'gelo' ? `rgba(255,255,255,${a})` : `rgba(235,250,255,${0.85 * a})`;
                g.fillRect(x, y, q.l * e, 1.5 * e);
                if (cfg.modo === 'gelo' && a > 0.8) g.fillRect(x + q.l * e / 2 - e * 0.75, y - 3 * e, 1.5 * e, 7.5 * e);
              }
            }
            g.globalCompositeOperation = 'destination-in'; g.drawImage(alfa, 0, 0);
            ctx.globalCompositeOperation = cfg.modo === 'lava' ? 'lighter' : 'screen';
            ctx.globalAlpha = cfg.modo === 'lava' ? 0.85 : 1;
            ctx.drawImage(fx, 0, 0, W, H);
            ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
          }
        };
      },

      fumaca(cfg) {
        const ps = [], fontes = cfg.pontos || [];
        let acc = 0;
        return {
          z: 4, desenhar(dt, t) {
            acc += dt * (cfg.taxa || 1.5) * fontes.length;
            while (acc > 1) { acc--; const f = pick(fontes); const sp = cfg.espalha || 0; ps.push({ x: f[0] + rnd(-sp, sp), y: f[1] + rnd(-sp, sp) * 0.5, i: 0, v: rnd(0.8, 1.2), d: rnd(-1, 1) }); }
            for (let k = ps.length - 1; k >= 0; k--) {
              const p = ps[k]; p.i += dt / (cfg.vida || 4);
              if (p.i >= 1) { ps.splice(k, 1); continue; }
              const px = p.x * W + (p.d * 8 + vento * 30 + Math.sin(t + p.d * 5) * 4) * p.i * E * 3;
              const py = p.y * H - p.i * (cfg.altura || 70) * E * p.v;
              const r = (4 + p.i * (cfg.tam || 16)) * E;
              ctx.globalAlpha = (cfg.alfa || 0.35) * Math.sin(p.i * Math.PI);
              const lg = cfg.largura || 1;
              ctx.save(); ctx.translate(px, py); ctx.scale(lg, 1);
              const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
              g.addColorStop(0, cfg.cor || '#bbbbbb'); g.addColorStop(1, hexA(cfg.cor || '#bbbbbb', 0));
              ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore();
            }
            ctx.globalAlpha = 1;
          }
        };
      },

      bolhas(cfg) {
        const ps = [];
        return {
          z: 2, desenhar(dt, t) {
            if (Math.random() < dt * (cfg.taxa || 3)) { const f = pick(cfg.pontos); ps.push({ x: f[0] + rnd(-f[2], f[2]), y: f[1] + rnd(-f[3], f[3]), i: 0, s: rnd(3, 6) }); }
            for (let k = ps.length - 1; k >= 0; k--) {
              const p = ps[k]; p.i += dt / 1.6;
              if (p.i >= 1) { ps.splice(k, 1); continue; }
              const px = p.x * W, py = p.y * H - p.i * 4 * E, s = p.s * E * (0.5 + p.i);
              ctx.strokeStyle = hexA(cfg.cor || '#b6ff5a', p.i > 0.85 ? (1 - p.i) * 5 : 0.8);
              ctx.lineWidth = Math.max(1, E * 1.3);
              ctx.beginPath(); ctx.arc(px, py, s, 0, TAU); ctx.stroke();
            }
          }
        };
      },

      sombraNuvem(cfg) {
        const ns = []; for (let i = 0; i < 3; i++) ns.push({ x: rnd(-0.3, 1), y: rnd(0.1, 0.9), r: rnd(0.15, 0.25), v: rnd(0.006, 0.012) });
        return {
          z: 8, desenhar(dt) {
            for (const n of ns) {
              n.x += n.v * dt; if (n.x - n.r > 1.1) { n.x = -0.4; n.y = rnd(0.1, 0.9); }
              const px = n.x * W, py = n.y * H, r = n.r * W;
              const g = ctx.createRadialGradient(px, py, 0, px, py, r);
              g.addColorStop(0, `rgba(10,20,40,${cfg.alfa || 0.12})`); g.addColorStop(1, 'rgba(10,20,40,0)');
              ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(px, py, r * 1.4, r * 0.8, 0, 0, TAU); ctx.fill();
            }
          }
        };
      },

      voadores(cfg) {
        const est = cfg.estilo; const vs = [];
        let prox = rnd(1, 4);
        const novo = () => {
          if (est === 'borboleta') return { x: rnd(0.05, 0.95), y: rnd(0.1, 0.9), f: rnd(0, TAU), cor: pick(['#ffd34a', '#ff8ad8', '#8ad0ff', '#ffffff', '#ff9a4a']) };
          if (est === 'ave') return { f: rnd(0, TAU), cx: cfg.centro[0] + rnd(-0.05, 0.05), cy: cfg.centro[1] + rnd(-0.03, 0.03), r: rnd(0.06, 0.1) };
          const ltr = Math.random() < 0.5;
          return { x: ltr ? -0.08 : 1.08, y: rnd(0.1, 0.8), d: ltr ? 1 : -1, v: est === 'dragao' ? 0.06 : rnd(0.08, 0.14), f: rnd(0, TAU), dy: rnd(-0.03, 0.03) };
        };
        if (est === 'borboleta' || est === 'ave') for (let i = 0; i < (cfg.qtd || 3); i++) vs.push(novo());
        function morcego(x, y, s, bat) {
          ctx.beginPath(); ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x - s * 0.6, y - s * bat, x - s * 1.4, y - s * 0.2 * bat);
          ctx.quadraticCurveTo(x - s * 0.8, y + s * 0.1, x, y + s * 0.25);
          ctx.quadraticCurveTo(x + s * 0.8, y + s * 0.1, x + s * 1.4, y - s * 0.2 * bat);
          ctx.quadraticCurveTo(x + s * 0.6, y - s * bat, x, y);
          ctx.fill(); ctx.fillRect(x - s * 0.18, y - s * 0.15, s * 0.36, s * 0.45);
        }
        function dragao(x, y, s, d, bat) {
          ctx.save(); ctx.translate(x, y); ctx.scale(d, 1); ctx.rotate(-0.15);
          ctx.beginPath(); // corpo + cauda + pescoço
          ctx.ellipse(0, 0, s * 0.9, s * 0.28, 0, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.moveTo(-s * 0.8, 0); ctx.quadraticCurveTo(-s * 1.8, s * 0.3, -s * 2.4, -s * 0.1); ctx.lineTo(-s * 0.8, s * 0.12); ctx.fill();
          ctx.beginPath(); ctx.moveTo(s * 0.7, -s * 0.1); ctx.quadraticCurveTo(s * 1.2, -s * 0.4, s * 1.5, -s * 0.25); ctx.lineTo(s * 1.45, -s * 0.05); ctx.lineTo(s * 0.8, s * 0.12); ctx.fill();
          for (const lado of [-1, 1]) { // asas
            ctx.beginPath(); ctx.moveTo(s * 0.3, 0);
            ctx.lineTo(-s * 0.2, lado * s * 1.6 * bat);
            ctx.lineTo(-s * 0.6, lado * s * 1.1 * bat);
            ctx.lineTo(-s * 0.9, lado * s * 1.3 * bat);
            ctx.lineTo(-s * 0.6, 0); ctx.fill();
          }
          ctx.restore();
        }
        return {
          z: 7, desenhar(dt, t) {
            if (est === 'morcego' || est === 'dragao') {
              prox -= dt;
              if (prox <= 0) {
                const qtd = est === 'dragao' ? 1 : 1 + ((Math.random() * 3) | 0);
                for (let i = 0; i < qtd; i++) { const v = novo(); v.x -= v.d * i * 0.04; v.y += i * 0.03; vs.push(v); }
                prox = est === 'dragao' ? rnd(cfg.intervalo?.[0] || 18, cfg.intervalo?.[1] || 30) : rnd(5, 11);
              }
            }
            for (let k = vs.length - 1; k >= 0; k--) {
              const v = vs[k];
              if (est === 'borboleta') {
                v.f += dt; v.x += Math.cos(v.f * 0.7) * 0.012 * dt; v.y += Math.sin(v.f * 0.9) * 0.01 * dt;
                if (v.x < 0 || v.x > 1 || v.y < 0 || v.y > 1) vs[k] = novo();
                const s = 2.2 * E, ab = Math.abs(Math.sin(t * 14 + v.f)) * s + E * 0.6;
                ctx.fillStyle = v.cor; const px = v.x * W, py = v.y * H;
                ctx.fillRect(px - ab - E * 0.5, py - s / 2, ab, s); ctx.fillRect(px + E * 0.5, py - s / 2, ab, s);
                ctx.fillStyle = '#2a2a2a'; ctx.fillRect(px - E * 0.5, py - s / 2, E, s);
              } else if (est === 'ave') {
                v.f += dt * 0.35; const px = (v.cx + Math.cos(v.f) * v.r) * W, py = (v.cy + Math.sin(v.f) * v.r * 0.5) * H;
                const s = 7 * E, bat = 0.3 + 0.25 * Math.sin(t * 3 + v.f * 4);
                ctx.strokeStyle = 'rgba(60,40,30,0.85)'; ctx.lineWidth = 1.6 * E;
                ctx.beginPath(); ctx.moveTo(px - s, py - s * bat); ctx.lineTo(px, py); ctx.lineTo(px + s, py - s * bat); ctx.stroke();
              } else {
                v.x += v.d * v.v * dt; v.f += dt;
                if (v.x < -0.15 || v.x > 1.15) { vs.splice(k, 1); continue; }
                const px = v.x * W, py = (v.y + Math.sin(v.f * 2) * 0.02 + v.dy * v.f * 0.1) * H;
                if (est === 'morcego') {
                  ctx.fillStyle = 'rgba(20,14,30,0.9)';
                  morcego(px, py, 9 * E, Math.sin(t * 16 + v.f * 5));
                } else {
                  ctx.fillStyle = 'rgba(0,0,0,0.28)';
                  dragao(px, py, 120 * E, v.d, 0.55 + 0.45 * Math.sin(t * 2.2));
                }
              }
            }
          }
        };
      },

      rajadas(cfg) {
        const fios = [];
        const nuvem = cfg.nuvem ? texturaNevoa(cfg.nuvem, 91) : null; let offN = 0;
        return {
          z: 10, desenhar(dt, t) {
            const forca = Math.max(0, vento) / 1.5;
            // nuvem de poeira/areia/neve que passa junto com a rajada
            if (nuvem && forca > 0.02) {
              offN += dt * 380 * E * (0.4 + forca);
              const tw = W * 1.4, hh = H * 1.1; const o = offN % tw;
              ctx.globalAlpha = Math.min(1, forca) * (cfg.nuvemAlfa || 0.55);
              for (let x = o - tw; x < W; x += tw) ctx.drawImage(nuvem, x, -H * 0.05, tw + 1, hh);
              ctx.globalAlpha = 1;
            }
            if (Math.random() < (forca * (cfg.fios || 10) + 0.15) * dt)
              fios.push({ x: rnd(-0.35, -0.1), y: rnd(0.02, 0.98), L: rnd(0.12, 0.26), A: rnd(4, 10), f: rnd(0, TAU), v: rnd(0.45, 0.8), w: rnd(2, 4), cacho: Math.random() < 0.35 });
            ctx.lineCap = 'round';
            for (let k = fios.length - 1; k >= 0; k--) {
              const r = fios[k]; r.x += r.v * dt * (0.6 + forca);
              if (r.x > 1.15) { fios.splice(k, 1); continue; }
              const n = 14, x0 = r.x * W, comp = r.L * W;
              let px = x0, py = r.y * H;
              for (let i = 1; i <= n; i++) {
                const u = i / n;
                const x = x0 + u * comp;
                let y = r.y * H + Math.sin(u * 5 + r.f + t * 3) * r.A * E * u;
                let xx = x;
                if (r.cacho && u > 0.75) { // pontinha enrolando
                  const k2 = (u - 0.75) / 0.25 * Math.PI * 1.6;
                  xx = x0 + 0.75 * comp + Math.sin(k2) * r.A * 1.6 * E;
                  y = r.y * H + Math.sin(0.75 * 5 + r.f + t * 3) * r.A * E * 0.75 - (1 - Math.cos(k2)) * r.A * 1.2 * E;
                }
                const lw = r.w * E * (0.5 + Math.sin(u * Math.PI) * 0.8), al = (cfg.alfa || 0.55) * Math.sin(u * Math.PI);
                if (cfg.corSombra) { // contorno mais escuro embaixo: o fio aparece mesmo sobre fundo da mesma cor
                  ctx.strokeStyle = hexA(cfg.corSombra, al * 0.8); ctx.lineWidth = lw;
                  ctx.beginPath(); ctx.moveTo(px, py + lw * 0.9); ctx.lineTo(xx, y + lw * 0.9); ctx.stroke();
                }
                ctx.strokeStyle = hexA(cfg.cor || '#ffffff', al); ctx.lineWidth = lw;
                ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(xx, y); ctx.stroke();
                px = xx; py = y;
              }
            }
          }
        };
      },

      calor(cfg) {
        return {
          z: 6, desenhar(dt, t) {
            ctx.fillStyle = 'rgba(255,240,200,0.035)';
            for (let i = 0; i < 6; i++) {
              const y = ((i / 6 + t * 0.03) % 1) * H, h = 18 * E;
              ctx.beginPath();
              for (let x = 0; x <= W; x += 20 * E) ctx.lineTo(x, y + Math.sin(x / (50 * E) + t * 2 + i) * 4 * E);
              for (let x = W; x >= 0; x -= 20 * E) ctx.lineTo(x, y + h + Math.sin(x / (50 * E) + t * 2 + i + 1) * 4 * E);
              ctx.fill();
            }
          }
        };
      },

      nuvens(cfg) { // tufos irregulares que nascem, são arrastados pelo vento, mudam de forma e somem
        const cor = cfg.cor || '#c8d0dc';
        const spr = document.createElement('canvas'); spr.width = spr.height = 128;
        { const g = spr.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
          gr.addColorStop(0, hexA(cor, 1)); gr.addColorStop(0.45, hexA(cor, 0.55)); gr.addColorStop(1, hexA(cor, 0));
          g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
        const n = Math.max(1, Math.round((cfg.qtd || 8) * (FRACO ? 0.7 : 1)));
        const [tmin, tmax] = cfg.tam || [0.12, 0.25];
        const [amin, amax] = cfg.alfa || [0.25, 0.5];
        const faixa = cfg.faixa || [0, 1];
        const fontes = cfg.fontes;
        const ns = [];
        const nova = (inicio) => {
          const tam = rnd(tmin, tmax);
          const c = { tam, a: rnd(amin, amax), idade: 0, vida: rnd((cfg.vida || 14) * 0.7, (cfg.vida || 14) * 1.3),
                      v: rnd(0.7, 1.3), sobe: (cfg.sobe || 0) * rnd(0.6, 1.4), partes: [] };
          if (fontes) { const f = pick(fontes); const sp = cfg.espalha || 0.02; c.x = f[0] + rnd(-sp, sp); c.y = f[1] + rnd(-sp, sp) * 0.5; c.cresce = cfg.cresce || 1.8; }
          else { c.x = inicio ? rnd(-0.1, 1.0) : -tam * 0.9; c.y = rnd(faixa[0], faixa[1]); c.cresce = 1.15; }
          if (inicio) c.idade = rnd(0, c.vida * 0.8);
          const k = 5 + ((Math.random() * 5) | 0);
          for (let i = 0; i < k; i++) c.partes.push({ dx: rnd(-0.5, 0.5), dy: rnd(-0.22, 0.22), r: rnd(0.25, 0.5), f: rnd(0, TAU), w: rnd(0.15, 0.4) });
          return c;
        };
        for (let i = 0; i < n; i++) ns.push(nova(!cfg.rajada));
        return {
          z: cfg.z || 9, desenhar(dt, t) {
            const forca = Math.max(0, vento);
            const mult = cfg.rajada ? Math.min(1, forca / 1.2) : 1; // poeira só aparece na rajada
            if (cfg.rajada && mult < 0.01) { for (const c of ns) if (c.x > -0.5) { c.x = -c.tam * rnd(0.9, 2.5); c.y = rnd(faixa[0], faixa[1]); } return; }
            for (let i = 0; i < ns.length; i++) {
              const c = ns[i]; c.idade += dt;
              const velX = ((cfg.vel || 18) + forca * (cfg.arrasto || 40)) * c.v;
              c.x += velX * E * dt / W;
              c.y -= c.sobe * E * dt / H;
              const u = c.idade / c.vida;
              if (u >= 1 || c.x - c.tam > 1.05) { ns[i] = nova(false); continue; }
              let a = c.a * mult;
              a *= fontes ? Math.min(1, u / 0.2) * Math.min(1, (1 - u) / 0.35) : Math.min(1, u / 0.12) * Math.min(1, (1 - u) / 0.2);
              if (a <= 0.003) continue;
              const esc = 1 + (c.cresce - 1) * u;
              const estica = 1 + forca * 0.25; // vento estica o tufo
              const R = c.tam * W * esc;
              ctx.globalAlpha = a;
              for (const p of c.partes) {
                const ox = (p.dx + Math.sin(t * p.w + p.f) * 0.08) * R * estica;
                const oy = (p.dy + Math.cos(t * p.w * 0.8 + p.f) * 0.05) * R;
                const r = p.r * R * (1 + 0.12 * Math.sin(t * p.w * 1.3 + p.f));
                ctx.drawImage(spr, c.x * W + ox - r * estica, c.y * H + oy - r * 0.6, r * 2 * estica, r * 1.2);
              }
            }
            ctx.globalAlpha = 1;
          }
        };
      },

      faiscas(cfg) { // de vez em quando uma chuva de fagulhas, como marteladas na bigorna
        const fontes = (cfg.pontos || []).map(p => ({ x: p[0], y: p[1], prox: rnd(0.5, 3) }));
        const ps = [];
        return {
          z: 5.5, desenhar(dt) {
            for (const f of fontes) {
              f.prox -= dt;
              if (f.prox <= 0) {
                const golpes = Math.random() < 0.5 ? 2 : 1; // às vezes duas marteladas seguidas
                f.prox = rnd(cfg.intervalo?.[0] || 1.5, cfg.intervalo?.[1] || 4);
                for (let g = 0; g < golpes; g++) for (let i = 0; i < rnd(8, 14); i++)
                  ps.push({ x: f.x, y: f.y, vx: rnd(-60, 60), vy: rnd(-110, -40), i: -g * 0.35, vida: rnd(0.4, 0.8), cor: pick(['#fff3a0', '#ffc94a', '#ff8a2a']) });
              }
            }
            ctx.globalCompositeOperation = 'lighter';
            for (let k = ps.length - 1; k >= 0; k--) {
              const p = ps[k]; p.i += dt;
              if (p.i < 0) continue;
              if (p.i > p.vida) { ps.splice(k, 1); continue; }
              p.vy += 260 * dt; // gravidade
              p.x += p.vx * E * dt / W; p.y += p.vy * E * dt / H;
              const s = Math.max(1, 1.8 * E);
              ctx.globalAlpha = 1 - p.i / p.vida; ctx.fillStyle = p.cor;
              ctx.fillRect(p.x * W - s / 2, p.y * H - s / 2, s, s);
            }
            ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
          }
        };
      },

      girar(cfg) { // pás de moinho / cata-vento: imagem separada girando em volta do centro
        const img = new Image(); img.src = base + cfg.imagem; let ang = rnd(0, TAU);
        return {
          z: 0.5, desenhar(dt) {
            if (!img.complete || !img.naturalWidth) return;
            ang += dt * (cfg.vel || 0.8) * (1 + Math.max(0, vento) * 0.6);
            const s = cfg.tamanho * W; // tamanho em fração da largura do mapa
            ctx.save(); ctx.translate(cfg.centro[0] * W, cfg.centro[1] * H); ctx.rotate(ang);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, -s / 2, -s / 2, s, s); ctx.restore();
          }
        };
      },
    };

    const temVento = efeitos.some(e => e.tipo === 'rajadas' || e.tipo === 'nuvens' || e.ventoBase);
    const ventoBase = (efeitos.find(e => e.ventoBase) || {}).ventoBase || 0;
    const ventoInt = (efeitos.find(e => e.ventoIntervalo) || {}).ventoIntervalo || [5, 9];
    for (const e of efeitos) { const f = FAB[e.tipo]; if (f) { const c = f(e); c.z = e.z ?? c.z; camadas.push(c); } }
    camadas.sort((a, b) => a.z - b.z);

    function quadro(now) {
      raf = requestAnimationFrame(quadro);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!ligado || document.hidden) return;
      const t = (now - t0) / 1000;
      if (temVento) {
        proxRajada -= dt;
        if (proxRajada <= 0) { ventoAlvo = rnd(1, 1.8); proxRajada = rnd(ventoInt[0], ventoInt[1]); setTimeout(() => (ventoAlvo = 0), rnd(1500, 2600)); }
        vento += (ventoAlvo + ventoBase - vento) * Math.min(1, dt * 1.5);
      }
      ctx.clearRect(0, 0, W, H);
      for (const c of camadas) c.desenhar(dt, t);
    }

    const ro = new ResizeObserver(medir); ro.observe(container); medir();
    raf = requestAnimationFrame(quadro);
    return {
      ligar(v) { ligado = v; cv.style.display = v ? '' : 'none'; if (!v) ctx.clearRect(0, 0, W, H); },
      destruir() { cancelAnimationFrame(raf); ro.disconnect(); cv.remove(); }
    };
  }

  global.Efeitos = { criar, ESTILOS };
})(window);
