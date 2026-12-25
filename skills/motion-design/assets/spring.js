/**
 * A spring for interfaces. It can be sent somewhere else at any moment and goes on from where it is and as fast as it is. That is
 * what a CSS transition cannot do: interrupted, it starts again from standing still.
 *
 *   import { finger, spring } from './spring.js';
 *   const y = spring({ value: 0, length: 0.4, bounce: 0, onChange: (v) => { sheet.style.translate = `0 ${v}px`; } });
 *   await y.to(300);              goes there; true when it has arrived, false when it was sent elsewhere on the way
 *   y.to(0, { speed: 1200 });     with a speed of its own, in units a second: what the finger had when it let go
 *   y.set(120);                   is there at once, for as long as a finger holds it
 *
 * length   seconds as felt: the same number as SwiftUI's duration and Motion's visualDuration
 * bounce   0 = comes to rest without going too far (the usual case), 0.15 = lively, 0.3 = playful
 * rest     how near is near enough, in the unit of the value: 0.25 for pixels, 0.002 for opacity or scale
 *
 * People who asked for less motion get the end at once. Show the change in another way then, for example with a short fade.
 */
export function spring({ value = 0, length = 0.4, bounce = 0, rest = 0.25, onChange = () => {} }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const state = { value, speed: 0, target: value };
  let frame = 0;
  let arrive = null;

  const stop = (arrived) => { cancelAnimationFrame(frame); frame = 0; arrive?.(arrived); arrive = null; };
  const show = (next, speed) => { state.value = next; state.speed = speed; onChange(next, speed); };

  return {
    get value() { return state.value; },
    get speed() { return state.speed; },
    get target() { return state.target; },
    get moving() { return frame !== 0; },

    set(next) { stop(false); state.target = next; show(next, 0); },

    to(target, how = {}) {
      stop(false);
      state.target = target;
      if (calm.matches) { show(target, 0); return Promise.resolve(true); }
      // The exact formula, not steps from frame to frame: it is the same at 60 and 120 Hz and cannot run wild after a pause.
      const w = (2 * Math.PI) / (how.length ?? length);
      const z = Math.min(1, Math.max(0.05, 1 - (how.bounce ?? bounce)));
      const x0 = state.value - target;
      const v0 = how.speed ?? state.speed;
      const wd = w * Math.sqrt(1 - z * z);
      const b = z === 1 ? v0 + w * x0 : (v0 + z * w * x0) / wd;
      const at = (t) => {
        const fade = Math.exp(-z * w * t);
        if (z === 1) return [fade * (x0 + b * t), fade * (b - w * (x0 + b * t))];
        const [cos, sin] = [Math.cos(wd * t), Math.sin(wd * t)];
        return [fade * (x0 * cos + b * sin), fade * ((b * wd - z * w * x0) * cos - (x0 * wd + z * w * b) * sin)];
      };
      const begin = document.timeline.currentTime; // the time of the frame that is on the screen now
      const step = (now) => {
        const [x, v] = at(Math.max(0, now - begin) / 1000);
        if (Math.abs(x) < rest && Math.abs(v) < rest * 40) { show(target, 0); stop(true); return; }
        show(target + x, v);
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
      return new Promise((resolve) => { arrive = resolve; });
    },
  };
}

/** Measures how fast a finger is. Give it every pointermove. Only the last 100 ms count, so a finger that rested before it let go throws nothing. */
export function finger() {
  let points = [];
  const recent = (time) => points.filter((point) => time - point.time < 100);
  return {
    add(value, time) { points = [...recent(time), { value, time }]; },
    speed(time) {
      const [first, last] = [recent(time)[0], recent(time).at(-1)];
      return first && last.time > first.time ? ((last.value - first.value) / (last.time - first.time)) * 1000 : 0;
    },
  };
}
