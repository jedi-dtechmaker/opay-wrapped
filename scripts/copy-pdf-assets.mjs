// Bundle PDF.js support files locally; no CDN requests at runtime.
import { cp, mkdir } from 'node:fs/promises';
for (const directory of ['cmaps', 'standard_fonts', 'wasm']) {
  const target = new URL(`../public/pdf-assets/${directory}`, import.meta.url);
  await mkdir(target, { recursive: true });
  await cp(new URL(`../node_modules/pdfjs-dist/${directory}`, import.meta.url), target, { recursive: true });
}
