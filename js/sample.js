// An invented group chat, written in the real export format so the demo runs the same code as your own file.
(function (root) {
  'use strict';
  function sampleChat() {
    let seed = 7;
    const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const pick = xs => xs[Math.floor(rnd() * xs.length)];
    const who = ['Marta', 'Marta', 'Marta', 'Leo', 'Leo', 'Priya', 'Priya', 'Tomás', 'Jun'];
    const lines = ['pizza tonight?', 'who is bringing the speaker', 'hahahaha', 'train is late again 🙃', 'okay leaving home now', 'I found the best ramen place, we have to go',
      'did anyone feed the cat? 🐈', 'pizza pizza pizza 🍕', 'on my way 🏃', 'love this ❤️', 'climbing on Thursday?', 'that ramen was unreal 🍜', '😂😂', 'can someone send the photos', 'the cat is on the table again 😂',
      'see you at the station', 'wait what', 'I cannot believe we booked the trip! 🎉', 'https://example.com/trip', 'climbing was brutal, my arms are gone', 'happy birthday!! 🎂🎉', 'good morning ☀️', 'voting for ramen'];
    const pad = n => String(n).padStart(2, '0');
    const out = [];
    for (let d = 0; d < 350; d++) {
      const date = new Date(Date.UTC(2026, 0, 3 + d));
      const summer = date.getUTCMonth() === 6 ? 2.2 : 1;
      if (d > 100 && d < 109) continue;
      let min = 420 + Math.floor(rnd() * 500);
      const n = d === 192 ? 140 : Math.floor(rnd() * 22 * summer) + (rnd() < 0.05 ? 0 : 1);
      for (let i = 0; i < n && min < 1439; i++) {
        min += Math.floor(rnd() ** 3 * (n > 100 ? 14 : 90));
        if (min > 1439) break;
        const s = pick(who), r = rnd();
        const body = r < 0.07 ? '<Media omitted>' : r < 0.1 ? `PTT-2026-WA${pad(i)}.opus (file attached)` : r < 0.14 ? `IMG-2026-WA${pad(i)}.jpg (file attached)` : r < 0.15 ? 'This message was deleted' : pick(lines);
        out.push(`${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/2026, ${pad(Math.floor(min / 60))}:${pad(min % 60)} - ${s}: ${body}`);
      }
    }
    return out.join('\n');
  }
  if (typeof module !== 'undefined') module.exports = { sampleChat }; else root.sampleChat = sampleChat;
})(globalThis);
