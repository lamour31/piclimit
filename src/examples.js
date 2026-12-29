// Draw the sample files only when requested. The seeded texture makes repeated trials comparable.
(() => {
  'use strict';

  globalThis.makeExamples = async function () {
    const canvas = document.createElement('canvas');
    const c = canvas.getContext('2d', {willReadFrequently: true});
    let seed = 554122;
    function rand() {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    }
    function reset(width) {
      canvas.width = width * 2;
      canvas.height = 1200;
      c.scale(2, 2);
    }
    function wash(y0, y1, ...colors) {
      const g = c.createLinearGradient(0, y0, 0, y1);
      colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
      return g;
    }
    function rect(color, x, y, w, h) {
      c.fillStyle = color;
      c.fillRect(x, y, w, h);
    }
    function oval(color, x, y, rx, ry = rx) {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    }
    function shape(color, ...points) {
      c.beginPath();
      for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
      c.closePath();
      c.fillStyle = color;
      c.fill();
    }
    function birds(x, y, count, color) {
      for (let i = 0; i < count; i++) {
        const w = rand() * 9 + 3;
        c.save();
        c.translate(x + rand() * 128, y + rand() * 70);
        c.rotate((rand() - 0.5) * 0.78);
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(-w, -w * 0.3);
        c.quadraticCurveTo(-w * 0.3, -w * 0.36, 0, 0);
        c.quadraticCurveTo(w * 0.28, -w * 0.42, w, -w * 0.4);
        c.quadraticCurveTo(w * 0.33, -w * 0.25, 0, w * 0.22);
        c.quadraticCurveTo(-w * 0.35, -w * 0.22, -w, -w * 0.3);
        c.fill();
        c.restore();
      }
    }
    function pine(color, x, y, h) {
      rect(color, x - h * 0.014, y - h * 0.92, h * 0.028, h * 0.92);
      for (let i = 0; i < 14; i++) {
        const t = i / 14;
        const z = y - h + t * h * 0.77;
        const w = (0.026 + t * 0.1) * h;
        shape(color, x, z, x - w * (0.5 + rand()), z + h * 0.16, x, z + h * 0.115,
          x + w * (0.5 + rand()), z + h * 0.17);
      }
    }
    function skyStreaks(x, y, width, color) {
      for (let i = 0; i < 60; i++) {
        const t = rand();
        const h = Math.sin(t * Math.PI) * rand() * width * 0.09;
        oval(color, x + width * t, y - h * rand(), rand() * width * 0.22, 0.2 + rand() * 1.7);
      }
    }
    async function finish(name, mime, grain) {
      const pixels = c.getImageData(0, 0, canvas.width, canvas.height);
      const data = pixels.data;
      for (let i = 0; i < data.length; i += 4) {
        const noise = Math.round((rand() - 0.5) * grain);
        data[i] += noise;
        data[i + 1] += noise;
        data[i + 2] += noise;
      }
      c.putImageData(pixels, 0, 0);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, 0.94));
      if (!blob) throw new Error('无法生成示例图片');
      return new File([blob], name, {type: mime});
    }

    function coast() {
      reset(900);
      rect(wash(0, 365, '#3174be', '#73c7e7', '#ffdaa1', '#ff9164'), 0, 0, 900, 365);
      oval(wash(137, 316, '#ffe49f', '#ff9b48', '#ff642c'), 574, 229, 92);
      skyStreaks(80, 85, 268, '#ffefdc44');
      skyStreaks(675, 117, 223, '#fff3dd55');
      skyStreaks(394, 253, 175, '#fff4d54f');
      skyStreaks(618, 286, 164, '#ffede455');
      birds(330, 101, 7, '#274572');
      shape('#aa8593', 420, 366, 520, 337, 554, 340, 610, 322, 636, 330, 726, 297, 900, 318, 900, 370);
      shape('#7285aa', 900, 234, 828, 273, 803, 269, 732, 316, 686, 320, 645, 350, 592, 366, 900, 367);
      shape('#41679a', 900, 296, 855, 321, 794, 332, 775, 350, 680, 367, 900, 367);
      shape('#617cad', 0, 165, 278, 212, 315, 209, 374, 256, 391, 257, 439, 325, 540, 367, 0, 367);
      shape('#32568b', 0, 143, 151, 128, 245, 203, 265, 197, 319, 276, 335, 280, 362, 332, 463, 373, 0, 374);
      rect(wash(365, 600, '#47bcda', '#087fb8', '#0c437c'), 0, 365, 900, 236);
      for (let i = 0; i < 1450; i++) {
        const t = rand();
        const x = rand() * 900;
        const y = 365 + t * 235;
        oval(i % 2 ? '#b2faef52' : '#104c8e65', x, y, 2 + rand() * (8 + 39 * t), 0.2 + rand() * t * 1.8);
      }
      for (let i = 0; i < 460; i++) {
        const t = rand();
        const x = 574 + (rand() - rand()) * (45 + 95 * t);
        oval(i % 3 ? '#ffd69bbb' : '#fff7ddd9', x, 365 + t * t * 200, 1 + rand() * 13, 0.25 + rand() * t * 1.3);
      }
      // The darker near headland is cut into facets by the last light.
      shape('#193a6c', 0, 63, 69, 96, 126, 170, 174, 181, 203, 237, 251, 240, 265, 308, 315, 343, 329, 393, 0, 429);
      shape('#2c5a8b', 0, 63, 69, 96, 126, 170, 174, 181, 203, 237, 133, 201, 105, 256, 76, 133);
      shape('#5775a2', 174, 181, 203, 237, 251, 240, 265, 308, 315, 343, 244, 328, 197, 264);
      shape('#142c58', 0, 219, 83, 253, 143, 339, 208, 347, 253, 405, 337, 413, 0, 465);
      for (let i = 0; i < 52; i++) {
        const x = rand() * 286;
        pine('#12315b', x, 288 + x * 0.47, (340 - x) * (0.07 + rand() * 0.25));
      }
      for (let i = 0; i < 90; i++) oval('#0d2950', rand() * 307, 404 + rand() * 33, 1 + rand() * 20, rand() * 5);
      for (let i = 0; i < 104; i++) {
        const t = rand();
        oval(i % 4 ? '#feeac692' : '#14265488', 574 + (rand() - rand()) * (62 - t * 36), 460 + t * 115, 2 + rand() * 11, rand() * 1.4);
      }
      rect('#163357', 580, 286, 2, 165);
      shape('#fff8e5', 578, 293, 578, 436, 500, 438, 522, 386);
      shape('#ffd291', 578, 293, 500, 438, 535, 432);
      shape('#fff9ec', 586, 320, 633, 431, 586, 439);
      shape('#ff7840', 580, 286, 552, 292, 580, 297);
      shape('#faf6e2', 495, 444, 642, 444, 625, 459, 515, 459);
      shape('#182e52', 505, 451, 634, 451, 625, 459, 515, 459);
      oval('#e1f4ebbd', 574, 460, 85, 1);
      shape('#0b2146', 0, 504, 58, 519, 93, 544, 154, 553, 244, 600, 0, 600);
      for (let i = 0; i < 21; i++) {
        const x = rand() * 162;
        pine('#0b2146', x, 538 + x * 0.35, (198 - x) * (0.3 + rand() * 0.73));
      }
    }

    function dunes() {
      reset(450);
      rect(wash(0, 343, '#763a6b', '#da7390', '#ffaa7b', '#ffe499'), 0, 0, 450, 600);
      for (let i = 0; i < 125; i++) oval('#ffeec3a6', 450 * rand(), 176 * rand(), rand() * 0.83);
      oval('#fff3bc', 118, 252, 56);
      skyStreaks(7, 169, 180, '#ffd6bd4d');
      skyStreaks(220, 209, 214, '#f9ac9555');
      function balloon(x, y, s, paint) {
        c.save();
        c.translate(x, y);
        c.scale(s, s);
        rect('#5c3545', -5, 57, 10, 7);
        shape('#723747', -7, 48, -6, 48, -3, 58, -4, 58);
        shape('#723747', 7, 48, 6, 48, 3, 58, 4, 58);
        for (let i = 0; i < 5; i++) {
          const w = [53, 48, 37, 24, 10][i];
          c.fillStyle = paint[i % 2];
          c.beginPath();
          c.moveTo(0, -38);
          c.bezierCurveTo(w, -38, w, 14, w * 0.13, 49);
          c.lineTo(-w * 0.13, 49);
          c.bezierCurveTo(-w, 14, -w, -38, 0, -38);
          c.fill();
        }
        c.fillStyle = '#83324965';
        c.beginPath();
        c.moveTo(1, -38);
        c.bezierCurveTo(53, -38, 53, 14, 7, 49);
        c.lineTo(-6, 49);
        c.bezierCurveTo(24, 20, 28, -29, 1, -38);
        c.fill();
        rect('#6b2a38', -7, 47, 14, 4);
        c.restore();
      }
      balloon(311, 117, 1.32, ['#ff6643', '#fff1be']);
      balloon(226, 203, 0.44, ['#284366', '#ffcc98']);
      balloon(396, 226, 0.24, ['#78344a', '#ffd898']);
      shape('#da7251', 0, 320, 0, 245, 42, 267, 68, 270, 76, 282, 191, 308, 270, 290, 276, 274, 304, 268,
        319, 235, 338, 235, 345, 259, 395, 271, 427, 265, 450, 245, 450, 350);
      const hills = [
        [319, 0.014, 25, 1.1, '#ffa45e', '#df5c43'],
        [361, 0.012, 44, 3.4, '#ffc173', '#bb4343'],
        [409, 0.012, 43, 0, '#ff8b45', '#8e3650'],
        [474, 0.009, 69, 2.7, '#ffb45a', '#a93a44'],
        [567, 0.009, 83, -0.45, '#df5644', '#4b244b']
      ];
      for (const [y, freq, amp, phase, light, dark] of hills) {
        const ridge = x => y + Math.cos(x * freq + phase) * amp + Math.sin(x * freq * 2 + phase) * amp * 0.17;
        c.save();
        c.beginPath();
        c.moveTo(0, 601);
        for (let x = 0; x <= 450; x++) c.lineTo(x, ridge(x));
        c.lineTo(450, 601);
        c.clip();
        rect(wash(y - amp, y + amp + 45, light, dark), 0, 0, 450, 600);
        // Curve the boundary of the shaded face as it falls away from the crest.
        let crest = -1000;
        for (let x = -1000; x <= 1100; x++) {
          const z = ridge(x);
          if (z <= ridge(x - 1) && z < ridge(x + 1)) crest = x;
          if (z >= ridge(x - 1) && z > ridge(x + 1) && x > -20 && crest < 600) {
            const top = ridge(crest);
            c.fillStyle = wash(top, top + 180, dark, '#532344');
            c.beginPath();
            c.moveTo(crest, top);
            for (let u = crest; u <= x; u++) c.lineTo(u, ridge(u) + 0.64);
            c.quadraticCurveTo(x - 41, z + 120, crest - 150, z + 161);
            c.bezierCurveTo(crest - 180, top + 76, crest + 14, top + 31, crest, top);
            c.fill();
          }
        }
        for (let i = 0; i < 750; i++) {
          const x = 450 * rand();
          oval('#fed58640', x, ridge(x) + 84 * rand(), 0.3 + rand() * 1.8, 0.38);
        }
        c.restore();
      }
    }

    function alpine() {
      reset(800);
      rect(wash(0, 345, '#2e7394', '#a6dcd6', '#fcefcb'), 0, 0, 800, 355);
      skyStreaks(69, 96, 194, '#fff8e063');
      skyStreaks(492, 129, 305, '#fff5db50');
      shape('#6c9fab', 0, 117, 144, 203, 220, 151, 276, 176, 393, 85, 419, 116, 453, 139,
        546, 220, 591, 167, 637, 197, 762, 122, 800, 159, 800, 351, 0, 351);
      shape('#ffefd9', 177, 230, 283, 156, 311, 158, 386, 66, 402, 95, 420, 102, 455, 147,
        473, 151, 528, 215, 384, 185, 285, 207);
      shape('#3e7388', 386, 66, 402, 95, 420, 102, 455, 147, 473, 151, 528, 215, 550, 268,
        467, 254, 422, 176, 428, 213, 386, 143, 364, 187);
      shape('#57859a', 102, 284, 283, 156, 228, 222, 315, 176, 317, 190, 363, 139, 325, 219, 402, 177,
        466, 259, 620, 238, 800, 353, 0, 353);
      shape('#a6c2c4', 386, 66, 356, 146, 336, 162, 371, 103, 328, 148);
      shape('#d6e1d9', 389, 87, 441, 162, 417, 145);
      birds(485, 44, 5, '#245065');
      for (let band = 0; band < 3; band++) {
        const color = ['#407c81', '#205d67', '#153f4c'][band];
        const edge = x => Math.min(354, 308 + band * 43 - 159 * Math.pow(Math.abs(x - 415) / 413, 1.7)
          + Math.sin(x * 0.032 + band) * 9);
        for (let x = 0; x < 800; x += 2) {
          const y = edge(x);
          rect(color, x, y, 2.4, 359 - y);
          if (y < 353) pine(color, x, y + 5, (9 + band * 13) * (rand() + 0.6));
        }
      }
      for (let i = 0; i < 43; i++) {
        const x = rand() * 214;
        pine('#103442', x, 356, (240 - x) * (0.28 + rand() * 0.56));
      }
      for (let i = 0; i < 28; i++) {
        const x = 607 + rand() * 197;
        pine('#103442', x, 357, (x - 565) * (0.19 + rand() * 0.5));
      }
      for (let i = 0; i < 900; i++) {
        const x = 513 + rand() * 287;
        const h = (1 + Math.sin(x * 0.051) * 0.22) * Math.min(45, (x - 510) * 0.39);
        const y = 359 - rand() * h;
        oval(y > 340 ? '#a44029' : ['#ffb322', '#e26b22', '#f88a23'][i % 3], x, y, rand() * 7 + 1);
      }
      rect('#133644', 0, 357, 800, 4);
      // Reflect the finished mountains, then break their outline into ripples.
      c.save();
      c.translate(0, 720);
      c.scale(1, -1);
      c.drawImage(canvas, 0, 0, 800, 600);
      c.restore();
      rect(wash(360, 600, '#2c8c9f22', '#097a81ad', '#06485df2'), 0, 360, 800, 241);
      for (let i = 0; i < 1384; i++) {
        const t = rand();
        oval(i % 3 ? '#fff1c332' : '#0c43577c', rand() * 800, 360 + t * t * 240, rand() * (8 + t * 33), 0.18 + t * rand());
      }
      oval('#073e4c', 302, 483, 98, 3);
      shape('#ff662d', 211, 460, 255, 467, 346, 467, 393, 458, 366, 480, 241, 480);
      shape('#701f21', 223, 468, 265, 475, 354, 474, 383, 466, 363, 481, 244, 481);
      shape('#fff3c5', 211, 460, 255, 467, 346, 467, 393, 458, 389, 462, 347, 470, 255, 470, 215, 464);
      for (let i = 0; i < 52; i++) oval('#f0733290', 240 + rand() * 125, 485 + rand() * 11, 2 + rand() * 13, 0.58);
    }

    coast();
    const sea = await finish('海湾落日.jpg', 'image/jpeg', 25);
    dunes();
    const sand = await finish('沙丘漫游.png', 'image/png', 5);
    alpine();
    const lake = await finish('雪峰倒影.jpg', 'image/jpeg', 24);
    canvas.width = canvas.height = 0;
    return [sea, sand, lake];
  };
})();
