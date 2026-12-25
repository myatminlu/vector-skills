#!/usr/bin/env node
/**
 * Walks through the real pages of an Expo app without a phone: in a copy of the project, for iPhone and Android, against
 * a server that you write. The record tells what the server gets, what the page says and where the app goes.
 *
 *   node expo-walk.mjs new ../shop ../shop-walk
 *   node expo-walk.mjs run ../shop-walk
 *   node expo-walk.mjs run ../shop-walk --only ios --walk "two quick presses"
 *
 * new   makes the copy, a folder that is not there yet and lies outside the project, and fetches from npm what the app and
 *       the walk need: about 1 GB, one to three minutes, no scripts of any package run. The project stays as it is. The
 *       walks stand in ux-run/ of the copy; begin with ux-run/first.test.js.
 * run   runs every ux-run/*.test.js and writes ux-run/ios.txt and ux-run/android.txt. The first run takes a minute more.
 *
 * Options: --only <ios|android>   one system only
 *          --walk <words>         only the walks whose name holds these words
 *
 * No request leaves the machine: fetch gets its answer from the routes in the walk, any other connection is refused and
 * named. What such a walk can show and what it cannot: references/app-audit.md 5. Tried with Expo SDK 53 to 58, with and
 * without expo-router; not with older ones and not with an app inside a monorepo.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { resultPath, runMain, UserError } from './lib/browser.mjs';

const KIT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'expo-walk');
const LEFT_OUT = new Set(['node_modules', '.git', '.expo', 'ios', 'android', 'dist', 'web-build', 'coverage', 'ux-audit']); // at the top of the project
const SYSTEMS = { ios: 'iOS', android: 'Android' }; // as jest-expo calls them
const show = (file) => path.relative(process.cwd(), file) || '.';
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** npm is a batch file on Windows, which only a shell can start. `words` holds nothing that a shell would read in its own way. */
function npm(folder, words, what) {
  console.log(`${what} …`);
  const { status, stdout, stderr, error } = spawnSync(`npm install --ignore-scripts --no-audit --no-fund ${words}`, { cwd: folder, shell: true, encoding: 'utf8', maxBuffer: 1e9 });
  if (status === 0) return true;
  const said = `${stderr ?? ''}${stdout ?? ''}${error?.message ?? ''}`;
  if (/ERESOLVE/.test(said) && !words.includes('--legacy-peer-deps')) return npm(folder, `${words} --legacy-peer-deps`, 'Two packages ask for different versions of a third one. Once more, without that check');
  throw new UserError(`npm could not install the packages in ${show(folder)}:\n${said.trim().split('\n').slice(0, 14).join('\n')}`);
}

function newWalk(project, target) {
  const from = path.resolve(project), to = resultPath(target ?? `${from}-walk`);
  if (!fs.existsSync(path.join(from, 'package.json'))) throw new UserError(`${show(from)} has no package.json: give the folder of the app.`);
  const { dependencies = {}, devDependencies = {} } = json(path.join(from, 'package.json'));
  const all = { ...devDependencies, ...dependencies };
  if (!all.expo) throw new UserError(`${show(from)} is no Expo app: its package.json does not name expo.`);
  const sdk = Number(/\d+/.exec(all.expo)?.[0]);
  if (!sdk) throw new UserError(`package.json asks for expo "${all.expo}". Write the number of the SDK there, or nobody knows which tools fit.`);
  if (sdk < 53) throw new UserError(`This app uses Expo SDK ${sdk}; the walk was only made to run with SDK 53 and later. Judge the app from its source, or ask for a test build.`);
  const local = Object.entries(all).filter(([, version]) => /^(workspace|link|portal|file):/.test(version)).map(([name]) => name);
  if (local.length) throw new UserError(`${local.join(', ')} ${local.length > 1 ? 'lie' : 'lies'} beside this app and not in npm: a copy of the app alone does not run. Judge it from its source, or ask for a test build.`);
  if (`${to}${path.sep}`.startsWith(`${from}${path.sep}`)) throw new UserError(`${show(to)} lies inside the project. The copy belongs outside it, or its tools find everything twice.`);
  if (fs.existsSync(to) && fs.readdirSync(to).length) throw new UserError(`${show(to)} is there already. Take another name, or \`run\` it.`);

  fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true, filter: (file) => !(path.dirname(file) === from && LEFT_OUT.has(path.basename(file))) });
  npm(to, '', `The packages of the app (Expo SDK ${sdk})`);
  const react = json(path.join(to, 'node_modules', 'react', 'package.json')).version;
  const tools = [`jest-expo@${sdk}`, `jest@${sdk < 58 ? 29 : 30}`, '@testing-library/react-native@14', `react-dom@${react}`, ...(sdk === 53 ? ['query-string@7'] : [])];
  npm(to, `-D ${tools.join(' ')}`, 'The tools of the walk');

  const walks = path.join(to, 'ux-run'), earlier = fs.existsSync(walks); // walks of an earlier review stay, their tools are renewed
  fs.mkdirSync(walks, { recursive: true });
  for (const name of fs.readdirSync(KIT).filter((file) => file !== 'first.js')) fs.copyFileSync(path.join(KIT, name), path.join(walks, name));
  // An app with expo-router opens at a path, any other one with its first component.
  const first = fs.readFileSync(path.join(KIT, 'first.js'), 'utf8');
  if (!fs.existsSync(path.join(walks, 'first.test.js'))) fs.writeFileSync(path.join(walks, 'first.test.js'), all['expo-router'] ? first : first.replaceAll("open('/'", "open(() => require('../App').default"));

  if (earlier) console.log('The project holds an ux-run/ already: its walks came along, with the tools of this version.');
  if (sdk > 58) console.log(`Expo SDK ${sdk} is newer than the ones this was tried with. If the first run ends in an error of the tools, go back to the source and say so.`);
  if (fs.existsSync(path.join(from, 'patches'))) console.log('The project repairs packages itself (patches/). That is not done in the copy: run `npx patch-package` there.');
  if (!fs.existsSync(path.join(from, 'package-lock.json'))) console.log('Without a package-lock.json npm has chosen the versions anew; they can differ from those of the app.');
  console.log(`→ ${show(to)}, a copy: the project itself is as it was.\nNext: node ${show(fileURLToPath(import.meta.url))} run ${show(to)}`);
  return 0;
}

