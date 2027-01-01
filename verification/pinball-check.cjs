// Run with the site's verification server, or set PREVIEW_URL for a deployed build.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const base = (process.env.PREVIEW_URL || 'http://127.0.0.1:8771').replace(/\/$/, '');
const output = process.env.VERIFICATION_OUTPUT;
const menu = '/demo-arcade/view/';
const tables = [
  { id: 'future-trauma', title: 'Future Trauma Pinball', state: '__table', players: 4, instantLaunch: true },
  { id: 'sloth-busters', title: 'Sloth Busters Pinball', state: '__table', players: 4 },
  { id: 'first-action-hero', title: 'First Action Hero Pinball', state: '__table', players: 4 },
  { id: 'family-dude', title: 'Family Dude Pinball', state: '__dude', players: 4 },
  { id: 'world-pup-soccer-1994', title: 'World Pup Soccer 1994', state: '__pup', players: 4 },
  { id: 'the-atoms-family', title: 'The Atoms Family Pinball', state: '__atoms', players: 4 },
  { id: 'america-park', title: 'America Park Pinball', state: '__ap', players: 4 },
  { id: 'slothball', title: 'SlothBall', state: '__sb' },
];

async function check(page) {
  const errors = [], loads = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  page.on('request', request => {
    if (request.resourceType() === 'document' && request.url().startsWith(base + '/games/')) loads.push(request.url());
  });
  page.setDefaultTimeout(60000);
  const route = pathname => page.waitForFunction(p => location.pathname === p && document.documentElement.dataset.routing === 'ready', pathname);
  const screenshot = name => output && page.screenshot({ path: path.join(output, name + '.png') });
  const frame = page.locator('#demo-arcade-panel iframe');
  const grid = page.locator('.demo-game-grid');
  const tiles = page.locator('button.demo-game-tile');
  await page.goto(base + menu);
  await route(menu);
  const tileCount = 3 + tables.length;
  const lastTwoRowsStart = Math.max(0, Math.ceil(tileCount / 3) - 2) * 3;
  assert.equal(await tiles.count(), tileCount);
  await tiles.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
  const measureTiles = () => tiles.evaluateAll(items => items.map(tile => {
    const rect = tile.getBoundingClientRect();
    const panel = tile.closest('#demo-arcade-panel').getBoundingClientRect();
    const img = tile.querySelector('img');
    return {
      x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      visible: rect.left >= panel.left && rect.right <= panel.right && rect.top >= panel.top && rect.bottom <= panel.bottom,
      fit: getComputedStyle(img).objectFit,
      landscape: tile.classList.contains('landscape'),
      originalIsWide: img.naturalWidth > img.naturalHeight,
    };
  }));
  for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await grid.evaluate(el => { el.scrollTop = 0; });
    const boxes = await measureTiles();
    assert(boxes.slice(0, 6).every(box => box.visible), 'Top two rows fit the monitor');
    for (const box of boxes) {
      assert(box.height >= 44);
      assert(Math.abs(box.width - box.height) < 1, 'Each tile is square');
      assert(Math.abs(box.width - boxes[0].width) < 1, 'All games have the same tile size');
      assert.equal(box.fit, 'contain', 'The whole poster fits without distortion');
      assert.equal(box.landscape, box.originalIsWide, 'Only landscape artwork needs a backdrop');
    }
    for (let start = 0; start < boxes.length; start += 3) {
      const row = boxes.slice(start, start + 3);
      if (start) assert(row[0].y > boxes[start - 1].y + boxes[start - 1].height);
      const last = row.at(-1);
      assert(Math.abs(row[0].x + last.x + last.width - width) < 1, 'Row centered');
      for (let i = 1; i < row.length; i++) {
        assert.equal(row[i].y, row[0].y);
        assert(row[i].x > row[i - 1].x + row[i - 1].width, 'Tiles do not overlap');
      }
    }
    await screenshot('demo-arcade-' + width);
    const cabinet = await grid.boundingBox();
    await grid.hover();
    await page.mouse.wheel(0, height * 2);
    await page.waitForFunction(el => el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1,
      await grid.elementHandle(), { timeout: 5000 });
    assert.deepEqual(await grid.boundingBox(), cabinet, 'Scrolling stays inside the monitor');
    assert((await measureTiles()).slice(lastTwoRowsStart).every(box => box.visible), 'Last two rows fit after scrolling');
    await screenshot('demo-pinball-' + width);
    console.log(tileCount, 'games in three columns, last two rows visible after scrolling at', width, height);
  }
  assert.deepEqual(loads, [], 'Game files load only on selection');
  await page.getByRole('button', { name: 'Scroll to first games' }).click();
  assert.equal(await grid.evaluate(el => el.scrollTop), 0);
  await page.getByRole('button', { name: 'Scroll to more games' }).click();
  assert((await measureTiles()).slice(lastTwoRowsStart).every(box => box.visible), 'Arrow reaches the last two rows');

  for (const { id, title, state, players, instantLaunch } of tables) {
    const url = menu + id + '/';
    for (const entry of [url, url + 'fullscreen/']) {
      const response = await page.request.get(base + entry);
      assert.equal(response.status(), 200);
      assert.match(await response.text(), /route-bootstrap\.js/);
    }
    const tile = page.getByRole('button', { name: 'Play ' + title, exact: true });
    await tile.scrollIntoViewIfNeeded();
    const before = await grid.evaluate(el => el.scrollTop);
    await tile.click();
    await route(url);
    const game = await (await frame.elementHandle()).contentFrame();
    await game.waitForURL(base + '/games/' + id + '/');
    await game.waitForFunction(() => window.__ready && !document.querySelector('#load'), null, { polling: 200 });
    assert(await game.evaluate(() => document.hasFocus()));
    await screenshot(id + '-cabinet');
    await page.keyboard.press('Enter');
    await game.waitForFunction(key => window[key].game.mode === 'play', state);
    if (players) {
      for (let i = 1; i < players; i++) await page.keyboard.press('Enter');
      assert.equal(await game.evaluate(key => window[key].game.players.length, state), players);
    }
    await page.locator('.demo-game-expand').click();
    await route(url + 'fullscreen/');
    await game.waitForFunction(() => innerWidth === 1440 && innerHeight === 900 && document.hasFocus());
    const back = page.locator('.demo-game-collapse');
    const score = await game.locator('#dmd').boundingBox();
    assert((await back.boundingBox()).x > score.x + score.width, 'Back clears score');
    const settings = game.locator('#menu');
    assert(await settings.isHidden(), 'Expanding the table should not pause play');
    await page.keyboard.press('Escape');
    const fps = game.locator('#fpsSel');
    await fps.waitFor();
    const original = await fps.inputValue();
    for (const mode of ['balanced', 'saver', 'max']) {
      await fps.selectOption(mode);
      assert.equal(await game.evaluate(key => window[key].cfg.fps, state), mode);
    }
    await fps.selectOption(original);
    await game.getByRole('button', { name: 'Resume' }).click();
    await fps.waitFor({ state: 'hidden' });
    // Some tables enter play before the first ball is served to the plunger.
    await game.waitForFunction(key => window[key].world.balls.some(ball =>
      !ball.held && ball.y < 150 && Math.abs(ball.vy) < 10), state, { timeout: 10000 });
    const waitForLaunch = () => game.waitForFunction(key =>
      window[key].world.balls.some(ball => !ball.held && ball.y > 300), state, { timeout: 10000 });
    if (instantLaunch) {
      // After a pause the launch button must rearm before it can fire on keydown.
      await game.waitForFunction(key => !window[key].game.rod, state, { timeout: 10000 });
      await page.keyboard.down('Space');
      await waitForLaunch();
      await page.keyboard.up('Space');
    } else {
      await page.keyboard.down('Space');
      await game.waitForFunction(key => window[key].world.plunger.pull > 0.6, state, { timeout: 10000 });
      await page.keyboard.up('Space');
      await waitForLaunch();
    }
    for (const [index, key] of ['ArrowLeft', 'ArrowRight'].entries()) {
      // The physics loop consumes queued inputs and holds short presses for at least 25 ms.
      const waitForFlipper = on => game.waitForFunction(
        ([s, i, expected]) => window[s].world.flippers[i].on === expected,
        [state, index, on], { timeout: 5000 },
      );
      await page.keyboard.down(key);
      await waitForFlipper(true);
      await page.keyboard.up(key);
      await waitForFlipper(false);
    }
    await screenshot(id + '-fullscreen');
    await back.click();
    await route(url);
    assert(await game.evaluate(key => document.hasFocus() && window[key].game.mode === 'play', state));
    assert(await settings.isHidden(), 'Collapsing the table should not pause play');
    await page.locator('.demo-games-back').focus();
    await settings.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(loads.filter(load => load === game.url()).length, 1);
    await page.locator('.demo-games-back').click();
    await route(menu);
    assert.equal(await frame.count(), 0);
    assert.equal(await tiles.count(), tileCount);
    assert(await tile.evaluate(el => document.activeElement === el), 'Focus returns to the selected game');
    assert(Math.abs(await grid.evaluate(el => el.scrollTop) - before) <= 1, 'Menu keeps its scroll position');
    console.log(title, 'passed start, fullscreen, frame rate, resume, launch, flippers, collapse, return');
  }
  assert.deepEqual(errors, []);
}

(async () => {
  if (output) fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await check(page);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
