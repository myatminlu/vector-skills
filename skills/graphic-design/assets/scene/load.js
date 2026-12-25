/*
 * The picture of the market poster: a motorbike takes a whole nursery home, seen from behind, at night.
 * (0,0) is where the wheel stands on the road, up is negative, one unit is one millimetre on A3.
 *
 * A rich picture needs little code: a leaf, a pot, a pad is one function with a few numbers, and the heap is a list of calls
 * from the back to the front. Three rules hold it together:
 *   light  the lamps of the scene choose the colours. Dark green is lost in the night, light green stands in our own
 *          headlamp, the pots are red because they stand in the tail light. Nothing is coloured by taste.
 *   cut    where shapes overlap, a line in the colour of the ground parts them, the same width everywhere
 *   local  what really stands on such a bike in that town: prickly pear, toddy palm, a nursery bag, slippers, the plate
 */
const round = (n) => Math.round(n * 100) / 100;
/** The point (px, py) of a shape that stands at (x, y) and is turned by `turn` degrees. */
const spot = (x, y, turn, px, py) => { const [c, s] = [Math.cos(turn * Math.PI / 180), Math.sin(turn * Math.PI / 180)]; return `${round(x + px * c - py * s)} ${round(y + px * s + py * c)}`; };
/** A point on the middle rib of a leaf: t from 0 (stalk) to 1 (tip), which bends to the side. */
const onRib = (long, bend, t) => [bend * t * t, -long * t + Math.abs(bend) * 0.35 * t ** 3];
const rib = (x, y, long, turn, bend = 0) => `M${Array.from({ length: 13 }, (_, i) => spot(x, y, turn, ...onRib(long, bend, i / 12))).join('L')}`;

/** A plain leaf. `belly` is the height of its widest part. */
function leaf(x, y, long, half, turn = 0, bend = 0, belly = 0.45) {
  const p = (px, py) => spot(x, y, turn, px, py);
  return `M${p(0, 0)}C${p(-half * 0.9 + bend * 0.1, -long * belly * 0.55)} ${p(-half + bend * 0.45, -long * (belly + 0.25))} ${p(bend, -long)}C${p(half + bend * 0.55, -long * (belly + 0.2))} ${p(half * 0.9 + bend * 0.1, -long * belly * 0.5)} ${p(0, 0)}Z`;
}
/** A feather palm: narrow leaves on both sides of one rib. */
function palm(x, y, long, turn, bend, pairs, share) {
  let d = '';
  for (let i = 2; i <= pairs; i += 1) {
    const t = i / pairs;
    const [[px, py], [qx, qy]] = [onRib(long, bend, t), onRib(long, bend, t - 0.02)];
    const way = turn + Math.atan2(px - qx, qy - py) * 180 / Math.PI;
    const size = long * share * Math.sin(Math.PI * (0.18 + t * 0.72)) * 1.15;
    const [bx, by] = spot(x, y, turn, px, py).split(' ').map(Number);
    for (const side of [-1, 1]) d += leaf(bx, by, size, size * 0.13, way + side * (52 - t * 14), side * size * 0.12);
  }
  return d;
}
/** A banana leaf: broad, and torn where the wind had it. `left` and `right` say how far up the tears are. */
function banana(x, y, long, half, turn, bend, left = [0.3, 0.48, 0.62, 0.8], right = [0.38, 0.55, 0.72]) {
  const edge = (side, tears) => Array.from({ length: 39 }, (_, i) => (i + 1) / 40).flatMap((t) => {
    const [px, py] = onRib(long, bend, t);
    const wide = side * half * Math.sin(Math.PI * t ** 0.72) ** 0.7;
    return tears.some((tear) => Math.abs(tear - t) < 0.0126) ? [[px + wide * 0.98, py - 2], [px + wide * 0.28, py + long * 0.035], [px + wide * 0.96, py - long * 0.022]] : [[px + wide, py]];
  });
  return `M${[[0, 0], ...edge(-1, left), onRib(long, bend, 1), ...edge(1, right).reverse()].map((p) => spot(x, y, turn, ...p)).join('L')}Z`;
}
/** The folded leaf of a toddy palm. */
function fan(x, y, size, turn, folds = 13) {
  const step = 236 / folds;
  return Array.from({ length: folds }, (_, i) => {
    const [m, far] = [turn - 118 + step * (i + 0.5), size * (1 - 0.06 * (i % 2))];
    const p = (far_, way) => spot(x, y, way, 0, -far_);
    return `M${p(size * 0.06, m)}L${p(far * 0.93, m - step * 0.42)}L${p(far, m)}L${p(far * 0.93, m + step * 0.42)}Z`;
  }).join('');
}
function heart(x, y, size, turn) {
  const p = (px, py) => spot(x, y, turn, px * size, py * size);
  return `M${p(0, 0)}C${p(-0.1, -0.28)} ${p(-0.62, -0.3)} ${p(-0.62, 0.12)}C${p(-0.62, 0.55)} ${p(-0.2, 0.75)} ${p(0, 1.15)}C${p(0.2, 0.75)} ${p(0.62, 0.55)} ${p(0.62, 0.12)}C${p(0.62, -0.3)} ${p(0.1, -0.28)} ${p(0, 0)}Z`;
}

