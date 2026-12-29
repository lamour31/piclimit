'use strict';

// Node 22.2+ (zlib.crc32), sharp, playwright. Runs entirely offline, without user files.
const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const zlib = require('node:zlib');
const sharp = require('sharp');
const launch = require('./browser.cjs');

let browser, page;
const fixtures = {};

// Build real grayscale PNGs, including a two-frame APNG. A 40 MP limit test
// needs only a compressed blank plane, not a 160 MB decoded RGBA bitmap.
function uint32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(name, ...parts) {
  const body = Buffer.concat([Buffer.from(name), ...parts]);
  return Buffer.concat([uint32(body.length - 4), body, uint32(zlib.crc32(body))]);
}

function grayPng(w, h, animated = false) {
  const plane = Buffer.alloc((w + 1) * h);
  const data = zlib.deflateSync(plane);
  const control = seq => chunk('fcTL', uint32(seq), uint32(w), uint32(h),
    Buffer.alloc(8), Buffer.from([0, 1, 0, 5, 0, 0]));
  const result = [
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', uint32(w), uint32(h), Buffer.from([8, 0, 0, 0, 0]))
  ];
  if (animated) result.push(chunk('acTL', uint32(2), uint32(0)), control(0));
  result.push(chunk('IDAT', data));
  if (animated) {
    plane[1] = 255;
    result.push(control(1), chunk('fdAT', uint32(2), zlib.deflateSync(plane)));
  }
  result.push(chunk('IEND'));
  return Buffer.concat(result);
}

async function buildFixtures() {
  let seed = 42;
  const randomByte = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 24;
  const rgb = Buffer.alloc(512 * 320 * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = randomByte();
  const raw = { width: 512, height: 320, channels: 3 };
  fixtures['noise.png'] = await sharp(rgb, { raw }).png().toBuffer();
  fixtures['noise.jpg'] = await sharp(rgb, { raw }).jpeg({ quality: 95 }).toBuffer();

  const rgba = Buffer.alloc(320 * 160 * 4);
  for (let i = 0; i < 320 * 160; i++) {
    const x = i % 320;
    rgba.set([230, 25, 30, x < 100 ? 0 : x < 200 ? 128 : 255], i * 4);
  }
  // Keep the samples flat but add detail to force a useful size reduction.
  for (let i = 0; i < 320 * 32; i++) rgba[i * 4 + 1] = randomByte();
  const alpha = sharp(rgba, { raw: { width: 320, height: 160, channels: 4 } });
  fixtures['alpha.png'] = await alpha.clone().png().toBuffer();
  fixtures['alpha.webp'] = await alpha.clone().webp({ lossless: true }).toBuffer();

  const bars = Buffer.alloc(240 * 120 * 3);
  for (let i = 0; i < 240 * 120; i++) bars[i * 3 + (i % 240 < 120 ? 0 : 2)] = 255;
  fixtures['rotated.jpg'] = await sharp(bars, { raw: { width: 240, height: 120, channels: 3 } })
    .withMetadata({ orientation: 6 }).jpeg().toBuffer();
  fixtures['animated.png'] = grayPng(8, 8, true);
  fixtures['animated.webp'] = await sharp(Buffer.alloc(32).fill(255, 16), {
    raw: { width: 2, height: 4, channels: 4, pageHeight: 2 }
  }).webp({ loop: 0, delay: [200, 200] }).toBuffer();
  assert.equal((await sharp(fixtures['animated.webp']).metadata()).pages, 2);
  fixtures['wide.png'] = grayPng(16385, 1);
  fixtures['max-edge.png'] = await sharp({ create: {
    width: 16384, height: 8, channels: 4, background: { r: 220, g: 60, b: 20, alpha: 0.5 }
  } }).png({ compressionLevel: 0 }).toBuffer();
  fixtures['large.png'] = grayPng(6400, 6300);
  fixtures['broken.png'] = fixtures['alpha.png'].subarray(0, 33);
  fixtures['wrong.jpg'] = Buffer.from('This is not a photograph.');
}

before(async () => {
  await buildFixtures();
  browser = await launch();
  page = await browser.newPage({ offline: true });
  await page.addScriptTag({ path: path.resolve(__dirname, '../src/engine.js') });
  await page.evaluate(data => {
    if (!window.ImageEngine?.inspect || !window.ImageEngine?.compress) throw Error('ImageEngine not loaded');
    window.samples = {};
    for (const [name, base64] of Object.entries(data)) {
      const type = 'image/' + name.split('.').pop().replace('jpg', 'jpeg');
      const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      samples[name] = new File([bytes], name, { type });
    }
    const pad = new Blob([new Uint8Array(1000000)]);
    const parts = [samples['alpha.png'], ...Array(50).fill(pad)];
    samples['heavy.png'] = new File([new Blob(parts).slice(0, 50000001)], 'heavy.png', { type: 'image/png' });
    window.serialize = async blob => {
      if (!(blob instanceof Blob)) throw Error('Expected image Blob');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192)
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return { base64: btoa(binary), size: blob.size, type: blob.type };
    };
  }, Object.fromEntries(Object.entries(fixtures).map(([k, v]) => [k, v.toString('base64')])));
});

