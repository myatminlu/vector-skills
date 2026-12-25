# Posts, stories, carousels, thumbnails, ads, store pictures

This file decides what each format has to do on its own, how many words it carries, what the app covers, and how one idea
becomes several layouts. The sizes, limits and sources stand in one place, `assets/sizes.json` (checked December 2026):
`node <this skill>/scripts/render.mjs --list` prints them. Platforms change them without telling anybody, so open the page in
the `source` field on the day of an important job.

## The size people see

A picture of 1080 px is about 393 px wide on a phone, a bit more than a third. Every judgement is made there.

| In a 1080 px picture | On the phone | Good for |
| --- | --- | --- |
| 26 px | 9.5 px | Nothing |
| 30 px | 11 px | The smallest text, a few words |
| 44 px | 16 px | A line one is meant to read |
| 66 px | 24 px | From here 3:1 contrast is enough, before that it is 4.5:1 |
| 110 px and more | 40 px | The line that stops people |

`render.mjs` calculates with this for every format and reports text that is too small or too weak **as seen**. In one of our
tests only one of twelve lines failed at the size of the file, and eight failed at the size on the phone.

## What each format has to do

The numbers of words are our working rule for the picture, without the caption.

| Format | Its one job | Words | Layout |
| --- | --- | --- | --- |
| Feed post 4:5, `ig-portrait` | Stop the thumb | up to 12 | One large thing, one line. The profile grid shows only the middle 3:4 |
| Square, `ig-square` | Work everywhere when you do not know where it goes | up to 10 | No height to give away: words beside the picture, not under it |
| Story, `story` | Be understood while it is held down | up to 20 | Words at the top, in reading order; the picture may go under the buttons, words may not |
| Reel or Short cover, `reel` | Say what the film is about, also in the grid | up to 6 | Words in the middle 3:4, because the grid cuts top and bottom |
| Carousel | Give a reason for the next card | 1 thought a card | See below |
| Thumbnail, `youtube` | Win against the neighbours at 168 px | up to 4 | One face or object, one ground. Nothing in the lower right corner: the length stands there |
| Link card, `og`, `x-post`, `linkedin-link` | Be recognised beside a title | up to 6 | The title stands next to it: do not repeat it. No small print |
| Cover, `fb-cover`, `x-header`, `youtube-banner` | Set the mood; nobody comes for it | up to 6 | Words in the middle; the profile picture covers a lower corner, phones cut the sides |
| Profile picture, `avatar` | Be told apart at 48 px in a circle | 0 | The mark alone, with room around it. Never the poster made small |
| Chat sticker | Say one feeling | 0 to 2 | Thick shapes, white outline for dark chats |

**A post that opens something,** a shop, a stall, an account, carries five things in the picture itself, even if that makes more
words than the table allows: the name, the day, the place, the one reason to come, and something that shows the trade. The rest
goes into the caption.

A date, a price or an address also goes into the caption as text: pictures cannot be searched, copied or read aloud. Deliver the
caption ready to paste, made only of approved lines, and the alt text with the file.

## Several sizes are several layouts

Scaling one layout gives tiny words in the wide one and empty bands in the tall one. Keep the idea, the colours, the type and
the largest element. Change place, crop, line breaks and the amount of words. One page can hold all layouts:

```css
main { grid: "where picture" 1fr "line line" auto / 36% 1fr; }                    /* upright, the default */
[data-shape="square"] main { grid: "where picture" 1fr "line line" auto / 40% 1fr; }
[data-shape="landscape"] main { grid: "line picture" 1fr / 1fr auto; }            /* words beside the picture */
[data-shape="tall"] main { padding-top: var(--safe-top); align-content: start; }  /* words at the top */
[data-format^="display"] .where { display: none; }                                /* too small for small print */
```

`assets/social/social.html` does this for four shapes. What was learned there:

- Begin with the format that has least room, not with the easiest one.
- The large element gets its size from the height in wide formats, from the width in tall ones, or it shrinks to a stamp.
- For every format decide what is **left out**. `render.mjs --copy` lists it for each piece, so that it is a decision and not an
  accident; the letter to the client names the same lines.
- A layout that works at 1.91:1 may break at 16:9. Look at every one; the overview shows them side by side.
- A banner (728 x 90, 320 x 50) is a line of text, not a small poster: the mark, three to six words, one accent, and a button if it
  is an ad.

**What the app covers.** In a story the top 14% and the bottom 20%, about 6% at the sides; in Reels, and in a story that runs as
an ad (`--for story-ad`), the bottom 35%, because the text and the button of the ad lie there. Meta's own pages do not agree with
each other: Instagram's help on boosted stories says 20%, the ads guide says 35% for still ads in Facebook stories and for Reels
(December 2026, seen in search results only). So look at Meta's current page before you place text in the lower third, and use
`story-ad` for a story that may be boosted later.

The page gets the zones as `--safe-top` and so on, and the marked picture on the review sheet shows them. They are measured by the
**ink** of the first and the last line, not by their boxes: `render.mjs` prints from where to where words stand and what stays
free. Tell the client "top and bottom are free" only when that line says so. Put `data-keep` on a logo or a code that must stay
inside.

## Carousels

- **The first card is a post of its own.** Many people see only that one. It asks or promises, and it shows that something
  goes on.
- **Something crosses the edge.** A line, a word, a table that is cut by the border and continues on the next card. That is a
  better reason to swipe than an arrow.
