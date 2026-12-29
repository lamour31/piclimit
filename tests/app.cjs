'use strict';

// End-to-end checks for the one-file distribution. Build index.html first.
const { before, after, beforeEach, afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const sharp = require('sharp');
const JSZip = require('jszip');
const launch = require('./browser.cjs');

const entry = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
const items = '#list .item';
const ok = '#list .item:is(.ok, :has(.ok))';
const bad = '#list .item:is(.bad, :has(.bad))';
let browser, page, errors, requests, landscape, portrait;

async function jpeg(width, height, seed) {
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
}

function photo(name, buffer = landscape) {
  return { name, mimeType: 'image/jpeg', buffer };
}

before(async () => {
  landscape = await jpeg(768, 480, 42);
  portrait = await jpeg(480, 768, 11);
  assert.ok(landscape.length > 200000 && portrait.length > 200000);
  browser = await launch();
});

after(async () => { await browser?.close(); });

beforeEach(async () => {
  errors = [];
  requests = [];
  page = await browser.newPage({ acceptDownloads: true, offline: true, serviceWorkers: 'block' });
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('websocket', ws => requests.push(ws.url()));
  // Only observe this document. Edge opens its own downloads-hub page on save.
  page.on('request', req => {
    if (req.url() !== entry && !/^(blob:|data:)/.test(req.url())) requests.push(req.url());
  });
  await page.goto(entry);
});

afterEach(async () => {
  await page?.close();
  assert.deepEqual(errors, [], 'unhandled browser errors');
  assert.deepEqual(requests, [], 'the portable page must not depend on other files or network resources');
});

async function rowCount(selector, n) {
  await page.waitForFunction(({ selector, n }) => document.querySelectorAll(selector).length === n,
    { selector, n });
}

async function run(successes) {
  await page.locator('#run').click();
  await rowCount(ok, successes);
  await page.locator('#download:enabled').waitFor();
}

async function assertUnavailable(selector) {
  const control = page.locator(selector);
  assert.ok(await control.isHidden() || await control.isDisabled(), selector + ' must be unavailable');
}

async function download() {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download').click()
  ]);
  assert.equal(await file.failure(), null);
  return { name: file.suggestedFilename(), buffer: await readFile(await file.path()) };
}

// Check the downloaded data instead of using the size and format shown by the app.
async function verifyImage({ name, buffer }, limit) {
  assert.ok(buffer.length > 0 && buffer.length < limit,
    name + ': ' + buffer.length + ' B must be strictly below ' + limit + ' B');
  const image = sharp(buffer, { failOn: 'error' });
  const { format } = await image.metadata();
  const ext = { jpeg: '.jpg', png: '.png', webp: '.webp' }[format];
  assert.equal(path.extname(name).toLowerCase(), ext);
  const { info } = await image.raw().toBuffer({ resolveWithObject: true });
  assert.ok(info.width > 0 && info.height > 0);
  return { name, width: info.width, height: info.height };
}

async function verifyZip(count, limit) {
  const archive = await download();
  assert.match(archive.name, /\.zip$/i);
  const zip = await JSZip.loadAsync(archive.buffer, { checkCRC32: true });
  const entries = Object.values(zip.files);
  assert.equal(entries.length, count);
  assert.equal(new Set(entries.map(e => e.name.toLowerCase())).size, count);
  return Promise.all(entries.map(async e => {
    assert.ok(!e.dir);
    assert.doesNotMatch(e.name, /[/\\]/);
    return verifyImage({ name: e.name, buffer: await e.async('nodebuffer') }, limit);
  }));
}

async function preview() {
  await page.locator(ok).first().locator('.preview').click();
  await page.locator('#viewer[open]').waitFor();
  for (const id of ['#before', '#after']) {
    const img = page.locator('#viewer ' + id);
    await img.waitFor();
    await img.evaluate(el => el.decode());
  }
  await page.locator('#slider').press('End');
  assert.equal(await page.inputValue('#slider'), '100');
  assert.equal(await page.locator('#stage').evaluate(el => el.style.getPropertyValue('--x')), '100%');
  await page.keyboard.press('Escape');
  await page.locator('#viewer').waitFor({ state: 'hidden' });
}

test('three demo files work offline, open in the preview and download in one ZIP', async () => {
  assert.equal(await page.inputValue('#limit'), '200');
  assert.equal(await page.inputValue('#unit'), 'KB');
  await page.locator('#demo').click();
  await rowCount(items, 3);
  await run(3);
  await preview();
  await verifyZip(3, 200000);
  await page.locator('#clear').click();
  await rowCount(items, 0);
  await assertUnavailable('#download');
});

test('two same-name files survive a damaged file and remain distinct in the ZIP', async () => {
  await page.locator('#files').setInputFiles([
    photo('旅途.jpg'), photo('损坏.jpg', Buffer.from('not a jpeg')), photo('旅途.jpg', portrait)
  ]);
  await rowCount(items, 3);
  await page.locator('#limit').fill('48');
  await run(2);
  await rowCount(bad, 1);
  assert.match(await page.locator(bad).innerText(), /损坏/);
  const results = await verifyZip(2, 48000);
  assert.ok(results.every(item => item.name.includes('旅途')));
  assert.ok(results.some(item => item.width > item.height));
  assert.ok(results.some(item => item.width < item.height));
});

