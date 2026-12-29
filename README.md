# 轻图 · PicLimit

把一批图片压到**每张小于 200 KB**，或者你指定的其他上限。拖进图片，点一次压缩，下载 ZIP。整个过程都在本机完成。

**[打开轻图，立即试用](https://lamour31.github.io/piclimit/)** · [下载项目 ZIP](https://github.com/lamour31/piclimit/archive/refs/heads/main.zip) · [English](#english) · [反馈问题](https://github.com/lamour31/piclimit/issues)

![轻图批量压缩结果，三张照片都小于 200 KB](docs/results.png)

## 30 秒试用

1. [打开在线版](https://lamour31.github.io/piclimit/)，或点击页面顶部的「下载离线版」保存单个 HTML 文件。使用项目 ZIP 时，解压后双击根目录的 `index.html`。推荐新版 Edge 或 Chrome。
2. 点「试用示例」，或选择图片、文件夹、拖放文件、粘贴截图。
3. 选择单张大小上限，点「开始压缩」。点击缩略图，拖动中线对比画质。
4. 一张图可直接保存，多张图可打包下载。损坏或未达标的图片会列出原因，不会混进压缩包。

不需要账号、服务器、安装包或 API 密钥。页面不上传图片，也不加载外部脚本、字体和统计服务。下载文件的名称附带「_轻图」，重名时自动编号。

<details>
<summary>查看导入界面</summary>

![选择图片、文件夹或粘贴截图](docs/preview.png)

</details>

## 怎样设置

| 场景 | 建议 |
| --- | --- |
| 表单要求每张小于 200 KB | 选 200 KB，自动模式。只接受小于 200,000 字节的结果 |
| 证件照必须保留像素尺寸 | 最长边选「不限制」，关闭「必要时允许缩小尺寸」。达不到上限会提示失败 |
| 网站只接受 JPG | 选 JPG，透明区域会变成白底 |
| 透明图标 | 选 WebP 或 PNG。PNG 采用无损编码，达到较小上限时可能需要大幅缩小 |
| 长边不能超过 1,280 像素 | 选择 1280 px。每张按自身比例缩放，小图不会放大 |

**自动模式会保留原图的情况**　若文件已经小于上限且无需缩小，直接复制原始字节，包括可能存在的 EXIF 位置等信息。选择指定格式会重新编码，请保留需要的原始元数据。浏览器编码的颜色与质量可能因设备而异。

**处理方式**　工具逐张读取文件头、检查尺寸、校正显示方向，再按目标大小试编码。根据实际字节数搜索质量值，必要时从原图重新缩放后继续试算。结果按严格小于上限验收。上限针对每张图片，不限制整个 ZIP 的大小。

**使用范围**　每批最多 100 张静态 JPG、PNG 或 WebP。单张最大 50 MB、4,000 万像素、最长边 16,384 像素，WebP 输出最长边 16,383 像素。暂不支持动图、HEIC 和 RAW。文件夹导入时只选择受支持的扩展名，ZIP 不保留目录层级。大批量高分辨率图片受浏览器内存限制，建议分批处理。

## 为什么做这个工具

[Squoosh 的用户](https://github.com/GoogleChromeLabs/squoosh/issues/1406)希望批量压图后直接下载 ZIP，[另一条反馈](https://github.com/GoogleChromeLabs/squoosh/issues/1422)希望输入文件大小来自动选择画质。[PowerToys 用户](https://github.com/microsoft/PowerToys/issues/8790)也描述了上传表单限制单张体积的麻烦。轻图把这几个步骤放进了一个离线页面。项目独立开发，与上述项目没有隶属关系。

## English

**[Open PicLimit](https://lamour31.github.io/piclimit/)** to compress images under a strict per-file byte limit. Click **下载离线版** to save a standalone HTML file, or extract the [ZIP](https://github.com/lamour31/piclimit/archive/refs/heads/main.zip) and open the root `index.html` in a recent Chrome or Edge browser. The interface is in Simplified Chinese.

1. Drop files on the page or click **试用示例** to try three built-in examples.
2. Set the limit per image. The default of 200 KB means **less than 200,000 bytes**. Choose Auto, JPG, WebP or PNG.
3. Click **开始压缩** to compress. Click a thumbnail to compare the images. Use the green button to download the successful outputs as one ZIP or save a single file directly.

Auto keeps an already compliant file unchanged, including metadata. JPG flattens transparency onto white. To preserve pixel dimensions, leave the maximum edge unrestricted and turn off the resize switch. Images that cannot meet both constraints are flagged and excluded from the download. Static images only, up to 100 per batch, 50 MB and 40 megapixels per input.

## Development

The root `index.html` is generated. Edit files in `src/` and run `node build.cjs` to rebuild. There are no runtime dependencies.

Use Node.js 24 and pnpm 11 for the test suite.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm exec playwright install chromium
pnpm test
```

Windows uses an existing installation of Edge when available. Set `EDGE_PATH` to override the browser executable. The tests generate their own fixtures, run the UI offline, decode downloaded files with Sharp and verify ZIP contents and CRCs with JSZip.

Please include your browser version, file format, dimensions, target size and reproduction steps in bug reports. Use synthetic samples when possible.

[MIT License](LICENSE)
