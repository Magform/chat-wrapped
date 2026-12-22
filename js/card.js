// The shareable picture (1080 x 1920).
(function (root) {
  'use strict';
  const INK = '#10241f', PINE = '#123b33', LIME = '#d4f59a';
  const FONT = "Bricolage, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', system-ui, sans-serif";

  async function drawCard({ title, period, stats: s, fmt, site }) {
    await document.fonts.load(`800 100px Bricolage`).catch(() => {});
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1920;
    const g = c.getContext('2d');
    const text = (str, x, y, size, color, weight = 700, max = 920) => {
      g.fillStyle = color;
      do { g.font = `${weight} ${size}px ${FONT}`; size -= 2; } while (size > 22 && g.measureText(str).width > max);
      if (g.measureText(str).width > max) {
        const chars = [...str];
        while (chars.length && g.measureText(chars.join('') + '…').width > max) chars.pop();
        str = chars.join('') + '…';
      }
      g.fillText(str, x, y);
    };
    const bubble = (x, y, w, h, color) => {
      g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, [52, 52, 10, 52]); g.fill();
    };

    g.fillStyle = PINE; g.fillRect(0, 0, 1080, 1920);
    text(title, 80, 170, 62, '#fff');
    text(period, 80, 240, 44, LIME, 500);

    bubble(60, 300, 960, 430, LIME);
    text(fmt(s.total), 110, 540, 230, INK, 800, 860);
    text(s.total === 1 ? 'message' : 'messages', 116, 625, 60, INK);
    if (s.me !== null) text(`${fmt(s.sent)} sent, ${fmt(s.total - s.sent)} received`, 116, 690, 42, INK, 500, 860);

    bubble(60, 770, 960, 500, '#fff');
    text(s.ranked.length < s.people.length ? 'Who writes to me most' : 'Most talkative', 110, 850, 40, INK, 500);
    s.ranked.slice(0, 3).forEach((p, i) => {
      const y = 935 + i * 115;
      text(p.name, 110, y, 52, INK, 700, 600);
      g.textAlign = 'right'; text(fmt(p.count), 970, y, 48, INK, 700, 240); g.textAlign = 'left';
      g.fillStyle = ['#ff8a5c', '#cbb8ff', '#9fdcff'][i];
      g.beginPath(); g.roundRect(110, y + 22, Math.max(24, 860 * p.count / s.ranked[0].count), 24, 12); g.fill();
    });

    bubble(60, 1310, 465, 400, '#cbb8ff');
    text('Top emoji', 105, 1385, 40, INK, 500, 380);
    text(s.emojis.length ? s.emojis[0].key : '—', 105, 1610, 190, INK, 800, 380);
    bubble(555, 1310, 465, 400, '#ffe17d');
    text('Longest streak', 600, 1385, 40, INK, 500, 380);
    text(fmt(s.streak.days), 600, 1580, 170, INK, 800, 380);
    text(s.streak.days === 1 ? 'day' : 'days in a row', 600, 1655, 44, INK, 700, 380);

    text('Make yours, free and private', 80, 1795, 38, '#fff', 500);
    text(site, 80, 1855, 50, LIME, 800);
    return c;
  }
  root.drawCard = drawCard;
})(globalThis);
