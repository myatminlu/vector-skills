// The page about ffmpeg in the video skill promises what each command delivers. Here they are run as they stand there.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'skills', 'video-editing', 'references', 'ffmpeg.md'), 'utf8');
const missing = ['ffmpeg', 'ffprobe'].some((name) => spawnSync(name, ['-version'], { stdio: 'ignore' }).status !== 0) && 'no ffmpeg';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'video commands '));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

const call = (program, args, cwd) => new Promise((resolve, reject) => {
  execFile(program, args, { cwd, encoding: 'utf8', timeout: 400_000 }, (error, out, err) => (error ? reject(new Error(`${program} ${args.join(' ')}\n${err.split('\n').slice(-6).join('\n')}`)) : resolve(out + err)));
});
const ffmpeg = (cwd, ...args) => call('ffmpeg', ['-nostdin', '-hide_banner', '-y', ...args], cwd);
/** A command of the page as a list of words. Quotes hold a word together, as in a shell. */
const words = (command) => command.match(/"[^"]*"|\S+/g).map((word) => word.replace(/^"|"$/g, ''));
/** The commands that stand behind a title in bold. */
function commands(title) {
  const from = page.indexOf(`**${title}`);
  assert.ok(from >= 0, `the page has no part "${title}"`);
  return page.slice(from).match(/```bash\n([\s\S]*?)```/)[1].trim().split(/\n(?=ffmpeg )/).map((command) => words(command).slice(1));
}
/** Plain films with a tone: { 'in.mp4': [size, pictures a second, seconds] }. */
async function films(list) {
  const folder = fs.mkdtempSync(path.join(tmp, 'job '));
  await Promise.all(Object.entries(list).map(([name, [size, rate, seconds]]) => ffmpeg(folder, ...(size ? ['-f', 'lavfi', '-i', `color=gray:s=${size}:r=${rate}:d=${seconds}`] : []),
    '-f', 'lavfi', '-i', `sine=f=440:r=48000:d=${seconds}`, ...(size ? ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac'] : []), name)));
  return folder;
}
const run = (folder, args) => ffmpeg(folder, ...args.slice(0, -1), ...(args.includes('libx264') ? ['-preset', 'ultrafast'] : []), args.at(-1));
async function facts(folder, name = 'out.mp4') {
  const { streams } = JSON.parse(await call('ffprobe', ['-v', 'error', '-count_packets', '-show_streams', '-of', 'json', name], folder));
  const [picture, sound] = ['video', 'audio'].map((kind) => streams.find((stream) => stream.codec_type === kind));
  return { pictures: Number(picture.nb_read_packets), size: `${picture.width}x${picture.height}`, colour: picture.pix_fmt, matrix: picture.color_space, sound: Number(sound.duration), rate: sound.sample_rate };
}
const near = (value, wanted) => assert.ok(Math.abs(value - wanted) < 0.12, `${value} s instead of ${wanted} s`);
const HD = ['1920x1080', '30000/1001'];

describe('ffmpeg commands of the video skill', { concurrency: 3, skip: missing }, () => {
  test('one piece is exact to the picture', async () => {
    const folder = await films({ 'in.mp4': [...HD, 10] });
    await run(folder, commands('One piece')[0]);
    const { pictures, sound } = await facts(folder);
    assert.equal(pictures, 120);
    near(sound, 4);
  });

  test('several pieces keep picture and sound together', async () => {
    const folder = await films({ 'in.mp4': [...HD, 10] });
    await run(folder, commands('Several pieces')[0]);
    const { pictures, sound } = await facts(folder);
    assert.equal(pictures, 180);
    near(sound, 6.006);
  });

  test('films of different cameras become one', async () => {
    const folder = await films({ 'one.mp4': [...HD, 4], 'two.mp4': ['640x480', 25, 3] });
    await run(folder, commands('Films from different cameras')[0]);
    const { pictures, size, sound } = await facts(folder);
    assert.deepEqual([pictures, size], [210, '1920x1080']);
    near(sound, 7);
  });

  test('loudness in two passes prints what the second one needs', async () => {
    const folder = await films({ 'in.mp4': ['320x180', 25, 6] });
    const [first, second] = commands('Loudness in two passes');
    const said = JSON.parse((await run(folder, first)).match(/\{[^{}]*\}/)[0]);
    const measured = { I: 'input_i', TP: 'input_tp', LRA: 'input_lra', thresh: 'input_thresh' };
    const filled = second.map((word) => word.replace(/measured_(\w+)=[-\d.]+/g, (_, name) => `measured_${name}=${said[measured[name]]}`).replace(/offset=[-\d.]+/, `offset=${said.target_offset}`));
    assert.match(await run(folder, filled), /"output_i" : "-1[345]\./);
    const { pictures, rate } = await facts(folder);
    assert.deepEqual([pictures, rate], [150, '48000']);
  });

  test('music and a new sound leave the picture alone', async () => {
    const folder = await films({ 'film.mp4': ['640x360', 25, 6], 'music.wav': [null, null, 9] });
    await run(folder, commands('Music that goes down')[0]);
    const mixed = await facts(folder);
    assert.equal(mixed.pictures, 150);
    near(mixed.sound, 6);
    await run(folder, commands('A new sound')[0]);
    const changed = await facts(folder);
    assert.equal(changed.pictures, 150);
    near(changed.sound, 9);
  });

  test('upright, and ready for the upload', async () => {
    const folder = await films({ 'in.mp4': [...HD, 2], 'in.mov': [...HD, 2] });
    await run(folder, commands('Upright out of wide')[0]);
    assert.equal((await facts(folder)).size, '1080x1920');
    await run(folder, commands('For the upload')[0]);
    const { colour, matrix } = await facts(folder);
    assert.deepEqual([colour, matrix], ['yuv420p', 'bt709']);
    const bytes = fs.readFileSync(path.join(folder, 'out.mp4'));
    assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'), 'the index stands at the front');
  });

  test('a film is handed over without title and program names, and nothing else changes', async () => {
    const folder = fs.mkdtempSync(path.join(tmp, 'job '));
    // As render-edit.mjs writes it: pictures that refer to later ones, a title, no edit list.
    await ffmpeg(folder, '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30000/1001:d=3', '-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=3', '-c:v', 'libx264', '-preset', 'veryfast', '-bf', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      '-use_editlist', '0', '-movflags', '+faststart+negative_cts_offsets', '-metadata', 'title=Working title (website)', 'final.mp4');
    await run(folder, commands('A finished film without its title')[0]);
    await ffmpeg(folder, '-i', 'final.mp4', '-map', '0', '-c', 'copy', 'plain.mp4');
    const [before, plain, clean] = ['final.mp4', 'plain.mp4', 'out.mp4'].map((name) => fs.readFileSync(path.join(folder, name), 'latin1'));
    for (const name of ['Working title', 'x264 - core', 'Lavf', 'libx264']) { assert.ok(before.includes(name), `the film names ${name}`); assert.ok(!clean.includes(name), `${name} is gone`); }
    assert.ok(plain.includes('elst') && !clean.includes('elst'), 'a plain copy adds an edit list, this one does not');
    assert.ok(clean.indexOf('moov') < clean.indexOf('mdat'), 'the index stands at the front');
    const content = async (name) => [await facts(folder, name), await call('ffmpeg', ['-v', 'error', '-i', name, '-map', '0', '-f', 'streamhash', '-hash', 'md5', '-'], folder)];
    assert.deepEqual(await content('out.mp4'), await content('final.mp4'));
  });
});
