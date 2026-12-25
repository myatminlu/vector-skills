# Sound, for somebody who cannot hear it

People forgive a soft picture and leave because of bad sound. This file decides which recording is used, how it is
repaired, how loud everything is, and what a person has to listen to, because you cannot. Limits without a source are
our own working rules, found with test voices.

## What answers in place of ears

| Question | What answers it | What stays open |
|---|---|---|
| What is said, and where does a word begin? | The transcript, and `rough-cut.mjs`, which looks for the quiet moment between two words | Names, numbers, irony, a second language |
| Does the voice stand out from the room? | `edit/report/report.md`: "voice 34 dB over the room" | Whether the voice sounds pleasant |
| Echo, wind, a second voice behind? | Nothing reliable | All of it: ask before you choose a recording |
| Is it overdriven, on one side only, without sound? | The report names it, with the setting that helps | |
| Are the speakers equally loud? Does the room switch off somewhere? | The list after every render; red ground in `preview-sound.jpg` | |
| Is the music too loud? | The list after the render, and orange against blue in the same picture | Whether it fits, and whether it ends well |
| Does a cut click? | It cannot: both sounds mix for 8 ms at every cut | Whether half a breath stayed |

**The listening list.** What stays open goes to the person with exact times and one question each, never as "please
check the sound". Two minutes of work, and they will do it:

> With headphones, please: 0:12–0:16 (noise reduction: does the voice sound hollow?) · 0:41 (cut without a pause: is a
> syllable missing?) · 1:05–1:12 (is every word clear over the music?) · 1:38 (does the music stop too early?)

On it belong: every cut that `rough-cut.mjs` reports as made without a stop, every recording with `"clean": "strong"`,
the quietest sentence over music, every place where music starts again, the first and the last five seconds, and lips
against words near the end when a recorder was synchronised.

## The order, and why it is one

Best recording → one good side → hum → noise → level between speakers → pauses and room tone → music → loudness. Raising
a voice before the noise is out raises the noise with it, and everything before the last step changes the loudness, so
it comes last. `render-edit.mjs` works in this order. You only set the values.

## The best recording beats every repair

A clip-on microphone or a recorder near the mouth is better than the camera, whatever is done to the camera later. Name
all of them in the media report and compare "voice … dB over the room":

| dB over the room | What it means | What to do |
|---|---|---|
| over 38 | clean | Nothing. Noise reduction always takes a little of the voice too |
| 22 to 38 | the room hisses where no music plays | `"clean": "light"` (the report suggests it) |
| 12 to 22 | noisy | `"clean": "strong"`, and the listening list. Look for another take first |
| under 12 | no clear voice: far away, music, street | Another microphone, another take, or words on the screen |

The report measures this with a hum already taken out: behind it there is often a clean recording.

**A separate recorder**: `sync.mjs camera.mp4 recorder.wav --edit edit/edit.json`. It compares the two sounds, needs no
clap, and writes `offset` and `drift` (two clocks can run apart by a third of a second in an hour, and lips show less
than that). The camera also gets what is known about the recorder: its good side, its transcript. "Not sure" means what
it says: check a sentence near the beginning and one near the end. What was said before the recorder ran is silent:
`rough-cut.mjs` names these lines and the command that lets them be heard through the camera. A camera without sound
cannot be compared; find a moment that is seen and heard, and set `offset` by hand. Sound needs 3 ms for a metre, so a
camera 30 m from the stage hears everything 0.09 s late: then subtract that from `offset`.

**A recording of many hours** often comes in several files: a plain WAV file cannot be larger than 4 GB, which is about
four hours of stereo at 48 kHz and 24 bits. Join them before anything is compared, in the order of their numbers:
`ffmpeg -f concat -safe 0 -i list.txt -c copy -rf64 auto night.wav`, with `file 'one.wav'` in each line of the list.

**Two people, a microphone each.** Both open at the same time sound hollow, because each hears the other person a little
later. Use one at a time. `rough-cut.mjs` does that by itself when the two microphones are the left and the right side
of one recording: it gives every line to the side that is louder in it, and with it to the camera of that person.

Two files become one first, the host on the left:

```bash
ffmpeg -i host.wav -i guest.wav -filter_complex "[0:a][1:a]amerge=inputs=2[a]" -map "[a]" -c:a pcm_s24le both.wav
```

They did not start together? Compare each of them with a camera (`sync.mjs wide.mp4 host.wav`, then the same with
`guest.wav`). The one with the larger offset started later and is delayed by the difference, here 2.1 s:
`"[1:a]adelay=2100[b];[0:a][b]amerge=inputs=2[a]"`. Then:

1. One transcript of the whole conversation, made from `both.wav`.
2. `sync.mjs host-cam.mp4 guest-cam.mp4 both.wav --edit edit/edit.json`, and in edit.json `"side": "left"` for the
   camera of the one person, `"side": "right"` for that of the other. With a single camera name it twice, as `wide` and
   `wide-guest`: then only the microphone changes.
3. `rough-cut.mjs edit/edit.json` says how many lines went to whom. Read whether that fits: laughter and short answers
   fall to the wrong side most easily. `--camera guest-cam=2,4` moves lines by hand, also when it reports that both
   microphones hear both people equally well.

## What cleaning can do

