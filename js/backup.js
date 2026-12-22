// Opens an end-to-end encrypted Android backup (.crypt15) with its 64-digit key, and reads the chats in it.
// File layout: size byte, optional 0x01, protobuf header with the IV, AES-256-GCM data, 16-byte tag, 16-byte MD5.
// The key and the data never leave this page.
(function (root) {
  'use strict';
  const Sqlite = root.Sqlite || require('./sqlite.js').Sqlite;

  function parseKey(text) {
    const hex = text.replace(/[^0-9a-z]/gi, '');
    if (!/^[0-9a-f]{64}$/i.test(hex)) {
      throw new Error(/[g-z]/i.test(hex) ? 'The key only contains the digits 0 to 9 and the letters a to f.' : `The key has 64 characters, and this has ${hex.length}.`);
    }
    return Uint8Array.from(hex.match(/../g), x => parseInt(x, 16));
  }

  // Finds a length-delimited protobuf field.
  function field(b, wanted) {
    let p = 0;
    const varint = () => { let v = 0, m = 1, x; do { x = b[p++]; v += (x & 127) * m; m *= 128; } while (x > 127); return v; };
    while (p < b.length) {
      const tag = varint(), wire = tag & 7;
      if (wire === 0) varint();
      else if (wire === 1) p += 8;
      else if (wire === 5) p += 4;
      else if (wire === 2) { const n = varint(); if (tag >> 3 === wanted) return b.subarray(p, p + n); p += n; }
      else return null;
    }
    return null;
  }

  async function decrypt(file, keyBytes) {
    if (!globalThis.crypto?.subtle) throw new Error('This browser does not allow decryption here. Try a current Chrome, Edge or Firefox.');
    let bytes = new Uint8Array(await file.arrayBuffer());
    const start = bytes[1] === 1 ? 2 : 1, body = start + bytes[0];
    const wrapper = field(bytes.subarray(start, body), 3), iv = wrapper && field(wrapper, 1);
    if (!iv || iv.length !== 16 || bytes.length < body + 32) throw new Error('This does not look like a .crypt15 backup, or it is incomplete.');

    const base = await crypto.subtle.importKey('raw', keyBytes, 'HKDF', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode('backup encryption') },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    let plain = null;
    for (const footer of [16, 0]) { // some of the smaller backup files have no MD5 at the end
      try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, bytes.subarray(body, bytes.length - footer)); break; } catch { /* try the other layout */ }
    }
    if (!plain) throw new Error('The key does not open this backup, or the file is damaged. Backups made before you got this key need the older one.');
    bytes = null;
    plain = new Uint8Array(plain);
    if (Sqlite.is(plain)) return plain;
    try {
      return new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    } catch { throw new Error('The backup was decrypted but could not be unpacked. It may be too large for this browser.'); }
  }

  /* ---------- Contact names ---------- */

  // Maps both full WhatsApp ids and phone numbers to names.
  class Contacts {
    constructor() { this.byJid = new Map(); this.byTail = new Map(); this.weak = new Map(); }
    get size() { return this.byJid.size + this.byTail.size; }

    addDatabase(db) {
      for (const [jid, name, own] of db.rows('wa_contacts', ['jid', 'display_name', 'wa_name'])) {
        if (jid && name) this.byJid.set(jid, name); else if (jid && own) this.weak.set(jid, own);
      }
    }

    addVcf(text) {
      const qp = s => {
        const raw = s.replace(/=([0-9A-F]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)));
        return new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0) & 255));
      };
      for (const card of text.replace(/=\r?\n/g, '').replace(/\r?\n[ \t]/g, '').split(/BEGIN:VCARD/i)) {
        let name = '';
        const numbers = [];
        for (const line of card.split(/\r?\n/)) {
          const m = /^(?:[\w-]+\.)?(FN|TEL)((?:;[^:]*)?):(.*)$/i.exec(line);
          if (!m) continue;
          if (m[1].toUpperCase() === 'TEL') numbers.push(m[3].replace(/\D/g, '').replace(/^0+/, ''));
          else name = (/QUOTED-PRINTABLE/i.test(m[2]) ? qp(m[3]) : m[3]).replace(/\\([,;\\])/g, '$1').trim();
        }
        for (const n of numbers) if (name && n.length >= 8) {
          const tail = n.slice(-8);
          if (!this.byTail.has(tail)) this.byTail.set(tail, []);
          this.byTail.get(tail).push([n, name]);
        }
      }
    }

    // Address books often leave out the country code, so a contact matches if the full number ends with it.
    name(user, server) {
      const jid = `${user}@${server}`, known = this.byJid.get(jid);
      if (known) return known;
      if (server === 's.whatsapp.net') {
        const hit = (this.byTail.get(user.slice(-8)) || []).filter(([n]) => user.endsWith(n)).sort((a, b) => b[0].length - a[0].length)[0];
        if (hit) return hit[1];
      }
      return this.weak.get(jid) || null;
    }
  }

  /* ---------- Chats ---------- */
  const KIND = { 0: 'text', 1: 'photo', 42: 'photo', 2: 'voice', 3: 'video', 13: 'video', 43: 'video', 9: 'file', 4: 'file', 14: 'file', 20: 'sticker', 5: 'media', 16: 'media', 15: 'deleted', 64: 'deleted' };
  const CAPTIONED = new Set(['text', 'photo', 'video', 'file']);
  const NOTICE = new Set([7, 10, 11, 90]); // group changes and calls

  function readChats(db, contacts = new Contacts()) {
    if (db.has('ZWAMESSAGE')) throw new Error('This is an iPhone database, which this page cannot read. Use Export chat in WhatsApp instead.');
    if (!db.has('message') && db.has('messages')) throw new Error('This backup is from an old WhatsApp version. Update WhatsApp and make a new backup.');
    const jids = new Map(), alias = new Map(), chatJid = new Map(), chats = new Map();
    for (const [id, user, server] of db.rows('jid', ['_id', 'user', 'server'])) jids.set(id, { user: user || '', server });
    // WhatsApp hides some numbers behind a second id ("lid"); this table links it to the real one.
    if (db.has('jid_map')) for (const [lid, pn] of db.rows('jid_map', ['lid_row_id', 'jid_row_id'])) if (jids.has(pn)) alias.set(lid, pn);
    const resolve = id => jids.get(alias.get(id) ?? id);
    for (const [id, jid, subject] of db.rows('chat', ['_id', 'jid_row_id', 'subject'])) chatJid.set(id, { jid: resolve(jid), subject });

    const labels = new Map(), taken = new Map([['You', '']]);
    const label = j => {
      const id = `${j.user}@${j.server}`;
      if (labels.has(id)) return labels.get(id);
      let name = contacts.name(j.user, j.server) || (j.server === 's.whatsapp.net' ? '+' + j.user : `Unknown …${j.user.slice(-4)}`);
      if (taken.has(name)) name += ` (…${j.user.slice(-4)})`; // two people with the same name stay two people
      taken.set(name, id); labels.set(id, name);
      return name;
    };

    for (const [chatId, mine, senderId, t, type, body] of db.rows('message', ['chat_row_id', 'from_me', 'sender_jid_row_id', 'timestamp', 'message_type', 'text_data'])) {
      const c = chatJid.get(chatId);
      if (!c?.jid || !t || t < 1e12 || NOTICE.has(type)) continue;
      const group = c.jid.server === 'g.us';
      if (!group && c.jid.server !== 's.whatsapp.net' && c.jid.server !== 'lid') continue; // status updates, channels, broadcasts
      const kind = KIND[type] || (body ? 'text' : null);
      if (!kind || (kind === 'text' && !body)) continue;
      const from = group ? resolve(senderId) : c.jid;
      if (!mine && !from) continue;
      const id = `${c.jid.user}@${c.jid.server}`;
      let chat = chats.get(id);
      if (!chat) chats.set(id, chat = { name: group ? c.subject || 'Unnamed group' : label(c.jid), me: 'You', messages: [] });
      // The backup stores real instants. Shift to this device's clock, matching how text exports are read.
      chat.messages.push({ t: t - new Date(t).getTimezoneOffset() * 6e4, sender: mine ? 'You' : label(from), kind, text: CAPTIONED.has(kind) && type !== 4 && type !== 14 && body || '' });
    }
    const out = [...chats.values()];
    for (const c of out) c.messages.sort((a, b) => a.t - b.t);
    return out;
  }

  const api = { parseKey, decrypt, Contacts, readChats };
  if (typeof module !== 'undefined') module.exports = api; else root.Backup = api;
})(globalThis);
