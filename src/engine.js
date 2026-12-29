(() => {
  'use strict';

  const JPEG = 'image/jpeg', PNG = 'image/png', WEBP = 'image/webp';
  const WEBP_MAX_EDGE = 16383;
  const types = {jpeg: JPEG, png: PNG, webp: WEBP};
  const headers = new WeakMap();
  const fail = message => { throw new Error(message); };
  const invalid = () => fail('图片不完整或已损坏');
  const animated = () => fail('暂不支持动图，请先导出静态图片');
  const abortError = () => new DOMException('已取消', 'AbortError');
  function check(signal) {
    if (signal?.aborted) throw abortError();
  }

  function checkedSize(width, height) {
    if (!width || !height) invalid();
    if (Math.max(width, height) > 16384 || width * height > 40000000) {
      fail('图片过大，最长边限 16384 像素，最多 4000 万像素');
    }
    return {width, height};
  }

  // Check dimensions before allocating a decoded bitmap. A browser decoder alone
  // would silently use the first frame of an animated PNG or WebP.
  function readHeader(buffer) {
    const bytes = new Uint8Array(buffer), view = new DataView(buffer);
    const end = bytes.length;
    const tag = i => String.fromCharCode(bytes[i], bytes[i+1], bytes[i+2], bytes[i+3]);
    if (end < 12) invalid();
    if (view.getUint16(0) === 0xffd8 && bytes[2] === 0xff) {
      let dimensions, p = 2;
      while (p < end - 1) {
        if (bytes[p++] !== 0xff) invalid();
        while (bytes[p] === 0xff) p++;
        const marker = bytes[p++];
        if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        if (p + 2 > end || marker === 0xd9) invalid();
        const len = view.getUint16(p);
        if (len < 2 || p + len > end) invalid();
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          if (len < 8 || dimensions) invalid();
          dimensions = checkedSize(view.getUint16(p + 5), view.getUint16(p + 3));
        }
        p += len;
        if (marker === 0xda) {
          if (!dimensions) invalid();
          // Some cameras append metadata or a second gain map after EOI.
          for (let i = end - 1; i > p; --i) {
            if (bytes[i] === 0xd9 && bytes[i-1] === 0xff) return {...dimensions, mime: JPEG};
          }
          invalid();
        }
      }
      invalid();
    }
    if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
      if (end < 33 || tag(12) !== 'IHDR' || view.getUint32(8) !== 13) invalid();
      const dimensions = checkedSize(view.getUint32(16), view.getUint32(20));
      let alpha = bytes[25] === 4 || bytes[25] === 6, data = false;
      for (let p = 33; p + 12 <= end;) {
        const len = view.getUint32(p), chunk = tag(p + 4);
        if (p + len + 12 > end || chunk === 'IHDR') invalid();
        if (chunk === 'acTL' || chunk === 'fcTL' || chunk === 'fdAT') animated();
        if (chunk === 'tRNS') alpha = true;
        if (chunk === 'IDAT' && len) data = true;
        if (chunk === 'IEND') {
          if (len || !data) invalid();
          return {...dimensions, mime: PNG, alpha};
        }
        p += len + 12;
      }
      invalid();
    }
    if (tag(0) === 'RIFF' && tag(8) === 'WEBP') {
      const stop = view.getUint32(4, true) + 8;
      if (stop > end) invalid();
      const u24 = i => bytes[i] | bytes[i+1] << 8 | bytes[i+2] << 16;
      let dimensions, extended, alpha = false, p = 12;
      while (p + 8 <= stop) {
        const chunk = tag(p), len = view.getUint32(p + 4, true);
        p += 8;
        if (p + len > stop) invalid();
        if (chunk === 'ANIM' || chunk === 'ANMF') animated();
        if (chunk === 'VP8X') {
          if (len !== 10 || extended) invalid();
          if (bytes[p] & 2) animated();
          alpha = !!(bytes[p] & 16);
          extended = checkedSize(u24(p + 4) + 1, u24(p + 7) + 1);
        } else if (chunk === 'VP8 ') {
          if (len < 10 || dimensions || u24(p + 3) !== 0x2a019d) invalid();
          dimensions = checkedSize(view.getUint16(p+6, true) & 16383, view.getUint16(p+8, true) & 16383);
        } else if (chunk === 'VP8L') {
          if (len < 5 || dimensions || bytes[p] !== 0x2f) invalid();
          const bits = view.getUint32(p + 1, true);
          dimensions = checkedSize((bits & 16383) + 1, ((bits >>> 14) & 16383) + 1);
          alpha = true; // The VP8L alpha hint is optional.
        } else if (chunk === 'ALPH') alpha = true;
        p += len + (len & 1);
      }
      if (p !== stop || !dimensions || (extended &&
          (extended.width !== dimensions.width || extended.height !== dimensions.height))) invalid();
      return {...dimensions, mime: WEBP, alpha};
    }
    fail('仅支持静态 JPG、PNG 和 WebP 图片');
  }

  // Native decoders and encoders cannot be interrupted. Reject immediately on
  // cancellation, and release a bitmap even if the operation finishes later.
  function cancellable(promise, signal) {
    if (!signal) return promise;
    return new Promise((resolve, reject) => {
      const cancel = () => reject(abortError());
      signal.addEventListener('abort', cancel, {once: true});
      promise.then(result => {
        signal.removeEventListener('abort', cancel);
        if (signal.aborted) {
          result?.close?.();
          cancel();
        } else resolve(result);
      }, error => {
        signal.removeEventListener('abort', cancel);
        reject(error);
      });
    });
  }

  async function decode(file, signal) {
    check(signal);
    if (!(file instanceof Blob) || !file.size) fail('文件为空或无法读取');
    if (file.size > 50000000) fail('单张图片不能超过 50 MB');
    let header = headers.get(file);
    if (!header) {
      const buffer = await cancellable(file.arrayBuffer(), signal).catch(() => {
        check(signal);
        fail('无法读取图片，请重新选择');
      });
      check(signal);
      header = readHeader(buffer);
      headers.set(file, header);
    }
    const source = file.type === header.mime ? file : file.slice(0, file.size, header.mime);
    let image;
    try {
      image = await cancellable(createImageBitmap(source, {imageOrientation: 'from-image'}), signal);
      check(signal);
      // The decoded width and height include any EXIF rotation.
      checkedSize(image.width, image.height);
      if (image.width * image.height !== header.width * header.height) invalid();
      return {image, source, header};
    } catch {
      image?.close();
      check(signal);
      fail('无法解码，请检查图片是否损坏');
    }
  }

  function fit(image, edge) {
    const scale = Math.min(1, edge / Math.max(image.width, image.height));
    return {
      width: Math.max(1, Math.round(image.width * scale)),
      height: Math.max(1, Math.round(image.height * scale))
    };
  }

  function draw(canvas, image, edge, white) {
    const {width, height} = fit(image, edge);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) fail('内存不足，请减少图片尺寸');
    if (white) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, width, height);
    return {width, height};
  }

  // Edge embeds a full sRGB profile even in tiny WebP icons. These bytes are
  // redundant for our default sRGB canvas (the WebP default is also sRGB).
  // Only modify our own encoder output, never an imported file or its profile.
  async function compactIcon(blob) {
    if (blob.size < 46 || blob.size > 2048) return blob;
    const data = new DataView(await blob.slice(0, 38).arrayBuffer());
    if (data.getUint32(12) !== 0x56503858 || data.getUint32(16, true) !== 10 ||
        !(data.getUint8(20) & 32) || data.getUint32(30) !== 0x49434350) return blob;
    const size = data.getUint32(34, true);
    const offset = 38 + size + (size & 1);
    if (offset + 8 >= blob.size) return blob;
    const flags = data.getUint8(20) & ~32;
    const header = flags ? 30 : 12;
    data.setUint8(20, flags);
    data.setUint32(4, header + blob.size - offset - 8, true);
    return new Blob([data.buffer.slice(0, header), blob.slice(offset)], {type: WEBP});
  }

  async function encode(canvas, mime, quality, signal) {
    check(signal);
    const blob = await cancellable(new Promise(resolve => {
      canvas.toBlob(resolve, mime, quality == null ? undefined : quality / 100);
    }), signal);
    check(signal);
    if (!blob?.size) fail('编码失败，请减小图片尺寸后重试');
    if (blob.type !== mime) fail('浏览器不支持该输出格式，请使用新版 Edge 或 Chrome');
    return mime === WEBP ? compactIcon(blob) : blob;
  }

  async function inspect(file, signal) {
    const {image, header} = await decode(file, signal);
    const canvas = document.createElement('canvas');
    try {
      draw(canvas, image, 160, false);
      const thumbnail = await encode(canvas, PNG, null, signal);
      check(signal);
      return {width: image.width, height: image.height, mime: header.mime, thumbnail};
    } finally {
      canvas.width = 0;
      image.close();
    }
  }

  // Inspect real pixels, not just the presence of an alpha channel. Strips
  // avoid a second full-size RGBA copy of large source images.
  async function transparent(image, signal) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = Math.min(image.height, Math.max(1, Math.floor(1048576 / image.width)));
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) fail('内存不足，请减少图片尺寸');
    let tick = performance.now();
    try {
      for (let y = 0; y < image.height; y += canvas.height) {
        check(signal);
        const h = Math.min(image.height - y, canvas.height);
        ctx.clearRect(0, 0, image.width, h);
        ctx.drawImage(image, 0, y, image.width, h, 0, 0, image.width, h);
        const data = ctx.getImageData(0, 0, image.width, h).data;
        for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return true;
        if (performance.now() - tick > 24) {
          await new Promise(resolve => setTimeout(resolve, 0));
          tick = performance.now();
        }
      }
      return false;
    } finally {
      canvas.width = 0;
    }
  }

  async function compress(file, options = {}, onProgress) {
    const {limit, format = 'auto', maxEdge = 0, allowResize = true, signal} = options;
    check(signal);
    if (!Number.isSafeInteger(limit) || limit < 1) fail('请填写有效的体积上限');
    if (!Number.isSafeInteger(maxEdge) || maxEdge < 0) fail('最长边须为非负整数');
    if (format !== 'auto' && !Object.hasOwn(types, format)) fail('不支持的输出格式');
    const report = n => {
      onProgress?.(n);
      check(signal);
    };
    report(0);
    const {image, source, header} = await decode(file, signal);
    const canvas = document.createElement('canvas');
    try {
      report(0.06);
      const original = Math.max(image.width, image.height);
      const start = Math.min(original, maxEdge || original);
      const auto = format === 'auto';
      if (auto && start === original && file.size < limit) {
        report(1);
        return {blob: source, width: image.width, height: image.height,
          mime: header.mime, quality: null, kept: true};
      }
      // Every candidate is measured. Only encoded blobs below the strict byte
      // ceiling are eligible for export, including a browser's metadata overhead.
      const cap = auto ? Math.min(limit - 1, file.size) : limit - 1;
      let mime = types[format];
      if (auto) {
        // JPEG headers alone can exceed the entire budget for a small icon.
        if (header.alpha && header.transparent === undefined && cap >= 1024) {
          header.transparent = await transparent(image, signal);
        }
        mime = header.transparent || cap < 1024 ? WEBP : JPEG;
      }
      report(0.1);
      let count = 0, rendered = 0, dimensions;
      async function test(edge, quality) {
        check(signal);
        if (edge !== rendered) {
          dimensions = draw(canvas, image, edge, mime === JPEG);
          rendered = edge;
        }
        const blob = await encode(canvas, mime, quality, signal);
        report(0.1 + 0.86 * (1 - Math.pow(0.82, ++count)));
        return {blob, ...dimensions, mime, quality, kept: false};
      }

      // Prefer a readable quality floor over keeping pixels at the cost of
      // heavy JPEG artifacts. Never resample from a previous, smaller canvas.
      let edge = start, bad = 0, best;
      // Chromium silently crops a 16384 px canvas when encoding lossy WebP.
      // Resize proportionally first, or reject when dimensions must be exact.
      if (mime === WEBP && edge > WEBP_MAX_EDGE) {
        if (!allowResize) fail('WebP 最长边为 16383 像素，请允许缩小尺寸或更换格式');
        edge = WEBP_MAX_EDGE;
      }
      while (true) {
        const floor = mime === PNG ? null : (allowResize && edge > 1 ? 65 : 1);
        let trial = await test(edge, floor);
        // For flat graphics, switching codecs can preserve far more detail
        // than lowering the resolution to meet a very tight JPEG budget.
        if (auto && edge === start && edge <= WEBP_MAX_EDGE && mime === JPEG && trial.blob.size > cap &&
            (!allowResize || (header.mime !== JPEG && trial.blob.size > 1.4 * cap))) {
          mime = WEBP;
          const alternative = await test(edge, floor);
          if (alternative.blob.size < trial.blob.size) trial = alternative;
          else mime = JPEG;
        }
        if (trial.blob.size <= cap) {
          best = trial;
          break;
        }
        if (!allowResize || edge === 1) {
          if (auto && cap < limit - 1) fail('重新编码会变大，请选择指定格式或调整最长边');
          if (!allowResize) fail('当前尺寸无法达标，请允许缩小尺寸或调高上限');
          fail('体积上限太小，请调高后重试');
        }
        bad = edge;
        const ratio = Math.min(0.94, 0.97 * Math.sqrt(cap / trial.blob.size));
        edge = Math.max(1, Math.floor(edge * ratio));
      }

      // File size need not be proportional to area (especially with PNG).
      // Recover unnecessarily lost resolution, keeping a verified fallback.
      const tolerance = mime === PNG ? 0.01 : 0.12;
      while (bad && bad - edge > Math.max(1, edge * tolerance)) {
        const mid = Math.floor((bad + edge) / 2);
        const trial = await test(mid, mime === PNG ? null : 65);
        if (trial.blob.size <= cap) {
          edge = mid;
          best = trial;
        } else bad = mid;
      }

      if (mime !== PNG) {
        let low = best.quality + 1, high = 96;
        while (low <= high) {
          // If there is ample room, try the top setting directly.
          const quality = high === 96 && best.blob.size * 3 < cap ? high : (low + high) >> 1;
          const trial = await test(edge, quality);
          if (trial.blob.size <= cap) {
            best = trial;
            low = quality + 1;
          } else high = quality - 1;
        }
      }
      report(1);
      return best;
    } finally {
      canvas.width = 0;
      image.close();
    }
  }

  globalThis.ImageEngine = {inspect, compress};
})();
