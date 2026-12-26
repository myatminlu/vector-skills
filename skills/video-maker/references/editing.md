# Editing real footage

`python3 scripts/edit.py COMMAND …` (in a film folder: `tools/edit.py`). Each step makes a new file, the source is never touched; put them into a folder of their own (`edit/01-cut.mp4`, `02-quiet.mp4` …), so that one step can be done again.

## Contents
Filming with a phone · First look · The order · Recipes · Only the finished mp4 is there · A film that is played for ever · The colours are wrong · A long talk becomes several films · Is this video fit to be posted? · Subtitles and transcript · With graphics · Checks · Other tools

## Filming with a phone
What to tell somebody who films for this video, in their language and only what fits:
- Upright for phones (wide for a television), the main camera, 4K at 30 if there is room, wiped lens. Light from a window or the open door on the thing, not behind it; no ceiling lamp mixed with daylight.
- **Phone held by something** (a cup and a rubber band, books, a stand, a helper), hands free. Tap on the thing until focus and brightness are locked.
- **The thing held too**: a bicycle upside down or the rear wheel off the ground, a bowl on a cloth. No loose sleeves, rings or hair near chains, blades, heat; engine and power off before hands go in. What is dangerous is said in the film, not under it.
- Each step: 10 seconds from farther away, the same again close. Start two seconds earlier, stop two seconds later. Once the finished result, first of all.
- No face wanted: frame from the elbows down, look for mirrors, shiny metal, name tags, number plates, letters on the table.
- Sound: talk later over the pictures in a quiet room with cloth around, phone a hand's width from the mouth.
- Somebody speaks into the camera: no text read off. Key words on a card beside the lens, or a friend asks the questions and is cut out; three takes of each answer; a small clip-on microphone is worth more than a better camera.
- They want to finish it alone: order the clips, cut to 2 to 4 seconds each, words on the screen with the automatic captions of the app corrected by hand, music from the app's library that is allowed for their kind of account.

## First look
`probe` (size, HDR, uneven frame rate, loudness, pauses), then `sheets.py FILE folder --every 2` and look at all of it. Write down what is there with seconds (a table: from, to, what, keep?) before you cut anything. Then agree with the user on what it is for: where it is shown, how long, what must stay in, what nobody may see.

Screen recordings show more than people think: names, e-mails, phone numbers, prices, tokens in address bars, messages that pop up. Look for them on the sheets, tell the user, cover with `hide` or cut out. Places and devices written into the file by a phone are removed by every step.

## The order
1. `cut`: only the good parts, in the order of the story. The best sentence first.
2. `quiet`: pauses out (`--longer .6 --leave .16`; lively: `.4/.10`; calm: `1.0/.35`). Look at `--dry` first. Not for music, not for a pause that means something.
3. `join` with other pieces; `--fade .4` only between places or times, hard cuts inside a talk.
4. `reframe` for another shape. `crop` goes along a path that you give, it does not look for faces: find the place of the face or the pointer on a sheet (0 = left edge, 1 = right edge), `--at 0:.5 4.2:.35`; `blur` when everything must be seen; screen recordings in 9:16: crop to the part that matters and move along, nobody can read a whole screen at that size.
5. `loud --clean`, then `music` (−22 under a voice), then `loud` once more.
6. `captions` last, when nothing moves any more.
7. `small` for sending.

Cut on the end of a word plus 0.1 s, or in a movement. Hide a hard jump in a face by changing the size of the picture by 10 to 15 % or with a picture over it.

## Recipes
```bash
E() { python3 "$SKILL/scripts/edit.py" "$@"; }          # a function: zsh does not split a variable into words
# talk → short upright clip with words
E cut talk.mov edit/1.mp4 --keep 62.4-81 12.1-30.5
E quiet edit/1.mp4 edit/2.mp4
E reframe edit/2.mp4 edit/3.mp4 --to 9:16 --at 0:.5
E align edit/3.mp4 edit/text.txt edit/3.srt          # one subtitle for each line of text.txt
E loud edit/3.mp4 edit/4.mp4 --clean
E captions edit/4.mp4 out/clip.mp4 edit/3.srt --words
python3 "$SKILL/scripts/video_check.py" out/clip.mp4
# subtitles that exist already follow a cut
E cut in.mp4 edit/1.mp4 --keep 10-60 --srt in.srt edit/1.srt
# hide a name from second 50 to 58
E hide in.mp4 out.mp4 --box 120,300,400,60@50-58
# one wrong picture and a short black hole: the picture before stays, the sound goes on
E mend in.mp4 out.mp4 --bad 4.10 8.00-8.47
# a screen in a museum or shop plays it round and round: no black, no jump, no pop; twenty rounds in one file
E loop in.mp4 out.mp4 --times 20
# the brand colour looks pale or too strong: which colour is in the file, at x 540, y 900, second 2?
E color in.mp4 --at 540,900@2
```