const shape = (d, colour) => `<path class="${colour} cut" d="${d}"/>`;
const line = (d, colour, width) => `<path class="line" stroke="var(--${colour})" stroke-width="${width}" d="${d}"/>`;
const oval = (x, y, rx, ry, turn, colour) => `<ellipse class="${colour} cut" rx="${rx}" ry="${ry}" transform="translate(${x} ${y}) rotate(${turn})"/>`;
/** A leaf and its middle rib. */
const ribbed = (d, colour, along, width = 1.3) => shape(d, colour) + line(along, 'ground', width);
/** One pad of the prickly pear with its thorns. */
const pad = (x, y, rx, ry, turn, colour) => oval(x, y, rx, ry, turn, colour) + line([[0, -0.55], [-0.42, -0.2], [0.42, -0.2], [0, 0.08], [-0.38, 0.42], [0.38, 0.42]].map(([u, v]) => `M${spot(x, y, turn, u * rx - 1.3, v * ry)}L${spot(x, y, turn, u * rx + 1.3, v * ry)}M${spot(x, y, turn, u * rx, v * ry - 1.3)}L${spot(x, y, turn, u * rx, v * ry + 1.3)}`).join(''), 'ground', 1);
/** A pot, a bowl or a nursery bag on the rack. */
function pot(x, wide, high, colour, kind) {
  const [foot, half, small] = [-121, wide / 2, wide * 0.36];
  if (kind === 'bag') return shape(`M${x - half} ${foot - high}l${wide / 6} 3l${wide / 6} -4l${wide / 6} 4l${wide / 6} -4l${wide / 6} 4l${wide / 6} -3L${x + half - 1.5} ${foot}H${x - half + 1.5}Z`, colour);
  if (kind === 'bowl') return shape(`M${x - half} ${foot - high}H${x + half}Q${x + half} ${foot - high * 0.25} ${x + small * 0.8} ${foot}H${x - small * 0.8}Q${x - half} ${foot - high * 0.25} ${x - half} ${foot - high}Z`, colour);
  return shape(`M${x - half + 2} ${foot - high + 8}H${x + half - 2}L${x + small} ${foot}H${x - small}Z`, colour) + shape(`M${x - half} ${foot - high}H${x + half}V${foot - high + 8.5}H${x - half}Z`, colour);
}

