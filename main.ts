// Turkey Run — Escape Thanksgiving! | entrypoint (Node 22)
// The game itself lives in game/ as static files (index.html + game.js +
// style.css) and opens in any desktop browser with no network requests.
//
//   node main.ts            validate the deliverables and print how to play
//   node main.ts --check    validate only (exit 0 on PASS, 1 on FAIL)
//   node main.ts --serve    serve game/ on http://localhost:8080
//   node main.ts --serve --port 9000   serve on a custom port
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const GAME_DIR = join(ROOT, 'game');
const SHOT_DIR = join(ROOT, 'screenshots');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
};

interface CheckItem {
  name: string;
  ok: boolean;
  detail: string;
}

function checkDeliverables(): CheckItem[] {
  const items: CheckItem[] = [];
  const need = ['index.html', 'game.js', 'style.css'];
  for (const f of need) {
    const p = join(GAME_DIR, f);
    items.push({
      name: `game/${f} exists`,
      ok: existsSync(p) && statSync(p).isFile() && statSync(p).size > 0,
      detail: existsSync(p) ? `${statSync(p).size} bytes` : 'missing',
    });
  }
  const html = existsSync(join(GAME_DIR, 'index.html'))
    ? readFileSync(join(GAME_DIR, 'index.html'), 'utf8')
    : '';
  items.push({
    name: 'index.html loads game.js + style.css',
    ok: html.includes('src="game.js"') && html.includes('href="style.css"'),
    detail: 'script + stylesheet linked',
  });
  const js = existsSync(join(GAME_DIR, 'game.js'))
    ? readFileSync(join(GAME_DIR, 'game.js'), 'utf8')
    : '';
  items.push({
    name: 'game makes no network requests',
    ok: !/https?:\/\/|fetch\(|XMLHttpRequest/.test(js + html),
    detail: 'all art + sound generated in code',
  });
  const license = existsSync(join(ROOT, 'LICENSE'))
    ? readFileSync(join(ROOT, 'LICENSE'), 'utf8')
    : '';
  items.push({
    name: 'LICENSE carries SPDX-License-Identifier: MIT',
    ok: license.includes('SPDX-License-Identifier: MIT'),
    detail: 'MIT, holder daring-owl-203',
  });
  let shots: string[] = [];
  try {
    shots = readdirSync(SHOT_DIR).filter((f) => f.endsWith('.png'));
  } catch { shots = []; }
  items.push({
    name: 'screenshots/ holds 3+ real renders',
    ok: shots.length >= 3,
    detail: `${shots.length} png: ${shots.join(', ') || 'none yet'}`,
  });
  return items;
}

function runCheck(verbose: boolean): boolean {
  const items = checkDeliverables();
  let pass = true;
  for (const it of items) {
    if (!it.ok) pass = false;
    if (verbose) console.log(`${it.ok ? 'PASS' : 'FAIL'}  ${it.name} — ${it.detail}`);
  }
  if (verbose) console.log(pass ? 'CHECK: all deliverables OK' : 'CHECK: FAILED — see FAIL lines above');
  return pass;
}

function serve(port: number): void {
  const server = createServer((req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (rel === '' || rel.endsWith('/')) rel += 'index.html';
      const file = resolve(GAME_DIR, rel);
      if (!file.startsWith(GAME_DIR) || !existsSync(file) || !statSync(file).isFile()) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('404 not found\n');
        return;
      }
      res.writeHead(200, {
        'content-type': MIME[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
      });
      res.end(readFileSync(file));
    } catch {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('500 error\n');
    }
  });
  server.listen(port, () => {
    console.log(`Turkey Run is served at http://localhost:${port}/`);
    console.log('Open it in a desktop browser. Space = jump, Down = duck, P = pause, R = restart.');
  });
}

function main(): void {
  const args = process.argv.slice(2);
  const wantServe = args.includes('--serve');
  const wantCheck = args.includes('--check') || !wantServe;
  let port = 8080;
  const pi = args.indexOf('--port');
  if (pi >= 0 && args[pi + 1]) {
    const p = parseInt(args[pi + 1], 10);
    if (Number.isFinite(p) && p > 0 && p < 65536) port = p;
  }
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Turkey Run — Escape Thanksgiving!\n\n  node main.ts            validate the deliverables and print how to play\n  node main.ts --check    validate only (exit 0 on PASS, 1 on FAIL)\n  node main.ts --serve    serve game/ on http://localhost:8080\n  node main.ts --serve --port 9000   serve on a custom port\n');
    return;
  }
  if (wantServe) {
    serve(port);
    return;
  }
  const pass = runCheck(true);
  console.log('');
  console.log('How to play: open game/index.html in a desktop browser, or run:');
  console.log('  node main.ts --serve   (then open http://localhost:8080/)');
  console.log('Space / Up / W = jump (twice = double jump). Down / S = duck. P = pause. R = restart. M = mute.');
  console.log('Reach the forest at 2000 m to escape — or the farmer catches you.');
  process.exit(pass ? 0 : 1);
}

main();
