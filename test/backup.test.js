// node --test test/
'use strict';
process.env.TZ = 'Europe/Rome';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { Sqlite } = require('../js/sqlite.js');
const { parseKey, decrypt, Contacts, readChats } = require('../js/backup.js');
const { compute } = require('../js/stats.js');

const KEY = '00112233445566778899aabbccddeeff'.repeat(2);
const file = name => new Blob([fs.readFileSync(path.join(__dirname, 'fixtures', name))]);
const open = async name => new Sqlite(await decrypt(file(name), parseKey(KEY)));

test('key: spaces and case are fine, anything else explains itself', () => {
  assert.equal(parseKey(KEY.toUpperCase().match(/.{4}/g).join(' ')).length, 32);
  assert.throws(() => parseKey(KEY.slice(1)), /this has 63/);
  assert.throws(() => parseKey('z' + KEY.slice(1)), /0 to 9/);
});

test('wrong key and wrong file are refused', async () => {
  await assert.rejects(decrypt(file('msgstore.db.crypt15'), parseKey('ab'.repeat(32))), /does not open/);
  await assert.rejects(decrypt(new Blob(['not a backup at all, really'.repeat(9)]), parseKey(KEY)), /does not look like/);
});

test('backup without contacts: numbers, groups, hidden ids, local time', async () => {
  const chats = readChats(await open('msgstore.db.crypt15'));
  assert.deepEqual(chats.map(c => c.name), ['+393331234567', 'Climbing crew']); // status is left out
  const [one, group] = chats;
  assert.equal(one.messages.length, 5 + 400); // the chat stored under a hidden id is merged in
  assert.deepEqual([one.messages[0].sender, one.messages[0].text], ['You', 'hello from me 🎉']);
  assert.equal(new Date(one.messages[0].t).toISOString(), '2026-01-01T13:00:00.000Z'); // 12:00 UTC on a Rome clock
  assert.equal(one.messages.find(m => m.text.startsWith('long')).text, 'long ' + 'wörd '.repeat(3000)); // spans overflow pages
  assert.deepEqual(group.messages.map(m => [m.sender, m.kind, m.text]), [['+447700900123', 'text', 'group hi'],
    ['+393331234567', 'photo', 'a caption'], ['Unknown …6677', 'voice', ''], ['+447700900123', 'deleted', '']]);
  assert.equal(compute(chats, 2026).total, 409);
});

test('names from wa.db and from a contacts file', async () => {
  const wa = new Contacts();
  wa.addDatabase(await open('wa.db.crypt15'));
  const db = await open('msgstore.db.crypt15');
  assert.equal(readChats(db, wa)[0].name, 'Giulia');
  assert.equal(readChats(db, wa)[1].messages[0].sender, 'Sam W');

  const vcf = new Contacts();
  vcf.addVcf('BEGIN:VCARD\r\nVERSION:2.1\r\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Niccol=C3=\r\n=B2 R\r\nTEL;CELL:333 123-4567\r\nEND:VCARD\r\n' +
    'BEGIN:VCARD\nVERSION:3.0\nFN:Sam\\, W\nitem1.TEL;TYPE=CELL:+44 7700 900123\nEND:VCARD\n');
  const chats = readChats(db, vcf);
  assert.equal(chats[0].name, 'Niccolò R');
  assert.equal(chats[1].messages[0].sender, 'Sam, W');
});

test('two contacts with one name stay separate', async () => {
  const c = new Contacts();
  c.byJid.set('393331234567@s.whatsapp.net', 'Alex'); c.byJid.set('447700900123@s.whatsapp.net', 'Alex');
  assert.equal(readChats(await open('msgstore.db.crypt15'), c)[1].messages[0].sender, 'Alex (…0123)');
});
