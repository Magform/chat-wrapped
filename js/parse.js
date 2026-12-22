// Turns a WhatsApp "Export chat" text into messages.
// Handles Android ("31/12/26, 21:41 - Name: hi") and iOS ("[31/12/26, 21:41:03] Name: hi").
// Timestamps have no zone in the export, so they are kept as UTC and only read with getUTC*.
(function (root) {
  'use strict';

  const HEADER = /^[\u200e\u200f\u202a-\u202e\ufeff]*\[?(\d{1,4})[\/.\-]\s?(\d{1,2})[\/.\-]\s?(\d{2,4})\.?,?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap])?\.?\s?(?:m\.?)?\s*(?:\]|\s[-–])\s?(.*)$/iu;
  const SENDER = /^(.{1,80}?):(?:\s(.*)|)$/u;
  const MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

  const ENCRYPTION = /end-to-end encrypted|crittografati? end-to-end|crittografia end-to-end|cifrados? de extremo a extremo|Ende-zu-Ende-verschlüsselt|chiffrés? de bout en bout|criptografia de ponta a ponta/i;
  const DELETED = /^(this message was deleted|you deleted this message|questo messaggio è stato eliminato|hai eliminato questo messaggio|(se )?eliminó este mensaje|se eliminó este mensaje|eliminaste este mensaje|diese nachricht wurde gelöscht|du hast diese nachricht gelöscht|ce message a été supprimé|vous avez supprimé ce message|mensagem apagada|essa mensagem foi apagada|você apagou esta mensagem)/i;
  const OMITTED = /(omitted|omess[oaie]|non inclus[oaie]|omitid[oa]s?|weggelassen|absente?|omis[e]?|ocultad[oa]|ocult[oa])$/i;

  const EXT = {
    photo: /\.(jpe?g|png|heic)$/i,
    video: /\.(mp4|mov|3gp|mkv)$/i,
    voice: /\.(opus|ogg|m4a|mp3|aac|amr)$/i,
    sticker: /\.webp$/i,
    file: /\.(pdf|docx?|xlsx?|pptx?|zip|vcf|txt|csv|gif)$/i,
  };
  const WORD = [
    ['sticker', /sticker|figurinha/i],
    ['video', /video|vídeo|gif/i],
    ['voice', /audio|áudio|ptt/i],
    ['photo', /image|immagin|imagen|imagem|bild|photo|foto/i],
  ];

  function kindFromName(name) {
    for (const k in EXT) if (EXT[k].test(name)) return k === 'photo' && /STICKER|^STK/i.test(name) ? 'sticker' : k;
    return 'media';
  }

  // Returns [kind, text]. kind: text | photo | video | voice | sticker | file | media | deleted | system
  function classify(raw) {
    const marked = /^\s*\u200e/.test(raw);
    let text = raw.replace(MARKS, '').trim();
    if (ENCRYPTION.test(text) && text.length < 400) return ['system', ''];
    if (DELETED.test(text) && text.length < 90) return ['deleted', ''];
    // View-once media is exported as "null" or as an empty body.
    if (text === '' || text === 'null') return ['media', ''];

    let m = text.match(/^<[^:<>]{2,20}:\s*([^<>]+\.\w{2,5})>\s*([\s\S]*)$/); // iOS <attached: file.jpg>
    if (m) return [kindFromName(m[1].trim()), m[2]];
    m = text.match(/^(\S[^\n]{0,120}\.\w{2,5}) \([^()\n]{4,30}\)(?:\n([\s\S]*))?$/); // Android "IMG.jpg (file attached)"
    if (m) return [kindFromName(m[1]), m[2] || ''];
    if (/^<[^<>\n]{3,40}>$/.test(text)) return ['media', '']; // Android <Media omitted>, any language
    if (text.length < 60 && OMITTED.test(text)) {
      for (const [k, re] of WORD) if (re.test(text)) return [k, ''];
      if (marked) return ['media', ''];
    }
    text = text.replace(/\s*<[^<>\n:]{8,60}>$/, ''); // "<This message was edited>"
    return ['text', text];
  }

  // The export uses the phone's regional date order, so work it out from the whole file.
  function dateOrder(rows) {
    if (rows.some(r => r.a > 31)) return 'ymd';
    if (rows.some(r => r.a > 12)) return 'dmy';
    if (rows.some(r => r.b > 12)) return 'mdy';
    // Still ambiguous: messages are chronological, so prefer the order that goes backwards least.
    const backwards = key => {
      let n = 0;
      for (let i = 1; i < rows.length; i++) if (key(rows[i]) < key(rows[i - 1])) n++;
      return n;
    };
    const dmy = backwards(r => r.c * 10000 + r.b * 100 + r.a);
    const mdy = backwards(r => r.c * 10000 + r.a * 100 + r.b);
    return mdy < dmy ? 'mdy' : 'dmy';
  }

  function parseChat(source) {
    const rows = [];
    let cur = null;
    for (const line of source.split(/\r?\n/)) {
      const m = HEADER.exec(line);
      if (m) {
        let hour = +m[4];
        if (m[7]) hour = (hour % 12) + (m[7].toLowerCase() === 'p' ? 12 : 0);
        cur = { a: +m[1], b: +m[2], c: +m[3], h: hour, mi: +m[5], s: +(m[6] || 0), body: m[8] };
        rows.push(cur);
      } else if (cur) {
        cur.body += '\n' + line;
      }
    }
    const order = dateOrder(rows);
    const messages = [];
    for (const r of rows) {
      const nl = r.body.indexOf('\n');
      const first = nl < 0 ? r.body : r.body.slice(0, nl);
      const m = SENDER.exec(first);
      if (!m) continue; // "Alice added Bob" and other notices have no sender
      const sender = m[1].replace(MARKS, '').replace(/^~\s*/, '').trim();
      if (!sender || /["“”«»]/.test(sender)) continue; // notice that quotes a name with a colon
      const raw = (m[2] || '') + (nl < 0 ? '' : r.body.slice(nl));
      const [kind, text] = classify(raw);
      if (kind === 'system') continue;
      let [y, mo, d] = order === 'ymd' ? [r.a, r.b, r.c] : order === 'mdy' ? [r.c, r.a, r.b] : [r.c, r.b, r.a];
      if (y < 100) y += 2000;
      const t = Date.UTC(y, mo - 1, d, r.h, r.mi, r.s);
      messages.push({ t, sender, kind, text, notice: kind === 'text' && /^\s*\u200e/.test(raw) });
    }
    // iOS writes group notices as if the group itself sent them: every one starts with an invisible mark.
    const real = new Set(messages.filter(m => !m.notice).map(m => m.sender));
    return messages.filter(m => real.has(m.sender) && !m.notice)
      .map(({ notice, ...m }) => m);
  }

  function chatName(filename) {
    return filename.replace(/^.*[\\/]/, '').replace(/\.(txt|zip)$/i, '').replace(/\s*\(\d+\)$/, '')
      .replace(/^(WhatsApp[- ]Chat|Chat[- ](di[- ])?WhatsApp|Chat de WhatsApp|Discussion WhatsApp|Conversa do WhatsApp)[- ]*(with|con|mit|avec|com)?[- ]*/i, '')
      .trim() || 'Chat';
  }

  const api = { parseChat, chatName };
  if (typeof module !== 'undefined') module.exports = api; else root.Parse = api;
})(globalThis);
