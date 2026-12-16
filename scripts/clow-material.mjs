// Standalone material wrappers: keep the ink, lettering and relief at their
// original coordinates. Only the colour response and satin reflection change.
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';

const input = new URL('../artwork/clow/', import.meta.url);
const output = new URL('../dist/assets/clow/blossom/', import.meta.url);

// Equal luminance intervals, darkest to lightest. The back has a deeper
// periwinkle ground to separate the fine sun and moon from the pink dial.
const back = [
  '372148', '533078', '623e91', '7653ab', '8455a7', '9a567e', 'b8647c', 'd97882',
  'e89587', 'f6af86', 'ffc78d', 'ffda95', 'ffe9a8', 'fff0ba', 'fff6d0', 'fff9dd', 'fffcf0'
];
const face = [
  '321e42', '412349', '502858', '60305e', '723461', '833861', '994363', 'ac556e',
  'be636f', 'd87a70', 'ed9478', 'fbb387', 'ffd1a4', 'ffdad0', 'ffeaeb', 'fff6ef', 'fffdf6'
];

function toneCurve(palette) {
  return [...'RGB'].map((channel, i) => {
    const values = palette.map(hex => (parseInt(hex.slice(2*i, 2*i+2), 16) / 255).toFixed(4));
    return '        <feFunc' + channel + ' type="table" tableValues="' + values.join(' ') + '"/>';
  }).join('\n');
}

// Use blue in excess of green to distinguish violet enamel from warm linework.
const enamel = `
      <feColorMatrix in="SourceGraphic" result="enamel" values="
         .43  .08 .23 0 .22
         .08  .58 .34 0 .18
         .14  .06 .47 0 .39
          0  -6    6  0 -.12"/>
      <feComposite in="enamel" in2="paper" operator="over"/>`;

function render(png, isBack) {
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const luma = isBack ? '.20 .68 .12 0 0' : '.28 .60 .12 0 0';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <filter id="satin" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feColorMatrix values="${luma} ${luma} ${luma} 0 0 0 1 0"/>
      <feComponentTransfer result="paper">
${toneCurve(isBack ? back : face)}
      </feComponentTransfer>${isBack ? '' : enamel}
    </filter>
    <linearGradient id="glaze" x2=".42" y2="1">
      <stop stop-color="#ffb3d7" stop-opacity=".13"/>
      <stop offset=".32" stop-color="#fff9ea" stop-opacity=".035"/>
      <stop offset=".42" stop-color="#fff9ea" stop-opacity=".055"/>
      <stop offset=".52" stop-color="#fff9ea" stop-opacity="0"/>
      <stop offset="1" stop-color="#b5afff" stop-opacity=".08"/>
    </linearGradient>
  </defs>
  <image width="${w}" height="${h}" filter="url(#satin)" href="data:image/png;base64,${png.toString('base64')}"/>
  <rect width="${w}" height="${h}" fill="url(#glaze)"/>
</svg>\n`;
}

const files = readdirSync(input).filter(name => /^[a-z]+\.png$/.test(name));
if (files.length !== 54 || !files.includes('back.png')) throw Error('Incomplete deck in artwork/clow');
mkdirSync(output, {recursive: true});
let updated = 0;
for (const name of files) {
  const target = new URL(name.replace('.png', '.svg'), output);
  const svg = render(readFileSync(new URL(name, input)), name === 'back.png');
  if (existsSync(target) && readFileSync(target, 'utf8') === svg) continue;
  writeFileSync(target, svg);
  updated++;
}
if (updated) console.log('Updated ' + updated + ' card materials.');
