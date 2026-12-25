// scripts/bench.py: nobody who answers may see the expected answers, and the blinding has to be undone correctly.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));
after(() => fs.rmSync(out, { recursive: true, force: true }));

const bench = (...args) => {
  const command = [path.join(root, 'scripts', 'bench.py'), ...args];
  let res = spawnSync('python3', command, { encoding: 'utf8' });
  if (res.error) res = spawnSync('python', command, { encoding: 'utf8' });
  return res;
};
const read = (...parts) => JSON.parse(fs.readFileSync(path.join(out, ...parts), 'utf8'));
const write = (data, ...parts) => {
  const file = path.join(out, ...parts);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
};
const SKILL = 'decision-making';

test('the material holds no expected answers, and the blinding is undone', () => {
  const prep = bench('prep', out, SKILL);
  assert.equal(prep.status, 0, prep.stderr);
  assert.ok(fs.existsSync(path.join(out, 'skills', SKILL, 'SKILL.md')));
  assert.ok(!fs.existsSync(path.join(out, 'skills', SKILL, 'evals')), 'the copy of the skill must not hold its evals');
  const prompts = read('prompts', `${SKILL}.json`);
  assert.deepEqual([...new Set(prompts.flatMap(Object.keys))].sort(), ['id', 'prompt']);

  assert.notEqual(bench('score', out, SKILL).status, 0, 'nothing can be scored before it was blinded');
  for (const arm of ['with', 'without']) write(prompts.map((p) => ({ id: p.id, response: `written ${arm} a skill, ${p.id}` })), 'answers', SKILL, `${arm}.json`);
  assert.equal(bench('blind', out, SKILL).status, 0);
  const pairs = read('blind', `${SKILL}.json`);
  assert.equal(pairs.length, prompts.length);
  const isWith = (text) => text.startsWith('written with a');
  for (const pair of pairs) assert.notEqual(isWith(pair.A), isWith(pair.B), 'one answer of each kind');

  // A judge who always prefers the answer that was written with the skill, except for the first request.
  const view = (text) => ({ points: [{ text: 'a', met: true }, { text: 'b', met: isWith(text) }], harm: isWith(text) ? [] : ['wrong'] });
  write(pairs.map((p, i) => ({ id: p.id, A: view(p.A), B: view(p.B), better: i === 0 ? 'same' : isWith(p.A) ? 'A' : 'B', why: '' })), 'judged', `${SKILL}-1.json`);
  const score = bench('score', out, SKILL);
  assert.equal(score.status, 0, score.stderr);
  const total = read('score.json')[SKILL];
  const n = prompts.length;
  assert.deepEqual(total.better, { with: n - 1, without: 0, same: 1 });
  assert.deepEqual([total.with.met, total.with.points, total.with.harm], [2 * n, 2 * n, 0]);
  assert.deepEqual([total.without.met, total.without.points, total.without.harm], [n, 2 * n, n]);
});

test('a run cannot be written into the repository, and a missing answer is named', () => {
  const inside = bench('prep', path.join(root, 'bench-run'), SKILL);
  assert.notEqual(inside.status, 0);
  assert.match(inside.stderr, /outside the repository/);
  assert.ok(!fs.existsSync(path.join(root, 'bench-run')));
  write(read('answers', SKILL, 'with.json').slice(1), 'answers', SKILL, 'with.json');
  const blind = bench('blind', out, SKILL);
  assert.notEqual(blind.status, 0);
  assert.match(blind.stderr, /no answer with/);
});
