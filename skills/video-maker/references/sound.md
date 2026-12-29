# Sound

`film.py sound` makes music, effects and mix by program: no licence, no service, the same each time. `sound/plan.json`:
```json
{"bpm": 106, "key": 0, "room": 0.5, "scenes": {"hook": "curious", "why": "warm", "end": "bright"}}
```
`key` moves everything by half tones. `"file": "assets/music/x.mp3"` takes your own music instead (needs a line in assets/credits.json). `"music": -20` its loudness before the voice pushes it down (−22 for much voice), `"loud": -14`.

## Music by Google, when there is an account
`film.py music` asks Lyria for one piece as long as the film, with the moods of the scenes at their seconds, puts it into `my-film/assets/music/` with its line in the credits and into the plan (`"file"`). About $0.10 for each piece: ask before the first one, it is the user's money. Not proven yet: on the one account it was tried with (December 2026, a service account of Vertex) `lyria-4` was not there and `lyria-3-pro-preview` answered without sound; a key of AI Studio is the better chance; a key of Agent Platform (`VERTEX_API_KEY`) cannot do music at all. The film's own music does not need it. `"score": "marimba, soft pizzicato, a warm bamboo flute in the pauses"` in the plan says what plays: instruments and feeling, never an artist or a song. Compare it with the film's own music under the voice, not alone, and take the one that leaves the words clear. It carries an inaudible mark (SynthID): say in the description that the music was made by AI.

## Moods
| Name | Sounds like | For |
|---|---|---|
| `curious` | plucked strings, ticking | a question, the first scene |
| `light` | ukulele, shaker, flute | friendly, tips, daily life |
| `warm` | marimba | nature, how something works |
| `calm` | piano, pad | health, feelings, careful words |
| `tech` | pulse, bass | machines, data |
| `tense` | low, sparse | danger, a mistake |
| `bright` | everything | the end, success |
| `none` | silence | right before the most important sentence: silence is the strongest effect |

Change the mood where the story turns, two to four in a film. The music follows the length of the scenes and comes to rest at the end.

## Effects
In a shot: `sfx: [[second, 'name', length]]`. Things that come (`pop`, `rise`, `stamp` …) and transitions have theirs already.
- Signs: `pop tap tick snap stamp ding chime shine sparkle count title jingle unlock layer link`
- Yes and no: `ding`, `no`, `sad`, `boing`
- Moves: `whoosh rise slide slip zoomin open wings cut`
- Water: `plop drip pour slosh splash water bubble rain`
- Materials: `crack crackle knock thud roll scrape brush buff wipe peel rip snip foil squish dust`
- Machines, light: `hum buzz beam rattle steps clock sizzle heart wind`
- Real things, quiet: `clink coins wood fall needle sub swell` (`sub` a low blow under a strong word, `swell` a chord that rises to a change), `bed` the air of a room under a whole shot or scene, for a film without music (never a tone: `check` refuses one that sounds from beginning to end)
- Your own: `[second, 'file', 'assets/sfx/x.wav', 0.5]`

While somebody speaks, every effect is held 9 dB under the voice by itself (`below` in `sound/make.py`); between the sentences it has its full strength. In a film of real things few and low ones (*Real things*), no `pop`, no `boing`.

One sound for one event, on the moment it is seen (water: when it touches). Not every movement needs one; two at the same time are mud. A name that does not exist is told by `sound`.

## Loudness
−14 LUFS for YouTube, TikTok, Reels, Facebook; −16 for podcasts; −23 for television (Europe). True peak under −1 dB. The voice lies 12 to 14 dB over the music. `film.py check` measures it. You cannot hear: ask the user to listen once with headphones and once on a phone. What can be measured: `sound` tells how much of the mix lies between 8 and 12 kHz. Films that people liked had −16 to −22 dB, one whose sound was called poor −30. When it is low, the voice is a poor file, or the mood has nothing bright in it (`shaker`, `hat`, `glock` in `MOODS`).