/** The whole drawing. `grow` makes the plants at the back taller, for formats with more height. */
function load({ plate, grow = 1 }) {
  const s = [];
  // Far away and on top, lost in the dark
  s.push(shape(palm(30, -170, 250 * grow, 20, 92, 19, 0.29 / grow) + palm(-20, -170, 236 * grow, -12, -62, 18, 0.3 / grow), 'night-green flat'), line(rib(30, -170, 250 * grow, 20, 92) + rib(-20, -170, 236 * grow, -12, -62), 'night-green', 2.2));
  s.push(ribbed(banana(6, -160, 252 * grow, 36, 5, 26, [0.24, 0.4, 0.53, 0.66, 0.8], [0.32, 0.47, 0.6, 0.74]), 'green', rib(6, -160, 246 * grow, 5, 26), 2));
  s.push(shape(fan(-92, -214, 92, -34, 1), 'ground'), shape(fan(-92, -214, 88, -34), 'night-green'), line('M-92 -214Q-60 -180 -52 -140', 'night-green', 3.4));
  // In our headlamp
  for (const [turn, long, half, bend] of [[34, 196, 30, 54], [-22, 176, 27, -34]]) s.push(ribbed(banana(6, -148, long, half, turn, bend), 'lit-green', rib(6, -148, long * 0.97, turn, bend), 1.8));
  // The mirrors look out of the heap, and in the left one the rider looks at us
  s.push(line('M-78 -150Q-104 -176 -114 -206M90 -148Q110 -180 116 -206', 'dark', 4));
  for (const x of [-118, 120]) s.push(oval(x, -220, 24, 16.5, 0, 'dark'), `<ellipse class="light" cx="${x}" cy="-220" rx="20" ry="12.5"/>`);
  s.push(`<clipPath id="mirror"><ellipse cx="-118" cy="-220" rx="20.4" ry="12.9"/></clipPath><g clip-path="url(#mirror)"><g transform="rotate(-5 -118 -220)">
    <path class="skin" d="M-134 -230H-90V-204H-128Q-135 -216 -134 -230Z"/><path class="dark" d="M-140 -242H-90V-228Q-112 -223.5 -140 -227.5Z"/>
    ${[-121, -106.5].map((x) => `<ellipse class="light" cx="${x}" cy="-218" rx="5.2" ry="4"/><circle class="dark" cx="${x + 1.6}" cy="-217.8" r="2.5"/>`).join('')}</g></g><ellipse class="line" stroke="var(--dark)" stroke-width="2" cx="-118" cy="-220" rx="20.4" ry="12.9"/>`);
  for (const [x, y, turn, long, colour] of [[-70, -168, -100, 58, 'green'], [-68, -186, 34, 52, 'green'], [-70, -178, -64, 66, 'lit-green'], [-68, -196, -30, 62, 'green'], [-68, -206, 6, 58, 'lit-green'], [-72, -160, -124, 46, 'lit-green']]) s.push(ribbed(leaf(x, y, long, long * 0.29, turn, 0, 0.5), colour, rib(x, y, long * 0.9, turn)));
  for (const [x, long, half, bend, turn, colour] of [[-46, 78, 9, -10, -15, 'green'], [-34, 116, 10.5, -4, -5, 'lit-green'], [-26, 88, 9, 4, 6, 'green'], [-18, 62, 8, 8, 17, 'lit-green']]) s.push(shape(leaf(x, -146, long, half, turn, bend, 0.3), colour));
  for (const [x, y, rx, ry, turn, colour] of [[74, -196, 13, 19, 34, 'green'], [30, -194, 12.5, 19, -30, 'green'], [52, -168, 16, 25, 4, 'lit-green'], [57, -212, 13.5, 21, 8, 'lit-green'], [86, -222, 10.5, 15, 22, 'lit-green']]) s.push(pad(x, y, rx, ry, turn, colour));
  for (const [x, y, turn] of [[20, -212, -32], [29, -215, -18], [60, -234, 8], [69, -231, 24], [91, -238, 20]]) s.push(oval(x, y, 3.6, 5.4, turn, 'red'));
  s.push(line('M84 -150Q104 -168 112 -140Q118 -112 108 -84', 'green', 2.4));
  for (const [x, y, size, turn, colour] of [[92, -158, 17, 60, 'lit-green'], [106, -152, 17, -38, 'green'], [113, -138, 17, 40, 'lit-green'], [115, -120, 16, -28, 'green'], [113, -104, 15, 34, 'lit-green'], [109, -88, 13, -4, 'green']]) s.push(shape(heart(x, y, size, turn), colour));
  // In the tail light
  s.push(pot(-72, 36, 36, 'night-red'), pot(-33, 36, 30, 'red', 'bag'), pot(6, 38, 38, 'red'), pot(47, 40, 26, 'red', 'bowl'), pot(86, 32, 34, 'night-red'));
  // Of the motorbike the night leaves only what is lit or light: rack, lamp, plate, feet
  s.push('<path class="dark" d="M-98 -121.5H106V-114H-98ZM-40 -115H40L33 -84H-33Z"/><path class="lamp" d="M-29 -109H29Q33.5 -109 32.5 -104L30.5 -96Q29.5 -92 25 -92H-25Q-29.5 -92 -30.5 -96L-32.5 -104Q-33.5 -109 -29 -109Z"/>');
  s.push(line('M-36 -101H-50M36 -101H50', 'dark', 4), ...[-57, 57].map((x) => `<ellipse class="amber" cx="${x}" cy="-101" rx="9.5" ry="7.5"/>`));
  s.push('<rect class="dark" x="-13" y="-70" width="26" height="70" rx="12"/>', line('M-13 -36L0 -30L13 -36M-13 -26L0 -20L13 -26M-13 -16L0 -10L13 -16', 'tread', 1.6), line('M-86 -53H86', 'dark', 3.6));
  for (const side of [-1, 1]) s.push(`<g transform="scale(${side} 1)"><path class="skin" d="M66 -114H84L80 -72Q80 -67 86 -66L103 -62.5Q108 -61 107.5 -57H66Q63.5 -62 66.5 -70Z"/><path class="dark" d="M62 -57.5H110V-54Q110 -52 108 -52H64Q62 -52 62 -54ZM84 -58L93 -65.5L97 -64.5L101 -58Z"/></g>`);
  s.push('<rect class="light" x="-58" y="-87" width="116" height="52" rx="4.5"/><rect class="line" stroke="var(--dark)" stroke-width="1.4" x="-54.8" y="-83.8" width="109.6" height="45.6" rx="2.6"/><circle class="dark" cx="-46" cy="-76.5" r="1.9"/><circle class="dark" cx="46" cy="-76.5" r="1.9"/>');
  s.push(`<text class="plate en" style="font-size:10px" y="-72">${plate[0]}</text><text class="plate" style="font-size:19px" y="-50.5">${plate[1]}</text>`);
  return s.join('\n');
}
