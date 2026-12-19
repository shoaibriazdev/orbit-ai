/** Puts screenshots side by side for a quick look: npx tsx scripts/e2e/sheet.ts out.png a.png b.png ... */
import sharp from 'sharp';
const [out, ...files] = process.argv.slice(2);
const W = 1000, meta = await sharp(files[0]).metadata(), H = Math.round((W * meta.height!) / meta.width!), cols = meta.height! > meta.width! ? 4 : 2, w = Math.round((W * 2) / cols), h = Math.round((H * w) / W);
await sharp({ create: { width: w * cols, height: h * Math.ceil(files.length / cols), channels: 3, background: '#888' } })
  .composite(await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(w, h, { fit: 'cover', position: 'top' }).toBuffer(), left: (i % cols) * w, top: Math.floor(i / cols) * h })))).png().toFile(out);
