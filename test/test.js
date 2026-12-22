// node --test test/
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { parseChat, chatName } = require('../js/parse.js');
const { compute, findMe, tally, takesPart } = require('../js/stats.js');
const { chatFromZip } = require('../js/zip.js');
const { sampleChat } = require('../js/sample.js');
const iso = m => new Date(m.t).toISOString().slice(0, 19);

test('Android: multi-line, notices, media, deleted, edited', () => {
  const m = parseChat(`31/12/25, 23:59 - Messages and calls are end-to-end encrypted. Learn more.
31/12/25, 23:59 - Alice added Bob
31/12/25, 23:59 - Alice: first line
second: line
01/01/26, 00:01 - Bob: <Media omitted>
01/01/26, 00:02 - Bob: IMG-20260101-WA0001.jpg (file attached)
the caption
01/01/26, 00:02 - Bob: PTT-1.opus (file attached)
01/01/26, 00:03 - Alice: This message was deleted
01/01/26, 00:04 - Alice: typo fixed <This message was edited>
01/01/26, 00:05 - Alice: null`);
  assert.deepEqual(m.map(x => x.kind), ['text', 'media', 'photo', 'voice', 'deleted', 'text', 'media']);
  assert.equal(m[0].text, 'first line\nsecond: line');
  assert.equal(m[2].text, 'the caption');
  assert.equal(m[5].text, 'typo fixed');
  assert.equal(iso(m[0]), '2025-12-31T23:59:00');
});

test('iOS: brackets, seconds, narrow-space PM, invisible marks, group notices', () => {
  const m = parseChat(`[1/2/26, 9:41:03\u202fPM] The Group: \u200eMessages and calls are end-to-end encrypted.
[1/2/26, 9:41:04\u202fPM] The Group: \u200eAlice added Bob
\u200e[1/13/26, 12:05:00\u202fAM] ~\u202fAlice: \u200eimage omitted
[1/13/26, 12:06:00\u202fPM] Bob: \u200e<attached: 0001-AUDIO-2026.opus>
[1/13/26, 12:07:00\u202fPM] Bob: hi: there`);
  assert.deepEqual(m.map(x => [x.sender, x.kind]), [['Alice', 'photo'], ['Bob', 'voice'], ['Bob', 'text']]);
  assert.equal(iso(m[0]), '2026-01-13T00:05:00');
  assert.equal(iso(m[1]), '2026-01-13T12:06:00');
  assert.equal(m[2].text, 'hi: there');
});

test('Italian exports', () => {
  const m = parseChat(`13/02/26, 10:00 - I messaggi e le chiamate sono crittografati end-to-end.
13/02/26, 10:00 - Ugo: <Media omessi>
13/02/26, 10:01 - Ugo: Questo messaggio è stato eliminato
13/02/26, 10:02 - Ugo: IMG-1.jpg (file allegato)
13/02/26, 10:03 - Ugo: \u200eaudio omesso
13/02/26, 10:03 - Ugo: \u200esticker non incluso`);
  assert.deepEqual(m.map(x => x.kind), ['media', 'deleted', 'photo', 'voice', 'sticker']);
});

test('date order', () => {
  const day = s => iso(parseChat(s)[0]).slice(0, 10);
  assert.equal(day('1/2/26, 10:00 - A: x\n2/2/26, 10:00 - A: x\n1/3/26, 10:00 - A: x'), '2026-02-01');
  assert.equal(day('1/2/26, 10:00 - A: x\n1/3/26, 10:00 - A: x\n2/1/26, 10:00 - A: x'), '2026-01-02');
  assert.equal(day('2026-02-01, 10:00 - A: x'), '2026-02-01');
  assert.equal(day('01.02.26, 10:00 - A: x'), '2026-02-01');
  assert.equal(iso(parseChat('13/2/26, 9:05 p. m. - A: x')[0]), '2026-02-13T21:05:00');
});

test('chat names', () => {
  assert.equal(chatName('WhatsApp Chat with Alice.txt'), 'Alice');
  assert.equal(chatName('WhatsApp Chat - The Group.zip'), 'The Group');
  assert.equal(chatName('Chat WhatsApp con Ugo (1).zip'), 'Ugo');
  assert.equal(chatName('_chat.txt'), '_chat');
});

