/**
 * Looks at one recording the way an assistant editor does before anything is cut: what it is, what will cause trouble,
 * and which settings in edit.json take care of it.
 *
 *   const { media, tracks, troubles, sound } = await survey('take.mov');
 *   troubles → [{ ask: true, text }]     ask = somebody has to decide; otherwise the renderer deals with it
 *   sound    → { side: 'left', clean: 'light' }     goes into sources.<name>.sound, null when nothing is needed
 */
import { madeFor, openMedia } from './edit.mjs';
import { STEP, joined, listen, measure, percentile, speechIn } from './hear.mjs';
import { clock, inTurns } from './media.mjs';

const trim = (value) => String(Number(value.toFixed(2)));

/** One track: how loud, how noisy, and whether both sides say the same. The limits are our own working rules. */
async function hearTrack(media, n) {
  const { channels, codec, rate, language } = media.audio[n];
  const heard = await listen(media.file, { track: n + 1, channels });
  const { floor, speech, threshold, stretches } = speechIn(heard.levels);
  const sides = heard.sides.map((side) => percentile(side, 0.95));
  const talk = joined(stretches, 0.45);
  return { track: n + 1, channels, codec, rate, language, silent: heard.peak < -60, peak: heard.peak, clipped: heard.clipped, flat: heard.flat, damage: heard.damage, alike: heard.alike, sides, floor, speech, threshold, talk, levels: heard.levels, clear: speech - floor };
}

export async function survey(file, { deep = true } = {}) {
  const media = await openMedia(file);
  const { video, audio } = media;
  const troubles = [];
  const say = (text) => troubles.push({ ask: false, text });
  const ask = (text) => troubles.push({ ask: true, text });

  if (media.kind === 'film') {
    if (video.uneven) say(`uneven frame rate (${trim(video.average.value)} on average, phones and screen recorders do this): the renderer goes by the time of every picture, so sound and picture stay together. An editing program may drift: give it an even copy`);
    if (video.hdr) say(`HDR (${video.hdr}): the renderer turns it into an ordinary picture (Rec. 709). Look at skin and sky; exposure in edit.json corrects`);
    else if (video.primaries === 'bt2020' || video.primaries === 'smpte432') say('wide-gamut colours: converted to Rec. 709');
    if (media.interlaced) say('interlaced: turned into full pictures; fast movement gets a little softer');
    if (Math.abs(video.pixelShape - 1) > 0.001) say(`pixels are not square: shown as ${video.width} × ${video.height}`);
    if (video.height && Math.min(video.width, video.height) < 700) ask(`small picture (${video.width} × ${video.height}): it will look soft in full HD. Is there a larger original?`);
    // Bits for one pixel of one picture. Camera files have 0.1 and more; what a messenger sends has a quarter of that.
    const bits = (video.bitrate ?? (media.bytes * 8) / media.duration) / (video.width * video.height * (video.fps?.value ?? 30));
    if (/-WA\d{4}|^video_\d{4}-\d\d-\d\d_/i.test(media.name)) ask('the name says that it came through a messenger, which makes the picture small and coarse. Ask for the original file (send it as a document, or through a shared folder)');
    else if (bits < (video.codec === 'h264' ? 0.03 : 0.015)) ask(`few bits for its size (${trim((bits * video.width * video.height * (video.fps?.value ?? 30)) / 1e6)} Mbit/s): normal for a screen recording; if a camera made it, somebody sent it through a messenger, so ask for the original`);
    if (audio.length && Math.abs(media.soundStart - media.pictureStart) > 0.02) say(`the sound starts ${Math.abs(media.soundStart - media.pictureStart) * 1000 | 0} ms ${media.soundStart > media.pictureStart ? 'after' : 'before'} the picture: the renderer keeps them together`);
    const heard = audio[0]?.duration;
    if (heard && video.duration && video.duration - heard > 0.5) ask(`the sound ends ${trim(video.duration - heard)} s before the picture: was the recording stopped by a full card or an empty battery?`);
    if (!audio.length) say('no sound');
  }

  const tracks = deep ? await inTurns(audio.slice(0, 8).map((_, n) => () => hearTrack(media, n)), 2) : [];
  let [sound, damage] = [null, null];
  const used = tracks.filter((track) => !track.silent).sort((a, b) => b.clear - a.clear)[0];
  if (tracks.length && !used) ask('the sound track is completely silent: was the microphone switched off, or is there a separate recording?');
  if (used) {
    sound = {};
    // The sound is read to its end; what the file promises beyond that is not there.
    const [told, read] = [audio[used.track - 1].duration, used.levels.length * STEP];
    if (told - read > 1) damage = `it says ${clock(told)} and ends at ${clock(read)}: the file was cut off while it was copied. Get it again before anything is cut`;
    else if (used.damage) damage = 'the sound has damaged places, so the picture probably has them too: get the file again before anything is cut';
    if (damage) ask(damage);
    if (tracks.length > 1) {
      if (used.track > 1) sound.track = used.track;
      ask(`${tracks.length} sound tracks: ${tracks.map((track) => `${track.track} ${track.silent ? 'silent' : `speech at ${track.speech.toFixed(0)} dB over noise at ${track.floor.toFixed(0)} dB`}`).join('; ')}. Track ${used.track} is used unless sound.track says otherwise`);
    }
    const [left, right] = used.sides;
    if (used.channels > 1 && Math.abs(left - right) > 15) { sound.side = left > right ? 'left' : 'right'; say(`only the ${sound.side} side carries the voice (the other is ${Math.abs(left - right).toFixed(0)} dB lower): "side": "${sound.side}" puts it in the middle`); } else if (used.channels > 1 && used.alike < -0.3) { sound.side = 'left'; ask('left and right work against each other (opposite phase): on a phone with one loudspeaker the voice would vanish. "side": "left" is safe'); } else if (used.channels > 1 && used.alike < 0.3 && used.clear > 15) ask('left and right carry different sound: two microphones, or real stereo. Two microphones for one person: "side": "left" or "right" takes the better one. One microphone for each of two people: references/sound.md, "Two people"; "side": "mix" puts both voices in the middle');
    const flat = `no clear speech in it: loud and quiet parts are only ${used.clear.toFixed(0)} dB apart`;
    if (used.clear < 12 && media.kind === 'film') ask(`${flat}. Music and street sound look like this, and so does a voice far from the microphone`);
    else if (used.clear < 12) say(`${flat}. Music, or a steady noise`);
    else if (used.clear < 22) { sound.clean = 'strong'; ask(`noisy: the voice is only ${used.clear.toFixed(0)} dB above the room. "clean": "strong" helps, but it can make a voice sound hollow: somebody should listen`); } else if (used.clear < 32) { sound.clean = 'light'; say(`some noise behind the voice (${used.clear.toFixed(0)} dB apart): "clean": "light"`); }
    if (used.clipped > 0.05) ask(`the sound is overdriven for ${trim(used.clipped)} s in all. That cannot be repaired: choose another take or microphone where it matters`);
    else if (used.flat) ask('the loud parts have cut-off tops: it was recorded too loud (overdriven) and turned down later. That cannot be repaired: listen to it, and look for another recording');
    if (!Object.keys(sound).length) sound = null;
  }
  return { media, tracks, used: used ?? null, troubles, sound, damage };
}

