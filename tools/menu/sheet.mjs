/** Contact sheet: many stills in one image (for reviewing the opening as a strip). CLI: node tools/menu/sheet.mjs out.jpg cols width a.png b.png ... */
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';

export async function contactSheet(out, files, { cols = 2, width = 800, height = 0, label = true } = {}) {
  const W = width, H = height || Math.round((W * 9) / 16), R = Math.ceil(files.length / cols), tiles = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i], name = String(f).split(/[\\/]/).pop().replace(/\.\w+$/, '');
    let img = sharp(f).resize(W, H, { fit: 'fill' }); const buf = await img.toBuffer(); const parts = [{ input: buf, left: (i % cols) * W, top: Math.floor(i / cols) * H }];
    if (label) { const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="26"><rect width="${W}" height="26" fill="#000" fill-opacity=".55"/><text x="10" y="18" fill="#ddd" font-family="Arial" font-size="14">${name}</text></svg>`); parts.push({ input: svg, left: (i % cols) * W, top: Math.floor(i / cols) * H }); }
    tiles.push(...parts);
  }
  await sharp({ create: { width: W * cols, height: H * R, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(out);
  return { width: W * cols, height: H * R };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const [out, cols, w, ...files] = process.argv.slice(2); console.log(await contactSheet(out, files, { cols: Number(cols), width: Number(w) })); }
