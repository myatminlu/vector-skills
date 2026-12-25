# Out of the house: files, hand-over, rights, archive

This file decides what is rendered for which place, what goes to an editing program, what must be cleared before anybody
uploads, and what is kept. Read the parts about rights and people at the beginning of the job, not at the end: a song or
a face that may not be used costs the edit.

## The numbers, and how to speak about them

All limits stand in one table, `assets/targets.json`: length, size, shape, loudness and the zones that an app covers,
for each place, with the month they were checked (December 2026) and how strong they are. `output.for` in edit.json or
`--for` chooses the row.

- **The platform's current help page decides.** When a job lies close to a limit (a Short of 2:58, a file of 280 MB)
  open the page before the final render, not after the upload was refused.
- **Say what kind of number it is.** "−14 LUFS is our working target; YouTube publishes none" is right. "YouTube
  requires −14" is made up. "TikTok covers the right edge from here" is measured by other people, not published for
  ordinary videos.

| Question | Where the current answer stands |
|---|---|
| YouTube: the file, length of Shorts, generated content, paid promotion | support.google.com/youtube/answer/ with 1722171, 15424877, 14328491, 154235 |
| TikTok: music for companies, labels | support.tiktok.com |
| Facebook, Instagram, Threads: music, labels | facebook.com/legal/music_guidelines, transparency.meta.com |
| Loudness of podcasts, of European television | podcasters.apple.com/support/893-audio-requirements, tech.ebu.ch (R 128) |

## One edit, several files

Every version comes from edit.json and the recordings, never from another finished file.

```bash
node <this skill>/scripts/render-edit.mjs edit/edit.json
node <this skill>/scripts/deliver-check.mjs edit/final.mp4 --edit edit/edit.json --captions edit/captions/en.srt
node <this skill>/scripts/render-edit.mjs edit/edit.json --no-captions --out edit/final-clean.mp4
node <this skill>/scripts/render-edit.mjs edit/edit.json --sound --for podcast --out edit/episode.mp3
node <this skill>/scripts/render-edit.mjs edit/edit.json --master --no-captions --out master.mov
```

The clean film is for caption files and for other languages. The master (ProRes 422 HQ) takes over 1 GB a minute in HD.
With a longest length write it down (`"max": 45` in `output`, or `--max 45` at the check): then a longer film is
refused. A client who wants no title and no names of programs in the file gets the copy that `references/ffmpeg.md`
makes.

| It goes to | Give |
|---|---|
| YouTube, a web page | The clean film, and one caption file for each language |
| Shorts, Reels, TikTok, Stories, Facebook | The vertical film with captions burned in. One file for all of them: `"for": "vertical"` in `output`, which keeps clear of what any of them covers |
| Podcast apps | The sound alone; the film with `--for podcast` |
| A hall or a fair | The film with captions, copied to the machine itself and tried there. Halls are loud |
| Television, cinema, an agency | The master. Their delivery sheet decides everything: ask for it before the first cut (below) |
| A chat, an e-mail | A small copy "to look at": `ffmpeg -i edit/final.mp4 -vf scale=1280:-2 -c:v libx264 -crf 25 -c:a aac -b:a 128k -movflags +faststart edit/small.mp4` |

`deliver-check.mjs` ends with "Ready" or "Not ready". "Must be fixed" is fixed, whatever the deadline says. "Look at it,
or decide" is looked at in the picture it writes, and each point is either corrected or explained to the person. Then
somebody watches the whole film once, with sound, on the kind of device the audience uses. No measurement replaces that.

**A station asks for more than a film.** These questions go to it before the first cut, because each of them can cost a
day later:

- Pictures: how many a second, and stored how (25 whole pictures, or as 50 half ones)? Which start time code? Exactly
  how long?
- Sound: the mix, and what beside it? For another language they need music and noises **without any speech**. That is
  more than muting a track: the room goes with the voice, so steps, doors and the sound of the place are put back.
- Text: a picture without burned-in captions and names, or these places once more without them behind the end.
- Loudness: −23 LUFS in Europe (`references/sound.md`). Rights: for which countries and until when, above all for music.

A film in 23.976 or 24 goes to a station with 25 by running 4 % faster: every picture is shown once, an hour becomes
57:33, and the voices keep their pitch (`references/ffmpeg.md`). Leaving out or doubling pictures instead makes every
pan stutter.

