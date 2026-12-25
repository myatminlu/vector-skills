// Starter: a business card with two sides, 90 x 54 mm and 3 mm bleed, every colour in CMYK. The bakery is invented.
//
// The idea: the loaf goes round the edge. Two cards side by side make it whole. Another job needs another idea.
// Worth keeping: `side` draws a page with its bleed; all colours stand at the top and are cmyk(), because Typst writes
// `white`, `black` and luma() as grey with a profile; fallback is off, so that a missing letter is seen and not replaced.
//
// Typst sets print pages without a browser: exact millimetres, CMYK photos stay CMYK. It writes no PDF/X and no spot
// colours. For a missing font family it leaves the words out and only warns (the third command must print []), and for a
// missing weight it takes another one and says nothing: compare the fonts that preflight.mjs lists.
//
//   node <this skill>/scripts/type-sheet.mjs --words "Example Bakery / နမူနာ မုန့်တိုက်" --get "Vollkorn:900, Vollkorn:600, Noto Serif Myanmar:900, Noto Serif Myanmar:600"
//   python3 -m venv typst-env && typst-env/bin/pip install typst==0.15.2          (Windows: typst-env\Scripts\pip)
//   typst-env/bin/python -c "import typst; print(typst.compile_with_warnings('card.typ', output='card.pdf', font_paths=['fonts'], ignore_system_fonts=True)[1])"
//   node <this skill>/scripts/preflight.mjs card.pdf --print --mm 90x54

#set document(title: "Business card, Example Bakery")
#let plum = cmyk(0%, 80%, 0%, 75%) // two inks instead of four: small type keeps clean edges
#let apricot = cmyk(0%, 48%, 68%, 0%)
#let white = cmyk(0%, 0%, 0%, 0%)
#let bleed = 3mm

// One cut of the loaf: a lens of two arcs between two points, `wide` at its middle. Units of the mark, 200 across.
#let cut(x1, y1, x2, y2, wide) = {
  let (dx, dy) = (x2 - x1, y2 - y1)
  let long = calc.sqrt(dx * dx + dy * dy)
  let turn = 2 * calc.atan(wide / long)
  let arm = 4 / 3 * calc.tan(turn / 2) * long / (2 * calc.sin(turn))
  let along = calc.atan2(dx, dy)
  let go(x, y, angle) = (x + arm * calc.cos(angle), y + arm * calc.sin(angle))
  let arc(x, y, u, v, angle) = (go(x, y, angle - turn), go(u, v, angle + turn + 180deg), (u, v))
  ((x1, y1), arc(x1, y1, x2, y2, along), arc(x2, y2, x1, y1, along + 180deg))
}
#let cuts = (cut(50, 34, 66, 170, 38), cut(80, 59, 162, 35, 32), cut(85, 104, 176, 85, 32), cut(89, 151, 165, 138, 30))

// The loaf with its middle at x, y (from the trimmed edge) and the cuts in the colour of the ground.
#let loaf(x, y, across, crust, ground) = {
  let at(point) = point.map(value => value / 200 * across)
  place(dx: bleed + x - across / 2, dy: bleed + y - across / 2, {
    place(circle(radius: across / 2, fill: crust))
    for (start, there, back) in cuts {
      place(curve(fill: ground, curve.move(at(start)), curve.cubic(..there.map(at)), curve.cubic(..back.map(at)), curve.close(mode: "straight")))
    }
  })
}

#let side(ground, ink, crust, at, body) = page(
  width: 90mm, height: 54mm, bleed: bleed, margin: 6mm,
  background: { place(rect(width: 100%, height: 100%, fill: ground)); loaf(at, 27mm, 76mm, crust, ground) },
  text(fill: ink, size: 9pt, weight: 600, body),
)

#side(plum, white, apricot, 90mm)[
  #set text(font: "Noto Serif Myanmar", fallback: false, lang: "my")
  #set par(leading: 1em)
  #text(size: 17pt, weight: 900)[နမူနာ \ မုန့်တိုက်]
  #v(1fr)
  မနက် ၆ နာရီ ဖွင့်သည် \
  အမှတ် ၁၂၊ နမူနာလမ်း \
  ၀၉ ၀၀၀ ၀၀၀ ၀၀၀
]

#side(apricot, plum, plum, 0mm)[
  #set text(font: "Vollkorn", fallback: false, number-type: "lining")
  #set align(right)
  #text(size: 21pt, weight: 900)[#set par(leading: 0.35em); Example \ Bakery]
  #v(1fr)
  Open from 6 am \
  12 Example Street \
  09 000 000 000
]