- One thought a card, the largest element in the same place, so that the eye does not have to search again.
- The last card says what to do now, with the name. People save and share it alone, so it must be understood alone.
- All cards take the shape of the first one. The Instagram app takes up to 20 (trade sources), tools that post for you 10.
- For documents on LinkedIn the same rules hold; export the cards as one PDF with `--type pdf`.

One drawing across all cards is simple to build. It is 100 units wide per card, and each card shows its own window of it
(`assets/social/carousel.html`, one noodle through five cards):

```css
section svg { position: absolute; bottom: 0; left: calc(var(--card) * -100%); width: 500%; }   /* --card: 0, 1, 2 … */
```

## Thumbnails

Make it together with the title: the picture shows, the title says. Words in the picture add something or stay away.

- Large face or object, one clear contrast, two to four words at most, in letters at least 90 px high in a 1280 px picture
  (12 px where it is shown smallest).
- Put it beside the neighbours it will have: `--beside other-1.jpg,other-2.jpg`. If all of them are loud, be calm.
- It must show what is in the film. A promise that is not kept costs more than a dull picture.

## Ads

- **Vary the first impression, not the button colour.** Two or three pieces that differ in what is seen first: the thing, the
  complaint, the number. Name the files after that difference, so that the result teaches something.
- A claim needs proof from the client: every number, "best", "cheapest", award or test. No source, no claim.
- No fake controls: input fields, message bubbles, system warnings, "download" or "install" buttons, arrows that do nothing.
  Google's policy on misleading ad design names them, and people feel tricked. A plain button that says what comes next is fine
  as long as it stays smaller than the message.
- Money, health, weight, politics, alcohol and children have rules of their own. Say that the client must read the policy of
  the platform and the law of the country; do not state them from memory.
- **Meta:** no limit for words in the picture any more. Fewer usually read better, that is all.
- **Google responsive ads** (`gads-*`): Google sets the headline and button itself. Give pictures without words, without logo
  over them, border or rounded corners.
- **Uploaded banners** (`display-*`): 150 KB at most, no see-through ground, and a visible thin border if the ground is partly
  white or black.
- Generated pictures may need a label: `references/handoff-and-rights.md`.

## Store screenshots and feature graphic

Here it is about how they look; what the stores demand and forbid is in the app-store-play-store-submission skill.

- In the search results only the first two or three are seen, 100 to 200 px wide. They must tell the story without the
  rest: what is it, what do I get, what makes it different.
- **One benefit for each picture, up to five words, above the part of the app that shows it.** "Order tonight. Eat at 6.", not
  "Smart scheduling". Letters of about 13% of the width, which is 13 to 26 px as seen.
- **Real screens of this app**, with believable example content and without private data. A designed screen that does not exist
  in the app can get the whole app refused.
- **Crop the screen until the thing the line speaks of can be read at 200 px.** A whole phone with a whole screen proves that
  an app exists, nothing more. `render.mjs` does not judge text inside pictures, so look at the 200 px picture yourself.
- One system for all: same place for the line, same scale, a ground that changes or a shape that runs through.
- **The folding iPhone Duo has pictures of its own**, one set for the outside and one for the inside. Apple asks for them from April
  2027 for apps built with the iOS 27.1 SDK or later. They are nearly as wide as a sheet of paper (`data-shape="portrait"`, not `tall`)
  and show the app as it looks on that screen, not an ordinary phone placed on a wider ground.
- No prices, ranks, awards, "new", "No. 1", no names of the other store. Translate words **and** screens.
- Feature graphic (1024 x 500): the idea of the app in one picture, almost no words, nothing important in the middle, because
  a play button may sit there. Not the icon once more in large.

```html
<section data-artboard="1"><h2>Order tonight. Eat at 6.</h2><div class="phone"><img src="shots/order.png" alt="…"></div></section>
```

One page, one section for each picture, then `--for appstore-iphone,play-phone`, or `--for appstore-iphones` for all iPhone sets. The
phone screens may differ in length: let the lower end run out of the picture. An app that lies on its side gets `--size 2622x1206`.

## Files

- Flat colour, type, drawings: PNG. Photos: JPEG. `render.mjs` chooses, keeps the weight limit, and writes JPEG with full
  colour resolution. Upload in the recommended size: the network compresses again, and small coloured text suffers first.
- **Red or blue letters are blurred, black ones are clean:** the JPEG keeps colour at half the resolution (4:2:0). A higher quality
  setting often leaves that as it is (Pillow at 95 does). Export again from the source, as PNG or as JPEG with 4:4:4:
  `-sampling-factor 4:4:4` in ImageMagick, `subsampling=0` in Pillow, `chromaSubsampling: '4:4:4'` in sharp. Saving the blurred
  file once more, even as PNG, repairs nothing.
- Names: `client-topic-format.png`. `preflight.mjs` recognises the format from the end of the name.
- Before posting: `node <this skill>/scripts/preflight.mjs artwork`.

## Before you send them

- [ ] Every format was looked at in its own size, not only in the overview.
- [ ] The first card, the thumbnail and the first two store pictures are understood alone.
- [ ] Nothing is under buttons, length labels, profile pictures or outside the grid that has to be read.
- [ ] What each format leaves out was decided. The caption holds the rest, ready to paste, and the letter names it.
- [ ] Every claim has a source from the client.
- [ ] Alt text is written.
