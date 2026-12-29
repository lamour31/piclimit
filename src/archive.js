// ZIP 2.0, store-only. Image formats are already compressed. Use UTF-8 filenames.
(() => {
  'use strict';
  const table = Uint32Array.from({length:256}, (_, n) => {
    for(let i=0;i<8;i++) n = (n >>> 1) ^ ((n&1) ? 0xedb88320 : 0);
    return n;
  });

  function outputName(name, mime, used) {
    let base = name.replace(/\.[^.]*$/, '').replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_')
      .normalize('NFC').trim().replace(/[. ]+$/, '') || '图片';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(base)) base = '_' + base;
    base = Array.from(base).slice(0, 55).join('');
    const ext = {'image/jpeg':'.jpg','image/webp':'.webp','image/png':'.png'}[mime];
    if (!ext) throw Error('无法识别输出格式');
    let i = 1, file = base + '_轻图' + ext;
    while (used.has(file.toLowerCase())) file = base + '_轻图_' + (++i) + ext;
    used.add(file.toLowerCase());
    return file;
  }

  async function zip(files, progress, signal) {
    const data=[], directory=[], encoder=new TextEncoder();
    const now=new Date(), time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
    const date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
    const size=files.reduce((n,f)=>n+f.blob.size, 0);
    if(files.length>65535 || size+files.length*640>0xffffffff) throw Error('文件总量过大，请分批下载');
    let offset=0, dirSize=0, read=0;
    for(const f of files) {
      const name=encoder.encode(f.name);
      let crc=0xffffffff;
      for (let pos=0;pos<f.blob.size;pos+=1024*1024) {
        signal?.throwIfAborted();
        const b=new Uint8Array(await f.blob.slice(pos,pos+1024*1024).arrayBuffer());
        for(let i=0;i<b.length;i++) crc=(crc>>>8)^table[(crc^b[i])&255];
        read+=b.length;
        progress?.(read/size);
      }
      const header=new DataView(new ArrayBuffer(30)), dir=new DataView(new ArrayBuffer(46));
      header.setUint32(0,0x04034b50,true);
      header.setUint16(4,20,true);
      header.setUint16(6,0x800,true);
      header.setUint16(10,time,true);
      header.setUint16(12,date,true);
      header.setUint32(14,~crc,true);
      header.setUint32(18,f.blob.size,true);
      header.setUint32(22,f.blob.size,true);
      header.setUint16(26,name.length,true);
      data.push(header,name,f.blob);
      dir.setUint32(0,0x02014b50,true);
      dir.setUint16(4,20,true);
      new Uint8Array(dir.buffer).set(new Uint8Array(header.buffer,4),6);
      dir.setUint32(42,offset,true);
      directory.push(dir,name);
      offset+=30+name.length+f.blob.size;
      dirSize+=46+name.length;
    }
    signal?.throwIfAborted();
    const end=new DataView(new ArrayBuffer(22));
    end.setUint32(0,0x06054b50,true);
    end.setUint16(8,files.length,true);
    end.setUint16(10,files.length,true);
    end.setUint32(12,dirSize,true);
    end.setUint32(16,offset,true);
    return new Blob([...data,...directory,end],{type:'application/zip'});
  }
  globalThis.Archive = {outputName,zip};
})();
