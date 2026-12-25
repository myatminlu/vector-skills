#!/usr/bin/env node
/**
 * Puts open fonts into a prototype or website, so that everybody sees the letters you chose and not what their device has.
 *
 *   node fonts.mjs design/prototype "Noto Sans Myanmar" Inter
 *   node fonts.mjs design/prototype "Noto Serif Myanmar" --weights 400,700
 *   node fonts.mjs public --scripts latin,cyrillic Inter
 *
 * Writes fonts/*.woff2 with their licences and fonts.css, and links fonts.css in index.html when there is one. Every file
 * is only loaded when a page has letters from it. Variable fonts are taken where they exist (every weight in one file).
 * The fonts come from Fontsource on the npm registry: Google Fonts and other open fonts, by the name they have there.
 *
 * The font of a script stands first in its language, because the first font sets the height of the line. Most of them have
 * Latin letters too and would take them from the font you chose. So name both, the font of the script first: with a family
 * for Latin letters behind it, it answers only for its own letters and the space.
 *
 * --scripts <list>   the parts to take (default: as above; for a font alone, Latin and the script it is made for)
 * --weights <list>   for fonts that are not variable (default 400, 600 and 700, as far as they exist)
 * --italic           the italics as well
 *
 * A phone app does not need this for its own system font: there, use what the system gives you.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { resultPath, runMain, UserError } from './lib/browser.mjs';
import { fontFaces } from './lib/fontsource.mjs';

const show = (file) => path.relative(process.cwd(), file) || '.';

/** The fonts by their names. One for a script leaves the Latin letters to a family for them that is named after it. */
async function load(names, options) {
  const fonts = await Promise.all(names.map((name) => fontFaces(name, options)));
  return Promise.all(fonts.map((font, i) => {
    const own = font.parts.filter((part) => part !== 'latin');
    const latin = fonts.slice(i + 1).find(({ parts }) => parts.join() === 'latin');
    if (options.scripts || !latin || !own.length || own.length === font.parts.length) return font;
    console.log(`${font.family} stands before ${latin.family}, so it answers only for its own letters and the space. Named alone, it brings its Latin letters too.`);
    return fontFaces(names[i], { ...options, scripts: own });
  }));
}

function add({ id, family, license, licenseType, parts, styles, weights, faces }, folder, options) {
  if (options.italic && !styles.includes('italic')) console.log(`${family} has no italic.`);
  for (const { file, bytes } of faces) fs.writeFileSync(path.join(folder, 'fonts', file), bytes);
  fs.writeFileSync(path.join(folder, 'fonts', `${id}-LICENSE.txt`), license);
  const size = faces.reduce((sum, { bytes }) => sum + bytes.length, 0);
  console.log(`${family}: ${faces.length} file${faces.length > 1 ? 's' : ''} for ${parts.join(' and ')}, ${weights}, ${Math.round(size / 1024)} KB, licence ${licenseType}`);
  return { family, parts, css: faces.map(({ file, css }) => css(`fonts/${file}`)) };
}

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { scripts: { type: 'string' }, weights: { type: 'string' }, italic: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: [target, ...names] } = parsed;
  if (values.help || !target || !names.length) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  const folder = resultPath(target);
  if (!fs.existsSync(folder)) throw new UserError(`No folder ${show(folder)}.`);
  const list = (text) => text?.split(',').map((item) => item.trim()).filter(Boolean);
  const weights = list(values.weights)?.map(Number);
  if (weights?.some((weight) => !(weight >= 1 && weight <= 1000))) throw new UserError('--weights needs numbers such as 400,700.');
  fs.mkdirSync(path.join(folder, 'fonts'), { recursive: true });
  const options = { scripts: list(values.scripts), weights, italic: values.italic };
  const added = (await load(names, options)).map((font) => add(font, folder, options));
  const sheet = path.join(folder, 'fonts.css');
  // What other calls have put there stays.
  const before = fs.existsSync(sheet) ? fs.readFileSync(sheet, 'utf8').split('\n').filter((line) => line.startsWith('@font-face') && !added.some(({ family }) => line.includes(`font-family: "${family}"`))) : [];
  const both = added.filter(({ parts }) => parts.includes('latin') && parts.length > 1);
  const others = [...before, ...added.filter((font) => !both.includes(font)).flatMap(({ css }) => css)].some((line) => /-latin-(wght|\d+)-/.test(line));
  if (others && !options.scripts) for (const { family } of both) console.log(`${family} has Latin letters too, and in its own language it stands first and draws them. To leave them to another font, name both in one call, that one last.`);
  fs.writeFileSync(sheet, `/* The fonts of this page. Their licences lie next to the files and have to travel with them. */\n${[...before, ...added.flatMap(({ css }) => css)].join('\n')}\n`);
  const index = path.join(folder, 'index.html');
  let linked = false;
  if (fs.existsSync(index)) {
    const html = fs.readFileSync(index, 'utf8');
    linked = /href="(\.\/)?fonts\.css"/.test(html);
    const next = linked ? html : html.replace(/^([ \t]*)(<link rel="stylesheet")/m, '$1<link rel="stylesheet" href="fonts.css">\n$1$2');
    if (next !== html) { fs.writeFileSync(index, next); linked = true; }
  }
  const styles = fs.readdirSync(folder).filter((name) => name.endsWith('.css') && name !== 'fonts.css').map((name) => fs.readFileSync(path.join(folder, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
  const unused = added.filter(({ family }) => !new RegExp(`font[\\w-]*\\s*:[^;}]*(["']?)${family.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1\\s*[,;}]`).test(styles));
  console.log(`→ ${show(sheet)}${linked ? ', linked in index.html' : ': link it in your page'}${unused.length ? `. Nothing uses ${unused.map(({ family }) => `"${family}"`).join(' and ')} yet: name it in the tokens (tokens.mjs new --font, or font.body in tokens.json, then build)` : ''}`);
  return 0;
});
