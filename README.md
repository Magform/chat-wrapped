# Chat Wrapped

Turns WhatsApp chats into a wrapped-style story: who talks most, when, the top
emojis and words, streaks, reply times, awards, and a picture to share.

Everything runs in your browser. Nothing is uploaded: the page's security policy blocks
it from making network requests with your data.

## Use it

1. In WhatsApp, open a chat and choose **Export chat**, then **Without media**.
2. Open `index.html` (double-click works, no server needed).
3. Choose the `.zip` or `.txt`. Pick several at once to combine chats.

### Or use a full Android backup (`.crypt15`)

1. In WhatsApp: Settings, Chats, Chat backup, **End-to-end encrypted backup**. Pick the 64-digit
   key, not a password or passkey. It is shown once, so write it down.
2. Tap **Back up**, then copy `Android/media/com.whatsapp/WhatsApp/Databases/msgstore.db.crypt15` from the phone.
3. Choose that file and enter the key. The key is used in the page and never stored.
4. The backup has phone numbers only. For names, also add a contacts export (`.vcf`), or `wa.db` /
   `wa.db.crypt15` if you have it.

An unencrypted `msgstore.db` works too, with no key.

You can wrap your chats together or pick one. Together, chats where you wrote under 3% of the
messages are left out, and a checklist lets you change which ones count.

**Look closer at one chat** opens a page about a single chat: side-by-side numbers, favourite words and
emojis per person, and activity by month, weekday and hour.

The last slide shares a picture and a link. Phone numbers are shortened in the picture, and names can be hidden.

It reads Android and iPhone chat exports. Media and deleted-message detection knows English, Italian,
Spanish, French, German and Portuguese. Backups in Google Drive or iCloud, and older `.crypt12` / `.crypt14` files, are not supported.

## Develop

Plain HTML, CSS and JavaScript, with no dependencies and no build step.

```bash
node --test test/
```

`js/backup.js` decrypts with the browser's own crypto and `js/sqlite.js` is a small read-only SQLite
reader. Their test files hold invented chats encrypted by
[wa-crypt-tools](https://github.com/ElDavoo/wa-crypt-tools); `test/make-fixtures.py` rebuilds them.

Font: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), SIL Open Font License (`fonts/LICENSE`).
Not affiliated with WhatsApp.
