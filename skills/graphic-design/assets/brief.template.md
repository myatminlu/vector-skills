# Brief: <what it is> for <who it is for>

Fill in what is known. Write MISSING where only the client knows, and ask for all of it in one go.

- **For** <who sees it, and what they are doing at that moment>
- **They should** <the one thing to do afterwards>
- **They do not do it yet because** <the real reason>
- **One sentence** <what the piece says; if it needs two sentences, there are two pieces>
- **Proof we may use** <facts from the client only; nothing here, nothing on the artwork>
- **Tone** <three words, and one thing it must not look like>
- **Must be on it** <logo, licence line, sponsor, legal text>
- **Already exists** <logo files, fonts, colours, photos, with where they come from>
- **Due** <date> · **Approved by** <who> <when>
- **Read by** <for each language, who reads the finished pieces; "nobody yet" is the first line of the letter>

## Sizes

| Piece | Format or mm | Seen where, how large | Limits and source, checked on |
| --- | --- | --- | --- |
| Post | ig-portrait | phone, 393 px wide | sizes.json, 2026-12 |
| Poster | a3 + 3 mm bleed | wall, from 2 m | the printer's template, <date> |
| Sticker | 50 mm round + 3 mm bleed | in the hand | the printer's answer, <date> |

## Words

The lines in the blocks are approved, word for word and digit for digit. `render.mjs --copy brief.md` compares them with the
artwork and reads nothing else here. One line per line of thought, every language in it. One piece needs one block, without a
name. For several pieces the block without a name holds what stands on all of them, and each piece gets a block of its own:
`--copy brief.md#flyer` takes the first two.

```copy
<name>
<date, time>
<place>
```

```copy flyer
<headline>
<prices, normal hours, telephone>
```

```copy post story
<the one reason to come>
```

- **Left out** <piece: approved lines it does not carry. They go into the caption, and the letter names each of them>
- **Doubtful** <a line that can be read in two ways, a number that looks like an example, a street that is called differently
  in the two languages. Set as sent, and asked about in the letter>

## Directions

1. <name>: <the idea in one sentence> · looks like <what is seen first>
2. …
3. …

**Chosen** <which, and the reason from the brief>
