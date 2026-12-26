# Sound

`film.py sound` makes music, effects and mix by program: no licence, no service, the same each time. `sound/plan.json`:
```json
{"bpm": 106, "key": 0, "room": 0.5, "scenes": {"hook": "curious", "why": "warm", "end": "bright"}}
```
`key` moves everything by half tones. `"file": "assets/music/x.mp3"` takes your own music instead (needs a line in assets/credits.json). `"music": -20` its loudness before the voice pushes it down (−22 for much voice), `"loud": -14`.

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
- Water: `plop drip pour slosh water bubble rain`
- Materials: `crack crackle knock thud roll scrape brush buff wipe peel rip snip foil squish dust`
- Machines, light: `hum buzz beam rattle steps clock sizzle heart wind`
- Your own: `[second, 'file', 'assets/sfx/x.wav', 0.5]`

One sound for one event, on the moment it is seen (water: when it touches). Not every movement needs one; two at the same time are mud. A name that does not exist is told by `sound`.

## Loudness
−14 LUFS for YouTube, TikTok, Reels, Facebook; −16 for podcasts; −23 for television (Europe). True peak under −1 dB. The voice lies 12 to 14 dB over the music. `film.py check` measures it. You cannot hear: ask the user to listen once with headphones and once on a phone.
