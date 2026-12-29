(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  $('offline').hidden = !['http:', 'https:'].includes(location.protocol);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const formats = {
    auto:'已达标的图片保留原图，透明图片保留透明背景。',
    jpeg:'适合照片。透明区域将填充为白色。',
    webp:'适合网页与透明图片，请确认目标网站支持 WebP。',
    png:'保留透明背景，无损编码。文件过大时需缩小尺寸。'
  };
  const typeName = mime => ({'image/jpeg':'JPG','image/webp':'WebP','image/png':'PNG'})[mime];
  const dims = obj => obj.width + ' × ' + obj.height;
  const exact = size => size.toLocaleString('zh-CN') + ' 字节';
  const bytes = n => n < 1000 ? n + ' B' : n < 1000000
    ? Math.floor(n/100)/10 + ' KB' : Math.floor(n/10000)/100 + ' MB';
  const sum = (items, size) => items.reduce((n, item) => n + size(item), 0);
  const queue = [];
  const maxCount = 100;
  let format = 'auto', task = null, lastSettings = '', toastTimer;
  function toast(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => $('toast').hidden = true, 4200);
  }

  function options() {
    const value = $('limit').valueAsNumber;
    const scale = $('unit').value === 'KB' ? 1000 : 1000000;
    const limit = Math.round(value * scale);
    const maxEdge = $('edge').value === 'custom' ? $('custom').valueAsNumber : Number($('edge').value);
    return {limit, maxEdge, format, allowResize:$('resize').checked};
  }

  function validation({limit,maxEdge}) {
    if (!Number.isInteger(limit) || limit < 1000 || limit > 50000000)
      return '大小上限应在 1 KB 到 50 MB 之间。';
    if (!Number.isInteger(maxEdge) || maxEdge < ($('edge').value === 'custom' ? 1 : 0) || maxEdge > 16384)
      return '请填写 1 到 16384 之间的整数像素值。';
    return '';
  }

  function syncSettings() {
    const settings = options();
    const key = JSON.stringify(settings);
    if (key !== lastSettings) {
      for (const item of queue) {
        if (!item.result && !item.error) continue;
        item.result = null;
        item.error = '';
        paint(item);
      }
    }
    lastSettings = key;
    $('customWrap').hidden = $('edge').value !== 'custom';
    $('hint').textContent = formats[format];
    for (const b of all('[data-kb]')) b.setAttribute('aria-pressed', b.dataset.kb * 1000 === settings.limit);
    for (const b of all('[data-fmt]')) b.setAttribute('aria-pressed', b.dataset.fmt === format);
    $('warning').textContent = validation(settings);
    $('warning').hidden = !$('warning').textContent;
    refresh();
  }

  for (const b of all('[data-kb]')) b.onclick = () => {
    const kb = Number(b.dataset.kb);
    $('unit').value = kb === 1000 ? 'MB' : 'KB';
    $('limit').value = kb === 1000 ? 1 : kb;
    syncSettings();
  };
  for (const b of all('[data-fmt]')) b.onclick = () => {
    format = b.dataset.fmt;
    syncSettings();
  };
  $('settings').oninput = syncSettings;
  $('reset').onclick = () => {
    $('unit').value = 'KB';
    $('limit').value = 200;
    $('edge').value = '0';
    $('custom').value = 1600;
    $('resize').checked = true;
    format = 'auto';
    syncSettings();
  };

  function refresh() {
    const n = queue.length, valid = queue.filter(i => i.info);
    const done = valid.filter(i => i.result);
    const pending = valid.filter(i => !i.result && !i.error);
    const bad = queue.filter(i => i.invalid || i.error).length;
    const complete = done.length > 0 && !pending.length;
    $('drop').hidden = $('demo').hidden = !!n;
    $('list').hidden = $('manage').hidden = $('summary').hidden = !n;
    $('count').textContent = n;
    $('settings').disabled = !!task;
    for (const b of all('[data-pick],#demo,#reset,#clear,.remove')) b.disabled = !!task;
    $('progress').hidden = !task;
    $('run').hidden = !!task || (complete && !valid.some(i => i.error));
    $('run').disabled = !!task || !valid.length || !!validation(options());
    $('run').querySelector('span').textContent = pending.length && done.length
      ? '继续压缩（' + pending.length + '）' : valid.some(i => i.error) && !pending.length ? '重试压缩' : '开始压缩';
    $('download').hidden = !!task || !complete;
    $('download').querySelector('span').textContent = done.length === 1 ? '下载图片' : '打包下载 ZIP（' + done.length + '）';
    const summary = $('summary');
    if (done.length) {
      const input = sum(done,i => i.file.size), output = sum(done,i => i.result.blob.size);
      const delta = Math.round((1 - output/input) * 100);
      summary.innerHTML = '<b>' + done.length + ' 张达标</b>' + bytes(input) + icon('arrow') + bytes(output) +
        (delta > 0 ? '<strong>节省 ' + delta + '%</strong>' : '');
    } else summary.textContent = '共 ' + n + ' 张 · ' + bytes(sum(queue,i => i.file.size));
    if (bad) {
      const span = document.createElement('span');
      span.className = 'error';
      span.textContent = bad + ' 张未处理成功';
      summary.append(span);
    }
  }

  function save(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function paint(item) {
    const {file, row, info, result, invalid, error} = item;
    row.className = 'item' + (result ? ' ok' : invalid || error ? ' bad' : '');
    row.innerHTML = (info ? '<button class="preview" title="预览与对比" aria-label="预览与对比"><img alt="">' +
      icon('zoom') + '</button>' : '<div class="placeholder">' + icon('image') + '</div>') +
      '<div class="details"><span class="filename"></span><div class="meta"></div><div class="error"></div></div>' +
      '<div class="status"></div><div class="tools">' +
      (result ? '<button title="下载这张图片" aria-label="下载这张图片" class="plain blue save">' + icon('save') + '</button>' : '') +
      '<button title="从列表移除" aria-label="从列表移除" class="plain remove">' + icon('cross') + '</button></div>';
    const find = s => row.querySelector(s);
    find('.filename').textContent = file.name;
    find('.filename').title = file.webkitRelativePath || file.name;
    find('.meta').textContent = (info ? dims(info) + ' · ' : '') + bytes(file.size);
    find('.meta').title = exact(file.size);
    find('.error').textContent = invalid || error || '';
    find('.error').hidden = !error && !invalid;
    if (info) {
      find('img').src = item.thumbnail;
      find('.preview').onclick = () => preview(item);
    }
    const status = find('.status');
    if (result) {
      status.innerHTML = '<strong>' + bytes(result.blob.size) + '</strong><small>' +
        (result.kept ? '保留原图' : typeName(result.mime) + ' · ' + dims(result)) + '</small>';
      status.title = exact(result.blob.size) + (result.quality ? ' · 编码质量 ' + result.quality : '');
      find('.save').onclick = () => save(result.blob, result.name);
    } else status.textContent = invalid || error ? '' : info ? '待压缩' : '读取中';
    find('.remove').disabled = !!task;
    find('.remove').onclick = () => {
      queue.splice(queue.indexOf(item),1);
      if (item.thumbnail) URL.revokeObjectURL(item.thumbnail);
      row.remove();
      refresh();
    };
  }

  function progress(label, ratio) {
    $('message').textContent = label;
    $('progress').querySelector('progress').value = ratio;
  }

  async function perform(label, work) {
    if (task) return;
    task = new AbortController();
    $('toast').hidden = true;
    progress(label, 0);
    refresh();
    try {
      await work(task.signal);
    } catch (e) {
      toast(e.name === 'AbortError' ? '操作已取消。' : e.message || '操作失败，请重试');
    } finally {
      task = null;
      refresh();
    }
  }
  $('cancel').onclick = () => task?.abort();

  function addFiles(files, demo = false) {
    if (task) return toast('请等待当前操作结束再添加图片。');
    if (!demo && !files.length) return toast('没有找到支持的图片。');
    perform('正在准备图片…', async signal => {
      if (demo) files = await makeExamples();
      const count = Math.min(files.length, maxCount - queue.length);
      for (let i=0;i<count;i++) {
        signal.throwIfAborted();
        progress('正在读取 ' + (i+1) + ' / ' + count, i/count);
        const item = {file:files[i],row:document.createElement('div')};
        queue.push(item);
        $('list').append(item.row);
        paint(item);
        refresh();
        try {
          item.info = await ImageEngine.inspect(item.file,signal);
          signal.throwIfAborted();
          item.thumbnail = URL.createObjectURL(item.info.thumbnail);
        } catch (e) {
          if (signal.aborted) {
            item.row.remove();
            queue.pop();
            signal.throwIfAborted();
          }
          item.invalid = e.message || '无法读取此图片';
        }
        paint(item);
      }
      if (files.length > count) toast('每批最多 100 张，另有 ' + (files.length-count) + ' 张未加入。');
    });
  }

  for (const b of all('[data-pick]')) b.onclick = () => $(b.dataset.pick).click();
  $('drop').onclick = event => { if (!task && !event.target.closest('button')) $('files').click(); };
  $('demo').onclick = () => addFiles([], true);
  $('clear').onclick = () => {
    for (const i of queue) if (i.thumbnail) URL.revokeObjectURL(i.thumbnail);
    queue.length = 0;
    $('list').replaceChildren();
    refresh();
  };
  for (const field of [$('files'),$('folder')]) field.onchange = () => {
    let files = Array.from(field.files);
    if (field.id === 'folder') files = files.filter(f => /\.(jpe?g|png|webp)$/i.test(f.name));
    field.value = '';
    addFiles(files);
  };
  let depth = 0;
  const modalOpen = () => $('guide').open || $('viewer').open;
  document.ondragenter = e => {
    e.preventDefault();
    if (++depth && !task && !modalOpen() && e.dataTransfer.types.includes('Files')) $('overlay').hidden = false;
  };
  document.ondragover = e => e.preventDefault();
  document.ondragleave = () => {
    depth = Math.max(0,depth-1);
    if (!depth) $('overlay').hidden = true;
  };
  document.ondrop = e => {
    e.preventDefault();
    depth = 0;
    $('overlay').hidden = true;
    if (!modalOpen()) addFiles(Array.from(e.dataTransfer.files));
  };
  document.onpaste = e => {
    const files = Array.from(e.clipboardData.files);
    if (!modalOpen() && files.length) { e.preventDefault(); addFiles(files); }
  };

  $('run').onclick = () => perform('正在压缩…', async signal => {
    const settings = options();
    if (validation(settings)) throw Error(validation(settings));
    const pending = queue.filter(i => i.info && !i.result);
    const used = new Set(queue.filter(i => i.result).map(i => i.result.name.toLowerCase()));
    for (const i of pending) { i.error = ''; paint(i); }
    for (let n=0;n<pending.length;n++) {
      signal.throwIfAborted();
      const item = pending[n];
      const label = '正在压缩 ' + (n+1) + ' / ' + pending.length;
      const status = item.row.querySelector('.status');
      try {
        const result = await ImageEngine.compress(item.file, {...settings,signal}, ratio => {
          progress(label, (n+ratio)/pending.length);
          status.textContent = Math.floor(ratio*100) + '%';
        });
        signal.throwIfAborted();
        if (!result.blob.size || result.blob.size >= settings.limit) throw Error('未达到大小要求，请调整设置后重试');
        result.name = Archive.outputName(item.file.name, result.mime, used);
        item.result = result;
      } catch(e) {
        if (e.name === 'AbortError') throw e;
        item.error = e.message || '无法压缩，请调整设置';
      } finally {
        paint(item);
        refresh();
      }
    }
  });

  $('download').onclick = () => {
    const ready = queue.map(i => i.result).filter(Boolean);
    if (ready.length === 1) return save(ready[0].blob,ready[0].name);
    if (!ready.length) return;
    perform('正在打包…', async signal => {
      const file = await Archive.zip(ready, ratio => progress('正在打包 ' + Math.floor(ratio*100) + '%', ratio),signal);
      save(file,'PicLimit-' + ready.length + '.zip');
    });
  };

  function describe(prefix, data, size) {
    return prefix + ' · ' + typeName(data.mime) + ' · ' + dims(data) + ' · ' + exact(size);
  }
  function preview({file,info,result}) {
    $('viewTitle').textContent = file.name;
    $('before').src = URL.createObjectURL(file.slice(0, file.size, info.mime));
    $('leftInfo').textContent = describe('原图',info,file.size);
    for (const el of [$('after'),$('line'),$('slider'),$('rightInfo')]) el.hidden = !result;
    if (result) {
      $('after').src = URL.createObjectURL(result.blob);
      $('slider').value = '50';
      $('slider').oninput();
      $('rightInfo').textContent = describe(result.kept ? '保留原图' : '压缩后',result,result.blob.size);
    }
    $('viewer').showModal();
  }
  $('viewer').onclose = () => {
    for (const el of [$('before'),$('after')]) {
      if (el.src) URL.revokeObjectURL(el.src);
      el.removeAttribute('src');
    }
  };
  $('slider').oninput = () => $('stage').style.setProperty('--x', $('slider').value + '%');
  $('how').onclick = $('help').onclick = () => { $('guide').showModal(); $('guide').scrollTop = 0; };
  for (const b of all('.close')) b.onclick = () => b.closest('dialog').close();
  syncSettings();
})();