## Only the finished mp4 is there
Old music, a wrong word in the captions, an old price: before you mend the mp4, **ask for what it was made from**: the raw footage, the project file of the editor (CapCut, Premiere), a version without words, the sound alone; in the cloud, on the phone or computer of the person who cut it. An hour of looking saves a day, and the result is clean. When nothing is left:
- **Are the captions a track or part of the picture?** `probe` says it (`subtitle_tracks`); without tools: a player like VLC can switch a track off under Subtitle. A track is taken out or replaced without touching the picture (`ffmpeg -i in.mp4 -i new.srt -map 0:v -map 0:a -map 1 -c copy -c:s mov_text out.mp4`).
- **Part of the picture**: nobody gets back what was behind it. Honest ways, best first: a solid band over the old rows (`hide`) with the new captions on it (`captions --back box`, the same place, larger than the old ones); crop them away (`reframe`) when nothing important lies at that height; new pictures over that sentence. Models that "remove" text invent the picture behind it: only for a few seconds, look at each frame.
- **Voice without the music**: a program that separates them (Demucs, free, runs on the computer: `pip install demucs`, `demucs --two-stems=vocals talk.wav` gives `vocals.wav`; editors have it as "voice isolation" or "vocal remover"). Try the 20 seconds where the music is loudest and let a person listen: rests of music and a hollow voice are usual. New music under it covers some of that. Else speak the text again: with the old captions as the script that is often quicker than mending.
- Tell what will still be seen or heard afterwards, before the work begins.

## A film that is played for ever
Three things make the jump: black pictures at the ends, a last picture that is not the first one, and the player, which stops for a moment between two rounds (many televisions with a stick do; AAC sound has a tiny hole at the beginning of each file). `loop` takes the black away and lets the last second go over into the first, picture and sound; `--times` puts many rounds into one file, so that the player's own pause comes once an hour or once a day. Without the command line, in any editing program: copy the first second, lay it over the end with a crossfade, cut it off at the beginning. Speech across the passage: `--fade .3`, or a second of silence at both ends. Try it on the real screen for three rounds.

## The colours are wrong
"My orange is pale in the mp4" nearly always has this reason: a program turned pictures into video with the old rule for colours (BT.601) or wrote no label into the file, and players read HD with the new one (BT.709). ffmpeg does that by itself with pictures as source: #f36b1c becomes #fd7114. `color --at` shows both readings of one place. The second one is the colour you wanted: `color in.mp4 out.mp4 --was 601`. The first one, but the file says nothing: `color in.mp4 out.mp4`. Better at the source, when it is drawn again: ffmpeg `-vf "scale=out_color_matrix=bt709:out_range=tv,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"`; Remotion 4: `--color-space=bt709` and `--image-format=png` (version 5 has bt709 by itself). A small difference between telephone and computer stays, screens differ (True Tone, Night Shift): measure the file, not the screen.

## A long talk becomes several films
A webinar, a sermon, a podcast: first the text with its times (the program that recorded it often has one), mark 3 to 5 places that can be understood alone (a question and its answer, one number, one mistake), the user chooses. The long one first, only tightened and with chapters; then the clips from it, 30 to 90 seconds, the best sentence first. Upright clips do not show whole slides, nobody can read them on a phone: the speaker, and the one number large. People who ask or are seen on the recording have to agree. Facts with a date (tax, law, prices): checked again, year and country in the picture.

## Is this video fit to be posted?
1. `video_check.py FILE`: metadata, black and wrong pictures, loudness, flashing, an end in the middle of the sound.
2. `sheets.py FILE folder --every 0.5`, all sheets; then the exact seconds that the check names (`sheets.py FILE x.jpg 4.07 4.10 4.13`).
3. What no program knows: does it answer what it asks at the start? Is the end there? Do words lie under the buttons (1080 × 1920: free is x 60 … 1020, y 160 … 1620 from the top)? Private things in the picture? Claims, music, logos (rights-safety.md)?
4. Answer: yes or no first, then what is wrong with the second, what it takes to mend it, and what you mended. Take location and loudness into your own hands (`loud` does both, as a new file); ask before you change content. Say that nobody listened, when nobody did.

## Subtitles and transcript
You need the text that is spoken. Ways, best first: the user has it; a service or a model on this computer that the user allows (Gemini listens well to Burmese; Whisper is good for English and poor for Burmese); a person writes it. Say to the user which service would get the recording: voices are private. Check the text against the sound at five places before you burn it in.
- `align` gives times to known text (about 0.25 s, better with clear breaths; lines should end where the speaker breathes).
- `captions` draws with Chrome, so Burmese, Thai, Hindi and Arabic are shaped rightly. Homebrew's ffmpeg often has neither `drawtext` nor `subtitles`; where it has, it breaks Burmese.
- Did the times come out right? You do not hear it, but you can compare: `quiet FILE --dry --longer .14` lists the breaths; each subtitle should begin where one ends.
- Two rows at most (`captions` takes smaller letters by itself and says when even that is not enough: then make two subtitles of it), 25 to 40 letters a row, each at least one second long. A line break in the `.srt` stays one. `--y .72` for 9:16 (over the buttons), `.86` for 16:9.
- Give the `.srt` too: people can switch it on, search engines read it.

## With graphics
Titles, arrows, numbers, 3D, pictures over a talk: make a film folder (`new_film.py`), engine `file` with the talk as the voice, the footage as `clip()` in the shots, signs with the kit. See script-voice.md "Own voice or talking head". Then all checks of a film work.

## Checks
`video_check.py out.mp4` · `sheets.py out.mp4 folder --every 1`, look at all · the first and last second · every cut: `sheets.py out.mp4 cuts.jpg <each cut −0.05 and +0.05>` · lips and voice at the start, middle and end · length and shape as asked.
Still pictures ("stands still") are normal in screen recordings.

## Other tools
If the user has an editor that an agent can drive (PandaStudio with its own skill, for instance), it is the better choice for long talks with many small wishes, and the user can go on by hand. Tell which one you take and why. DaVinci, Premiere, CapCut: give them clean files (cut pieces, `.srt`, sound apart), not a finished video.