/** Loudness of the part that will be used, measured the way the platforms do. */
export const loudnessOf = (file, track = 1) => measure(['-i', file, '-map', `0:a:${track - 1}`]);

/** One line of facts: size as people see it, rate, codec, length. */
export function facts(media) {
  const { video, audio } = media;
  return [
    media.kind === 'still' ? 'picture' : clock(media.duration, true).slice(0, -2),
    video && `${video.width} × ${video.height}${video.rotation ? ` (stored lying, turned ${video.rotation}°)` : ''}`,
    media.kind === 'film' && `${trim(video.fps.value)}${video.uneven ? ' uneven' : ''} fps`,
    video && media.kind === 'film' && `${{ h264: 'H.264', hevc: 'HEVC', prores: 'ProRes', av1: 'AV1', vp9: 'VP9' }[video.codec] ?? video.codec}${/10/.test(video.pixels) ? ' 10 bit' : ''}${video.hdr ? ` ${video.hdr}` : ''}${video.alpha ? ', transparent' : ''}`,
    media.kind !== 'still' && (audio.length ? `${audio.length > 1 ? `${audio.length} × ` : ''}${audio[0].codec.replace(/^pcm.*/, 'PCM').replace('aac', 'AAC')} ${audio[0].rate / 1000} kHz ${{ 1: 'mono', 2: 'stereo' }[audio[0].channels] ?? `${audio[0].channels} channels`}` : 'no sound'),
  ].filter(Boolean).join(' · ');
}

/** Rate for the film: the ordinary rate that most of the footage has. Mixing 25 and 30 always costs something. */
export function mainRate(list) {
  const seconds = new Map();
  for (const { video, duration, kind } of list) if (kind === 'film') { const rate = madeFor(video); seconds.set(rate, (seconds.get(rate) ?? 0) + duration); }
  return [...seconds].sort((a, b) => b[1] - a[1]).map(([rate, total]) => ({ rate, seconds: total }));
}
export { STEP };