after(async () => { await browser?.close(); });

// Decode the actual exported bytes independently of Edge and the engine metadata.
async function decode(output) {
  const bytes = Buffer.from(output.base64, 'base64');
  assert.equal(bytes.length, output.size);
  assert.ok(bytes.length > 0);
  const image = sharp(bytes, { failOn: 'error' });
  const meta = await image.metadata();
  assert.equal(output.type, 'image/' + meta.format);
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  function sample(x, y) {
    const offset = 4 * (Math.floor(y * info.height) * info.width + Math.floor(x * info.width));
    return Array.from(data.subarray(offset, offset + 4));
  }
  return { bytes, sample, width: info.width, height: info.height };
}

async function inspect(name) {
  const result = await page.evaluate(async key => {
    const { width, height, mime, thumbnail } = await ImageEngine.inspect(samples[key]);
    return { width, height, mime, preview: await serialize(thumbnail) };
  }, name);
  const preview = await decode(result.preview);
  assert.ok(Math.max(preview.width, preview.height) <= 160);
  return { ...result, preview };
}

async function compress(name, opts) {
  const options = { format: 'auto', maxEdge: 0, allowResize: true, ...opts };
  const result = await page.evaluate(async ({ name, options }) => {
    const controller = new AbortController();
    if (options.aborted) controller.abort();
    const { blob, width, height, mime, kept } = await ImageEngine.compress(
      samples[name], { ...options, signal: controller.signal }, () => {}
    );
    return { width, height, mime, kept, ...await serialize(blob) };
  }, { name, options });
  assert.ok(result.size < options.limit, result.size + ' B must be strictly below ' + options.limit + ' B');
  const decoded = await decode(result);
  assert.equal(result.type, result.mime);
  assert.deepEqual([result.width, result.height], [decoded.width, decoded.height]);
  if (options.format !== 'auto') assert.equal(result.mime, 'image/' + options.format);
  if (options.maxEdge) assert.ok(Math.max(result.width, result.height) <= options.maxEdge);
  return { ...decoded, ...result };
}

function assertOrientation(image) {
  assert.equal(image.height, 2 * image.width);
  const top = image.sample(0.5, 0.25), bottom = image.sample(0.5, 0.75);
  assert.ok(top[0] > 220 && top[2] < 35, 'red at top');
  assert.ok(bottom[2] > 220 && bottom[0] < 35, 'blue at bottom');
}

for (const [name, width, height, mime] of [
  ['noise.jpg', 512, 320, 'image/jpeg'],
  ['alpha.png', 320, 160, 'image/png'],
  ['alpha.webp', 320, 160, 'image/webp']
]) {
  test('inspect and keep exact bytes under limit: ' + name, async () => {
    const info = await inspect(name);
    assert.deepEqual([info.width, info.height, info.mime], [width, height, mime]);
    const result = await compress(name, { limit: fixtures[name].length + 1 });
    assert.equal(result.kept, true);
    assert.deepEqual(result.bytes, fixtures[name]);
  });
}

test('EXIF orientation 6 applies to preview and resized JPEG exactly once', async () => {
  const info = await inspect('rotated.jpg');
  assert.deepEqual([info.width, info.height], [120, 240]);
  assertOrientation(info.preview);
  const output = await compress('rotated.jpg', { limit: 50000, format: 'jpeg', maxEdge: 120, allowResize: false });
  assert.equal(output.height, 120);
  assertOrientation(output);
});

test('a file exactly equal to the byte limit cannot pass through', async () => {
  const output = await compress('noise.jpg', { limit: fixtures['noise.jpg'].length });
  assert.equal(output.kept, false);
});

test('JPEG reduces quality without resizing when resizing is disabled', async () => {
  const output = await compress('noise.jpg', { limit: 55000, format: 'jpeg', allowResize: false });
  assert.deepEqual([output.width, output.height], [512, 320]);
});

