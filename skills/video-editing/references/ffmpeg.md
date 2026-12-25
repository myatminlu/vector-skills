# ffmpeg: when somebody brings a command, or wants one

Whole films are made from edit.json. This file is for the other case: a command or a script that does not do what its
owner believes, or one small step for which a project would be too much. Everything here was run with ffmpeg 6.1, 7.0
and 9.0 in December 2026.

**ffmpeg drops pictures, sound and whole clips and still ends without an error.** So the answer to "but it ran through"
is always a count (below).

Contents: how to answer · what ends without an error and is wrong · commands to copy · after every command, count · what
changed between versions

## How to answer

1. Say in one sentence what their command really did, with the number: "The picture is 12 s long and the sound 4 s."
2. Give the whole command back, repaired, with their file names, ready to paste. Not only the option that changes.
3. Say how they see that it is right now: the line that counts, and what it must say.
4. Name the next trap if one is waiting, such as a file that many players refuse.

Ask for the version and the full output only if the answer depends on it. On Windows the commands stand in one line with
double quotes; in a `.bat` file every `%` is written twice. A script that reads a list line by line needs `-nostdin`:
ffmpeg 6.1 swallows the rest of the list, and only the first film is made.

## What ends without an error and is wrong

| They wrote | What really happens | Do |
|---|---|---|
| `-ss 5 -i in.mp4 -t 4 -c copy` | Without encoding a cut can only begin at a key frame. The file holds everything from the last one, up to some seconds more, hidden by an "edit list" that not every player reads | Encode it: then the cut is exact to the picture. `-c copy` only for rough parts, and say so |
| `-i in.mp4 -ss 5 -t 4 -c copy` | The sound begins at once, the picture only at the next key frame. In our test 3.3 s later | the same |
| `-ss 5 -i in.mp4 -to 9` | 9 seconds instead of 4: after `-ss` before the input the clock begins at 0 again | `-ss 5 -i in.mp4 -t 4` |
| `-vf trim=5:9,setpts=PTS-STARTPTS` | Only the picture is cut, the sound keeps its whole length. The same with `setpts` alone for a faster film, and the other way round with `silenceremove` | Always the pair: `trim` and `atrim`, `setpts` and `atempo` |
| `select='between(t,…)+…'` and `aselect` with the same times | Picture goes in steps of 33 or 40 ms, sound in steps of 21. Every cut leaves a rest: 0.15 s after 19 cuts, over a second after 100 | `trim` in whole pictures, `atrim` in the samples that belong to them, then `concat` |
| `-f concat -i list.txt` with films of different size or rate | The second film freezes or is missing while its sound plays | Make them alike first (below) |
| `xfade` with the lengths simply added up | An offset past the end of the first film: the second one is not in the file at all | offset of the k-th fade = lengths of all films before it − k × length of a fade |
| `xfade`, or a PNG as the source, into H.264 | 4:4:4 colour, which many players and platforms refuse | End the chain with `format=yuv420p`; width and height must be even |
| `-r 25 -i in.mp4` | Every picture is kept and shown longer: 12 s become 14.4, the sound stays | `-vf fps=25`, or `-r 25` after the input |
| `-loop 1 -i logo.png` with `overlay` | It never ends, and the file grows | Leave out `-loop 1`: `overlay` holds a single picture by itself. If it has to be looped, `-t` before its `-i` |
| `-ss 60 -i in.mp4 -vf subtitles=a.srt` | The clock begins at 0 again, so the captions of the first minute appear | `-ss 60` after the input |
| `subtitles=` or `drawtext` with Burmese, up to version 8.1 | Vowels and stacked letters stand in the wrong place | An `.ass` file with the `ass` filter, or `captions.mjs` |
| `-af loudnorm=I=-14` in one pass | The level is moved up and down all the time, and the sound leaves with 192 kHz | Two passes and `-ar 48000` (below) |
| `loudnorm` with `linear=true` | A wish. If a peak would go over the limit it changes to "dynamic" without a word | Read `normalization_type` in what the second pass prints |
| `amix=inputs=2` | Everything becomes 6 dB quieter | `amix=inputs=2:normalize=0`, and a limiter behind it |
| `alimiter=limit=0.84` | It lifts the whole sound back up to the ceiling: true peak +0.1 instead of −1.5 dB | `alimiter=limit=0.84:level=false` |
| `-ac 1` for a voice that is only on the left | The silent side is mixed in: 6 dB lost | `-af "pan=stereo\|c0=c0\|c1=c0"` |
| no `-map` with several tracks | ffmpeg chooses, and not always the one people mean | `-map 0:v:0 -map 0:a:1` |
| `scale` before `yadif` or `bwdif`, or neither, with a tape or an old camera | Half pictures, two in one. Scaling mixes their lines, and then no filter can part them: combs at every movement | First deinterlace, then scale (below) |
| HEVC into MP4 for an iPhone or a Mac | The label `hev1`, which Apple's players do not open | `-tag:v hvc1` |
| RGB or screen pictures into HD video | Colours come out a little wrong, because the file does not say which matrix was used | The chain under "for the upload" |

