// Gerador de QR Code (modo byte, correção M, versões 1 a 10), sem dependências.
// Baseado no algoritmo público do QR Code (ISO/IEC 18004).

const ECC_POR_BLOCO = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const NUM_BLOCOS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const bit = (x, i) => ((x >>> i) & 1) !== 0;

function modulosBrutos(v) {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const n = Math.floor(v / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (v >= 7) r -= 36;
  }
  return r;
}

function posicoesAlinhamento(v) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2;
  const passo = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
  const res = [6];
  for (let pos = v * 4 + 10; res.length < n; pos -= passo) res.splice(1, 0, pos);
  return res;
}

const capacidadeDados = (v) =>
  Math.floor(modulosBrutos(v) / 8) - ECC_POR_BLOCO[v] * NUM_BLOCOS[v];

function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function divisorRS(grau) {
  const r = new Array(grau).fill(0);
  r[grau - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grau; i++) {
    for (let j = 0; j < grau; j++) {
      r[j] = gfMul(r[j], raiz);
      if (j + 1 < grau) r[j] ^= r[j + 1];
    }
    raiz = gfMul(raiz, 2);
  }
  return r;
}

function restoRS(dados, divisor) {
  const r = new Array(divisor.length).fill(0);
  for (const b of dados) {
    const f = b ^ r.shift();
    r.push(0);
    divisor.forEach((c, i) => (r[i] ^= gfMul(c, f)));
  }
  return r;
}

function adicionarECC(dados, v) {
  const nBlocos = NUM_BLOCOS[v];
  const eccLen = ECC_POR_BLOCO[v];
  const brutos = Math.floor(modulosBrutos(v) / 8);
  const nCurtos = nBlocos - (brutos % nBlocos);
  const tamCurto = Math.floor(brutos / nBlocos);
  const divisor = divisorRS(eccLen);
  const blocos = [];
  for (let i = 0, k = 0; i < nBlocos; i++) {
    const dat = dados.slice(k, k + tamCurto - eccLen + (i < nCurtos ? 0 : 1));
    k += dat.length;
    const ecc = restoRS(dat, divisor);
    if (i < nCurtos) dat.push(0);
    blocos.push(dat.concat(ecc));
  }
  const res = [];
  for (let i = 0; i < blocos[0].length; i++) {
    blocos.forEach((b, j) => {
      if (i !== tamCurto - eccLen || j >= nCurtos) res.push(b[i]);
    });
  }
  return res;
}

function mascara(m, x, y) {
  switch (m) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0;
    default: return ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0;
  }
}

function penalidade(m, n) {
  let p = 0;
  for (let passe = 0; passe < 2; passe++) {
    for (let a = 0; a < n; a++) {
      let seq = 1;
      for (let b = 1; b < n; b++) {
        const cur = passe ? m[b][a] : m[a][b];
        const ant = passe ? m[b - 1][a] : m[a][b - 1];
        if (cur === ant) {
          seq++;
          if (seq === 5) p += 3;
          else if (seq > 5) p++;
        } else seq = 1;
      }
    }
  }
  let escuros = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (m[y][x]) escuros++;
      if (y < n - 1 && x < n - 1) {
        const c = m[y][x];
        if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
      }
    }
  }
  const k = Math.ceil(Math.abs(escuros * 20 - n * n * 10) / (n * n)) - 1;
  return p + Math.max(0, k) * 10;
}

/** Devolve a matriz de módulos (true = escuro) para o texto. */
export function qrMatriz(texto) {
  const bytes = Array.from(new TextEncoder().encode(texto));
  let v = 1;
  for (; ; v++) {
    if (v > 10) throw new Error('Texto longo demais para o QR');
    const cc = v <= 9 ? 8 : 16;
    if (4 + cc + bytes.length * 8 <= capacidadeDados(v) * 8) break;
  }
  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, v <= 9 ? 8 : 16);
  bytes.forEach((b) => push(b, 8));
  const cap = capacidadeDados(v) * 8;
  push(0, Math.min(4, cap - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) push(pad, 8);
  const dados = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dados.push(val);
  }
  const palavras = adicionarECC(dados, v);

  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, cor) => { m[y][x] = cor; fn[y][x] = true; };

  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4);
      }
    }
  }
  const pos = posicoesAlinhamento(v);
  pos.forEach((py, i) => pos.forEach((px, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));

  const formato = (msk) => {
    const dat = (0 << 3) | msk; // nível M = 0
    let r = dat;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((dat << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) set(8, i, bit(b, i));
    set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(b, i));
    set(8, n - 8, true);
  };
  formato(0);
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const cor = bit(b, i);
      const a = n - 11 + (i % 3), c = Math.floor(i / 3);
      set(a, c, cor); set(c, a, cor);
    }
  }

  let i = 0;
  for (let dir = n - 1; dir >= 1; dir -= 2) {
    if (dir === 6) dir = 5;
    for (let vert = 0; vert < n; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = dir - j;
        const sobe = ((dir + 1) & 2) === 0;
        const y = sobe ? n - 1 - vert : vert;
        if (!fn[y][x] && i < palavras.length * 8) {
          m[y][x] = bit(palavras[i >>> 3], 7 - (i & 7));
          i++;
        }
      }
    }
  }

  const aplicar = (msk) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && mascara(msk, x, y)) m[y][x] = !m[y][x];
  };
  let melhor = 0, menor = Infinity;
  for (let msk = 0; msk < 8; msk++) {
    aplicar(msk); formato(msk);
    const p = penalidade(m, n);
    if (p < menor) { menor = p; melhor = msk; }
    aplicar(msk);
  }
  aplicar(melhor); formato(melhor);
  return m;
}

/** SVG do QR (preto sobre branco, com margem de silêncio). */
export function qrSvg(texto, { borda = 3, tamanho = null } = {}) {
  const m = qrMatriz(texto);
  const n = m.length + borda * 2;
  let d = '';
  m.forEach((lin, y) => lin.forEach((c, x) => { if (c) d += `M${x + borda},${y + borda}h1v1h-1z`; }));
  const dim = tamanho ? ` width="${tamanho}" height="${tamanho}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}"${dim} shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