/** One system. The record goes to the console and into a file while it is written; Jest's own words only if something ends in an error. */
async function walkOn(copy, system, words) {
  const file = path.join(copy, 'ux-run', `${system}.txt`), result = path.join(copy, 'ux-run', `.${system}.json`);
  fs.rmSync(result, { force: true });
  const record = fs.createWriteStream(file), said = [];
  const only = words ? ['-t', words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')] : [];
  const child = spawn(process.execPath, [path.join('node_modules', 'jest', 'bin', 'jest.js'), '-i', '--forceExit', '-c', path.join('ux-run', 'jest.config.js'), '--selectProjects', SYSTEMS[system], '--json', '--outputFile', result, ...only], { cwd: copy, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr.on('data', (data) => said.push(data));
  let rest = '';
  for await (const data of child.stdout.setEncoding('utf8')) {
    const lines = `${rest}${data}`.split('\n');
    rest = lines.pop();
    for (const line of lines) if (/^( +\d+\.\d s {2}|={4} | {10}\S|$)/.test(line)) { record.write(`${line}\n`); console.log(line); }
  }
  await new Promise((done) => { record.end(done); });
  if (!fs.existsSync(result)) throw new UserError(`The walk did not start. Jest says:\n${Buffer.concat(said).toString().trim().split('\n').slice(0, 20).join('\n')}`);
  const { testResults } = json(result);
  fs.rmSync(result);
  const walks = testResults.flatMap((one) => one.assertionResults).filter((one) => !['pending', 'todo', 'disabled'].includes(one.status));
  const broken = testResults.filter((one) => one.status === 'failed' && !one.assertionResults.length).map((one) => one.message);
  return { file, walks, broken };
}

async function run(folder, { only, walk }) {
  const copy = path.resolve(folder);
  if (!fs.existsSync(path.join(copy, 'ux-run', 'jest.config.js'))) throw new UserError(`${show(copy)} has no ux-run/. Make the copy first: expo-walk.mjs new <project> ${show(copy)}`);
  if (only && !SYSTEMS[only]) throw new UserError(`--only takes ios or android (got ${only}).`);
  const results = [];
  for (const system of only ? [only] : Object.keys(SYSTEMS)) results.push(await walkOn(copy, system, walk));
  const walks = results.flatMap((one) => one.walks), stopped = walks.filter((one) => one.status === 'failed'), broken = results.flatMap((one) => one.broken);
  const plain = (text) => text.replace(/\u001b\[[\d;]*m/g, '').trim();
  console.log('');
  for (const message of new Set(broken)) console.log(`✖ ${plain(message).split('\n').slice(0, 14).join('\n')}`);
  for (const { title, failureMessages: [message = ''] } of stopped) console.log(`✖ "${title}" stopped: ${plain(message).split('\n').filter((line) => line.trim() && !/node_modules|node:internal/.test(line)).slice(0, 4).join('\n    ')}`);
  if (!walks.length && !broken.length) throw new UserError(walk ? `No walk has "${walk}" in its name.` : 'There is no walk in ux-run/*.test.js.');
  console.log(`${walks.length - stopped.length} of ${walks.length} walks came to their end → ${results.map((one) => show(one.file)).join(', ')}`);
  return stopped.length || broken.length ? 1 : 0;
}

await runMain(async () => {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { only: { type: 'string' }, walk: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UserError(error.message);
  }
  const { values, positionals: [what, folder, target] } = parsed;
  if (values.help || !folder || !['new', 'run'].includes(what)) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim());
    return values.help ? 0 : 2;
  }
  return what === 'new' ? newWalk(folder, target) : run(folder, values);
});
