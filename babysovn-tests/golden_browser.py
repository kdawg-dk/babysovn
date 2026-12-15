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
    # ---------- Referencetest (golden) i en rigtig browser: rapport, CSV, sikkerhedskopi og skærmenes tekst
    import datetime, sys
    from zoneinfo import ZoneInfo
    CPH = ZoneInfo('Europe/Copenhagen')
    G = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'golden')
    data = json.load(open(os.path.join(G, 'data.json')))
    F = 'families/TESTTESTTEST'
    docs = {F: {'members': ['u1'], 'settings': {'name': 'Vincent', 'nightFrom': '19:00', 'nightTo': '07:00', 'mergeWake': 5, 'birthDate': '2026-04-12'}, 'plans': {'ritual': {'steps': ['Bad', 'Nattøj', 'Amning', 'Bog', 'I seng']}, 'comfort': {'steps': ['Vent 2 min', 'Hånd på maven', 'Sut']}}}}
    for s_ in data:
        k = datetime.datetime.fromtimestamp(s_['start'] / 1000, CPH).date().isoformat()
        dd = docs.setdefault(F + '/days/' + k, {'date': k, 'sessions': {}})
        dd['sessions'][s_['id']] = {'type': s_['type'], 'start': s_['start'], 'end': s_['end'], 'wakings': s_['wakings'], 'manual': False}
    docs[F + '/days/2026-10-14']['note'] = 'Besøg af mormor, sov i barnevogn'
    now = datetime.datetime(2026, 10, 24, 9, 0, tzinfo=CPH).timestamp() * 1000
    ctx = b.new_context(service_workers='block', viewport={'width': 412, 'height': 915}, accept_downloads=True, timezone_id='Europe/Copenhagen', locale='da-DK')
    ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    ctx.add_init_script('window.__SEED=' + json.dumps(docs) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.clock.install(time=now / 1000); p.goto(base + '/index.html'); p.wait_for_selector('.orb'); p.clock.run_for(800)
    got = {}
    for tab in ('now', 'days', 'insights', 'settings'):
        p.click(f'.tabs [data-v="{tab}"]'); p.clock.run_for(400); got[f'screen-{tab}.txt'] = p.inner_text('#view')
    p.click('.tabs [data-v="insights"]'); p.clock.run_for(300)
    p.click('[data-act="period"][data-v="custom"]'); p.clock.run_for(200)
    p.fill('#rpFrom', '2026-09-28'); p.dispatch_event('#rpFrom', 'change'); p.clock.run_for(300)
    for act, name in (('dlHtml', 'report.html'), ('dlCsv', 'report.csv')):
        p.click('[data-act="reportSheet"]'); p.clock.run_for(300)
        with p.expect_download() as dl: p.click(f'[data-act="{act}"]')
        got[name] = open(dl.value.path(), encoding='utf-8-sig').read(); p.clock.run_for(400)
        p.evaluate("(() => { const s = document.getElementById('sheet'); if (!s.hidden) s.querySelector('.back').click(); })()"); p.clock.run_for(500)
    p.click('.tabs [data-v="settings"]'); p.clock.run_for(300)
    p.click('[data-act="backupSheet"]'); p.clock.run_for(400)
    with p.expect_download() as dl: p.click('[data-act="backupDl"]')
    got['backup.csv'] = open(dl.value.path(), encoding='utf-8-sig').read()
    ctx.close(); b.close()
    import re as _re
    _norm = lambda t: _re.sub(r'Babysøvn version \d+', 'Babysøvn version N', _re.sub(r'127\.0\.0\.1:\d+', '127.0.0.1:PORT', t))  # port og versionsnummer skifter
    got = {n: _norm(t) for n, t in got.items()}
    save = '--save' in sys.argv or not os.path.exists(os.path.join(G, 'report.html'))
    bad = []
    for name, txt in got.items():
        f = os.path.join(G, name)
        if save: open(f, 'w', encoding='utf-8').write(txt)
        elif _norm(open(f, encoding='utf-8').read()) != txt:
            a, b2 = _norm(open(f, encoding='utf-8').read()).split('\n'), txt.split('\n')
            i = next((j for j in range(max(len(a), len(b2))) if (a[j] if j < len(a) else None) != (b2[j] if j < len(b2) else None)), 0)
            bad.append(f"{name} afviger fra linje {i + 1}: før «{(a[i] if i < len(a) else '')[:120]}» nu «{(b2[i] if i < len(b2) else '')[:120]}»")
    print('Reference gemt:' if save else 'Referencetest (browser):', ', '.join(f'{n} ({len(t)} tegn)' for n, t in got.items()))
    for x in bad: print('  FEJL', x)
    if errs: print('  FEJL appfejl:', errs)
    print(f"{0 if bad or errs else 1} OK, {len(bad) + (1 if errs else 0)} FEJL")
    if bad or errs: srv.shutdown(); sys.exit(1)
srv.shutdown()
