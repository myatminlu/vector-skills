// The drawing: books on their side, a head, a hand, a card on a cord. Every function returns SVG; the page puts it together.
// One unit is a millimetre on A3. Colours are the variables at the top of the page.

const at = (x, y, body, turn = 0, size = 1) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})">${body}</g>`;
const both = (body) => `${body}<g transform="scale(-1 1)">${body}</g>`; // the other half of a face is the same, mirrored
const flower = (x, y, r) => at(x, y, [0, 72, 144, 216, 288].map((turn) => `<ellipse class="paper" cy="${-r * 0.62}" rx="${r * 0.42}" ry="${r * 0.62}" transform="rotate(${turn})"/>`).join('') + `<circle class="gold" r="${r * 0.3}"/>`);

/**
 * One book, its spine towards us and the pages to the right. x is the middle of the spine, y its lower edge. A hard cover has
 * two lines at each end, a thin one has none. `on` is what stands on the spine, measured from the same point.
 */
function book(x, y, { wide, high, colour, thin = false, on = '' }, turn = 0) {
  const [left, right, back, up, cover] = [-wide / 2, wide / 2, 17, 10, thin ? 0.9 : 1.8]; // back and up: where the depth goes
  const end = (top, bottom, look) => `<path class="${look}" d="M${right} ${top}l${back} ${-up}V${bottom - up}L${right} ${bottom}Z"/>`;
  const many = Math.max(2, Math.round(high / 5));
  const leaves = Array.from({ length: many }, (_, i) => `M${right + 1} ${cover - high + ((i + 1) * (high - 2 * cover)) / (many + 1)}l${back - 2} ${-up}`).join('');
  const lines = thin ? '' : [6, 10, wide - 10, wide - 6].map((from, i) => `<path class="rule" d="M${left + from} ${-high}v${high}" stroke-width="${i % 3 ? 0.9 : 2.4}"/>`).join('');
  const shade = Math.min(5, high * 0.14);
  return at(x, y, `<path class="${colour}-dark" d="M${left} ${-high}l${back} ${-up}H${right + back}L${right} ${-high}Z"/>${end(-high, 0, `${colour}-dark`)}${end(cover - high, -cover, 'paper')}<path class="leaf" d="${leaves}"/>
    <path class="${colour}" d="M${left} ${-high}H${right}V0H${left}Z"/><path class="${colour}-dark" d="M${left} ${-shade}H${right}V0H${left}Z"/>${lines}${on}`, turn);
}

/** 180 wide. 0 0 lies between the eyes, the crown at -112, the lower lip at 88, the chin at 119. Let the sheet end between lip and chin or well below the chin, never at it. */
const head = () => `<path class="skin-dark" d="M-34 92V200H34V92Z"/>
  <path class="hair" d="M0-112C-54-112-90-78-90-24c0 20 5 40 14 54H76C85 16 90-4 90-24 90-78 54-112 0-112Z"/>
  <path class="skin" d="M-68-30C-73 26-66 64-44 92-28 111-13 119 0 119s28-8 44-27C66 64 73 26 68-30 60-70 30-94 0-94-30-94-60-70-68-30Z"/>
  ${both(`<path class="hair" d="M1-112C-54-112-90-78-90-24c0 14 3 27 8 38H-69.3V-4C-69.3-38-40-68 1-86Z"/>
    <path class="skin" d="M-66 4c-11-9-22-1-20 13 2 14 9 27 23 25Z"/><path class="line skin-line" d="M-70 15c-6-4-11 0-10 7 1 6 5 11 10 12" stroke-width="2.4"/><circle class="gold" cx="-76" cy="45" r="4"/>
    <ellipse class="cream" cx="-43" cy="43" rx="20" ry="17"/><path class="line skin-light" d="M-63 35l31-15M-64 44l38-18M-62 53l39-18M-56 60l34-16" stroke-width="1.8"/>
    <path fill="#fff" d="M-51 1Q-33-18-14 1-33 11-51 1Z"/><circle class="hair" cx="-31" cy="-4.5" r="7.8"/>
    <path class="line hair-line" d="M-53 2Q-33-19-13 1" stroke-width="3.8"/><path class="hair" d="M-57-21C-47-38-28-41-13-30-28-33-45-32-57-21Z"/>
    <path class="line skin-line" d="M-32 66q3 1 4 5" stroke-width="2.6"/>`)}<path fill="#fff" d="M-30-5.5a2 2 0 1 1 4 0 2 2 0 1 1-4 0M32-5.5a2 2 0 1 1 4 0 2 2 0 1 1-4 0"/>
  <path class="cream" d="M-3.5 10Q0 5 3.5 10L6 33Q0 39-6 33Z"/><path class="line skin-line" d="M-12 45q4 7 12 6 8 1 12-6" stroke-width="3"/>
  <path class="lip-dark" d="M-28 70C-16 69-7 68 0 72 7 68 16 69 28 70 16 80-16 80-28 70Z"/><path class="lip" d="M-28 70C-16 79 16 79 28 70 19 92-19 92-28 70Z"/>
  ${flower(46, -78, 10)}${flower(62, -58, 13.5)}${flower(73, -33, 10.5)}`;

/** The rolled cloth between the load and the hair. */
const cloth = () => `<path class="pink" d="M-50-4C-56-22-30-22 0-22S56-22 50-4C44 8-44 8-50-4Z"/><path class="line pink-line" d="M-38-20C-33-10-35-3-40 0M-15-21C-9-11-11-3-16 1M10-21C17-12 15-3 10 1M33-20C40-11 38-3 33 0" stroke-width="2.4"/>`;

/** A right hand that comes round the end of the books. The arm goes `long` down and `lean` to the side, where its elbow is. */
const hand = (long, lean) => `<path class="skin" d="M${-26 - lean} ${long}C${-20 - lean * 0.5} ${long * 0.6}-12 100-9 70-9 54-16 44-16 26-16 8-12-6-2-8H16V32C20 44 18 58 19 70 21 100 ${24 - lean * 0.5} ${long * 0.6} ${24 - lean} ${long}Z"/><path class="gold" d="M-10 68q15 7 30 0v4.500q-15 7-30 0Z"/>
  ${[33, 38, 36, 28].map((reach, i) => `<rect class="skin" x="-6" y="${i * 10.5 - 8}" width="${reach}" height="10" rx="5"/><rect class="nail" x="${reach - 13.5}" y="${i * 10.5 - 6}" width="6" height="6" rx="2.6"/>`).join('')}<path class="line skin-line" d="M0 2.3h24M0 12.8h28M0 23.3h23" stroke-width="1.7"/>`;

/** A card with its hole at x y, on a cord that comes out of the pages `up` units higher. */
const card = (x, y, up, body, size = 1) => `<path class="line hair-line" d="M${x - 4} ${y - up}C${x + 6} ${y - up + 10} ${x + 2} ${y - 24} ${x} ${y + 6}" stroke-width="1.6"/>` + at(x, y, `<path class="paper" d="M-21 0H21L29.5 9V65H-29.5V9Z"/><circle class="ground" cy="7" r="2.6"/>${body}`, 5, size);