## Commands to copy

**One piece, exact to the picture**

```bash
ffmpeg -ss 5 -i in.mp4 -t 4 -c:v libx264 -crf 18 -c:a aac -b:a 192k out.mp4
```

**Several pieces of one film** at 29.97 pictures a second. The first sample is the first picture ÷ 29.97 × 48000, so
picture 30 is sample 48048. 5 ms of fade at each end take away the click. More than five pieces: `edit.json`.

```bash
ffmpeg -i in.mp4 -filter_complex "
[0:v]trim=start_frame=30:end_frame=120,setpts=PTS-STARTPTS[v0];
[0:a]atrim=start_sample=48048:end_sample=192192,asetpts=PTS-STARTPTS,afade=t=in:d=0.005,afade=t=out:st=2.998:d=0.005[a0];
[0:v]trim=start_frame=200:end_frame=290,setpts=PTS-STARTPTS[v1];
[0:a]atrim=start_sample=320320:end_sample=464464,asetpts=PTS-STARTPTS,afade=t=in:d=0.005,afade=t=out:st=2.998:d=0.005[a1];
[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]" -map "[v]" -map "[a]" -r 30000/1001 -c:v libx264 -crf 18 -c:a aac out.mp4
```

`-r` at the end is not decoration: 7.0 writes 25 pictures a second after `trim` and `concat` when nobody says anything.

**Films from different cameras in a row.** One line of picture and one of sound for each film, then `concat=n=` their
number:

```bash
ffmpeg -i one.mp4 -i two.mp4 -filter_complex "
[0:v]fps=30000/1001,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v0];
[1:v]fps=30000/1001,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v1];
[0:a]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo[a0];
[1:a]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo[a1];
[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]" -map "[v]" -map "[a]" -c:v libx264 -crf 18 -c:a aac out.mp4
```

A film without sound needs a silent one: `-f lavfi -t 8 -i anullsrc=r=48000:cl=stereo` as a further input. Only files
that come straight from one camera, with the same settings, can be joined without encoding:
`-f concat -safe 0 -i list.txt -c copy`, with `file 'one.mp4'` in each line of the list.

**Loudness in two passes.** The first one prints five numbers, the second one uses them:

```bash
ffmpeg -i in.mp4 -vn -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null -
ffmpeg -i in.mp4 -c:v copy -af "loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=-22.9:measured_TP=-6.3:measured_LRA=7.1:measured_thresh=-33.4:offset=0.2:linear=true:print_format=json" -ar 48000 -c:a aac -b:a 192k out.mp4
```

If it says "dynamic" and the voice pumps, single loud moments are in the way. Lower those, or raise the level with
`volume` and hold the peaks: `volume=8dB,aresample=192000,alimiter=limit=0.84:level=false,aresample=48000`. (A limiter
that works at 48 kHz does not see what lies between two samples.) Then measure again.

**Music that goes down under a voice**

```bash
ffmpeg -i film.mp4 -i music.wav -filter_complex "
[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit[v][key];[1:a]aresample=48000,volume=-12dB[m];
[m][key]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=500[bed];
[v][bed]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.84:level=false[a]" -map 0:v -map "[a]" -c:v copy -c:a aac out.mp4
```

**A new sound under the old picture**, without encoding the picture. `-shortest` belongs here only if the sound is the
longer one: it ends the film with whatever ends first.

```bash
ffmpeg -i film.mp4 -i music.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k out.mp4
```