**Hum goes first, with its own setting.** The report looks in the pauses for the tone of the mains, 50 or 60 Hz, and for
its overtones, and writes what it found: `"hum": 50`, or a list like `"hum": [50, 100, 150]`. That cuts everything below
the voice and a narrow notch at each tone. Measured on a test recording: 44 dB less hum, the voice changed by less than
half a dB. Noise reduction took only 10 dB from the same hum.

**`clean` is for steady noise**: fan, hiss, a distant road. `light` takes about 12 dB from it, `strong` about 20
(measured: 11 and 20 with a known voice). It cannot take out echo, wind, music, a dog, somebody else talking, or the
crackle of an overdriven recording; turning that down does not bring the cut-off tops back, and the report names it also
when the file is quiet now. Say so before the edit, together with what is left: another take, the camera's sound as a
second choice, recording the sentence again (same person, same words, said openly), or captions that carry the words.

**The pauses of the finished film say whether it was enough.** Where no music plays, the room has to lie at least 36 dB
below the loudness of the film: under −50 dB at −14 LUFS, under −52 at −16. Above that people hear a hiss that comes and
goes with the music. The list after the render names these pauses.

Do not send a voice to a cleaning service on the internet without the person's yes. It is a recording of somebody.

## Speakers, pauses, holes

- **Two people within 2 LU of each other.** The render says "guest is 4.2 LU quieter than host": write the difference
  into `sources.guest.sound.gain`. A single quiet answer gets `gain` in its own piece.
- **Two cameras that hear one recorder need the same `sound`**, or the voice changes at every cut.
- **Complete silence sounds like a fault.** Every room has a sound of its own. Under a title or a hole lay a pause of
  the same recording, at least a second long and without a word. In `sounds` a named recording is heard with its own
  settings, so it fits:

```json
{ "source": "host", "piece": "title", "from": 12.2, "to": 13.9, "loop": true, "for": 2, "licence": "own recording" }
```

## Music

- **Choose it before the fine cut**, because it decides the pace, and ask for the licence in the same moment
  (`references/delivery.md`).
- **`"below": 20, "duck": 6`** is a good start: 20 LU under the voices while somebody speaks (WCAG names 20 dB for
  speech without pictures), 6 dB louder in real pauses. With a quiet or foreign voice 22 to 24. A `duck` over 8 pumps.
- It does not have to play all the time. Let it end before the strongest sentence: silence makes people listen.
- **End on its own ending.** A song that fades out in the middle sounds like a mistake. Let the end of the file lie on
  the end of the film: `from` = length of the music − length of the film (+ `at`), without `for` and `loop`.
- **Shorter than the film? Repeat it on a full bar**, or it stumbles where it starts again. The report measures how long
  the music takes until it comes round, and names `from` and `to` for `"loop": true`. Where it names none, take them
  from the tempo: a bar of four beats lasts 240 / tempo seconds. The render lists the time of every join, also one on
  the closing card: a person listens there, and the note to the client names them.
- No singing under speech.

**Cutting to music** (event, product, montage). You cannot hear the beat. Get the tempo from the page of the music
library or from the person, and the first strong beat from the sound picture that `media-report.mjs` makes. Cut n then
lies at `first beat + n × 60 / tempo` (or every 2 or 4 beats). Work out the time of every cut from the beginning and
take the differences as `for`: one length repeated twenty times is rounded to frames twenty times and drifts by a third
of a second. Cut on the beat in a montage, not in a conversation.

## Loudness

`render-edit.mjs` measures the finished mix, brings it to the target of `output.for` and holds the true peak at −1.5 dB.
Its last line says what came out. The targets stand in `assets/targets.json` with date and strength, and
`references/delivery.md` says where they come from. Most platforms publish none, so call −14 LUFS our working target,
never "the rule of YouTube".

- **European television** wants −23 LUFS, half a LU more or less, in a live programme a whole one, and no true peak
  above −1 dB (EBU R 128). `--for broadcast` checks that.
- A film for the web and the same talk as a podcast want different loudness:
  `render-edit.mjs edit/edit.json --sound --for podcast --out edit/episode.mp3` writes the sound alone.
- "The limiter works hard" means that single loud moments (a laugh, a clap) hold everything down. Give those pieces −4
  to −8 dB `gain`.
- Never judge by "normalised to 0 dB": the peak says nothing about how loud people find it.

## Only the sound is bad

Somebody sends a finished video and wants a better sound. Do not encode the picture again, and do not cut:

1. `media-report.mjs talk.mp4` tells what is wrong and suggests `side`, `hum` and `clean`.
2. Write an edit.json with one piece and no times, so that the whole recording is the film.
3. `render-edit.mjs edit/edit.json --sound --out edit/talk-repaired.mp4` copies the picture untouched, HDR and turned
   phone clips included, and checks that every picture arrived.
4. Send the listening list with it: before and after, at the same three places.

```json
{ "sources": { "talk": { "file": "../talk.mp4", "sound": { "side": "left", "hum": 50, "clean": "light" } } },
  "pieces": [{ "id": 1, "source": "talk" }] }
```

## Checklist

- [ ] The recording nearest to the mouth is used, not the one that was easiest to find.
- [ ] No side is silent, no hole in the room, speakers within 2 LU.
- [ ] Music has a licence line, lies at least 18 LU under the voices, starts again only on a full bar, and ends as music
      ends.
- [ ] The render names no pause in which the room is heard.
- [ ] The last line of the render names the wanted loudness, with its source when a client asks.
- [ ] The person got the listening list with exact times, and an answer to it is there before the final file goes out.
