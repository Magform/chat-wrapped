// A minimal read-only SQLite reader: enough to walk whole tables of a database held in memory.
// Format reference: https://www.sqlite.org/fileformat2.html
(function (root) {
  'use strict';

  class Sqlite {
    constructor(bytes) {
      if (!Sqlite.is(bytes)) throw new Error('This is not a SQLite database.');
      this.b = bytes;
      this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const size = this.dv.getUint16(16);
      this.pageSize = size === 1 ? 65536 : size;
      this.usable = this.pageSize - bytes[20];
      this.text = new TextDecoder({ 2: 'utf-16le', 3: 'utf-16be' }[this.dv.getUint32(56)] || 'utf-8');
      this.tables = new Map();
      for (const [type, name, , page, sql] of this.walk(1, [0, 1, 2, 3, 4])) {
        if (type === 'table' && page) this.tables.set(name, { page, sql });
      }
    }

    static is(bytes) {
      return bytes.length > 100 && String.fromCharCode(...bytes.subarray(0, 15)) === 'SQLite format 3';
    }

    has(table) { return this.tables.has(table); }

    // Yields one array per row, in the order of `names`. Columns this database lacks come back as null.
    *rows(table, names) {
      const t = this.tables.get(table);
      if (!t) throw new Error(`The database has no "${table}" table. It may be from a WhatsApp version this page does not know.`);
      if (/WITHOUT\s+ROWID\s*;?\s*$/i.test(t.sql)) throw new Error(`The "${table}" table uses a layout this page cannot read.`);
      const cols = columns(t.sql);
      const wanted = names.map(n => cols.findIndex(c => c.name === n));
      yield* this.walk(t.page, wanted, cols.findIndex(c => c.rowid));
    }

    *walk(first, wanted, rowidCol = -1) {
      const { b, dv } = this, stack = [first], seen = new Set();
      while (stack.length) {
        const page = stack.pop(), base = (page - 1) * this.pageSize;
        if (seen.has(page) || page < 1 || base + this.pageSize > b.length) throw new Error('The database is damaged or incomplete.');
        seen.add(page);
        const h = base + (page === 1 ? 100 : 0), kind = b[h], cells = dv.getUint16(h + 3);
        if (kind === 0x05) {
          stack.push(dv.getUint32(h + 8));
          for (let i = cells - 1; i >= 0; i--) stack.push(dv.getUint32(base + dv.getUint16(h + 12 + 2 * i)));
        } else if (kind === 0x0d) {
          for (let i = 0; i < cells; i++) {
            this.p = base + dv.getUint16(h + 8 + 2 * i);
            const size = this.varint(b), rowid = this.varint(b);
            yield this.record(size, rowid, wanted, rowidCol);
          }
        } else throw new Error('The database is damaged or incomplete.');
      }
    }

    varint(b) {
      let v = 0;
      for (let i = 0; i < 8; i++) {
        const x = b[this.p++];
        v = v * 128 + (x & 127);
        if (x < 128) return v;
      }
      return v * 256 + b[this.p++];
    }

    record(size, rowid, wanted, rowidCol) {
      let b = this.b, dv = this.dv, start = this.p;
      const U = this.usable;
      if (size > U - 35) { // the rest of the row continues on overflow pages
        const min = Math.floor((U - 12) * 32 / 255) - 23, k = min + (size - min) % (U - 4);
        const local = k <= U - 35 ? k : min;
        b = new Uint8Array(size);
        b.set(this.b.subarray(start, start + local));
        let at = local, next = this.dv.getUint32(start + local);
        while (at < size) {
          const o = (next - 1) * this.pageSize, n = Math.min(U - 4, size - at);
          if (next < 1 || o + this.pageSize > this.b.length) throw new Error('The database is damaged or incomplete.');
          b.set(this.b.subarray(o + 4, o + 4 + n), at);
          at += n; next = this.dv.getUint32(o);
        }
        dv = new DataView(b.buffer); start = 0;
      }
      this.p = start;
      const end = start + this.varint(b), out = Array(wanted.length).fill(null);
      for (let col = 0, at = end; this.p < end; col++) {
        const type = this.varint(b);
        const len = type < 5 ? type : type === 5 ? 6 : type < 8 ? 8 : type < 12 ? 0 : (type - 12 - (type & 1)) / 2;
        const slot = wanted.indexOf(col);
        if (slot >= 0) out[slot] = col === rowidCol ? rowid : this.value(b, dv, type, at, len);
        at += len;
      }
      return out;
    }

    value(b, dv, type, at, len) {
      switch (type) {
        case 0: return null;
        case 1: return dv.getInt8(at);
        case 2: return dv.getInt16(at);
        case 3: return dv.getInt8(at) * 65536 + dv.getUint16(at + 1);
        case 4: return dv.getInt32(at);
        case 5: return dv.getInt16(at) * 2 ** 32 + dv.getUint32(at + 2);
        case 6: return Number(dv.getBigInt64(at));
        case 7: return dv.getFloat64(at);
        case 8: return 0;
        case 9: return 1;
      }
      const raw = b.subarray(at, at + len);
      return type & 1 ? this.text.decode(raw) : raw;
    }
  }

  // Column names, in storage order, from a CREATE TABLE statement.
  function columns(sql) {
    sql = sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
    const parts = [''];
    let depth = 0;
    for (const c of sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')'))) {
      if (c === '(') depth++; else if (c === ')') depth--;
      if (c === ',' && !depth) parts.push(''); else parts[parts.length - 1] += c;
    }
    return parts.map(p => p.trim()).filter(p => p && !/^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT)\b/i.test(p))
      .map(p => ({ name: p.match(/^["'`\[]?([^\s"'`\]]+)/)[1], rowid: /^\S+\s+INTEGER\s+PRIMARY\s+KEY/i.test(p) }));
  }

  if (typeof module !== 'undefined') module.exports = { Sqlite }; else root.Sqlite = Sqlite;
})(globalThis);