**A recorder that runs away from the camera** has a clock that is a little faster or slower. One shift does not cure it,
a proportion does. Measure the distance between the same two claps in both files, for example 3600.4 s in the recorder
and 3600 s in the camera, then `-af "aresample=192000,asetrate=192000*3600.4/3600,aresample=48000"`. Is the recorder the
shorter one, 3599.6 s, it stands in the same place: `192000*3599.6/3600`. At most 0.01 s an hour is left. In an editing
program change the speed by the same proportion with "keep the pitch" switched off: the clock was wrong, so the pitch is wrong
by the same tiny part. `sync.mjs` finds both, shift and proportion, by itself.

**Upright out of wide.** The crop is `ih*9/16` wide, that is 608 of 1920 pixels. To put a face that stands at 35 % of
the width into the middle, its left edge lies at 0.35 × 1920 − 304 = 368:

```bash
ffmpeg -i in.mp4 -vf "crop=608:1080:368:0,scale=1080:1920:flags=lanczos,setsar=1" -c:v libx264 -crf 18 -c:a copy out.mp4
```

**Old tapes and television recordings** (interlaced: DV, 1080i). `bwdif` with `send_field` makes 50 pictures out of 50 half ones, so
movement stays as smooth as it was. The width comes from the shape that the file names (`display_aspect_ratio`): 768 for 4:3,
1024 for widescreen, both from 720 × 576; from 720 × 480 it is 640 and 854. HD needs no `scale`.

```bash
ffmpeg -i tape.avi -vf "bwdif=mode=send_field,scale=768:576,setsar=1,format=yuv420p" -r 50 -c:v libx264 -crf 18 -c:a aac out.mp4
```

`-r 50` (from 720 × 480: `-r 60000/1001`) belongs to it: without it 9.0 leaves pictures out.
Movement that trembles back and forth has its halves in the wrong order: `bwdif=mode=send_field:parity=bff` for DV, `tff` for HD.
Before a borrowed tape is played, protect it from being recorded over (on MiniDV the tab goes to SAVE). A script for many tapes
writes into another folder and deletes nothing.

**A film in 23.976 for a station with 25** runs 4 % faster, the voices keep their pitch. From 24 it is `atempo=25/24`:

```bash
ffmpeg -i film.mov -filter_complex "[0:v]setpts=N/25/TB,fps=25[v];[0:a]atempo=25025/24000[a]" -map "[v]" -map "[a]" -r 25 -c:v prores_ks -profile:v hq -c:a pcm_s24le film-25.mov
```

**For the upload**

```bash
ffmpeg -i in.mov -map 0:v:0 -map 0:a:0 -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv" -c:v libx264 -crf 18 -c:a aac -b:a 384k -ar 48000 -movflags +faststart out.mp4
```

**A finished film without its title and the names of the programs.** Players show the title, and `-c copy` alone adds an
edit list again. This copies picture and sound as they are, from a film of `render-edit.mjs` (H.264; for other pictures
leave out `-bsf:v` and its value). Further sound tracks lose the name of their language as well.

```bash
ffmpeg -i final.mp4 -map 0 -c copy -map_metadata -1 -fflags +bitexact -bsf:v filter_units=remove_types=6 -use_editlist 0 -movflags +faststart+negative_cts_offsets out.mp4
```

## After every command, count

```bash
ffprobe -v error -count_packets -show_entries stream=codec_type,nb_read_packets,duration,pix_fmt,sample_rate -of compact out.mp4
ffmpeg -v error -xerror -i out.mp4 -f null -
```

The first line says how many pictures there are and how long picture and sound last: pictures ÷ rate must be the length
that you worked out, and both lengths may differ by a few hundredths of a second. The second one reads the whole file;
if it prints nothing, nothing is broken. Then look at a sheet of pictures: `deliver-check.mjs out.mp4`.

## What changed between versions

| Old | Gone in | Now |
|---|---|---|
| `-vsync cfr` | 9 | `-fps_mode cfr` (also runs in 6.1) |
| `-filter_complex_script graph.txt` | 9 | `-/filter_complex graph.txt` (from 7) |
| `-map_channel 0.1.0` | 7 | `-af "pan=mono\|c0=c0"` |

Builds differ too. `ffmpeg -hide_banner -filters` says whether `subtitles`, `ass`, `drawtext` or `zscale` (needed for
HDR) are there.

## Checklist

- [ ] The answer says what the old command did, with a number, and gives back a whole one.
- [ ] Every command was run, or the answer says that it could not be.
- [ ] Pictures and seconds were counted; picture and sound end together.
- [ ] The originals are still there: no output has the name of an input.