**Chapters for YouTube** come from the caption file, which has the times of the film: the first at 00:00, at least
three, each at least 10 seconds. Take the words people would search for, not "Part 2".

## On with it in an editing program

Hand over early. Cuts, sizes, layers and levels travel; the fine work does not. So decide before the fine cut whether
the film is finished here or there. There: grading by eye, masks and tracking, stabilising, a mix of many tracks, HDR as
the result, surround sound. These scripts do none of that.

| Program | `--to` | Open it with |
|---|---|---|
| Final Cut Pro | `fcpxml` | File > Import > XML |
| DaVinci Resolve | `fcpxml`; when it refuses, `otio` (from version 18.5) | File > Import > Timeline |
| Premiere | `premiere-xml`; `otio` from version 26.5. It does not read .fcpxml | File > Import |
| Something old | `edl`: the cuts of one picture track, nothing more | |
| CapCut | Nothing: it opens no project of another program | The clean film and the `.srt`. The phone app takes no `.srt` (December 2026): burn the captions in, or make them there. For single clips render them with `--from` and `--to` |

```bash
node <this skill>/scripts/export-edit.mjs edit/edit.json --to premiere-xml,fcpxml --media "E:/Shoot 12"
```

- `--media` is the folder on the other computer in which all files lie: the recordings, and what stands in
  `handover/media/`. Without it the project looks for them where they lie on this one.
- A film that somebody will cut again goes to them without its music, or the song jumps at every cut. The music travels
  as a file.
- `notes.txt` lists what did not travel, for each program, with the values to set by hand: noise reduction, colour,
  ducking and fades of the music, slow moves inside a picture, loudness, and in Premiere the positions of enlarged
  pictures. It also lists the licences. Send it along, together with the preview.
- Captions go along as `.srt` when they were made from this cut: File > Import in Premiere, File > Import > Captions in
  Final Cut Pro. They stay text there, so the editor can still correct and style them.
- **Two kinds of recordings need a copy first.** Make it, name it in `sources` in place of the original, and export
  again; all times stay as they are. An uneven frame rate drifts in an editing program (the command stands in
  `references/picture.md`). And the free Resolve on Linux reads neither H.264 nor HEVC nor AAC sound:
  `ffmpeg -i host.mp4 -c:v dnxhd -profile:v dnxhr_hq -pix_fmt yuv422p -c:a pcm_s16le host.mov`, about 1.4 GB a minute in
  HD.
- **The first import is a test.** The files agree with Apple's definition and with OpenTimelineIO, but they were not
  opened in the programs themselves when this skill was made. Compare beginning, middle and end with the preview before
  anybody works on.

## Music

Ask before the first cut: where does it come from, and what does its licence say about *this* use? A song needs two
permissions, one for the composition and one for the recording. "Only 15 seconds", "it is on every video" and "I name
the artist" are not permissions.

| It comes from | You may | Watch out |
|---|---|---|
| The library inside an app | use it inside that app, added there | Leave it out of the file. On TikTok a company may use only the Commercial Music Library; Meta's Sound Collection is for Facebook, Instagram and Threads only. In a Short of three minutes most songs run for 90 s, some for 30 or 60 (December 2026) |
| A music library with a licence | do what the text says: which channels, advertisement or not, own channel or a client's, until when | "Royalty-free" means no fee for every play. It does not mean free, and a subscription can end |
| Somebody who wrote it for the film | do what the contract says | Get it in writing, for composition and recording |
| A known song | nothing, until both permissions are there | Offer something similar from a library. A cover version needs permission as well |
| A program that generates music | do what its terms allow for paid work | YouTube wants a label when such music is the main thing in the film |

Write source and permission into `licence` of the line in edit.json and keep the proof in `rights/`. Without it, say so
in the delivery: "No licence on record for *track.mp3*: please clear it before you upload." YouTube finds known
recordings by itself; the owner then decides whether the film is blocked or earns money for them, and can change that
later.

## People in the picture

The law differs from country to country. These are the questions to ask, not legal advice.

- **A yes to being filmed is not a yes to an advertisement.** Who agreed to what: which film, which places, how long? In
  writing?
