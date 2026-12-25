// Tests for skills/ui-ux-audit/scripts/expo-walk.mjs. npm and Jest are stand-ins here, because the real ones need 1 GB and
// some minutes. When Expo brings a new SDK, walk with the real ones once:
//   UX_EXPO_WALK=58 node --test tests/expo-walk.test.mjs
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'ui-ux-audit');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'expo-walk-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true }); fs.writeFileSync(path.join(tmp, name), typeof text === 'string' ? text : JSON.stringify(text)); };
const read = (name) => fs.readFileSync(path.join(tmp, name), 'utf8');
const files = (folder) => fs.readdirSync(path.join(tmp, folder), { recursive: true }).sort();
const run = (args, expected = 0, env = {}) => new Promise((done, fail) => {
  execFile(process.execPath, [path.join(skill, 'scripts', 'expo-walk.mjs'), ...args], { cwd: tmp, env: { ...process.env, ...env }, maxBuffer: 1e9 }, (error, stdout, stderr) => {
    const code = error ? error.code : 0;
    if (code === expected) done(`${stdout}${stderr}`); else fail(new Error(`exit ${code} instead of ${expected}\n${stdout}${stderr}`));
  });
});

/** An npm that writes down what it is asked for and installs a Jest with three walks, one of which stops. */
const npm = `#!${process.execPath}
const fs = require('node:fs');
fs.appendFileSync(process.env.ASKED, process.cwd() + ': ' + process.argv.slice(2).join(' ') + '\\n');
if (process.env.CONFLICT && !process.argv.includes('--legacy-peer-deps')) { console.error('npm error code ERESOLVE'); process.exit(1); }
if (process.env.OFFLINE) { console.error('npm error code ENOTFOUND'); process.exit(1); }
fs.mkdirSync('node_modules/react', { recursive: true });
fs.writeFileSync('node_modules/react/package.json', '{"version":"19.2.7"}');
fs.mkdirSync('node_modules/jest/bin', { recursive: true });
fs.writeFileSync('node_modules/jest/bin/jest.js', ${JSON.stringify(`
const fs = require('node:fs'), args = process.argv.slice(2), after = (word) => args[args.indexOf(word) + 1], system = after('--selectProjects');
if (process.env.BROKEN) { console.error('SyntaxError: jest.config.js'); process.exit(1); }
console.log('Running one project: ' + system + '\\n\\n==== ' + system.toLowerCase() + ': two presses ' + (args.includes('-t') ? after('-t') : 'all') + '\\n   0.0 s  OPEN / on Tue Jan 12 2027 09:00\\n   1.8 s  -> POST /orders {}\\n          Rye loaf | [Order]\\nnoise of a package');
console.error('PASS ux-run/first.test.js');
const failed = { title: 'Back', status: 'failed', failureMessages: ['Error: Nothing to press with the name "Close". There is: Order\\n    at find (/x/ux-run/walk.js:80:20)\\n    at x (/x/node_modules/jest/y.js:1:1)'] };
fs.writeFileSync(after('--outputFile'), JSON.stringify({ testResults: process.env.EMPTY ? [] : [{ status: 'failed', assertionResults: [{ title: 'two presses', status: 'passed', failureMessages: [] }, { title: 'later', status: 'pending', failureMessages: [] }, ...(process.env.STOPS ? [failed] : [])] }] }));
`)});
`;

