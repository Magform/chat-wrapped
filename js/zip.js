// Reads only the .txt out of an export zip. Uses File.slice, so photos and videos are never loaded.
(function (root) {
  'use strict';

  async function view(blob, start, end) {
    return new DataView(await blob.slice(start, end).arrayBuffer());
  }

  async function chatFromZip(file) {
    const tailStart = Math.max(0, file.size - 65557);
    const tail = await view(file, tailStart, file.size);
    let e = tail.byteLength - 22;
    while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('This zip looks damaged or incomplete.');
    const size = tail.getUint32(e + 12, true), offset = tail.getUint32(e + 16, true);
    if (offset === 0xffffffff) throw new Error('This zip is over 4 GB. Export the chat again without media.');

    const dir = await view(file, offset, offset + size);
    const found = [];
    for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
      const nameLen = dir.getUint16(p + 28, true);
      const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLen));
      if (/\.txt$/i.test(name)) {
        found.push({ name, flags: dir.getUint16(p + 8, true), method: dir.getUint16(p + 10, true),
          packed: dir.getUint32(p + 20, true), local: dir.getUint32(p + 42, true) });
      }
      p += 46 + nameLen + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    }
    // Shared .txt attachments can sit next to the chat itself.
    const entry = found.find(f => /(^|\/)_chat\.txt$/i.test(f.name)) || found.find(f => /whatsapp/i.test(f.name)) || found[0];
    if (!entry) throw new Error('There is no chat text in this zip.');
    if (entry.flags & 1) throw new Error('This zip is password protected.');

    const head = await view(file, entry.local, entry.local + 30);
    const start = entry.local + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    const data = file.slice(start, start + entry.packed);
    if (entry.method === 0) return data.text();
    if (entry.method !== 8) throw new Error('This zip uses a compression type that is not supported.');
    return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }

  const api = { chatFromZip };
  if (typeof module !== 'undefined') module.exports = api; else root.Zip = api;
})(globalThis);
