"""Rebuilds test/fixtures: invented chats, encrypted by an independent tool (pip install wa-crypt-tools).

python3 test/make-fixtures.py [OUTPUT_DIR] [EXTRA_MESSAGES]
"""
import os, sqlite3, subprocess, sys, tempfile, pathlib
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).parent / 'fixtures')
extra = int(sys.argv[2]) if len(sys.argv) > 2 else 400
KEY = '00112233445566778899aabbccddeeff' * 2
T = 1767268800000  # 2026-01-01 12:00 UTC

def build(path, script, rows):
    db = sqlite3.connect(path); db.executescript(script)
    for table, values in rows.items():
        db.executemany(f"INSERT INTO {table} VALUES ({','.join('?' * len(values[0]))})", values)
    db.commit(); db.close()

def encrypt(src, name, *args):
    tool = pathlib.Path(sys.executable).parent / 'waencrypt'
    subprocess.run([tool, *args, KEY, src, out / name], check=True)

with tempfile.TemporaryDirectory() as tmp:
    msg = [(1, 1, 1, 'k1', None, T, 0, 'hello from me 🎉'), (2, 1, 0, 'k2', None, T + 60000, 0, 'pizza?'),
           (3, 2, 0, 'k3', 3, T + 120000, 0, 'group hi'), (4, 2, 0, 'k4', 4, T + 180000, 1, 'a caption'),
           (5, 2, 0, 'k5', 5, T + 240000, 2, None), (6, 2, 0, 'k6', 3, T + 300000, 15, None),
           (7, 2, 0, 'k7', 3, T + 360000, 7, 'system'), (8, 3, 0, 'k8', 2, T + 420000, 0, 'status text'),
           (9, 4, 0, 'k9', None, T + 480000, 0, 'via lid chat'), (10, 1, 0, 'k10', None, T + 540000, 20, None),
           (11, 1, 1, 'k11', None, T + 600000, 0, 'long ' + 'wörd ' * 3000)]
    msg += [(12 + i, 1, i % 2, f'x{i}', None, T + 700000 + i * 60000, 0, f'filler {i} ' + 'ab ' * (i % 90)) for i in range(extra)]
    build(f'{tmp}/msgstore.db', '''PRAGMA page_size=4096;
      CREATE TABLE jid (_id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, server TEXT NOT NULL, agent INTEGER, device INTEGER, type INTEGER, raw_string TEXT);
      CREATE TABLE jid_map (lid_row_id INTEGER PRIMARY KEY NOT NULL, jid_row_id INTEGER NOT NULL);
      CREATE TABLE chat (_id INTEGER PRIMARY KEY AUTOINCREMENT, jid_row_id INTEGER UNIQUE, hidden INTEGER, subject TEXT);
      CREATE TABLE message (_id INTEGER PRIMARY KEY AUTOINCREMENT, chat_row_id INTEGER NOT NULL, from_me INTEGER NOT NULL, key_id TEXT NOT NULL,
        sender_jid_row_id INTEGER, timestamp INTEGER, message_type INTEGER, text_data TEXT);
      CREATE UNIQUE INDEX message_key ON message (chat_row_id, from_me, key_id);''', {
        'jid': [(1, '393331234567', 's.whatsapp.net', 0, 0, 0, 'x'), (2, 'status', 'broadcast', 0, 0, 5, 'x'), (3, '447700900123', 's.whatsapp.net', 0, 0, 0, 'x'),
                (4, '99887766554433', 'lid', 0, 0, 18, 'x'), (5, '11223344556677', 'lid', 0, 0, 18, 'x'), (6, '12036300000000', 'g.us', 0, 0, 1, 'x')],
        'jid_map': [(4, 1)],
        'chat': [(1, 1, 0, None), (2, 6, 0, 'Climbing crew'), (3, 2, 0, None), (4, 4, 0, None)],
        'message': msg})
    build(f'{tmp}/wa.db', 'CREATE TABLE wa_contacts (_id INTEGER PRIMARY KEY AUTOINCREMENT, jid TEXT NOT NULL, status TEXT, display_name TEXT, wa_name TEXT);', {
        'wa_contacts': [(1, '393331234567@s.whatsapp.net', None, 'Giulia', 'giu'), (2, '447700900123@s.whatsapp.net', None, None, 'Sam W')]})
    os.makedirs(out, exist_ok=True)
    encrypt(f'{tmp}/msgstore.db', 'msgstore.db.crypt15')
    encrypt(f'{tmp}/wa.db', 'wa.db.crypt15', '--multi-file')
    if extra > 1000: pathlib.Path(out, 'msgstore.db').write_bytes(pathlib.Path(tmp, 'msgstore.db').read_bytes())