- Children: the parents' yes, in writing. Staff: a yes counts only when a no would have had no consequences.
- Somebody who only walks past and can be recognised in a close shot: take another shot.
- Somebody who is only talked about has agreed to nothing. An illness, a debt, a quarrel with a name in it: ask them, or
  cut the name.
- A person who tells something private or painful sees the finished film before it goes out.
- A voice that a computer imitates needs that person's written yes, also for one corrected word.
- Sentences that were shortened inside go to the speaker or the client with the source times
  (`references/edit-decisions.md`).

## Labels at the upload

December 2026, mostly read as quotations in search results: open the page before you rely on a line.

| In the film | YouTube | TikTok | Facebook, Instagram, Threads |
|---|---|---|---|
| A real person seems to say or do something that never happened; a real event or place was changed; a realistic scene is invented | Declare it as altered or synthetic | Label every realistic picture, film or sound made with AI | Declare photorealistic pictures and films and realistic sound made or clearly changed with AI |
| Colour, blurred background, noise reduction, enlarging, captions | No label | No rule found for this | No label for small corrections |
| Paid, sponsored, or the product was a gift | Tick paid promotion | "Disclose commercial content", then "Branded content" | Their label for paid partnerships |
| Your own shop or product | No rule found for this | "Disclose commercial content", then "Your brand" | No rule found for this |

Advertisements on TikTok need their own switch. In the European Union whoever publishes a deepfake has had to say so
since 2 August 2026 (AI Act, Article 50). What the scripts of this skill do to a recording needs no such label at
YouTube. A generated picture over "this is our kitchen" does, and it is a false statement besides.

## What is kept

```text
week-film/
  footage/      the originals, with the names they had at the first cut
  edit/         edit.json, paper.md, titles with their fonts, captions, music
  delivered/    what went out, with the date in the name
  rights/       licences, releases, who approved what and when
  master.mov    without captions, so that another language can be added later
```

Paths in edit.json count from its folder: move or copy the project as a whole, never single files. `.cache` can go. With
`footage/` and `edit/` the film can be made again and changed years later; from final.mp4 it cannot. Three copies, one
of them in another building, and ask how long the client wants it kept.

## The message that goes with the film

Short, in the language of the person, with everything they have to do. It names what they cannot see for themselves,
each with its time: what was taken out, what the short version leaves out, and what is repeated, stands still, is
enlarged and therefore softer, or was heard by nobody. It leaves out advice for the next shooting, how you worked, and
the rules of platforms, unless one of them changes what they have to do now.

- **The film**: `edit/final.mp4`, 1:08, 1920 × 1080, for YouTube. Captions: `en.srt`, `my.srt`.
- **Please watch it once with sound**, above all 0:41 (cut inside a sentence: is a syllable missing?) and 1:05–1:12 (is
  every word clear over the music?).
- **I decided**: 25 pictures a second like most of the footage; the second answer is out; −14 LUFS, our working target.
- **Shortened inside**: piece 7 leaves out "…" (recording 04:12–04:15).
- **Not in the short version**: "…" and "…". One of them can come back in exchange for another.
- **To know**: the music starts again at 0:38 and 1:03; the close-up at 0:43 stands still for a second; the upright film
  is enlarged 1.6 times and a little softer.
- **For the web page**: `<track kind="captions" src="en.vtt" srclang="en" label="English">`, inside `<video>`.
- **Open**: nobody who reads Burmese has read `my.srt`. There is no licence on record for `track.mp3`.
- **When you upload**: tick paid promotion; the chapters are in `chapters.txt`; there is no cover picture yet.
- **Where people tap**, if they are to call or to order: under an Instagram post an address is plain text for most
  accounts (paying ones tested links in March 2026), so it stands in the profile, and in the film long enough to be
  copied.

## Checklist

- [ ] `deliver-check.mjs` says "Ready", its picture was looked at, and a person watched the film once with sound.
- [ ] Every piece of music and every picture from outside has a licence line, or the message names it as open.
- [ ] Everybody who can be recognised has agreed to this use, or the message says that nobody knows.
- [ ] Labels and paid promotion are named for the person who uploads.
- [ ] The message names every join of the music, every still close-up and every sentence left out, with its time.
- [ ] The project folder is complete, and a second copy exists.
