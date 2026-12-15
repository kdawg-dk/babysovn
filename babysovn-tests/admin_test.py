"""Browsertest i Chromium (Playwright) af den rigtige app med rigtige ES-moduler og service worker.
Firebase erstattes af fbmock.js. Kør:  python3 browser_test.py   (kræver: pip install playwright && playwright install chromium)
Gemmer skærmbilleder i ./screenshots."""
import json, os, re, shutil, sys, tempfile, threading, time, functools, http.server
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.environ.get('APP', os.path.join(HERE, '..', 'babysovn'))
H, M = 3600e3, 60e3
fails = 0
def ok(name, cond, info=''):
    global fails
    print(('  OK   ' if cond else '  FEJL ') + name + ('' if cond else f'  {info}'))
    fails += 0 if cond else 1

def hhmm(t): lt = time.localtime(t / 1000); return f'{lt.tm_hour:02d}:{lt.tm_min:02d}'
def key(t): lt = time.localtime(t / 1000); return f'{lt.tm_year}-{lt.tm_mon:02d}-{lt.tm_mday:02d}'

def seed(scn, name='Vincent'):
    now = time.time() * 1000; F = 'families/TESTTESTTEST'
    docs = {F: {'members': ['u1'], 'settings': {'name': name, 'nightFrom': hhmm(now - 6 * H), 'nightTo': hhmm(now + 5 * H), 'longNap': 60}}}
    def put(i, typ, st, en, w):
        k = key(st); d = docs.setdefault(F + '/days/' + k, {'date': k, 'sessions': {}}); d['sessions'][i] = {'type': typ, 'start': st, 'end': en, 'wakings': w}
    for i in range(1, 4):
        s0 = now - i * 24 * H - 7 * H
        put(f'p{i}', 'night', s0, s0 + 11 * H, [{'start': s0 + 2 * H, 'end': s0 + 2 * H + 15 * M, 'feed': True}, {'start': s0 + 2 * H + 195 * M, 'end': s0 + 2 * H + 210 * M, 'feed': True}])
    st = now - (7 * H + 5 * M)
    if scn == 'sleep':
        put('n', 'night', st, None, [{'start': now - 160 * M, 'end': now - 145 * M, 'feed': True}, {'start': now - 100 * M, 'end': now - 90 * M, 'feed': False}])
    else:
        put('n', 'night', st, None, [{'start': now - 166 * M, 'end': now - 151 * M, 'feed': True}, {'start': now - 102 * M, 'end': now - 96 * M, 'feed': False}, {'start': now - 6 * M, 'end': None, 'feed': False}])
    return docs

def serve(root):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    h = functools.partial(Quiet, directory=root)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_port}'

mock = open(os.path.join(HERE, 'fbmock.js')).read()
def page(b, base, docs, sw='block', scheme='dark'):
    ctx = b.new_context(service_workers=sw, viewport={'width': 390, 'height': 844}, device_scale_factor=2, color_scheme=scheme)
    errs = []
    ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    ctx.add_init_script('window.__SEED=' + json.dumps(docs) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
    p = ctx.new_page()
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'fonts.googleapis' not in m.text and 'ERR_FAILED' not in m.text else None)
    return ctx, p, errs

os.makedirs(os.path.join(HERE, 'screenshots'), exist_ok=True)
tmp = tempfile.mkdtemp(); root = os.path.join(tmp, 'app'); shutil.copytree(APP, root)
# Testens kopi af appen henter den simulerede Firebase fra testserveren i stedet for fra nettet,
# så det også virker, når service workeren styrer siden (dens forespørgsler kan ikke opfanges).
os.makedirs(os.path.join(root, 'fb'), exist_ok=True)
for _f in ('firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'):
    open(os.path.join(root, 'fb', _f), 'w').write(open(os.path.join(HERE, 'fbmock.js')).read())
