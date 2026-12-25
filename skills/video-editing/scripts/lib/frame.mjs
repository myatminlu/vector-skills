/**
 * How a recording stands in a frame of another shape. `keep` names what has to be seen whole, as [left, top, right, bottom]
 * in shares of the recording; size and place follow from it, from where the captions stand and from what the app covers.
 *
 *   coveredBy(1080, 1920, 'reel')                              → { top: 0.14, bottom: 0.35, … }, null for a wide film
 *   framed({ width: 1920, height: 1080 }, [0.2, 0.1, 0.5, 0.7], 1080, 1920) → { fit: 'extend', zoom: 0.9, focus: [0.35, 0.5] }
 */
import fs from 'node:fs';

const { targets } = JSON.parse(fs.readFileSync(new URL('../../assets/targets.json', import.meta.url), 'utf8'));

/** Our own rule: a recording that is enlarged further than this looks soft beside others on a phone. */
export const LARGEST = 1.8;
export const isTall = (width, height) => height > width * 1.2;
export const isWide = (width, height) => width > height * 1.2;

/** What the app lays over an upright film, as shares of the frame. Without a platform the strictest of all. */
export const coveredBy = (width, height, purpose) => (isTall(width, height) ? targets[purpose]?.covered ?? targets.vertical.covered : null);

/** Size of the caption letters in pixels: 78 at 1080 × 1920, 60 at 1920 × 1080. */
export const lettersOf = (width, height) => Math.round(isTall(width, height) ? width * 0.072 : Math.min(width, height) * 0.056);
/** Height of so many caption lines, in even pixels. `line` = 1.32 of the letters, 1.62 where signs stand above and below them. */
export const linesHigh = (lines, size, line = 1.32) => Math.ceil(((lines * line + 0.5) * size) / 2) * 2;
/** Where captions stand, at the top or the bottom of what the app leaves free: { top, bottom } in pixels. covered = null: a wide film. */
export function bandOf(place, high, height, covered) {
  const [above, below] = covered ? [covered.top + 0.008, covered.bottom + 0.008] : [0.07, 0.07];
  const top = place === 'top' ? above * height : (1 - below) * height - high;
  const even = Math.max(0, Math.round(top / 2) * 2);
  return { top: even, bottom: even + high };
}

/**
 * Size and place of a recording for what has to be seen: { fit, zoom, focus }. zoom 1 covers the frame. "extend" = the
 * recording does not reach every edge of the frame, and its wall or table is continued there. In an upright film `keep` begins
 * below the captions and ends above what the app covers, as far as that goes. zoom = closer or wider than this: 1.15 gives a
 * second size of the same take. boxed = the frame is a box on the picture: no captions and no app in it.
 */
export function framed(video, keep, width, height, { purpose, zoom = 1, boxed = false } = {}) {
  const [left, top, right, bottom] = keep;
  const cover = Math.max(width / video.width, height / video.height);
  const middle = [(left + right) / 2, (top + bottom) / 2];
  // Only a recording that is wider than the frame has too little height for it.
  if (video.width / video.height < (width / height) * 1.1) return { fit: 'fill', zoom: Math.max(1, zoom), focus: middle };
  const covered = boxed ? null : coveredBy(width, height, purpose);
  const high = video.height * (bottom - top);
  const begin = covered ? bandOf('top', linesHigh(2, lettersOf(width, height)), height, covered).bottom + 0.01 * height : 0.04 * height;
  const end = (covered ? 1 - covered.bottom : 0.96) * height;
  const largest = Math.min(covered ? LARGEST : cover, (0.96 * width) / (video.width * (right - left)));
  /** Upper edge of the recording when `keep` begins right below the captions; lower down where the bottom of the frame would stay empty. */
  const under = (size) => Math.max(begin - size * video.height * top, height - size * video.height);
  let [size, edge] = [0, 0];
  // A body leaves the picture at the bottom, so that edge is the last one to be continued.
  for (const low of [end, end + 0.05 * height, end + 0.1 * height]) {
    const fits = Math.min(largest, (low - begin) / high);
    if (!size && fits * video.height * (1 - bottom) >= height - low) [size, edge] = [fits, under(fits)];
  }
  if (!size) {
    const whole = Math.min(largest, (height - begin) / (video.height * (1 - top)));
    if (bottom > 0.97 || under(whole) + whole * video.height * middle[1] <= end) [size, edge] = [whole, under(whole)];
    else { size = Math.min(largest, (end + 0.05 * height - begin) / high); edge = (begin + end + 0.05 * height) / 2 - size * video.height * middle[1]; }
  }
  // Closer: the upper edge of `keep` stays where it is, so nobody loses the hair.
  edge += size * video.height * top * (1 - zoom);
  size *= zoom;
  const tall = size * video.height;
  return { fit: edge > 1 || edge + tall < height - 1 ? 'extend' : 'fill', zoom: size / cover, focus: [middle[0], Math.min(1, Math.max(0, (height / 2 - edge) / tall))] };
}
