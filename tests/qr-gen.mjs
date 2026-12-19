import { qrSvg } from '../public/src/qr.js';
import fs from 'node:fs';
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const textos = ['SALAO:a1b2c3', 'SALAO:k3j9x2m1p0q', 'SALAO:' + 'x'.repeat(40), 'Olá, Ana Lu! 💅 ' + 'y'.repeat(60), 'z'.repeat(150)];
textos.forEach((t, i) => fs.writeFileSync(`${out}/${i}.svg`, qrSvg(t, { tamanho: 600 })));
fs.writeFileSync(`${out}/textos.json`, JSON.stringify(textos));
