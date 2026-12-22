(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const fmt = n => Math.round(n).toLocaleString('en');
  const plural = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;
  const date = (t, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(t).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
  const hour = h => `${String(h).padStart(2, '0')}:00`;
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  function duration(ms) {
    const min = Math.round(ms / 6e4);
    if (min < 1) return 'under a minute';
    if (min < 60) return plural(min, 'minute');
    if (min < 48 * 60) return plural(Math.round(min / 60), 'hour');
    return plural(Math.floor(min / 1440), 'day');
  }

  // Chat text only ever reaches the page as text nodes, never as HTML.
  function h(tag, cls, ...kids) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.append(...kids.filter(k => k != null && k !== ''));
    return el;
  }
  const ask = t => h('p', 'ask', t), huge = t => h('h2', 'huge', t), big = t => h('h2', 'big', t), note = t => h('p', 'note', t);

  function bars(items) {
    const max = items[0].count;
    return h('ul', 'bars' + (items.length > 4 ? ' many' : ''), ...items.map(i => {
      const fill = h('div', 'fill');
      fill.style.width = Math.max(3, 100 * i.count / max) + '%';
      return h('li', '', h('div', 'row', h('span', '', i.key), h('span', '', fmt(i.count))), fill);
    }));
  }
  // Sent and received, coloured like chat bubbles: mine dark, theirs white.
  function split(sent, received, scale = 1) {
    const bar = h('div', 'split');
    bar.style.width = Math.max(4, 100 * scale) + '%';
    for (const [n, cls] of [[sent, 'sent'], [received, 'got']]) if (n) {
      const part = h('i', cls);
      part.style.flexGrow = n;
      bar.append(part);
    }
    return bar;
  }
  const legend = (a, b) => h('div', 'legend', h('span', 'sent', a), h('span', 'got', b));
  function columns(values, labels, each) {
    const max = Math.max(...values), peak = values.indexOf(max);
    const cols = h('div', 'cols', ...values.map((v, i) => {
      const el = h('i', i === peak ? 'peak' : '');
      el.style.height = 100 * v / max + '%';
      return el;
    }));
    cols.setAttribute('aria-hidden', 'true');
    return h('div', '', cols, h('div', 'axis' + (each ? ' each' : ''), ...labels.map(l => h('span', '', l))));
  }

  const namesHint = $('names').textContent;
  let me = null, all = [], held = [], chats = [], year = null, shown = [], when = null, slides = [], at = 0;

  /* ---------- Slides ---------- */
  function title(list = shown) { return list.length === 1 ? list[0].name : plural(list.length, 'chat'); }
  function period(s) { return when ? String(when) : `${date(s.first, { month: 'short', year: 'numeric' })} to ${date(s.last, { month: 'short', year: 'numeric' })}`; }

  // A streak that reaches the last day or so has not ended; the backup just stops there.
  function running(s) {
    const now = Date.now() - new Date().getTimezoneOffset() * 6e4;
    return s.streak.to >= now - 2 * 864e5;
  }

  function build(s) {
    const out = [], add = (bg, ...kids) => out.push({ bg, kids });
    const P = s.people, two = P.length === 2, got = s.total - s.sent;
    const many = s.chats.length > 1, mine = many && s.me !== null, R = s.ranked;

    add('pine', ask('Hey, got a minute?'), huge(when ? `Your ${when}` : 'The whole story'), note(`${title()}, ${date(s.first)} to ${date(s.last)}.`));

    add('lime', ask('How much did we actually write?'), huge(fmt(s.total)),
      note(`messages, about ${fmt(s.total / s.activeDays)} on every day you talked.` + (s.wordCount > 600
        ? ` That is ${fmt(s.wordCount)} words, or a ${fmt(Math.max(2, s.wordCount / 300))}-page book.` : '')),
      s.me !== null && h('div', '', split(s.sent, got), legend(`${fmt(s.sent)} sent`, `${fmt(got)} received`)));

    if (many) {
      const max = s.chats[0].count;
      add('sky', ask('Which chat got the most of it?'), big(s.chats[0].key), note(`${plural(max, 'message')} in total.`),
        h('div', '', h('ul', 'bars', ...s.chats.slice(0, 6).map(c => {
          const tap = h('button', 'tap', h('div', 'row', h('span', '', c.key), h('span', '', mine ? `${fmt(c.sent)} / ${fmt(c.count - c.sent)}` : fmt(c.count))),
            split(mine ? c.sent : c.count, mine ? c.count - c.sent : 0, c.count / max));
          tap.type = 'button';
          tap.onclick = () => openReport(c.chat, when);
          return h('li', '', tap);
        })), mine && legend('sent', 'received')), note('Tap a chat to look closer.'));
    }

    if (mine && R.length) {
      add('tangerine', ask('And who writes to me the most?'), big(R[0].name),
        note(`sent ${fmt(100 * R[0].count / got)}% of everything I received, groups included.`),
        R.length > 1 && bars(R.slice(0, 7).map(p => ({ key: p.name, count: p.count }))));
    } else if (P.length > 1) {
      const share = Math.round(100 * P[0].count / s.total);
      add('tangerine', ask('And who does all the talking?'), big(P[0].name),
        note(`sent ${share}% of all messages` + (two && share <= 52 ? '. Nearly a perfect tie.' : '.')),
        bars(P.slice(0, 7).map(p => ({ key: p.name, count: p.count }))));
    }

    const peak = s.hours.indexOf(Math.max(...s.hours)), wd = s.weekdays.indexOf(Math.max(...s.weekdays));
    add('lilac', ask('When are we most awake?'), huge(hour(peak)),
      note(`is the busiest hour, and ${DAYS[wd]} is the busiest day of the week.`),
      columns(s.hours, ['00', '06', '12', '18', '23']));

    const chart = s.monthly.length > 1 && s.monthly.length <= 120;
    const label = i => date(Date.UTC(Math.floor(i / 12), i % 12, 1), s.monthly.length > 12 ? { month: 'short', year: 'numeric' } : { month: 'short' });
    const narrow = i => label(i).slice(0, 1);
    add('butter', ask('Remember that one day?'), big(date(s.busiest.t, { weekday: 'long', day: 'numeric', month: 'long', ...(when ? {} : { year: 'numeric' }) })),
      note(`${plural(s.busiest.count, 'message')} in a single day, the most of ${when ? 'the year' : 'all time'}.`),
      chart && (s.monthly.length <= 12 ? columns(s.monthly.map(m => m.count), s.monthly.map(m => narrow(m.month)), true)
        : columns(s.monthly.map(m => m.count), [label(s.monthly[0].month), label(s.monthly[s.monthly.length - 1].month)])));

    if (s.streak.days > 1) add('pine', ask('Did we ever stop talking?'), huge(plural(s.streak.days, 'day')),
      note(running(s) ? `in a row without missing one, since ${date(s.streak.from)}, and still going.` : `in a row without missing one, ${when ? date(s.streak.from, { day: 'numeric', month: 'long' }) : date(s.streak.from)} to ${date(s.streak.to)}.`),
      s.silence.ms > 864e5 && note(`The longest silence lasted ${duration(s.silence.ms)}, ${when ? `${date(s.silence.from, { day: 'numeric', month: 'long' })} to ${date(s.silence.to, { day: 'numeric', month: 'long' })}` : `${date(s.silence.from)} to ${date(s.silence.to)}`}.`));

    if (P.length > 1) {
      const starts = [...R].sort((a, b) => b.starts - a.starts);
      // Several chats: my own time first, then the people I hear from most. One chat: fastest first.
      const timed = P.filter(p => p.reply !== null);
      const replies = mine ? [...timed.filter(p => p.name === s.me), ...timed.filter(p => p.name !== s.me)] : timed.sort((a, b) => a.reply - b.reply);
      const startTotal = P.reduce((n, p) => n + p.starts, 0);
      const myStarts = mine ? P.find(p => p.name === s.me)?.starts || 0 : 0;
      add('sky', ask('Who texts first?'), ...(mine
        ? [huge(`${fmt(100 * myStarts / startTotal)}% me`), note(`I started ${fmt(myStarts)} of ${plural(startTotal, 'conversation')}. A new one counts after 6 quiet hours.`),
          starts[0]?.starts > 0 && note(`${starts[0].name} texted first the most: ${plural(starts[0].starts, 'time')}.`)]
        : [big(starts[0].name), note(`started ${fmt(starts[0].starts)} of ${plural(startTotal, 'conversation')}. A new one counts after 6 quiet hours.`)]),
        replies.length > 1 && h('div', '', h('p', 'note', 'Typical time to reply'),
          h('ul', 'chips', ...replies.slice(0, 6).map(p => h('li', '', p.name, h('small', '', duration(p.reply)))))));
    }

    if (s.emojis.length) add('tangerine', ask('Our face, basically:'), h('div', 'emoji', s.emojis[0].key),
      note(`used ${plural(s.emojis[0].count, 'time')}, out of ${plural(s.emojiTotal, 'emoji', 'emojis')}.`),
      s.emojis.length > 1 && h('ul', 'chips', ...s.emojis.slice(1).map(e => h('li', '', e.key, h('small', '', fmt(e.count))))));

    if (s.words.length > 2) add('lime', ask('What do we keep going on about?'), huge(s.words[0].key),
      note(`${plural(s.words[0].count, 'time')}, leaving out words like “the” and “and”.`),
      h('ul', 'chips', ...s.words.slice(1).map(w => h('li', '', w.key, h('small', '', fmt(w.count))))));

    const k = s.kinds, media = [['photo', 'photo'], ['video', 'video'], ['voice', 'voice message'], ['sticker', 'sticker'], ['file', 'file'],
      ['media', Object.keys(k).some(x => ['photo', 'video', 'voice', 'sticker'].includes(x)) ? 'other attachment' : 'photo, video, sticker or voice message']];
    const chips = media.filter(([key]) => k[key]).map(([key, name]) => [k[key], k[key] === 1 ? name : name === 'photo, video, sticker or voice message' ? 'photos, videos, stickers and voice messages' : name + 's']);
    const total = chips.reduce((n, c) => n + c[0], 0);
    if (total) {
      const extra = [s.links && plural(s.links, 'link'), k.deleted && `${plural(k.deleted, 'message')} deleted afterwards`].filter(Boolean);
      add('lilac', ask('Not everything needs words'), huge(fmt(total)), chips.length === 1 ? note(chips[0][1] + '.') : h('ul', 'chips', ...chips.map(([n, name]) => h('li', '', `${fmt(n)} ${name}`))),
        extra.length && note(`Plus ${extra.join(' and ')}.`));
    }

    if (s.awards.length) add('butter', ask('And the awards go to…'), h('ul', 'awards', ...s.awards.map(a =>
      h('li', '', h('span', 'icon', a.icon), h('div', '', h('b', '', `${a.title}: ${a.name}`), h('div', '', a.why))))));

    out.push({ bg: 'sky', card: s, kids: [ask('That was us. Keep a copy?')] });
    return out;
  }

  /* ---------- Sharing ---------- */
  const SITE = 'https://magform.github.io/chat-wrapped/';
  const link = location.protocol === 'https:' ? location.origin + location.pathname : SITE; // a copy hosted elsewhere shares itself

  // The picture may be posted in public: phone numbers are always shortened, and names can be hidden.
  function forCard(s, hide) {
    let n = 0;
    const safe = name => name === s.me ? 'Me' : hide ? `Person ${++n}`
      : name.replace(/^(\+\d{2})\d{4,}(\d{2})/, '$1 … $2').replace(/ \(…\d+\)$/, '');
    return {
      title: shown.length > 1 ? title() : hide ? 'One chat' : safe(title()),
      period: period(s), fmt, site: link.replace(/^https?:\/\/|\/$/g, ''),
      stats: { ...s, ranked: s.ranked.slice(0, 3).map(p => ({ name: safe(p.name), count: p.count })) },
    };
  }

  function cardSlide(box, s) {
    // No names in the text, only the total.
    const text = `${fmt(s.total)} WhatsApp messages${when ? ` in ${when}` : ''}. Make your own wrapped, your chats stay on your device:`;
    const enc = encodeURIComponent, holder = h('div', 'actions');
    let file = null, turn = 0;

    async function draw(hide) {
      const mine = ++turn, canvas = await drawCard(forCard(s, hide));
      const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
      if (mine !== turn) return; // the switch was flipped again meanwhile
      canvas.className = 'card';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Summary: ${plural(s.total, 'message')}, ${period(s)}`);
      file = new File([blob], `chat-wrapped-${when || 'all-time'}.png`, { type: 'image/png' });
      holder.replaceChildren(canvas);
    }

    const save = h('button', '', 'Save image');
    save.onclick = () => {
      if (!file) return;
      const a = h('a'), url = URL.createObjectURL(file);
      a.href = url; a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1e4);
    };
    const main = h('div', 'actions', save);
    const probe = new File([''], 'x.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [probe], text })) {
      const share = h('button', '', 'Share');
      // The link goes inside the text: many apps drop a separate link when there is a picture.
      share.onclick = () => { if (file) navigator.share({ files: [file], text: `${text} ${link}` }).catch(() => {}); }; // closing the sheet rejects
      main.prepend(share);
    }

    const socials = [
      ['WhatsApp', `https://wa.me/?text=${enc(`${text} ${link}`)}`],
      ['Telegram', `https://t.me/share/url?url=${enc(link)}&text=${enc(text)}`],
      ['X', `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(link)}`],
      ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`],
    ].map(([name, href]) => {
      const a = h('a', '', name);
      a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', `Share the link on ${name}`);
      return a;
    });
    const copy = h('button', 'link', 'Copy link');
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(link); copy.textContent = 'Copied'; } catch { copy.textContent = link; }
      setTimeout(() => { copy.textContent = 'Copy link'; }, 4000);
    };

    const box2 = h('input'), hide = h('label', 'hide', box2, 'Hide names in the image');
    box2.type = 'checkbox';
    box2.onchange = () => draw(box2.checked);
    box.className = 'sharing';
    box.append(holder, hide, main, h('div', 'actions', ...socials, copy));
    draw(false);
  }

  function show(i) {
    at = Math.max(0, Math.min(slides.length - 1, i));
    const { bg, kids, card } = slides[at];
    const story = $('story'), box = h('div', '', ...kids.filter(Boolean));
    story.style.setProperty('--bg', `var(--${bg})`);
    story.classList.toggle('dark', bg === 'pine');
    $('slide').replaceChildren(box);
    $('slide').scrollTop = 0;
    if (card) cardSlide(box, card);
    [...$('progress').children].forEach((el, n) => el.classList.toggle('on', n <= at));
    $('prev').style.visibility = at ? '' : 'hidden';
    $('next').textContent = at === slides.length - 1 ? 'Play again' : 'Next';
    $('slide').focus({ preventScroll: true });
  }
  const next = () => show(at === slides.length - 1 ? 0 : at + 1);

  let back = null; // what to show when the story closes
  function play(list, period, onClose) {
    shown = list; when = period; back = onClose;
    slides = build(Stats.compute(shown, when, me));
    $('progress').replaceChildren(...slides.map(() => h('i')));
    $('home').hidden = $('report').hidden = true; $('story').hidden = false;
    show(0);
  }
  function close() { $('story').hidden = true; back(); }
  function goHome() { $('home').hidden = false; $('play').focus(); }

  /* ---------- One chat up close ---------- */
  let leave = null;
  function openReport(chat, period) {
    const from = $('story').hidden ? 'home' : 'story';
    leave = () => {
      $('report').hidden = true; $(from).hidden = false;
      if (from === 'story') $('slide').focus({ preventScroll: true });
    };
    $('story').hidden = $('home').hidden = true; $('report').hidden = false;
    report(chat, chat.tally.has(period) ? period : null);
  }

  function report(chat, period) {
    const s = Stats.compute([chat], period, me, true), P = s.people, got = s.total - s.sent;
    const mine = s.me !== null, others = P.filter(p => p.name !== s.me);
    // Compare me with the most active others, or the top three when I am unknown.
    const pair = (mine ? [P.find(p => p.name === s.me), ...others] : others).slice(0, 3);
    const tile = (color, name, ...kids) => {
      const el = h('div', 'tile', h('h3', '', name), ...kids.filter(Boolean));
      el.style.setProperty('--c', `var(--${color})`);
      return el;
    };
    const chips = (items, count = true) => h('ul', 'chips', ...items.map(i => h('li', '', i.key, count && h('small', '', fmt(i.count)))));
    const per = (n, d) => d ? n / d : 0;

    const leaveBtn = h('button', 'quiet', 'Back');
    leaveBtn.type = 'button'; leaveBtn.onclick = () => leave();
    const years = [...chat.tally.keys()].filter(y => y !== null).sort((a, b) => b - a);
    const yearBar = h('div', 'years', ...(years.length > 1 ? [...years, null] : []).map(y => {
      const b = h('button', '', y === null ? 'All time' : String(y));
      b.type = 'button'; b.setAttribute('aria-pressed', y === period);
      b.onclick = () => report(chat, y);
      return b;
    }));

    const month = i => date(Date.UTC(Math.floor(i / 12), i % 12, 1), { month: 'short', year: 'numeric' });
    const M = s.monthly, wd = s.weekdays.indexOf(Math.max(...s.weekdays)), peak = s.hours.indexOf(Math.max(...s.hours));
    const rows = [
      ['Messages', p => fmt(p.count)],
      ['Words per message', p => per(p.words, p.text).toFixed(1)],
      ['Texted first', p => fmt(p.starts)],
      ['Usual reply time', p => p.reply === null ? '–' : p.reply < 6e4 ? '< 1 min' : p.reply < 36e5 ? `${fmt(p.reply / 6e4)} min` : `${(p.reply / 36e5).toFixed(1)} h`],
      ['Most sent in a row', p => fmt(p.burst.n)],
      ['Laughed in', p => `${fmt(100 * per(p.laughs, p.count))}%`],
      ['Asked something', p => `${fmt(100 * per(p.questions, p.count))}%`],
      ['After midnight', p => `${fmt(100 * per(p.night, p.count))}%`],
      ['Media', p => fmt(p.media)],
      ['Deleted', p => fmt(p.deleted)],
    ];
    const versus = h('table', 'versus',
      h('thead', '', h('tr', '', h('td'), ...pair.map(p => h('th', '', p.name)))),
      h('tbody', '', ...rows.map(([name, value]) => h('tr', '', h('th', '', name), ...pair.map(p => h('td', '', value(p)))))));
    const compare = tile('white', pair.length > 1 ? 'Side by side' : 'In numbers', versus);
    compare.classList.add('wide');

    const playBtn = h('button', 'play', 'Play this chat as a wrapped');
    playBtn.type = 'button';
    playBtn.onclick = () => {
      const saved = [shown, when, back, slides, at], out = leave;
      play([chat], period, () => { // put back the story this report was opened from, if any
        [shown, when, back, slides, at] = saved;
        $('progress').replaceChildren(...slides.map((_, n) => h('i', n <= at ? 'on' : '')));
        if (slides.length) show(at);
        leave = out; $('report').hidden = false; $('sheet').focus({ preventScroll: true });
      });
    };

    $('sheet').replaceChildren(...[leaveBtn, h('h2', '', chat.name), note(`${date(s.first)} to ${date(s.last)}, ${plural(s.activeDays, 'day')} with messages.`), yearBar,
      h('div', 'tiles', ...[
        tile('lime', 'Messages', big(fmt(s.total)), mine && split(s.sent, got), mine && legend(`${fmt(s.sent)} sent`, `${fmt(got)} received`)),
        M.length > 1 && tile('sky', `Month by month, the most in ${month(M.reduce((a, b) => b.count > a.count ? b : a).month)}`,
          columns(M.map(m => m.count), [month(M[0].month), month(M[M.length - 1].month)])),
        compare,
        others.length > 1 && tile('tangerine', 'Who writes the most', bars(P.slice(0, 10).map(p => ({ key: p.name, count: p.count })))),
        tile('lilac', `Busiest around ${hour(peak)}`, columns(s.hours, ['00', '06', '12', '18', '23'])),
        tile('butter', `Busiest on ${DAYS[wd]}s`, columns(s.weekdays, DAYS.map(d => d.slice(0, 1)), true)),
        pair.some(p => p.topWords.length) && tile('sky', 'Favourite words', ...pair.filter(p => p.topWords.length).flatMap(p => [h('p', 'who', p.name), chips(p.topWords)])),
        s.emojis.length && tile('tangerine', 'Favourite emojis', ...pair.filter(p => p.topEmojis.length).flatMap(p => [h('p', 'who', p.name), chips(p.topEmojis)])),
        tile('lime', 'Days to remember', h('p', '', `Busiest day: ${date(s.busiest.t)}, with ${plural(s.busiest.count, 'message')}.`),
          h('p', '', `Longest streak: ${plural(s.streak.days, 'day')}${s.streak.days < 2 ? '' : running(s) ? ', and still going' : `, until ${date(s.streak.to)}`}.`),
          s.silence.ms > 864e5 && h('p', '', `Longest silence: ${duration(s.silence.ms)}, from ${date(s.silence.from)}.`)),
      ].filter(Boolean)), playBtn].filter(Boolean));
    $('report').scrollTop = 0;
    $('sheet').focus({ preventScroll: true });
  }

  function search() {
    const q = $('search').value.trim().toLowerCase(), hits = all.filter(c => c.name.toLowerCase().includes(q));
    $('matches').replaceChildren(...hits.slice(0, 60).map(c => {
      const b = h('button', '', h('span', '', c.name), h('small', '', fmt(c.messages.length)));
      b.type = 'button'; b.onclick = () => openReport(c, year);
      return h('li', '', b);
    }), ...(hits.length ? [] : [h('li', '', h('p', '', 'No chat with that name.'))]));
  }

  /* ---------- Loading ---------- */
  function status(text, error) {
    $('status').textContent = text;
    $('status').className = error ? 'error' : '';
    if (error) $('status').scrollIntoView({ block: 'nearest' });
  }

  const PANELS = ['pick', 'unlock', 'ready'];
  function panel(id) { for (const p of PANELS) $(p).hidden = p !== id; }
  const tick = () => new Promise(r => setTimeout(r, 30)); // let a status message paint before heavy work

  function loaded(list) {
    all = list.sort((a, b) => b.messages.length - a.messages.length);
    me = Stats.findMe(all);
    for (const c of all) c.tally = Stats.tally(c, me);
    $('search').value = '';
    search();
    panel('ready');
    scope();
    $('play').focus();
  }

  function scope() {
    const years = new Map();
    for (const c of all) for (const [y, t] of c.tally) if (y !== null) years.set(y, (years.get(y) || 0) + t.count);
    const sorted = [...years.keys()].sort((a, b) => b - a);
    // In early January the newest year is nearly empty, so start on the one before it.
    year = sorted.find(y => years.get(y) >= 50) ?? sorted[0];
    const options = sorted.length > 1 ? [...sorted, null] : sorted;
    $('years').replaceChildren(...options.map(y => {
      const b = h('button', '', y === null ? 'All time' : String(y));
      b.type = 'button';
      b.setAttribute('aria-pressed', y === year);
      b.onclick = () => { year = y; for (const x of $('years').children) x.setAttribute('aria-pressed', x === b); choose(); };
      return b;
    }));
    choose();
  }

  // c.keep is the person's own choice; while it is undefined the 3% rule decides, for the chosen period.
  const kept = c => c.keep ?? (me === null || Stats.takesPart(c.tally.get(year)));

  function choose() {
    const near = all.filter(c => c.tally.has(year)), many = all.length > 1;
    $('choose').hidden = !many;
    $('rule').hidden = $('auto').hidden = me === null;
    if (many) {
      near.sort((a, b) => b.tally.get(year).count - a.tally.get(year).count);
      $('list').replaceChildren(...near.map(c => {
        const t = c.tally.get(year), box = h('input');
        box.type = 'checkbox';
        box.checked = kept(c);
        box.onchange = () => { c.keep = box.checked; summary(near); };
        return h('li', '', h('label', '', box, h('span', '', c.name), h('small', '', me === null ? fmt(t.count) : `${fmt(t.sent)} / ${fmt(t.count - t.sent)}`)));
      }));
    }
    summary(near, !many);
  }

  function summary(near, everything) {
    chats = everything ? near : near.filter(kept);
    const names = new Set();
    let total = 0;
    for (const c of chats) {
      total += c.tally.get(year).count;
      for (const m of c.messages) if (year === null || new Date(m.t).getUTCFullYear() === year) names.add(m.sender);
    }
    $('found').textContent = chats.length ? `${title(chats)}: ${plural(total, 'message')} from ${plural(names.size, 'person', 'people')}.` : 'No chats chosen. Tick at least one.';
    $('chosen').textContent = `${fmt(chats.length)} of ${plural(near.length, 'chat')} included${me === null ? '' : ' (sent / received)'}`;
    $('play').disabled = !chats.length;
  }

  function setAll(keep) { for (const c of all) c.keep = keep; choose(); }

  const isEncrypted = f => /\.crypt15$/i.test(f.name);
  const isNames = f => /\.vcf$/i.test(f.name) || /^wa\b.*\.(db|crypt15)$/i.test(f.name);
  const plain = new WeakSet(); // files that turned out to be unencrypted databases, whatever they are called
  const isDatabase = f => /\.db$/i.test(f.name) || plain.has(f);

  // A backup needs a key and maybe a contacts file, so its files wait here until the form is sent.
  function hold(files) {
    held.push(...files);
    const names = held.filter(isNames).map(f => f.name);
    if (names.length) $('names').textContent = `Names from: ${names.join(', ')}`;
    $('key').hidden = $('keynote').hidden = !held.some(isEncrypted);
    document.querySelector('label[for=key]').hidden = $('key').hidden;
    panel('unlock');
    ($('key').hidden ? $('open') : $('key')).focus();
    status(held.some(f => !isNames(f)) ? '' : 'Now add the backup itself: drop msgstore.db.crypt15 here, or go back and choose it.');
  }

  async function openBackup() {
    const main = held.filter(f => !isNames(f));
    if (!main.length) throw new Error('Add the backup itself too: msgstore.db.crypt15.');
    const key = held.some(isEncrypted) ? Backup.parseKey($('key').value) : null;
    const database = async f => new Sqlite(isEncrypted(f) ? await Backup.decrypt(f, key) : new Uint8Array(await f.arrayBuffer()));
    const contacts = new Backup.Contacts();
    for (const f of held.filter(isNames)) {
      try {
        if (/\.vcf$/i.test(f.name)) contacts.addVcf(await f.text()); else contacts.addDatabase(await database(f));
      } catch (e) { throw new Error(`${f.name}: ${e.message}`); }
    }
    const list = [];
    for (const f of main) list.push(...Backup.readChats(await database(f), contacts));
    if (!list.length) throw new Error('The backup opened, but it has no messages.');
    return list;
  }

  async function open(files) {
    files = [...files];
    if (!files.length) return;
    for (const f of files) if (await f.slice(0, 15).text().catch(() => '') === 'SQLite format 3') plain.add(f);
    const old = files.find(f => /\.crypt(\d|1[0-4])$/i.test(f.name));
    if (old) return status(`${old.name} uses WhatsApp's own key, which stays on the phone. Turn on end-to-end encrypted backup to get a .crypt15 file.`, true);
    const backup = files.filter(f => isEncrypted(f) || isNames(f) || isDatabase(f));
    if (backup.length || !$('unlock').hidden) {
      if (backup.length < files.length) return status('Add exported chats and a backup separately.', true);
      return hold(backup);
    }
    const list = [], failed = [];
    for (const f of files) {
      status(`Reading ${f.name}…`);
      await tick();
      try {
        const messages = Parse.parseChat(/\.zip$/i.test(f.name) || /zip/.test(f.type) ? await Zip.chatFromZip(f) : await f.text());
        if (!messages.length) throw new Error('No messages found. Is it a chat exported from WhatsApp?');
        list.push({ name: Parse.chatName(f.name).replace(/^_chat$/, 'My chat'), messages });
      } catch (e) { failed.push(`${f.name}: ${e.message}`); }
    }
    status(failed.join(' '), failed.length > 0);
    if (list.length) loaded(list);
  }

  function reset() {
    all = []; chats = []; held = [];
    $('file').value = $('contacts').value = $('key').value = '';
    $('names').textContent = namesHint;
    status('');
    panel('pick');
  }

  $('file').onchange = e => { open(e.target.files); };
  $('contacts').onchange = e => { open(e.target.files); };
  $('search').oninput = search;
  $('auto').onclick = () => setAll(undefined);
  $('everything').onclick = () => setAll(true);
  $('nothing').onclick = () => setAll(false);
  $('unlock').onsubmit = async e => {
    e.preventDefault();
    $('open').disabled = true;
    status('Opening the backup… a large one can take a minute.');
    await tick();
    try {
      const list = await openBackup();
      reset();
      loaded(list);
    } catch (err) {
      status(err instanceof RangeError ? 'This backup is too large for this browser. Export single chats instead.' : err.message, true);
    }
    $('open').disabled = false;
  };
  $('demo').onclick = () => { status(''); loaded([{ name: 'Sample group', messages: Parse.parseChat(sampleChat()) }]); };
  $('play').onclick = () => play(chats, year, goHome);
  $('reset').onclick = $('cancel').onclick = reset;
  $('close').onclick = close; $('next').onclick = next; $('prev').onclick = () => show(at - 1);

  addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('over'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').classList.remove('over'); });
  addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('over'); if (!$('home').hidden) open(e.dataTransfer.files); });

  addEventListener('keydown', e => {
    if (!$('report').hidden) { if (e.key === 'Escape') leave(); return; }
    if ($('story').hidden) return;
    if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') show(at - 1);
    else if (e.key === 'Escape') close();
  });
  let x0 = null, y0 = 0;
  $('slide').addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  $('slide').addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) dx < 0 ? next() : show(at - 1);
  });
})();
