# Hand-over, other tools, rights

This file decides which files leave the house and in which form, how work goes on in the client's own program, and whether every
part of the picture may be used. Read the part about rights **before** you use a picture or a font; the rest at the end.

## What the client gets

| | For | Contains |
| --- | --- | --- |
| **Finished files** | Posting, sending, printing | One file for each purpose, checked by `preflight.mjs`, named so that a stranger takes the right one |
| **Source** | Changing words later | The HTML or SVG with live text, `fonts/` if the licence allows it, the approved words, the command that makes the files |
| **One page of notes** | Everything else | `assets/handoff.template.txt`: the letter, the message for the print shop, the caption, files, colours, rights, what was checked |

- Names: `client-piece-format-language.ext`, for example `example-bakery-opening-ig-portrait-my.png`. A date or a number for
  versions, never "final". Latin letters without spaces for files that go to printers and platforms.
- **What the source is good for without our scripts:** the client opens the HTML in a browser and sees the layout, because the
  size stands in its first `:root` line, and changes a word in a text editor. New files for posting and printing come from the
  command. Say who will run it: you, or somebody with Node and Chrome.
- **Doubts about the client's own text** are reported, never repaired in silence: a number that looks like an example, a street
  that is called differently in the two languages, a line that can be read in two ways. Set it as it was sent; the letter gives
  both readings and your suggestion.
- Alt text for every picture that goes online: what it says and what it shows, one or two sentences.
- Say what may be changed and what must not: *the date and the address may change; if the headline gets longer than two lines, make it
  smaller, not the picture.*
- **The list of what was not done** is part of the work: no printed proof, no PDF/X check with a certified tool, no trademark search by
  a person, not read by a native speaker, colours seen on one screen. A client can live with a gap that they know.

## Into the client's own program

| Program | Give | What stays editable | Traps |
| --- | --- | --- | --- |
| Illustrator, Affinity, Inkscape, CorelDRAW | The outlined SVG for logos and drawings; the PDF for whole pages | Shapes and colours. Text only in the PDF or the live SVG, with the font installed | SVG has no CMYK: assign the ink values there. CSS layout does not exist in it |
| Figma | SVG by drag and drop, or the MCP server (below) | It becomes layers of vectors | Users report that `<pattern>` and markers get lost on import: compare the result with your picture |
| Canva | Outlined SVG for logos and shapes, PNG for whole pieces | Colours of an SVG with few flat fills | Its help page asks for less than 3 MB, 150 to 200 px width, no live text, no gradients |
| PowerPoint, Google Slides, Word | PNG with clear ground, two to three times the size; PowerPoint also takes SVG | Nothing, or shapes after conversion | Match the size of their file before you draw a cover: 13.333 x 7.5 in is the usual wide one |
| Website | SVG for logos, PNG, JPEG or WebP for the rest | – | `og:image` needs a full address and a new name after each change |
| A printer | PDF from `references/print.md` | – | Send the approved file, not the source |

An HTML layout does not turn into a clean SVG. If the client wants to continue in Illustrator, build the artwork as **one SVG** from
the start, with groups that have names. Ask this in the brief, because it changes how you work.

Say which file counts from now on, the source here or the one in their program. Two sources drift apart.

### Figma through its MCP server

Only when a Figma server is connected. It has its own instructions and they come first: read them before the first call, because the tools
and their order change. What stays the same:

- Ask for the file or make a new one, and work on a page of your own. Never tidy up somebody else's layers.
- Colours and type styles first, then a frame for each format in its true size, named like the files, then the layers. Text as real text
  layers with a font that exists there; if it does not, say so instead of accepting a substitute.
- Mark and drawings as SVG, photos as picture fills.
- Take a screenshot of each frame and put it beside your own render. Line breaks and line heights are where they differ, Burmese and
  Arabic first of all.
- Exports from Figma are RGB without bleed. For print the route in `references/print.md` stays.

## Rights

Ask of every part: *Who made it? What may I do with it? Can I prove it in two years?* If one answer is missing, it does not go into the
piece. What stands here is orientation, checked December 2026, not legal advice; the licence on the day of download decides, so keep a copy.
What is marked * was read in search results only, not on the page itself: open the source before you rely on it.

### Pictures

| Source | Usually fine | Not covered |
| --- | --- | --- |
| The client's own photos | When the photographer agreed to **this** use in writing | A wedding photo by a professional; pictures from the client's supplier |
| Free stock (Unsplash, Pexels) | Editorial and commercial use as a picture | **Recognisable people, brands, works of art and some buildings are not cleared for advertising***. Not for logos |
| Paid stock | Ads and print up to a limit (Shutterstock standard: under 500,000 copies or impressions*; Adobe Stock standard: 500,000 copies, no limit on websites and in social media, but under 500,000 viewers in e-mail, mobile ads and broadcast*) | Logos and trademarks; goods for sale need the extended licence |
| Elements and templates of design apps | Posts, flyers | A logo of one's own: others have the same element |
| Found through a picture search | Never | Everything. Also with the name of the photographer below it |
| Maps, logos of partners, screenshots, quotes, song lines | With the owner's rules or permission | "It is only small" is no permission |

**People.** Everybody who can be recognised has agreed to this use, in writing; for children both the parents and the child. Staff who leave,
patients, pupils and guests at a party need special care. A face beside a claim says "I say this too", so ask for exactly that. No invented
person with a quote.

**Generated pictures.** Allowed when the client agrees and the terms of the tool and the plan allow commercial use. Never: a real person, the
style of a living artist, a known character, a brand, or a scene that readers will take for a photo of the client's shop, dish, room or
result. Without your own work on it such a picture has hardly any protection: the US Copyright Office does not see prompts alone as authorship
(January 2025*), so a competitor may use the same. Write down tool, plan, date and what you changed.

**Labels for generated pictures.** In the EU, Article 50 of the AI Act has asked since August 2026 for a visible notice on
deepfakes, and generators must mark their pictures in a machine-readable way, the older ones since 2 December 2026*. Other
countries have laws of their own. Google Ads has a setting for it since July 2026*, Meta shows "AI info" when it finds the
marks*. Do not remove such marks from the file. Whoever publishes answers for it: tell them which picture it concerns.

### Words, claims, names

- Awards, stars, numbers of customers, "best", "No. 1", tests, seals: only with the source and the right to show the seal.
- Reviews are real, unchanged in meaning, and the author knows. None is written for the layout, not even as a placeholder that "gets
  replaced later".
- Health, money, alcohol, elections, lotteries: the client asks somebody who knows the law of the country.
- A look that everybody connects with another brand (its colour with its type and its sign) is a legal risk even without its name.

Fonts: `references/scripts-and-fonts.md`. Similar marks: `references/logo-and-icons.md`.

## The rights list

One line for each font, picture, icon and generated part. It goes to the client with the files and stays with the source.

```text
What            From (link, date)              Licence, proof                  Limits, credit, renewal
Vollkorn        Fontsource, 2 Dec 2026         OFL 1.1, fonts/LICENSE-…txt     none
Shop front      client, photo by staff         mail of 3 Dec 2026              the woman at the door has agreed
Steam texture   generated, <tool>, 4 Dec       terms of the paid plan          label on Meta and Google
```

## Before you send

- [ ] Every file was opened once more from the folder that is sent, not from the work folder.
- [ ] `preflight.mjs <folder>` has nothing to fix, or the notes say why a complaint is wrong here; its open notes are in the
      message.
- [ ] Live version and outlined version are both there; fonts only where the licence allows it.
- [ ] The rights list has no empty field.
- [ ] The first lines of the message say what is open, what the client must decide, and what was not done.
