# {{title}}

A film of {{size}} that is drawn by code (three.js in a headless Chrome), with a voice, music and effects.

    python3 tools/film.py doctor     # ffmpeg, node, Chrome there?
    python3 tools/film.py setup      # packages, room, fonts
    python3 tools/film.py all        # times, layout, drawing, sound, joining, checks; goes on where it was stopped
    python3 tools/film.py piece      # the opening alone with its sound, out/piece.mp4: to show it before the rest is drawn
    python3 tools/film.py --help     # the single steps

- `out/{{name}}.mp4` to publish, `out/{{name}}-small.mp4` to send, `out/cover.jpg`, subtitles, `out/description.txt`
- `script/brief.json` for whom the film is, what it shall do, its look and what it is made of (`film.py brief` writes it on one page, `script/brief.md`)
- `script/script.json` what is said and shown, `script/facts.md` where it is from, `film/scenes/` one file for each scene, `film.json` size, font, colours, chapters
- `assets/voice/` keeps the voice (a take cannot be made again), `CREDITS.md` who made the pictures; `build/` can be thrown away