test('auto observes maxEdge even for an already small file', async () => {
  const output = await compress('noise.jpg', { limit: 1000000, maxEdge: 128, allowResize: false });
  assert.equal(output.kept, false);
  assert.deepEqual([output.width, output.height], [128, 80]);
});

test('auto preserves transparent, translucent and opaque regions as WebP', async () => {
  const limit = 7000;
  assert.ok(fixtures['alpha.png'].length > limit);
  const output = await compress('alpha.png', { limit });
  assert.equal(output.mime, 'image/webp');
  assert.equal(output.sample(0.15, 0.5)[3], 0);
  assert.ok(Math.abs(output.sample(0.5, 0.5)[3] - 128) <= 2);
  assert.equal(output.sample(0.85, 0.5)[3], 255);
});

test('forced JPEG flattens transparency onto white and preserves solid red', async () => {
  const output = await compress('alpha.webp', { limit: 100000, format: 'jpeg' });
  assert.ok(output.sample(0.15, 0.5).slice(0, 3).every(c => c >= 245));
  const red = output.sample(0.85, 0.5);
  assert.ok(red[0] > 200 && red[1] < 50 && red[2] < 50);
});

test('PNG reaches a tight byte limit by downsizing, with the original aspect ratio', async () => {
  const output = await compress('noise.png', { limit: 12000, format: 'png' });
  assert.ok(output.width < 512);
  assert.ok(Math.abs(output.height - output.width * 320 / 512) <= 1);
});

test('PNG with fixed dimensions fails clearly instead of returning oversized output', async () => {
  await assert.rejects(page.evaluate(() => ImageEngine.compress(samples['noise.png'],
    { format: 'png', limit: 12000, maxEdge: 0, allowResize: false }, () => {})), /无法达标|尺寸|上限/);
});

test('fixed-size PNG has identical pixels and cannot be exported at its exact byte limit', async () => {
  const opts = { format: 'png', limit: 1000000, allowResize: false };
  const output = await compress('noise.png', opts);
  const pixels = buf => sharp(buf).removeAlpha().raw().toBuffer();
  assert.deepEqual(await pixels(output.bytes), await pixels(fixtures['noise.png']));
  await assert.rejects(page.evaluate(options => ImageEngine.compress(samples['noise.png'], options),
    { ...opts, limit: output.size }), /无法达标|尺寸|上限/);
});

test('pre-aborted requests propagate cancellation', async () => {
  await assert.rejects(compress('noise.jpg', { limit: 10000, aborted: true }), /abort|cancel|取消|中止/i);
});

test('cancelling an inspection returns AbortError and leaves the file reusable', async () => {
  const error = await page.evaluate(async () => {
    const controller = new AbortController();
    const pending = ImageEngine.inspect(samples['max-edge.png'], controller.signal);
    controller.abort();
    return pending.then(() => 'unexpected success', e => e.name);
  });
  assert.equal(error, 'AbortError');
  assert.equal((await inspect('max-edge.png')).width, 16384);
});

for (const format of ['webp', 'auto']) {
  test(format + ' refuses silent 16384 px WebP cropping, or resizes with permission', async () => {
    const opts = { limit: 10000, format, allowResize: false };
    assert.ok(fixtures['max-edge.png'].length > opts.limit);
    await assert.rejects(compress('max-edge.png', opts), /WebP.*16383/);
    const output = await compress('max-edge.png', { ...opts, allowResize: true });
    assert.equal(output.mime, 'image/webp');
    assert.deepEqual([output.width, output.height], [16383, 8]);
    assert.ok(Math.abs(output.sample(0.5, 0.5)[3] - 128) <= 2);
  });
}

test('cancel during the quality search, then retry the same file as WebP', async () => {
  await assert.rejects(page.evaluate(() => {
    const controller = new AbortController();
    return ImageEngine.compress(samples['noise.jpg'],
      { format: 'webp', limit: 50000, signal: controller.signal },
      progress => { if (progress > 0.1 && progress < 1) controller.abort(); });
  }), /abort|cancel|取消|中止/i);
  const output = await compress('noise.jpg', { format: 'webp', limit: 50000 });
  assert.equal(output.kept, false);
});

for (const [name, reason] of [
  ['animated.png', /动图/], ['animated.webp', /动图/],
  ['broken.png', /损坏|不完整/], ['wrong.jpg', /支持|损坏/],
  ['wide.png', /16384|像素/], ['large.png', /4000|像素/], ['heavy.png', /50 MB/]
]) {
  test('inspect rejects ' + name, async () => {
    await assert.rejects(page.evaluate(key => ImageEngine.inspect(samples[key]), name), reason);
  });
}