test('stats', () => {
  const messages = parseChat(`01/01/26, 10:00 - A: ciao pizza 👍🏽
01/01/26, 10:02 - B: pizza? 👍 ahahah
02/01/26, 10:00 - A: www.example.com ❤
03/01/26, 03:00 - B: PIZZA ❤️
20/01/26, 10:00 - A: ok
13/01/27, 10:00 - A: later`);
  const s = compute([{ name: 'x', messages }], 2026);
  assert.equal(s.total, 5);
  assert.deepEqual(s.words[0], { key: 'pizza', count: 3 });
  assert.ok(!s.words.some(w => w.key === 'ahahah'));
  assert.deepEqual(s.emojis, [{ key: '👍', count: 2 }, { key: '❤️', count: 2 }]);
  assert.equal(s.streak.days, 3);
  assert.equal(s.links, 1);
  assert.equal(s.laughs, 1);
  assert.equal(s.people.find(p => p.name === 'A').starts, 3);
  assert.equal(s.people.find(p => p.name === 'B').starts, 1);
  assert.equal(s.hours[3], 1);
  assert.equal(s.weekdays[3], 2); // 1 Jan 2026 is a Thursday
  assert.equal(compute([{ name: 'x', messages }], 2020), null);
});

test('sent and received, and who I am', () => {
  const chat = (name, senders) => ({ name, messages: senders.map((sender, i) => ({ t: Date.UTC(2026, 0, 1, 0, i), sender, kind: 'text', text: 'hey' })) });
  const ann = chat('Ann', ['Ann', 'Nic', 'Nic']), crew = chat('Crew', ['Ann', 'Bo', 'Nic', 'Bo', 'Bo']);
  assert.equal(findMe([ann]), 'Nic'); // one-to-one: the one it is not named after
  assert.equal(findMe([crew]), null); // a single group does not say
  assert.equal(findMe([ann, crew]), 'Nic');
  assert.equal(findMe([chat('My chat', ['Ann', 'Nic'])]), null);
  const s = compute([ann, crew], 2026, 'Nic');
  assert.deepEqual([s.sent, s.total], [3, 8]);
  assert.deepEqual(s.chats.map(c => [c.key, c.count, c.sent]), [['Crew', 5, 1], ['Ann', 3, 2]]);
  assert.deepEqual(s.ranked.map(p => p.name), ['Bo', 'Ann']); // I am left out across chats
  assert.equal(compute([ann], 2026, 'Nic').ranked.length, 2); // but not inside one
});

test('chats I do not write in are left out, year by year', () => {
  const messages = [];
  for (let i = 0; i < 100; i++) messages.push({ t: Date.UTC(2025, 0, 1, 0, i), sender: i < 3 ? 'Me' : 'Bo' });
  for (let i = 0; i < 100; i++) messages.push({ t: Date.UTC(2026, 0, 1, 0, i), sender: i < 2 ? 'Me' : 'Bo' });
  const t = tally({ messages }, 'Me');
  assert.deepEqual(t.get(null), { count: 200, sent: 5 });
  assert.deepEqual([2025, 2026, null].map(y => takesPart(t.get(y))), [true, false, false]);
});

test('messages in a row: photos do not count, an answer or an hour of silence ends it', () => {
  const at = (min, sender, kind = 'text') => ({ t: Date.UTC(2026, 0, 1, 10, min), sender, kind, text: kind === 'text' ? 'hey' : '' });
  const messages = [at(0, 'A'), at(1, 'A'), ...Array.from({ length: 50 }, (_, i) => at(2, 'A', 'photo')), at(3, 'A'), at(4, 'B', 'voice'), at(5, 'A'), at(70, 'A'), at(71, 'A')];
  assert.equal(compute([{ name: 'x', messages }]).people[0].burst.n, 3);
});

test('zip: finds the chat between attachments, deflated and stored', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-'));
  try {
    const py = `import zipfile,sys
for m,n in((8,'d'),(0,'s')):
  z=zipfile.ZipFile(sys.argv[1]+'/'+n+'.zip','w',m); z.writestr('notes.txt','no'); z.writestr('a.jpg',b'x'*9999); z.writestr('_chat.txt','héllo\\n'*500); z.close()`;
    execFileSync('python3', ['-I', '-c', py, dir]);
    for (const n of ['d', 's']) {
      const text = await chatFromZip(new Blob([fs.readFileSync(path.join(dir, n + '.zip'))]));
      assert.equal(text, 'héllo\n'.repeat(500));
    }
    await assert.rejects(chatFromZip(new Blob(['nope'.repeat(20)])), /damaged/);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

test('200k messages stay fast', () => {
  const one = sampleChat(), n = one.split('\n').length;
  const messages = parseChat(Array(Math.ceil(2e5 / n)).fill(one).join('\n'));
  const t = Date.now();
  const s = compute([{ name: 'x', messages }]);
  assert.ok(s.total >= 2e5);
  assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms`);
});