test('dropping and pasting files adds both to the same queue without touching the system clipboard', async () => {
  for (const type of ['drop', 'paste']) {
    const accepted = await page.evaluate(async type => {
      const canvas = document.createElement('canvas');
      canvas.width = type === 'drop' ? 100 : 200;
      canvas.height = 80;
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      const files = new DataTransfer();
      files.items.add(new File([blob], type + '.png', { type: 'image/png' }));
      const event = type === 'drop'
        ? new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true })
        : new ClipboardEvent('paste', { clipboardData: files, bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    }, type);
    assert.ok(accepted);
    await rowCount(items, type === 'drop' ? 1 : 2);
    await page.locator('#run:enabled').waitFor();
  }
  await run(2);
  const results = await verifyZip(2, 200000);
  assert.deepEqual(results.map(r => r.width).sort((a, b) => a - b), [100, 200]);
});

test('single image downloads directly, stale results are disabled and reset restores defaults', async () => {
  await page.locator('#files').setInputFiles(photo('海边.jpg'));
  await rowCount(items, 1);
  await page.locator('#unit').selectOption('MB');
  await page.locator('#limit').fill('1');
  await run(1);
  const original = await download();
  await verifyImage(original, 1000000);
  assert.ok(original.buffer.equals(landscape), 'already small source should pass through unchanged');
  await page.locator('#unit').selectOption('KB');
  await assertUnavailable('#download');
  await page.locator('#limit').fill('32');
  await assertUnavailable('#download');
  await run(1);
  await verifyImage(await download(), 32000);
  await page.locator('#reset').click();
  assert.equal(await page.inputValue('#limit'), '200');
  assert.equal(await page.inputValue('#unit'), 'KB');
  await assertUnavailable('#download');
});

test('a fixed-size PNG that cannot fit can be retried at a custom edge length', async () => {
  await page.locator('#files').setInputFiles(photo('缩放.jpg'));
  await rowCount(items, 1);
  await page.locator('[data-fmt="png"]').click();
  await page.locator('#resize').uncheck();
  await page.locator('#limit').fill('64');
  await page.locator('#run').click();
  await rowCount(bad, 1);
  await assertUnavailable('#download');
  await page.locator('#edge').selectOption('custom');
  await page.locator('#custom').fill('120');
  await run(1);
  const result = await verifyImage(await download(), 64000);
  assert.match(result.name, /\.png$/i);
  assert.deepEqual([result.width, result.height], [120, 75]);
});

test('cancel during compression and retry without adding files again', async () => {
  const batch = Array.from({ length: 6 }, (_, i) => photo(i + '.jpg', i % 2 ? portrait : landscape));
  await page.locator('#files').setInputFiles(batch);
  await rowCount(items, batch.length);
  await page.locator('#limit').fill('40');
  await page.locator('#run').click();
  await page.locator('#cancel').click();
  await page.locator('#run:enabled').waitFor();
  await assertUnavailable('#cancel');
  assert.ok(await page.locator(ok).count() < batch.length, 'cancellation must stop the batch early');
  await run(batch.length);
  await verifyZip(batch.length, 40000);
});

test('a retained translucent image looks the same on both sides of the comparison', async () => {
  const buffer = await sharp({ create: {width:512,height:512,channels:4,
    background:{r:225,g:15,b:35,alpha:0.5}} }).png().toBuffer();
  await page.locator('#files').setInputFiles({name:'glass.png',mimeType:'image/png',buffer});
  await rowCount(items,1);
  await run(1);
  await page.locator('.preview').click();
  await page.locator('#after').evaluate(el => el.decode());
  const {data,info} = await sharp(await page.locator('#stage').screenshot()).raw().toBuffer({resolveWithObject:true});
  // Offsets differ by a multiple of the 18px checkerboard tile.
  const sample = delta => {
    const offset = (Math.floor(info.height/2)*info.width + Math.floor(info.width/2) + delta) * info.channels;
    return data.subarray(offset,offset+3);
  };
  assert.deepEqual(sample(-90),sample(90));
});

test('mixed fixed-size PNG results allow retry and export only the successful file', async () => {
  const small = await sharp(portrait).resize(20).jpeg().toBuffer();
  await page.locator('#files').setInputFiles([photo('small.jpg',small),photo('large.jpg')]);
  await rowCount(items,2);
  await page.locator('[data-fmt="png"]').click();
  await page.locator('#resize').uncheck();
  await page.locator('#limit').fill('20');
  await run(1);
  await rowCount(bad,1);
  const success = await verifyImage(await download(),20000);
  assert.match(success.name,/^small.*\.png$/);
  assert.ok(await page.locator('#run').isVisible());
  await page.locator('#resize').check();
  await run(2);
  await verifyZip(2,20000);
});

test('narrow mobile viewport fits empty, queued and finished states with a long filename', async () => {
  await page.setViewportSize({ width: 375, height: 812 });
  async function fits() {
    const { width, content } = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      content: Math.max(document.body.scrollWidth, document.documentElement.scrollWidth)
    }));
    assert.ok(content <= width, 'content width ' + content + ' exceeds ' + width);
  }
  await fits();
  await page.locator('#files').setInputFiles(photo('远山和河流'.repeat(12) + '.jpg'));
  await rowCount(items, 1);
  await fits();
  await run(1);
  await fits();
  await preview();
  await verifyImage(await download(), 200000);
});
