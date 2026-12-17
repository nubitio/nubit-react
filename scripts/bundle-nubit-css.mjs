/**
 * Puts each @nubitio/* package's dist/style.css in the `nubit` cascade layer, then aggregates them into a single
 * @nubitio/react-admin/dist/style.css file.  Run after `tsdown` so that all individual dist/style.css files are
 * already built.
 *
 * The layer is the contract with applications: any rule an application writes outside a layer wins over the
 * library's, whatever its specificity and whichever stylesheet the bundler happens to load last. Without it an
 * override that works in development (app CSS last) silently loses in production (library chunk last).
 *
 * Usage: node scripts/bundle-nubit-css.mjs
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const packagesDir = join(__dirname, '..', 'packages');

const sources = [
  join(packagesDir, 'ui', 'dist', 'style.css'),
  join(packagesDir, 'crud', 'dist', 'style.css'),
  join(packagesDir, 'admin', 'dist', 'style.css'),
  join(packagesDir, 'dashboard', 'dist', 'style.css'),
];
// Not @nubitio/devextreme: its rules restyle DevExtreme's own stylesheet, which has no layer and would win.
const layered = sources;

const LAYER_OPEN = '@layer nubit {';

/** Wraps a stylesheet in the `nubit` layer; `@charset` stays first, as CSS requires. Running it twice is a no-op. */
export function inLayer(css) {
  const body = css.replace(/@charset "[^"]*";\s*/g, '');
  if (body.startsWith(LAYER_OPEN)) return css;
  const charset = css.includes('@charset') ? '@charset "UTF-8";\n' : '';
  return `${charset}${LAYER_OPEN}\n${body}\n}\n`;
}

for (const file of layered) {
  if (!existsSync(file)) continue;
  writeFileSync(file, inLayer(readFileSync(file, 'utf8')), 'utf8');
}

// The themes ThemeProvider loads at runtime too: their `:root` tokens must stay below a visual style's
// (`html[data-visual-style]`), which only holds inside the same layer.
const themesDir = join(packagesDir, 'ui', 'dist', 'themes');
if (existsSync(themesDir)) {
  for (const name of readdirSync(themesDir).filter((file) => file.endsWith('.css'))) {
    const file = join(themesDir, name);
    writeFileSync(file, inLayer(readFileSync(file, 'utf8')), 'utf8');
  }
}

const outDir = join(packagesDir, 'react-admin', 'dist');
const outFile = join(outDir, 'style.css');

const parts = sources.map((src) => {
  const content = readFileSync(src, 'utf8').replace(/@charset "[^"]*";\s*/g, '');
  return `/* ${src.replace(packagesDir + '/', '')} */\n${content}`;
});

mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, `@charset "UTF-8";\n${parts.join('\n')}`, 'utf8');

const bytes = Buffer.byteLength(parts.join('\n'));
console.log(`bundled react-admin/dist/style.css (${(bytes / 1024).toFixed(1)} KB)`);
