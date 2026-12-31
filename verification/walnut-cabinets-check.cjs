// Run with the local server and Playwright on NODE_PATH. No screenshots unless requested.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:8771/';
const output = process.env.VERIFICATION_OUTPUT;
const ready = page => page.waitForFunction(() => window.arcadeDebug &&
  document.documentElement.dataset.routing === 'ready' && !arcadeDebug.state.zoomTransition);

async function check(page, width) {
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('.glb')) requests.push(url.pathname);
  });
  await page.goto(base + '?debug=1');
  await ready(page);
  const result = await page.evaluate(() => {
    const { models, screens, state } = arcadeDebug;
    return {
      failed: state.failed,
      cabinets: models.map(mount => {
        const root = mount.children[0], index = mount.userData.cabinetIndex;
        const parts = root.getObjectByName('Cabinet_Static').children;
        const byName = name => parts.find(mesh => mesh.material.name === name);
        const front = parts.find(mesh => Array.isArray(mesh.material));
        const left = byName('Left original wood grain');
        const right = byName('Right original wood grain');
        let width = 0;
        for (const mesh of parts) {
          const a = mesh.geometry.attributes.position;
          for (let i = 0; i < a.count; i++) width = Math.max(width, Math.abs(a.getX(i)));
        }
        return {
          id: mount.name, width,
          screen: screens.get(index).display.name,
          grille: !!root.getObjectByName('Marquee_Speaker_Grille'),
          cracked: !!byName('Fine glass fracture detail'),
          left: left.material.map.uuid, right: right.material.map.uuid,
          deck: front?.material[1].map.uuid,
          originalFront: !!byName('Front master artwork'),
        };
      }),
    };
  });
  assert.deepEqual(result.failed, []);
  assert.equal(requests.length, 9);
  assert.equal(new Set(requests).size, 9);
  assert.equal(result.cabinets.length, 9);
  const donor = result.cabinets.find(m => m.id === 'new-stuff');
  for (const m of result.cabinets) {
    const damaged = m.id === 'contact-us';
    assert.equal(m.screen, 'Screen_Display');
    assert.equal(m.grille, !damaged, m.id);
    assert.equal(m.cracked, damaged, m.id);
    assert.equal(m.originalFront, damaged, m.id);
    if (damaged) {
      assert.notEqual(m.left, donor.left);
      assert.notEqual(m.right, donor.right);
    } else {
      assert.ok(m.width < .383, 'No side speaker geometry on ' + m.id);
      assert.equal(m.left, donor.left);
      assert.equal(m.right, donor.right);
      assert.equal(m.deck, donor.left);
    }
  }
  const shot = async name => {
    if (output) await page.screenshot({ path: path.join(output, name + '-' + width + '.png') });
  };
  await shot('carousel');
  for (let i = 1; i <= 9; i++) {
    const expected = (11 - i) % 9;
    await page.locator('#arcade').press('ArrowLeft');
    await page.waitForFunction(n => arcadeDebug.state.active === n &&
      Math.abs(arcadeDebug.state.target - arcadeDebug.state.angle) < .00015, expected);
    if (expected === 0) await shot('about');
    if (expected === 7) await shot('coming');
    if (expected === 8 || expected === 2) {
      await page.locator('#arcade').press('Enter');
      await page.waitForFunction(() => arcadeDebug.state.view === 'intro' && !arcadeDebug.state.zoomTransition);
      assert.equal(await page.evaluate(() => arcadeDebug.state.active), expected);
      await page.locator('#screen-return').click();
      await page.waitForFunction(() => arcadeDebug.state.view === 'carousel' && !arcadeDebug.state.zoomTransition);
    }
  }
  assert.deepEqual(errors, []);
  console.log(width + 'px: eight walnut cabinets, original Contact Us, nine unique requests, rotation and zoom passed');
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
      try { await check(page, width); } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