describe('expo-walk.mjs', { concurrency: 4 }, () => {
  test('it refuses what cannot be walked, and says why in one line', async () => {
    const app = (name, dependencies) => write(`${name}/package.json`, { dependencies });
    fs.mkdirSync(path.join(tmp, 'nothing'));
    app('website', { react: '19.2.0' });
    app('newest', { expo: 'latest' });
    app('old', { expo: '~52.0.0' });
    app('mono', { expo: '~58.1.0', '@shop/ui': 'workspace:*', '@shop/api': 'file:../api' });
    app('shop', { expo: '~58.1.0' });
    write('taken/note.txt', 'Do not lose me');
    for (const [args, words] of [
      [['new', 'nothing'], /has no package\.json/], [['new', 'website'], /is no Expo app/], [['new', 'newest'], /expo "latest"/], [['new', 'old'], /SDK 52/],
      [['new', 'mono'], /@shop\/ui, @shop\/api lie beside this app/], [['new', 'shop', 'shop/walk'], /lies inside the project/], [['new', 'shop', 'taken'], /is there already/],
      [['run', 'shop'], /has no ux-run/],
    ]) {
      const said = await run(args, 2);
      assert.match(said, words);
      assert.equal(said.trim().split('\n').length, 1, said);
    }
    assert.deepEqual(files('taken'), ['note.txt']);
    assert.ok(!fs.existsSync(path.join(tmp, 'old-walk')));
  });

  test('the copy gets the tools that fit its SDK, and the project stays as it is', { skip: process.platform === 'win32' && 'the stand-in for npm is no batch file' }, async () => {
    write('bin/npm', npm);
    fs.chmodSync(path.join(tmp, 'bin/npm'), 0o755);
    const env = { PATH: `${path.join(tmp, 'bin')}${path.delimiter}${process.env.PATH}`, ASKED: path.join(tmp, 'asked.txt') };
    for (const [name, expo, more] of [['bakery', '~58.1.5', { 'expo-router': '~58.1.2' }], ['ferry', '^53.0.0', {}]]) {
      write(`${name}/package.json`, { dependencies: { expo, ...more } });
      for (const file of ['src/ios/Bar.tsx', '.env', 'ios/Podfile', 'android/build.gradle', '.git/HEAD', 'node_modules/left/index.js', 'patches/left+1.patch']) write(`${name}/${file}`, 'x');
    }
    write('ferry/ux-run/again.test.js', 'an earlier walk');
    write('ferry/ux-run/walk.js', 'an earlier tool');
    const before = files('bakery');
    const said = await run(['new', 'bakery', 'walk'], 0, env);
    assert.deepEqual(files('bakery'), before);
    assert.match(said, /patches\//);
    assert.match(said, /Without a package-lock\.json/);
    assert.match(said, /Next: node .*expo-walk\.mjs run walk/);
    for (const kept of ['src/ios/Bar.tsx', '.env', 'ux-run/walk.js', 'ux-run/phone.js', 'ux-run/native.js', 'ux-run/jest.config.js']) assert.ok(fs.existsSync(path.join(tmp, 'walk', kept)), kept);
    for (const left of ['ios', 'android', '.git', 'node_modules/left', 'ux-run/first.js']) assert.ok(!fs.existsSync(path.join(tmp, 'walk', left)), left);
    assert.match(read('walk/ux-run/first.test.js'), /await open\('\/'\);/);
    assert.match(await run(['new', 'ferry'], 0, { ...env, CONFLICT: '1' }), /holds an ux-run\/ already/);
    assert.equal(read('ferry-walk/ux-run/again.test.js'), 'an earlier walk');
    assert.equal(read('ferry-walk/ux-run/walk.js'), fs.readFileSync(path.join(skill, 'assets/expo-walk/walk.js'), 'utf8'));
    assert.match(read('ferry-walk/ux-run/first.test.js'), /await open\(\(\) => require\('\.\.\/App'\)\.default\);/);
    execFileSync(process.execPath, ['--check', path.join(tmp, 'ferry-walk/ux-run/first.test.js')]);
    const asked = read('asked.txt').split('\n');
    for (const line of asked.filter(Boolean)) assert.match(line, /: install --ignore-scripts /);
    assert.ok(asked.some((line) => line.endsWith('-D jest-expo@58 jest@30 @testing-library/react-native@14 react-dom@19.2.7')), asked.join('\n'));
    assert.ok(asked.some((line) => line.endsWith('-D jest-expo@53 jest@29 @testing-library/react-native@14 react-dom@19.2.7 query-string@7 --legacy-peer-deps')), asked.join('\n'));
    assert.match(await run(['new', 'bakery', 'elsewhere'], 2, { ...env, OFFLINE: '1' }), /npm could not install the packages in elsewhere:\nnpm error code ENOTFOUND/);

    // The record holds the walk and nothing else.
    const both = await run(['run', 'walk'], 0, env);
    assert.equal(read('walk/ux-run/ios.txt'), '\n\n==== ios: two presses all\n   0.0 s  OPEN / on Tue Jan 12 2027 09:00\n   1.8 s  -> POST /orders {}\n          Rye loaf | [Order]\n'.slice(1));
    assert.match(read('walk/ux-run/android.txt'), /==== android: two presses all/);
    assert.match(both, /2 of 2 walks came to their end → walk\/ux-run\/ios\.txt, walk\/ux-run\/android\.txt/);
    fs.rmSync(path.join(tmp, 'walk/ux-run/android.txt'));
    await run(['run', 'walk', '--only', 'ios', '--walk', 'a (b)'], 0, env);
    assert.match(read('walk/ux-run/ios.txt'), /two presses a \\\(b\\\)/);
    assert.ok(!fs.existsSync(path.join(tmp, 'walk/ux-run/android.txt')));
    const stopped = await run(['run', 'walk', '--only', 'android'], 1, { ...env, STOPS: '1' });
    assert.match(stopped, /✖ "Back" stopped: Error: Nothing to press with the name "Close"\. There is: Order\n {8}at find \(\/x\/ux-run\/walk\.js:80:20\)\n1 of 2 walks/);
    assert.match(await run(['run', 'walk'], 2, { ...env, BROKEN: '1' }), /The walk did not start\. Jest says:\nSyntaxError: jest\.config\.js/);
    assert.match(await run(['run', 'walk', '--walk', 'nobody'], 2, { ...env, EMPTY: '1' }), /No walk has "nobody" in its name/);
    assert.match(await run(['run', 'walk', '--only', 'symbian'], 2, env), /--only takes ios or android/);
  });

  test('a real app is walked on both systems', { skip: !process.env.UX_EXPO_WALK && 'set UX_EXPO_WALK=58, the number of an Expo SDK: about 1 GB from npm and some minutes' }, async () => {
    fs.mkdirSync(path.join(tmp, 'real'));
    const pack = execFileSync('npm', ['pack', `expo-template-blank-typescript@sdk-${process.env.UX_EXPO_WALK}`, '--silent'], { cwd: path.join(tmp, 'real'), encoding: 'utf8', shell: process.platform === 'win32' }).trim();
    execFileSync('tar', ['xzf', pack, '--strip-components=1'], { cwd: path.join(tmp, 'real') });
    // A button that knows nothing of its own request, and a message that does not tell whether the order exists.
    write('real/App.tsx', `import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
export default function App() {
  const [said, say] = useState(''), [note, setNote] = useState('');
  const order = () => fetch('https://bakery.example/v1/orders', { method: 'POST', body: JSON.stringify({ note }) }).then((answer) => say(answer.ok ? 'Ordered' : 'Not ordered'), () => say('No connection'));
  return <View><TextInput placeholder="Note" value={note} onChangeText={setNote} /><Pressable role="button" onPress={order}><Text>Order</Text></Pressable><Text>{said}</Text></View>;
}
`);
    await run(['new', 'real']);
    write('real-walk/ux-run/first.test.js', `const { server, open, press, type, wait, say } = require('./walk');
let orders;
beforeEach(() => { orders = []; server.routes = { 'POST /orders': ({ body }) => { orders.push(body); return {}; } }; });
test('twice', async () => {
  await open(() => require('../App').default);
  await type('Note', 'No seeds');
  server.next('POST /orders', { wait: 1500 });
  await press('Order', 2);
  await wait(3000);
  say('AT THE SERVER: ' + orders.length + ' orders, ' + orders[0].note);
});
test('lost', async () => {
  await open(() => require('../App').default);
  server.next('POST /orders', { answer: 'cut' });
  await press('Order');
  await wait(1000);
  say('AT THE SERVER: ' + orders.length + ' orders');
});
`);
    await run(['run', 'real-walk']);
    for (const system of ['ios', 'android']) {
      const [twice, lost] = read(`real-walk/ux-run/${system}.txt`).split('==== ').slice(1);
      assert.equal(twice.match(/-> POST \/v1\/orders \{"note":"No seeds"\}/g)?.length, 2, twice);
      assert.match(twice, /AT THE SERVER: 2 orders, No seeds/);
      assert.match(lost, /\+ No connection[\s\S]+AT THE SERVER: 1 orders/);
    }
  });
});
