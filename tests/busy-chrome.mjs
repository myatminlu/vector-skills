#!/usr/bin/env node
// Chrome on a machine with too much to do: some of its pictures are wrong. Set as CHROME_PATH it drives the real one:
//   REAL_CHROME  the browser
//   WRONG        which pictures: 1,4 are the first and the fourth, every:2 is every second one, beyond is every one of more than the window shows
//   WRONG_BY     x,y: how far away from the right place such a picture is taken; 100000,0 (the default) gives an empty one
//   WRONG_OF     exact: counts only pictures to hand over or to look at, not those made in a hurry to measure something
import { spawn } from 'node:child_process';
import net from 'node:net';

const { REAL_CHROME, WRONG, WRONG_BY = '100000,0', WRONG_OF } = process.env;
const every = Number(WRONG.match(/^every:(\d+)$/)?.[1]);
const numbers = every ? [] : WRONG.split(',').map(Number);
const [right, down] = WRONG_BY.split(',').map(Number);

const chrome = spawn(REAL_CHROME, process.argv.slice(2), { stdio: ['ignore', 'ignore', 'inherit', 'pipe', 'pipe'] });
const [, , , orders, answers] = chrome.stdio;
const views = new Map(); // the size of each page
let count = 0;
let rest = Buffer.alloc(0);

function change({ method, params, sessionId }) {
  if (method === 'Emulation.setDeviceMetricsOverride') views.set(sessionId, params);
  if (method !== 'Page.captureScreenshot' || (WRONG_OF === 'exact' && params.optimizeForSpeed)) return false;
  count += 1;
  if (WRONG === 'beyond' ? !params.captureBeyondViewport : every ? count % every : !numbers.includes(count)) return false;
  const { x, y, width, height, scale } = { x: 0, y: 0, scale: 1, ...views.get(sessionId), ...params.clip };
  params.clip = { x: x + right, y: y + down, width, height, scale };
  return true;
}

// No streams of node:fs: a file that waits for more would keep this program alive when the browser has gone.
new net.Socket({ fd: 3, writable: false }).on('data', (chunk) => {
  rest = Buffer.concat([rest, chunk]);
  for (let end = rest.indexOf(0); end !== -1; end = rest.indexOf(0)) {
    const order = rest.subarray(0, end + 1);
    rest = rest.subarray(end + 1);
    const message = JSON.parse(order.subarray(0, -1).toString());
    orders.write(change(message) ? `${JSON.stringify(message)}\0` : order);
  }
}).on('end', () => orders.end());
orders.on('error', () => {}); // it has gone already
answers.pipe(new net.Socket({ fd: 4, readable: false }).on('error', () => {}));
chrome.on('exit', (code) => process.exit(code ?? 1));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => chrome.kill(signal));