_sync = os.path.join(root, 'js', 'sync.js'); _src = open(_sync).read()
assert "https://www.gstatic.com/firebasejs/" in _src
open(_sync, 'w').write(re.sub(r"https://www\.gstatic\.com/firebasejs/[0-9.]+/", '/fb/', _src))
srv, base = serve(root)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    # ---------- Adminpanel og invitationer (rigtig browser med Firebase-attrappen)
    import sys
    okN, bad = 0, 0
    def ok(name, cond, info=''):
        global okN, bad
        if cond: okN += 1; print('  OK  ', name)
        else: bad += 1; print('  FEJL', name, info)
    now = int(time.time() * 1000); D = 86400000
    def day_key(t):
        import datetime; return datetime.datetime.fromtimestamp(t / 1000).strftime('%Y-%m-%d')
    seed_docs = {
        'families/AAAABBBBCCCC': {'members': ['u1', 'u2'], 'settings': {'name': 'Vincent'}, 'createdAt': now - 30 * D, 'invite': 'INV-USED-0001',
                                  'devices': {'u1': {'os': 'Android', 'app': 'app', 'lastSeen': now - 3600000}, 'u2': {'os': 'iPhone', 'app': 'browser', 'lastSeen': now - 5 * D}}},
        'families/AAAABBBBCCCC/days/' + day_key(now - D): {'date': day_key(now - D), 'note': 'HEMMELIG-NOTE', 'sessions': {'n1': {'type': 'night', 'start': now - D - 3600000, 'end': now - D, 'wakings': []}}},
        'families/DDDDEEEEFFFF': {'members': [], 'closed': True, 'createdAt': now - 60 * D},
        'invites/INV-USED-0001': {'note': 'Os selv', 'createdAt': now - 31 * D, 'used': True, 'usedAt': now - 30 * D, 'usedBy': 'u1', 'family': 'AAAABBBBCCCC', 'revoked': False},
        'invites/INV-OPEN-0002': {'note': 'Moster', 'email': 'moster@test.dk', 'createdAt': now - D, 'used': False, 'revoked': False},
    }
    print('Adminpanel')
    ctx = b.new_context(service_workers='block', viewport={'width': 412, 'height': 900})
    ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    ctx.add_init_script('window.__SEED=' + json.dumps(seed_docs) + ';')
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e))); p.on('dialog', lambda d: d.accept('AAAA-BBBB-CCCC') if d.type == 'prompt' else d.accept())
    p.goto(base + '/admin/index.html'); p.wait_for_selector('#login')
    ok('ikke logget ind: kun login-knappen vises', p.is_visible('#login') and not p.is_visible('#families'))
    p.click('#login'); p.wait_for_selector('#families .item')
    txt = p.inner_text('body')
    ok('logget ind: familien med babynavn, kode og hvem der inviterede', 'AAAA-BBBB-CCCC' in txt and 'Vincent' in txt and 'Os selv' in txt, txt[:200])
    ok('enhederne med styresystem og sidst set', 'Android' in txt and 'iPhone' in txt and 'sidst set' in txt)
    ok('lukkede koder vises for sig', 'DDDD-EEEE-FFFF' in p.inner_text('#closed'))
    ok('invitationer med status (brugt / ubrugt)', 'INV-USED-0001' in txt and 'brugt' in txt and 'INV-OPEN-0002' in txt and 'ubrugt' in txt)
    ok('ingen søvndata eller noter vises', 'HEMMELIG-NOTE' not in txt and 'Nattesøvn' not in txt)
    p.fill('#invNote', 'Mormor'); p.fill('#invEmail', 'mormor@test.dk'); p.click('#invCreate'); p.wait_for_selector('#invNew .code')
    newcode = p.inner_text('#invNew .code')
    href = p.get_attribute('#invNew a', 'href')
    import urllib.parse
    ok('ny invitation INV-XXXX-XXXX gemt som ubrugt', bool(__import__('re').match(r'^INV-[A-Z2-9]{4}-[A-Z2-9]{4}$', newcode)) and p.evaluate(f"window.__STORE.docs.get('invites/{newcode}').used") is False, newcode)
    ok('"Send mail" har modtager, koden og appens adresse', href.startswith('mailto:mormor%40test.dk') and newcode in urllib.parse.unquote(href) and base in urllib.parse.unquote(href), href[:120])
    p.click('[data-revoke="INV-OPEN-0002"]'); p.wait_for_timeout(300)
    ok('træk tilbage: invitationen er trukket tilbage', p.evaluate("window.__STORE.docs.get('invites/INV-OPEN-0002').revoked") is True and 'trukket tilbage' in p.inner_text('#invites'))
    p.click('[data-dev="AAAABBBBCCCC|u2"]'); p.wait_for_timeout(300)
    fam = p.evaluate("window.__STORE.docs.get('families/AAAABBBBCCCC')")
    ok('fjern enhed: enheden er væk fra familien', fam['members'] == ['u1'] and 'u2' not in fam.get('devices', {}), fam.get('members'))
    p.click('[data-del="AAAABBBBCCCC"]'); p.wait_for_function("!window.__STORE.docs.has('families/AAAABBBBCCCC')", timeout=15000)
    left = p.evaluate("[...window.__STORE.docs.keys()].filter(k => k.startsWith('families/AAAABBBBCCCC'))")
    ok('slet familie (bekræftet med koden): familien og dens dage er slettet', left == [], left)
    ok('ingen JavaScript-fejl i panelet', not errs, errs)
    ctx.close()

    print('Ny telefon med invitation')
    store_after = {'invites/' + newcode: {'note': 'Mormor', 'createdAt': now, 'used': False, 'revoked': False}, 'invites/INV-OPEN-0002': {'used': False, 'revoked': True}}
    ctx = b.new_context(service_workers='block', viewport={'width': 412, 'height': 900})
    ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    ctx.add_init_script('window.__SEED=' + json.dumps(store_after) + ';')
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(base + '/index.html'); p.wait_for_selector('#obInvite')
    p.fill('#obName', 'Mormors barnebarn'); p.click('[data-act="create"]'); p.wait_for_timeout(300)
    ok('uden invitationskode: besked, og ingen familie', 'Skriv invitationskoden' in p.inner_text('#view') and not p.evaluate("[...window.__STORE.docs.keys()].some(k => k.startsWith('families/'))"))
    p.fill('#obInvite', 'INV-OPEN-0002'); p.click('[data-act="create"]'); p.wait_for_timeout(300)
    ok('tilbagetrukket kode afvises', 'findes ikke eller er allerede brugt' in p.inner_text('#view'))
    p.fill('#obInvite', newcode.lower().replace('-', ' ')); p.click('[data-act="create"]'); p.wait_for_selector('.tabs', timeout=8000)  # ny familie åbner på Indstillinger
    fams = p.evaluate("[...window.__STORE.docs.entries()].filter(([k]) => /^families\\/[^/]+$/.test(k))")
    inv = p.evaluate(f"window.__STORE.docs.get('invites/{newcode}')")
    ok('med invitationen (skrevet med små bogstaver og mellemrum): familien er oprettet', len(fams) == 1 and fams[0][1].get('invite') == newcode, fams)
    ok('invitationen er nu brugt og peger på familien', inv.get('used') is True and inv.get('family') == fams[0][0].split('/')[1], inv)
    ok('ingen JavaScript-fejl i appen', not errs, errs)
    ctx.close(); b.close()
    print(f"\n{okN} OK, {bad} FEJL")
    srv.shutdown()
    sys.exit(1 if bad else 0)
srv.shutdown()
