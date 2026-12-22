(function (root) {
  'use strict';

  const HOUR = 3600e3, DAY = 24 * HOUR;
  const NEW_CONVERSATION = 6 * HOUR; // silence after which the next message "starts" a conversation

  const STOP = new Set((
    // English
    'again way too lot thing things then sure right maybe every the and you that this with for are was were but not have has had what when where who why how all any can could would should will just like dont don\'t didn\'t doesn\'t isn\'t i\'m im i\'ll i\'ve it\'s its it\'ll that\'s there\'s you\'re they\'re we\'re they them their there then than from your yours our out about into over some one get got too also been being did does she her him his hers here only now yes yeah okay very more much really going know think want need make let see because well still even back after before other which these those our ' +
    // Italian
    'che non per con una uno del della dello dei degli delle dal dalla dai nel nella nei sul sulla alla allo agli alle gli les sono sei siamo siete era ero eri hai abbiamo avete hanno aveva come cosa dove quando perché perchè perche chi cui più piu meno anche ancora già gia poi però pero quindi allora solo tutto tutti tutte tutta questo questa questi queste quello quella quelli quelle mio mia miei tuo tua suo sua loro noi voi lui lei mi ti si ci vi se ma sia stato stata fare fatto fai faccio andare vado vai puoi posso può puo devo devi deve bene sì oggi domani ieri adesso ora tipo c\'è cioè cioe comunque magari proprio molto tanto troppo niente nulla qualcosa senza sempre mai dopo prima vuoi voglio ok boh dell all nell l\'ho com\'è cos\'è po ' +
    // Spanish / Portuguese / French / German
    'los las una por para pero más muy esta este esto eso esa como qué está estoy eres soy ser hay tiene tengo porque cuando donde todo todos bien también nada algo mucho sus del uma não com mais mas você isso está para pra vou tem bem aqui les des est pas que qui dans pour sur avec une mais tout nous vous ils elle c\'est j\'ai suis fait plus très bien und der die das ist nicht ich wir ihr sie ein eine einen mit auf für von dem den des auch noch aber wie was wenn dann nur mal hab habe hast sind schon oder'
  ).split(/\s+/));

  let EMOJI;
  try { EMOJI = new RegExp('\\p{RGI_Emoji}|\\p{Emoji_Presentation}|[\\p{Extended_Pictographic}--[©®™]]', 'gv'); }
  catch { EMOJI = /\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})?(?:\u200d\p{Extended_Pictographic}\ufe0f?)*/gu; }
  const LAUGH = /(?<!\p{L})(?:[ah]*(?:ha|ah){2,}[ah]*|(?:ja){2,}j?|(?:he){2,}|k{4,}|lo+l|lmf?ao+|rofl|xd+)(?!\p{L})|😂|🤣/iu;
  const LAUGH_WORD = /^(?:[ah]{4,}|(?:ja){2,}j?|(?:he){2,}|k{4,}|lo+l|lmf?ao+|xd+)$/;
  const URL_RE = /https?:\/\/\S+|www\.\S+/gi;

  const inc = (map, key, n = 1) => map.set(key, (map.get(key) || 0) + n);
  const top = (map, n = Infinity) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n).map(([key, count]) => ({ key, count }));
  const dayOf = t => Math.floor(t / DAY);
  const normEmoji = e => {
    e = e.replace(/\p{Emoji_Modifier}/gu, '');
    return /^\p{Emoji_Presentation}/u.test(e) || e.length > 2 ? e : e.replace(/\ufe0f?$/, '\ufe0f');
  };
  const median = xs => { xs.sort((a, b) => a - b); return xs.length ? xs[xs.length >> 1] : null; };

  // Which sender is the person whose chats these are? A backup says so (chat.me). For exports: the only one
  // who is in every chat, or in a one-to-one chat the one it is not named after. Null when it is a guess.
  function findMe(chats) {
    if (chats.length && chats.every(c => c.me)) return chats[0].me;
    const senders = chats.map(c => new Set(c.messages.map(m => m.sender)));
    if (!senders.length) return null;
    let all = [...senders[0]].filter(s => senders.every(set => set.has(s)));
    if (all.length > 1) all = all.filter(s => !chats.some((c, i) => senders[i].size === 2 && c.name === s));
    return all.length === 1 && (chats.length > 1 || senders[0].size === 2) ? all[0] : null;
  }

  // Messages per year in one chat: Map of year (and null for all time) to { count, sent }.
  function tally(chat, me) {
    const out = new Map([[null, { count: 0, sent: 0 }]]);
    for (const m of chat.messages) {
      const y = new Date(m.t).getUTCFullYear();
      if (!out.has(y)) out.set(y, { count: 0, sent: 0 });
      for (const t of [out.get(y), out.get(null)]) { t.count++; if (m.sender === me) t.sent++; }
    }
    return out;
  }
  // Muted groups, newsletters and delivery codes would drown everything else: a chat counts if I wrote 3% of it.
  const takesPart = t => t.sent > 0 && t.sent / t.count >= 0.03;

  // detail also counts words per person, which is only worth it for a single chat.
  // chats: [{ name, messages }]. year: number, or null for everything. me: see findMe.
  function compute(chats, year = null, me = null, detail = false) {
    const people = new Map(), words = new Map(), emojis = new Map(), kinds = new Map();
    const hours = Array(24).fill(0), weekdays = Array(7).fill(0), days = new Map(), months = new Map();
    const perChat = [], times = [];
    let total = 0, wordCount = 0, links = 0, laughs = 0;

    const person = name => {
      let p = people.get(name);
      if (!p) people.set(name, p = { name, count: 0, text: 0, words: 0, media: 0, voice: 0, deleted: 0, night: 0,
        early: 0, laughs: 0, questions: 0, starts: 0, burst: { n: 0 }, replies: [], emojis: new Map(), vocab: new Map() });
      return p;
    };

    for (const chat of chats) {
      let prev = null, run = 0, n = 0, mine = 0;
      for (const m of chat.messages) {
        if (year !== null && new Date(m.t).getUTCFullYear() !== year) continue;
        const p = person(m.sender), d = new Date(m.t), h = d.getUTCHours();
        total++; n++; p.count++;
        if (m.sender === me) mine++;
        times.push(m.t);
        hours[h]++; weekdays[(d.getUTCDay() + 6) % 7]++; // Monday first
        inc(days, dayOf(m.t));
        inc(months, d.getUTCFullYear() * 12 + d.getUTCMonth());
        if (h < 5) p.night++; else if (h < 8) p.early++;

        const gap = prev ? m.t - prev.t : Infinity;
        if (gap >= NEW_CONVERSATION) p.starts++;
        else if (prev.sender !== m.sender && gap >= 0) p.replies.push(gap);
        // Written messages only: a hundred holiday photos sent at once are not a hundred messages in a row.
        if (!prev || prev.sender !== m.sender || gap >= HOUR) run = 0;
        if (m.kind === 'text' && ++run > p.burst.n) p.burst = { n: run, t: m.t, chat: chat.name };
        prev = m;

        inc(kinds, m.kind);
        if (m.kind === 'deleted') p.deleted++;
        else if (m.kind !== 'text') p.media++;
        if (m.kind === 'voice') p.voice++;
        if (!m.text) continue;

        p.text++;
        const found = m.text.match(URL_RE);
        if (found) links += found.length;
        const clean = m.text.replace(URL_RE, ' ').replace(/@\S+/g, ' ');
        for (const e of clean.match(EMOJI) || []) { const k = normEmoji(e); inc(emojis, k); inc(p.emojis, k); }
        if (LAUGH.test(clean)) { laughs++; p.laughs++; }
        if (clean.includes('?')) p.questions++;
        for (const w of clean.toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{M}]+(?:'[\p{L}\p{M}]+)*/gu) || []) {
          wordCount++; p.words++;
          if (w.length > 2 && !STOP.has(w) && !LAUGH_WORD.test(w)) { inc(words, w); if (detail) inc(p.vocab, w); }
        }
      }
      if (n) perChat.push({ key: chat.name, chat, count: n, sent: mine });
    }
    if (!total) return null;

    times.sort((a, b) => a - b);
    let silence = { ms: 0, from: times[0], to: times[0] };
    for (let i = 1; i < times.length; i++) {
      const ms = times[i] - times[i - 1];
      if (ms > silence.ms) silence = { ms, from: times[i - 1], to: times[i] };
    }
    const active = [...days.keys()].sort((a, b) => a - b);
    let streak = { days: 0 }, start = active[0];
    active.forEach((d, i) => {
      if (i && d !== active[i - 1] + 1) start = d;
      if (d - start + 1 > streak.days) streak = { days: d - start + 1, from: start * DAY, to: d * DAY };
    });

    const list = [...people.values()].sort((a, b) => b.count - a.count).map(p => ({
      ...p, reply: p.replies.length >= 5 ? median(p.replies) : null, emoji: top(p.emojis, 1)[0] || null, topEmojis: top(p.emojis, 5), topWords: top(p.vocab, 6),
    }));
    const [firstMonth, lastMonth] = [Math.min(...months.keys()), Math.max(...months.keys())];
    const monthly = [];
    for (let i = firstMonth; i <= lastMonth; i++) monthly.push({ month: i, count: months.get(i) || 0 });
    const [bestDay] = top(days, 1);

    // Across several chats I am in all of them, so ranking me against the others says nothing.
    const ranked = me !== null && perChat.length > 1 ? list.filter(p => p.name !== me) : list;

    return {
      me: people.has(me) ? me : null, sent: people.get(me)?.count || 0, ranked,
      total, wordCount, links, laughs, hours, weekdays, monthly, silence, streak,
      first: times[0], last: times[times.length - 1],
      activeDays: active.length, spanDays: active[active.length - 1] - active[0] + 1,
      busiest: { t: bestDay.key * DAY, count: bestDay.count },
      people: list, chats: perChat.sort((a, b) => b.count - a.count),
      words: top(words, 8), emojis: top(emojis, 8), emojiTotal: [...emojis.values()].reduce((a, b) => a + b, 0),
      kinds: Object.fromEntries(kinds), awards: awards(ranked, total, perChat.length > 1),
    };
  }

  // One award per person until everyone has one, then the leftovers go to whoever earned them.
  function awards(people, total, several) {
    const where = b => ` (${several ? b.chat + ', ' : ''}${new Date(b.t).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })})`;
    const pool = people.filter(p => p.count >= Math.max(10, Math.min(100, total * 0.01)));
    if (pool.length < 2) return [];
    const pct = x => Math.round(x * 100) + '%';
    const defs = [
      ['Night owl', '🦉', p => p.night / p.count, p => p.night >= 3 && p.night / p.count >= 0.03, p => `${pct(p.night / p.count)} of messages sent between midnight and 5`],
      ['Early bird', '🐓', p => p.early / p.count, p => p.early >= 3 && p.early / p.count >= 0.03, p => `${pct(p.early / p.count)} of messages sent between 5 and 8 in the morning`],
      ['Novelist', '📖', p => p.words / (p.text || 1), p => p.text >= 5, p => `${(p.words / p.text).toFixed(1)} words per message`],
      ['Can\'t wait', '⏳', p => p.burst.n, p => p.burst.n >= 5, p => `once wrote ${p.burst.n} messages in a row before anyone answered${where(p.burst)}`],
      ['Best audience', '😂', p => p.laughs / p.count, p => p.laughs >= 3, p => `laughed in ${p.laughs.toLocaleString('en')} messages`],
      ['Interrogator', '🕵️', p => p.questions / p.count, p => p.questions >= 3, p => `${p.questions.toLocaleString('en')} messages with a question`],
      ['Podcaster', '🎙️', p => p.voice, p => p.voice >= 3, p => `${p.voice.toLocaleString('en')} voice messages`],
      ['Curator', '🖼️', p => p.media, p => p.media >= 3, p => `shared ${p.media.toLocaleString('en')} photos, stickers and other media`],
      ['Second thoughts', '🫣', p => p.deleted, p => p.deleted >= 2, p => `deleted ${p.deleted} messages`],
    ];
    const won = new Map(), out = [];
    for (const [title, icon, score, ok, why] of defs) {
      const ranked = pool.filter(ok).sort((a, b) => score(b) - score(a));
      if (!ranked.length) continue;
      const p = ranked[0];
      inc(won, p.name);
      out.push({ title, icon, name: p.name, why: why(p), nth: won.get(p.name) });
    }
    return out.sort((a, b) => a.nth - b.nth).slice(0, 5);
  }

  const api = { compute, findMe, tally, takesPart };
  if (typeof module !== 'undefined') module.exports = api; else root.Stats = api;
})(globalThis);
