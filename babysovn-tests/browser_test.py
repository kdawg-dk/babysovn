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
    print('1. Rigtige ES-moduler i browseren')
    for scn in ['sleep', 'wake']:
        ctx, p, errs = page(b, base, seed(scn))
        p.goto(base + '/index.html'); p.wait_for_selector('.orb', timeout=5000); p.wait_for_timeout(300)
        o = p.eval_on_selector('.orb', 'e => ({cls: e.className, style: e.getAttribute("style"), spans: [...e.querySelectorAll("span")].map(s => s.textContent.replace(/\\u00a0/g, " ")), w: e.getBoundingClientRect().width, over: [...e.querySelectorAll("span")].some(s => { const r = s.getBoundingClientRect(), o = e.getBoundingClientRect(); return r.left < o.left + 8 || r.right > o.right - 8; })})')
        ok(f'{scn}: ingen JavaScript-fejl', not errs, errs)
        ok(f'{scn}: ring vises', 'prog' in o['cls'] and '--p:' in (o['style'] or ''), o)
        ok(f'{scn}: ingen tekst går ud over knappens kant', not o['over'], o['spans'])
        ok(f'{scn}: amningslinje', any(s.startswith('(ammet for ') for s in o['spans']), o['spans'])
        p.screenshot(path=os.path.join(HERE, 'screenshots', f'nat_{scn}.png'), clip={'x': 0, 'y': 0, 'width': 390, 'height': 640})
        for tab in ['days', 'insights', 'settings', 'now']:
            p.click(f'.tabs [data-v="{tab}"]'); p.wait_for_timeout(120)
        ok(f'{scn}: alle faner åbner uden fejl', not errs, errs)
        ctx.close()

    print('2. Service worker: offline og opdatering')
    ctx, p, errs = page(b, base, seed('sleep'), sw='allow')
    p.goto(base + '/index.html'); p.wait_for_selector('.orb', timeout=5000)
    p.evaluate('navigator.serviceWorker.ready'); p.wait_for_timeout(500)
    ok('service worker installeret (alle filer i listen findes)', p.evaluate('!!navigator.serviceWorker.controller') or p.evaluate('navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))'))
    ctx.set_offline(True); p.reload(); p.wait_for_timeout(800)
    ok('appen åbner uden net', p.evaluate('!!document.querySelector("h1")') and not [e for e in errs if 'Failed to fetch dynamically' in e or 'module' in e.lower()], errs[-3:])
    ctx.set_offline(False)
    # Ny udgivelse: ændr en modul-fil på serveren og tjek at den nye version bruges ved næste åbning
    with open(os.path.join(root, 'js', 'util.js'), 'a') as f: f.write('\nwindow.__RELEASE = "ny";\n')
    p.reload(); p.wait_for_timeout(800)
    ok('ny udgivelse hentes med det samme (ingen blanding af versioner)', p.evaluate('window.__RELEASE') == 'ny')
    # Adminpanelet må aldrig gemmes som appens forside (så appen viser adminpanelet uden net)
    p.goto(base + '/admin/'); p.wait_for_timeout(800)
    cached = p.evaluate("caches.keys().then(ks => caches.open(ks[0])).then(c => c.match(location.origin + '/index.html')).then(r => r ? r.text() : '')")
    ok('efter besøg på /admin/ er den gemte forside stadig appen', '<main id="view">' in cached and 'admin.js' not in cached, cached[:120])
    ctx.set_offline(True); p.goto(base + '/'); p.wait_for_timeout(1000)
    ok('appen åbner uden net efter et besøg på /admin/ (ikke adminpanelet)', p.title() == 'Babysøvn' and p.evaluate('!!document.querySelector("#view h1")'), p.title())
    ctx.set_offline(False)
    ctx.close()

    print('3. Dagtilstand (lys skærm) og langt navn')
    now = time.time() * 1000; d = seed('sleep', 'Maximilian-Alexander')
    d['families/TESTTESTTEST']['settings'].update({'nightFrom': hhmm(now + 5 * H), 'nightTo': hhmm(now - 9 * H)})
    d = {k: v for k, v in d.items() if not k.startswith('families/TESTTESTTEST/days/') }
    ctx, p, errs = page(b, base, d, scheme='light')
    p.goto(base + '/index.html'); p.wait_for_selector('.orb', timeout=5000)
    hint = p.eval_on_selector('.orb .hint', 'e => e.textContent')
    ok('langt navn forkortes i knappen', hint == 'Tryk når Maximilian sover', hint)
    ok('ingen fejl', not errs, errs)
    p.screenshot(path=os.path.join(HERE, 'screenshots', 'dag.png'), clip={'x': 0, 'y': 0, 'width': 390, 'height': 640})
    ctx.close()

    print('4. Galaxy Z Fold: sammenfoldet (360 px) og foldet ud (820 px)')
    for w, hgt, label in [(360, 780, 'sammenfoldet'), (820, 900, 'foldet ud')]:
        ctx = b.new_context(service_workers='block', viewport={'width': w, 'height': hgt}, device_scale_factor=3 if w == 360 else 2, color_scheme='dark', is_mobile=True, has_touch=True)
        errs = []
        ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        ctx.add_init_script('window.__SEED=' + json.dumps(seed('wake')) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
        p = ctx.new_page(); p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(base + '/index.html'); p.wait_for_selector('.orb', timeout=5000); p.wait_for_timeout(200)
        wide = []
        def check(where):
            sw = p.evaluate('document.documentElement.scrollWidth')
            if sw > w + 1: wide.append(f'{where}: {sw}px')
        check('Nu')
        p.click('.foldline'); p.wait_for_timeout(100); check('Nu, nat foldet ud')
        p.screenshot(path=os.path.join(HERE, 'screenshots', f'fold_{w}_nu.png'), full_page=True)
        p.click('.wrow >> nth=1'); p.wait_for_timeout(100); check('Ret opvågning')
        ok(f'{label}: arket for én opvågning åbner', p.is_visible('text=Ret opvågning'))
        p.click('#wkStart'); p.wait_for_timeout(150); check('hjulvælger')
        # Rigtig scrolling: rul minut-hjulet 5 pladser ned og vent på, at det falder på plads
        p.eval_on_selector('#picker .wheel[data-w="m"]', 'w => { w.scrollTop = 0; w.dispatchEvent(new Event("scroll")); }'); p.wait_for_timeout(200)
        p.eval_on_selector('#picker .wheel[data-w="m"]', 'w => { const i = [...w.querySelectorAll(".wopt")].findIndex(o => o.textContent === "25"); w.scrollTop = i * 40; w.dispatchEvent(new Event("scroll")); }'); p.wait_for_timeout(250)
        p.screenshot(path=os.path.join(HERE, 'screenshots', f'fold_{w}_hjul.png'))
        p.click('[data-act="pkDone"]'); p.wait_for_timeout(100)
        mins = p.eval_on_selector('#wkStart', 'e => new Date(+e.dataset.v).getMinutes()')
        ok(f'{label}: scroll i hjulet vælger minut 25', mins == 25, mins)
        p.click('[data-act="edClose"] >> nth=1'); p.wait_for_timeout(100)
        for tab in ['days', 'insights', 'settings']:
            p.click(f'.tabs [data-v="{tab}"]'); p.wait_for_timeout(150); check(tab)
        p.click('.tabs [data-v="insights"]'); p.wait_for_timeout(100)
        p.screenshot(path=os.path.join(HERE, 'screenshots', f'fold_{w}_indsigt.png'), full_page=True)
        ok(f'{label}: intet stikker ud til siden', not wide, wide)
        ok(f'{label}: ingen JavaScript-fejl', not errs, errs)
        ctx.close()

    print('5. Sikkerhedskopi i rigtig browser: download og indlæsning')
    docs5 = seed('sleep')  # samme data til siden og til kontrollen (seed bruger klokken, så et nyt kald giver andre tider)
    ctx, p, errs = page(b, base, docs5)
    ctx.set_default_timeout(8000)
    p.goto(base + '/index.html'); p.wait_for_selector('.orb')
    p.click('.tabs [data-v="settings"]'); p.wait_for_timeout(150); p.click('[data-act="backupSheet"]'); p.wait_for_timeout(100)
    with p.expect_download() as dl:
        p.click('[data-act="backupDl"]')
    path_ = dl.value.path(); csv = open(path_, encoding='utf-8-sig').read()
    ok('sikkerhedskopi downloades som CSV', dl.value.suggested_filename.startswith('babysovn-sikkerhedskopi-') and csv.startswith('"Dato";"Type"'), dl.value.suggested_filename)
    ok('filen indeholder nætter, opvågninger og amninger', '"Nattesøvn"' in csv and '"Amning"' in csv and '"Opvågning"' in csv)
    # Slet en nat i databasen og indlæs sikkerhedskopien igen
    p.evaluate('() => { for (const k of [...window.__STORE.docs.keys()]) if (k.includes("/days/")) { const d = window.__STORE.docs.get(k); if (d.sessions && d.sessions.p1) { delete d.sessions.p1; } } window.__STORE.listeners.forEach(l => l()); }')
    p.wait_for_timeout(200)
    tmpf = os.path.join(tmp, 'kopi.csv'); open(tmpf, 'w', encoding='utf-8').write(csv)
    p.evaluate('document.querySelector("#sheet .back").click()'); p.wait_for_timeout(100); p.click('[data-act="backupSheet"]'); p.wait_for_timeout(100)
    p.set_input_files('#importFile', tmpf); p.wait_for_selector('#sheet h2:has-text("Indlæs sikkerhedskopi")', timeout=5000)
    sheet_txt = p.inner_text('#sheet')
    ok('forhåndsvisning finder den slettede nat', '1 nat' in sheet_txt and 'findes allerede' in sheet_txt, sheet_txt[:200])
    p.click('[data-act="impGo"]')
    # Vent på resultatet i stedet for en fast tid: indlæsningen kører i flere trin.
    try:
        p.wait_for_function('() => [...window.__STORE.docs.values()].some(d => d.sessions && Object.values(d.sessions).some(s => s.type === "night" && Math.abs(s.start - %d) < 60000))' % int(docs5['families/TESTTESTTEST/days/' + [k.split('/')[-1] for k in seed('sleep') if '/days/' in k and 'p1' in seed('sleep')[k]['sessions']][0]]['sessions']['p1']['start']), timeout=20000); back = True
    except Exception:
        back = False
    ok('natten er gendannet', back)
    ok('ingen JavaScript-fejl', not errs, errs)
    ctx.close()

    print('6. Glorie, hold-knap og boble over tidslinjen')
    for w in (360, 390):
        ctx = b.new_context(service_workers='block', viewport={'width': w, 'height': 800}, device_scale_factor=3, color_scheme='dark', has_touch=True)
        errs = []
        ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        sd = seed('sleep'); sd['families/TESTTESTTEST']['settings']['nightTo'] = hhmm(time.time() * 1000 + H)  # morgenvinduet
        ctx.add_init_script('window.__SEED=' + json.dumps(sd) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
        p = ctx.new_page(); p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(base + '/index.html'); p.wait_for_selector('.orb')
        orb = p.eval_on_selector('.orb', 'e => { const r = e.getBoundingClientRect(), a = getComputedStyle(e, "::after"); return { bottom: r.bottom, inset: a.top, shadow: getComputedStyle(e).boxShadow }; }')
        hint = p.eval_on_selector('.holdhint', 'e => e.getBoundingClientRect().top')
        ok(f'{w}px: glorien ligger inde i knappen', orb['inset'] == '9px' and '14px 0px' not in orb['shadow'], orb)
        ok(f'{w}px: ingen knap under cirklen, kun hjælpetekst', p.query_selector('[data-hold]') is None and hint - orb['bottom'] >= 12, hint - orb['bottom'])
        p.screenshot(path=os.path.join(HERE, 'screenshots', f'hold_{w}.png'), clip={'x': 0, 'y': 60, 'width': w, 'height': 520})
        # Boble: tryk på bjælken 1 time før nu (midt i natten) og ude ved kanten
        bar = p.eval_on_selector('.barbox.tap', 'e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; }')
        p.evaluate('window.scrollTo(0, 0)')
        bar = p.eval_on_selector('.barbox.tap', 'e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; }')
        # Et punkt i nattesøvnen, der altid ligger på dagens linje (også lige efter midnat)
        frac = p.evaluate('(() => { const n = new Date(), d = new Date(n); d.setHours(0,0,0,0); return (Math.max(n - 3600e3, d.getTime() + (n - d) / 2) - d) / 864e5; })()')
        wake_today = p.evaluate('(() => { const n = new Date(), d = new Date(n); d.setHours(0,0,0,0); return n - 100 * 60e3 > d.getTime(); })()')
        x, y = bar['l'] + bar['w'] * frac, bar['t'] + bar['h'] / 2
        p.mouse.move(x, y); p.mouse.down(); p.wait_for_timeout(80)
        bub = p.eval_on_selector('#bub', 'e => { const r = e.getBoundingClientRect(); return { txt: e.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, hidden: e.hidden }; }')
        ok(f'{w}px: boblen viser nattesøvnen', not bub['hidden'] and bub['txt'].startswith('Nattesøvn'), bub)
        ok(f'{w}px: boblen står over bjælken og dækker den ikke', bub['bottom'] <= bar['t'] - 4, (bub['bottom'], bar['t']))
        p.mouse.move(bar['l'] + bar['w'] * (frac - 100/1440), y); p.wait_for_timeout(60)
        drag = p.eval_on_selector('#bub', 'e => e.textContent')
        # Opvågningen ligger 100 min før nu; lige efter midnat er den i går og ikke på dagens linje
        ok(f'{w}px: træk finder opvågningen' + ('' if wake_today else ' (springes over lige efter midnat)'), (not wake_today) or drag.startswith('Opvågning') or drag.startswith('Amning'), drag)
        p.mouse.up(); p.wait_for_timeout(60)
        p.screenshot(path=os.path.join(HERE, 'screenshots', f'boble_{w}.png'), clip={'x': 0, 'y': max(0, bar['t'] - 90), 'width': w, 'height': 140})
        p.mouse.click(bar['l'] + 3, y); p.wait_for_timeout(60)
        edge = p.eval_on_selector('#bub', 'e => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right }; }')
        ok(f'{w}px: boblen skubbes ind ved kanten', edge['left'] >= 8 and edge['right'] <= w - 8, edge)
        p.mouse.click(bar['l'] + bar['w'] * frac, y); p.wait_for_timeout(60)
        p.click('#bub'); p.wait_for_timeout(100)
        ok(f'{w}px: tryk på boblen åbner registreringen', p.is_visible('text=Ret søvn'))
        p.click('[data-act="edClose"] >> nth=1'); p.wait_for_timeout(60)
        # Langt tryk på cirklen i rigtig browser: ½ s viser "Op for dagen…", 1,5 s afslutter natten
        c0 = p.eval_on_selector('.orb', 'e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }')
        p.mouse.move(*c0); p.mouse.down(); p.wait_for_timeout(1100)
        shown = p.evaluate('!!document.querySelector(".orb .press")')
        p.screenshot(path=os.path.join(HERE, 'screenshots', f'press_{w}.png'), clip={'x': 0, 'y': 60, 'width': w, 'height': 420})
        p.wait_for_timeout(900); p.mouse.up(); p.wait_for_timeout(150)
        ok(f'{w}px: "Op for dagen…" vises under det lange tryk', shown)
        ok(f'{w}px: langt tryk afslutter natten uden ekstra registrering', 'Op for dagen' in p.inner_text('#toast') and p.evaluate('![...window.__STORE.docs.values()].some(d => d.sessions && Object.values(d.sessions).some(s => s.end == null))'))
        ok(f'{w}px: ingen JavaScript-fejl', not errs, errs)
        ctx.close()

    print('7. Rigtig berøring (som en finger på en telefon, ikke en mus)')
    import time as _t
    def touch_swipe(cdp, x0, y0, x1, y1, steps=8, ms=30):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y0}]})
        for i in range(1, steps + 1):
            _t.sleep(ms / 1000)
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + (x1 - x0) * i / steps, 'y': y0 + (y1 - y0) * i / steps}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    def touch_hold(cdp, x, y, ms):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}); _t.sleep(ms / 1000)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    ctx = b.new_context(service_workers='block', viewport={'width': 360, 'height': 780}, device_scale_factor=3, is_mobile=True, has_touch=True, color_scheme='light')
    ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    ctx.add_init_script('window.__SEED=' + json.dumps(seed('sleep')) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(p)
    p.goto(base + '/index.html'); p.wait_for_selector('.orb')
    p.click('.tabs [data-v="days"]'); p.wait_for_timeout(150); p.click('[data-act="openDay"] >> nth=2'); p.wait_for_timeout(200)
    d0 = p.inner_text('h1')
    touch_swipe(cdp, 300, 560, 60, 566); p.wait_for_timeout(300); d1 = p.inner_text('h1')
    ok('swipe mod venstre viser næste dag', d1 != d0, (d0, d1))
    touch_swipe(cdp, 60, 560, 300, 566); p.wait_for_timeout(300); d2 = p.inner_text('h1')
    ok('swipe mod højre går tilbage', d2 == d0, (d1, d2))
    y0 = p.evaluate('window.scrollY'); touch_swipe(cdp, 180, 620, 180, 250, steps=10); p.wait_for_timeout(400)
    ok('lodret rulning virker stadig', p.evaluate('window.scrollY') > y0 + 50, p.evaluate('window.scrollY'))
    ok('lodret rulning skifter ikke dag', p.inner_text('h1') == d0)
    p.evaluate('window.scrollTo(0, 0)'); p.wait_for_timeout(100)
    bar = p.eval_on_selector('.barbox.tap', 'e => { const r = e.getBoundingClientRect(); return [r.left + r.width * 0.2, r.top + r.height / 2]; }')
    touch_hold(cdp, bar[0], bar[1], 120); p.wait_for_timeout(100)
    ok('tryk med finger på tidslinjen viser boblen', not p.evaluate("document.getElementById('bub').hidden"))
    p.click('.tabs [data-v="now"]'); p.wait_for_timeout(150); p.click('.grp-h[data-v$=":day"]'); p.wait_for_timeout(100); p.click('[data-act="addNap"]'); p.wait_for_timeout(250)
    g = p.eval_on_selector('#sheet .grab', 'e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }')
    touch_swipe(cdp, g[0], g[1] + 4, g[0], g[1] + 260, steps=10); p.wait_for_timeout(300)
    ok('træk arket ned med finger lukker det', p.evaluate("document.getElementById('sheet').hidden"))
    p.evaluate('window.scrollTo(0, 0)'); p.wait_for_timeout(150)  # knappen skal være på skærmen, før fingeren rammer den
    o = p.eval_on_selector('.orb', 'e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }')
    touch_hold(cdp, o[0], o[1], 80); p.wait_for_timeout(200)
    ok('kort tryk med finger på knappen registrerer', 'Opvågning' in p.inner_text('#toast'), p.inner_text('#toast'))
    ok('ingen JavaScript-fejl ved berøring', not errs, errs)
    ctx.close()

    print('8. Ånde: knappen trækker synligt vejret, mens barnet sover')
    import io as _io
    from PIL import Image as _Img, ImageChops as _Ch
    def _nap_seed():
        d = seed('sleep'); now = time.time() * 1000
        for k in list(d):
            if '/days/' in k and 'n' in d[k]['sessions']: del d[k]['sessions']['n']
        k = key(now - 20 * M); d.setdefault('families/TESTTESTTEST/days/' + k, {'date': k, 'sessions': {}})['sessions']['nap'] = {'type': 'nap', 'start': now - 20 * M, 'end': None, 'wakings': []}
        d['families/TESTTESTTEST']['settings'].update({'nightFrom': hhmm(now + 5 * H), 'nightTo': hhmm(now - 9 * H)})
        return d
    for scheme in ('light', 'dark'):
        for state, docs in (('nat', seed('sleep')), ('lur', _nap_seed())):
            for rm in ('no-preference', 'reduce'):
                ctx, p, errs = page(b, base, docs, scheme=scheme)
                p.emulate_media(reduced_motion=rm)
                p.add_init_script(f'localStorage.setItem("babysovn:theme","{scheme}")')
                p.goto(base + '/index.html'); p.wait_for_selector('.orb.sleeping'); p.wait_for_timeout(300)
                r = p.query_selector('.orb').bounding_box()
                inner = {'x': r['x'], 'y': r['y'], 'width': r['width'], 'height': r['height']}
                outer = {'x': max(0, r['x'] - 30), 'y': max(0, r['y'] - 30), 'width': r['width'] + 60, 'height': r['height'] + 60}
                shot = lambda c: _Img.open(_io.BytesIO(p.screenshot(clip=c))).convert('L')
                a_in, a_out = shot(inner), shot(outer); best = 0; outside = 0
                for _ in range(6):
                    p.wait_for_timeout(550)
                    d_in = _Ch.difference(a_in, shot(inner)); best = max(best, sum(1 for x in d_in.get_flattened_data() if x > 12) / (d_in.width * d_in.height) * 100)
                    # Uden for cirklen: hjørnerne af det udvidede felt (uden for knappens kreds) må ikke ændre sig
                    d_out = _Ch.difference(a_out, shot(outer)); W, Hh = d_out.size; sc = W / outer['width']; cx, cy, rad = W / 2, Hh / 2, (r['width'] / 2 + 1) * sc  # billedet er i skærmens opløsning
                    px = d_out.load()
                    outside = max(outside, sum(1 for yy in range(0, Hh, 2) for xx in range(0, W, 2) if (xx - cx) ** 2 + (yy - cy) ** 2 > rad * rad and px[xx, yy] > 12))
                label = f'{scheme}/{state}' + (' (færre animationer)' if rm == 'reduce' else '')
                ok(f'{label}: knappen ændrer sig synligt ({best:.0f} % af cirklen)', best >= 10, best)
                ok(f'{label}: intet uden for knappen ændrer sig', outside == 0, outside)
                ok(f'{label}: ingen fejl', not errs, errs)
                ctx.close()

    print('9. Version i Indstillinger og besked om ny version')
    ctx, p, errs = page(b, base, seed('sleep'), sw='allow')
    p.goto(base + '/index.html'); p.wait_for_selector('.orb')
    p.evaluate('navigator.serviceWorker.ready'); p.reload(); p.wait_for_selector('.orb'); p.wait_for_timeout(300)
    ver = open(os.path.join(root, 'js', 'version.js')).read().split('=')[1].strip(' ;\n')
    p.click('.tabs [data-v="settings"]'); p.wait_for_timeout(150)
    ok(f'Indstillinger viser version {ver}', p.inner_text('.appver').strip() == f'Babysøvn version {ver}', p.inner_text('.appver'))
    ok('service workerens cache har samme version', p.evaluate(f"caches.keys().then(k => k.includes('babysovn-v{ver}'))"))
    ok('ingen besked om ny version før der er en', 'Ny version' not in p.inner_text('.appver'))
    # Ny udgivelse: hæv versionen på serveren; telefonen henter den i baggrunden
    new = str(int(ver) + 1)
    open(os.path.join(root, 'js', 'version.js'), 'w').write(f'self.BABYSOVN_VERSION = {new};\n')
    p.evaluate('navigator.serviceWorker.getRegistration().then(r => r.update())')
    p.wait_for_selector('text=Ny version er hentet', timeout=8000)
    ok('besked om ny version vises', 'Ny version er hentet' in p.inner_text('.appver'))
    p.click('.appver [data-act="reload"]'); p.wait_for_selector('.orb'); p.wait_for_timeout(300)
    p.click('.tabs [data-v="settings"]'); p.wait_for_timeout(150)
    ok(f'efter genindlæsning vises version {new}', p.inner_text('.appver').strip() == f'Babysøvn version {new}', p.inner_text('.appver'))
    # Testmiljøet har ikke adgang til nettet, så skrifttyper hentet via service workeren giver 403. Det er ikke appens fejl.
    js_errs = [e for e in errs if 'Failed to load resource' not in e]
    ok('ingen JavaScript-fejl', not js_errs, js_errs)
    open(os.path.join(root, 'js', 'version.js'), 'w').write(f'self.BABYSOVN_VERSION = {ver};\n')
    ctx.close()

    print('10. Bølger i vågentid')
    def _awake_seed():
        d = seed('sleep'); now = time.time() * 1000
        for k in list(d):
            if '/days/' in k and 'n' in d[k]['sessions']: d[k]['sessions']['n']['end'] = now - 70 * M; d[k]['sessions']['n']['wakings'] = []
        d['families/TESTTESTTEST']['settings'].update({'nightFrom': hhmm(now + 5 * H), 'nightTo': hhmm(now - 9 * H)})
        return d
    import math as _m
    for scheme in ('light', 'dark'):
        ctx, p, errs = page(b, base, _awake_seed(), scheme=scheme)
        p.add_init_script(f'localStorage.setItem("babysovn:theme","{scheme}")')
        p.goto(base + '/index.html'); p.wait_for_selector('.orb.awake .orbfx'); p.wait_for_timeout(400)
        r = p.query_selector('.orb').bounding_box()
        outer = {'x': max(0, r['x'] - 30), 'y': max(0, r['y'] - 30), 'width': r['width'] + 60, 'height': r['height'] + 60}
        shot = lambda: _Img.open(_io.BytesIO(p.screenshot(clip=outer))).convert('L')
        a = shot(); best_in = best_mid = out = 0
        for _ in range(10):  # bølgerne er tilfældige og diskrete, så der måles over flere billeder
            p.wait_for_timeout(450)
            dd = _Ch.difference(a, shot()).load(); W, Hh = a.size; sc = W / outer['width']; cx, cy, R = W / 2, Hh / 2, r['width'] / 2 * sc
            n_in = ch_in = n_mid = ch_mid = ch_out = 0
            for yy in range(0, Hh, 2):
                for xx in range(0, W, 2):
                    d0 = _m.hypot(xx - cx, yy - cy); c = dd[xx, yy] > 12
                    if d0 <= R: n_in += 1; ch_in += c
                    else: ch_out += c
                    if d0 <= R * 0.45: n_mid += 1; ch_mid += c
            best_in = max(best_in, ch_in / n_in * 100); best_mid = max(best_mid, ch_mid / n_mid * 100); out = max(out, ch_out)
        # Mørkt tema er bevidst mere diskret (50 % mod 70 % i lyst tema)
        # Direkte i tegnelaget: hvor meget er tegnet, og hvor meget ændrer sig på et halvt sekund?
        px = lambda: p.evaluate("(() => { const c = document.querySelector('.orbfx'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, a = []; for (let i = 3; i < d.length; i += 4) a.push(d[i]); return a; })()")
        p0 = px(); p.wait_for_timeout(500); p1 = px()
        drawn = sum(1 for v in p1 if v > 8); changed = sum(1 for x, y in zip(p0, p1) if abs(x - y) > 6)
        ok(f'{scheme}: bølgerne er tegnet og bevæger sig ({drawn} punkter, {changed} ændret)', drawn > 2000 and changed > 300, (drawn, changed))
        # Skærmbilledet: tydeligt i lyst tema, bevidst diskret i mørkt
        ok(f'{scheme}: bølgerne ses på skærmen ({best_in:.1f} % af cirklen)', best_in >= (3 if scheme == 'light' else 0.3), best_in)
        ok(f'{scheme}: teksten i midten røres ikke', best_mid < 0.5, best_mid)
        ok(f'{scheme}: intet uden for knappen ændrer sig', out == 0, out)
        ok(f'{scheme}: tegnelaget ligger under teksten', p.evaluate("getComputedStyle(document.querySelector('.orbfx')).zIndex") == '0')
        ok(f'{scheme}: ingen fejl', not errs, errs)
        ctx.close()

    print('11. Swipe på rækker, beskedens farver og farveforklaring i PDF')
    ctx = b.new_context(service_workers='block', viewport={'width': 360, 'height': 780}, device_scale_factor=3, is_mobile=True, has_touch=True, color_scheme='light')
    ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    d11 = seed('sleep'); now11 = time.time() * 1000; y11 = key(now11 - 24 * H)
    d11.setdefault('families/TESTTESTTEST/days/' + y11, {'date': y11, 'sessions': {}})['sessions']['nap1'] = {'type': 'nap', 'start': now11 - 24 * H - 2 * H, 'end': now11 - 24 * H - H, 'wakings': []}
    ctx.add_init_script('window.__SEED=' + json.dumps(d11) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(p)
    p.goto(base + '/index.html'); p.wait_for_selector('.orb')
    p.click('.tabs [data-v="days"]'); p.wait_for_timeout(150); p.click(f'[data-act="openDay"][data-k="{y11}"]'); p.wait_for_timeout(250)
    h0 = p.inner_text('h1')
    fg = p.eval_on_selector('.swipe.nap .swipe-fg', 'e => { e.scrollIntoView({block: "center"}); const r = e.getBoundingClientRect(); return [r.left + r.width * 0.8, r.top + r.height / 2]; }')
    p.wait_for_timeout(150)
    touch_swipe(cdp, fg[0], fg[1], fg[0] - 140, fg[1] + 4); p.wait_for_timeout(300)
    ok('swipe med finger på en lur viser skraldespanden', p.evaluate("!!document.querySelector('.swipe.nap.open')"))
    ok('swipe på en række skifter ikke dag', p.inner_text('h1') == h0, p.inner_text('h1'))
    trash = p.eval_on_selector('.swipe.open .swipe-del', 'e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }')
    p.wait_for_timeout(450); touch_hold(cdp, trash[0], trash[1], 60); p.wait_for_timeout(250)
    ok('tryk med finger på skraldespanden spørger først', p.evaluate("!!document.querySelector('.swipe.nap')") and 'Slet lur?' in p.inner_text('#sheet'))
    go = p.eval_on_selector('#sheet [data-act="delGo"]', 'e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }')
    touch_hold(cdp, go[0], go[1], 60); p.wait_for_timeout(100)
    ok('dobbelttryk med finger: "Slet" virker ikke det første øjeblik', p.evaluate("!!document.querySelector('.swipe.nap')"))
    p.wait_for_timeout(750); touch_hold(cdp, go[0], go[1], 60); p.wait_for_timeout(300)
    ok('"Slet" efter et øjeblik sletter', p.evaluate("!document.querySelector('.swipe.nap')") and 'slettet' in p.inner_text('#toast'), p.inner_text('#toast'))
    for scheme, bgc in (('light', 'rgb(221, 234, 225)'), ('dark', 'rgb(36, 69, 58)')):
        p.evaluate(f'localStorage.setItem("babysovn:theme","{scheme}")'); p.evaluate('document.documentElement.dataset.theme = "' + scheme + '"'); p.wait_for_timeout(100)
        t = p.evaluate("(() => { const t = document.getElementById('toast'); const u = t.querySelector('[data-act=tUndo]'); return [getComputedStyle(t).backgroundColor, getComputedStyle(u).backgroundColor, getComputedStyle(t).borderTopStyle]; })()")
        ok(f'{scheme}: beskeden er lys skovgrøn med grøn kant', t[0] == bgc and t[2] == 'solid', t)
        ok(f'{scheme}: Fortryd er fremhævet i hovedfarven', t[1] != 'rgba(0, 0, 0, 0)', t)
    ok('ingen JavaScript-fejl', not errs, errs)
    ctx.close()
    # PDF: gem rapporten som PDF uden baggrundsfarver (som telefonens standard) og tjek farveforklaringen
    ctx, p, errs = page(b, base, seed('sleep'))
    p.goto(base + '/index.html'); p.wait_for_selector('.orb')
    p.click('.tabs [data-v="insights"]'); p.wait_for_timeout(150); p.click('[data-act="reportSheet"]'); p.wait_for_timeout(150)
    with p.expect_download() as dl:
        p.click('[data-act="dlHtml"]')
    rep_html = open(dl.value.path(), encoding='utf-8').read()
    rp = ctx.new_page(); rp.set_content(rep_html); rp.emulate_media(media='print')
    boxes = rp.evaluate("[...document.querySelectorAll('.leg .sw')].map(s => { const r = s.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })")
    pdf = rp.pdf(print_background=False)
    ok('rapporten kan gemmes som PDF', len(pdf) > 1000)
    # Kun farveforklaringen, gemt som PDF og lavet om til et billede med pdftoppm
    import subprocess as _sp
    def legend_pdf_colored(html):
        lp = ctx.new_page(); lp.set_content('<html><body style="margin:20px;font-family:sans-serif">' + html + '</body></html>'); lp.emulate_media(media='print')
        pdf_path = os.path.join(tmp, 'legend.pdf'); open(pdf_path, 'wb').write(lp.pdf(print_background=False, width='400px', height='120px')); lp.close()
        _sp.run(['pdftoppm', '-png', '-r', '100', '-singlefile', pdf_path, os.path.join(tmp, 'legend')], check=True)
        im = _Img.open(os.path.join(tmp, 'legend.png')).convert('RGB')
        return sum(1 for (r_, g_, b_) in im.get_flattened_data() if max(r_, g_, b_) - min(r_, g_, b_) > 40)
    new_legend = rp.evaluate("(() => { const st = [...document.querySelectorAll('style')].map(s => s.outerHTML.replace(/@page[^{]*\\{[^}]*\\}/g, '')).join(''); return st + document.querySelector('.page.land .leg').outerHTML; })()")
    old_legend = '<style>.legend span{margin-right:14px}.legend i{display:inline-block;width:10px;height:10px;margin-right:4px}</style><p class="legend">' + ''.join(f'<span><i style="background:{c}"></i>{n}</span>' for c, n in (('#1F4D3A', 'Nattesøvn'), ('#86AE95', 'Lur'), ('#C4574B', 'Opvågning'), ('#D9A23A', 'Amning'))) + '</p>'
    n_new, n_old = legend_pdf_colored(new_legend), legend_pdf_colored(old_legend)
    ok(f'PDF: farveforklaringen har farver ({n_new} farvede punkter)', n_new > 200, n_new)
    ok(f'PDF: kontrol – den gamle forklaring ville være uden farver ({n_old})', n_old < 20, n_old)
    ctx.close()

    print('12. Felterne under tidslinjen med rigtig berøring')
    ctx = b.new_context(service_workers='block', viewport={'width': 360, 'height': 780}, device_scale_factor=3, is_mobile=True, has_touch=True, color_scheme='light')
    ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    ctx.add_init_script('window.__SEED=' + json.dumps(seed('sleep')) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(p)
    p.goto(base + '/index.html'); p.wait_for_selector('.tilesnow')
    t = p.eval_on_selector('.tilesnow .tilebtn', 'e => { e.scrollIntoView({block: "center"}); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }')
    p.wait_for_timeout(150)
    touch_hold(cdp, t[0], t[1], 80); p.wait_for_timeout(200)
    ok('kort tryk med finger viser alle tal', 'Tal lige nu' in p.inner_text('#sheet'))
    p.click('#sheet [data-act="edClose"] >> nth=1'); p.wait_for_timeout(150)
    t = p.eval_on_selector('.tilesnow .tilebtn', 'e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }')
    touch_hold(cdp, t[0], t[1], 750); p.wait_for_timeout(200)
    ok('langt tryk med finger åbner valg for feltet', 'Felt 1' in p.inner_text('#sheet'))
    ok('intet kontekstmenu eller markering af tekst', p.evaluate('String(window.getSelection())') == '')
    p.wait_for_timeout(500)
    r = p.eval_on_selector('.pickrow[data-m="sleep24"]', 'e => { e.scrollIntoView({block: "center"}); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e || e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))]; }')
    ok('rækken kan ses og rammes', r[2], r)
    p.wait_for_timeout(150)
    touch_hold(cdp, r[0], r[1], 60); p.wait_for_timeout(200)
    ok('valg med finger lige efter virker', p.evaluate("document.querySelector('.tilesnow .tilebtn .l').textContent").endswith('Søvn 24 t'), p.evaluate("document.querySelector('.tilesnow .tilebtn .l').textContent"))
    ok('ingen JavaScript-fejl', not errs, errs)
    ctx.close()

    print('13. Felterne: lige brede, én linje og intet afskåret')
    for w in (360, 412):
        ctx, p, errs = page(b, base, seed('sleep'))
        p.set_viewport_size({'width': w, 'height': 800})
        p.goto(base + '/index.html'); p.wait_for_selector('.tilesnow'); p.wait_for_timeout(200)
        labels = ['Vågen i dag', 'Søvn', 'Vågen', 'Lure', 'Lur-søvn', 'Længste lur', 'Søvn i nat', 'Vågen i nat', 'Længste stræk', 'Opvågninger', 'Amninger', 'Søvn 24 t', 'Ift. typisk']
        r = p.evaluate("""(labels) => { const t = [...document.querySelectorAll('.tilesnow .tilebtn')], bad = [];
          for (const b of t) for (const lab of labels) { const l = b.querySelector('.l'), v = b.querySelector('.v'); l.textContent = lab; v.textContent = '10 t 37 min';
            if (l.scrollWidth > l.clientWidth || v.scrollWidth > v.clientWidth || l.getBoundingClientRect().height > parseFloat(getComputedStyle(l).lineHeight) * 1.5) bad.push(lab); }
          return { w: t.map(x => Math.round(x.getBoundingClientRect().width)), bad: [...new Set(bad)] }; }""", labels)
        ok(f'{w}px: felterne er lige brede', len(set(r['w'])) == 1, r['w'])
        ok(f'{w}px: alle labels og tal står på én linje uden at blive skåret af', not r['bad'], r['bad'])
        ctx.close()

    print('14. Langt tryk på cirklen: ringen ligger præcist og i cirklens farver')
    for scheme in ('light', 'dark'):
        for w in (360, 412):
            d14 = seed('sleep'); now14 = time.time() * 1000
            d14['families/TESTTESTTEST']['settings'].update({'nightFrom': hhmm(now14 - 8 * H), 'nightTo': hhmm(now14 + 30 * M), 'morningLead': 120})
            ctx, p, errs = page(b, base, d14, scheme=scheme)
            p.set_viewport_size({'width': w, 'height': 800})
            p.add_init_script(f'localStorage.setItem("babysovn:theme","{scheme}")')
            p.goto(base + '/index.html'); p.wait_for_selector('.orb[data-long="1"]'); p.wait_for_timeout(200)
            r = p.query_selector('.orb').bounding_box()
            ring_color = p.evaluate("getComputedStyle(document.querySelector('.orb')).getPropertyValue('--pring').trim() && getComputedStyle(document.documentElement).getPropertyValue('--night').trim()")
            p.mouse.move(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2); p.mouse.down(); p.wait_for_timeout(1100)
            g = p.evaluate("""(() => { const o = document.querySelector('.orb'), s = o.querySelector('svg.pressring'), c = s && s.querySelector('circle'), pr = o.querySelector('.press');
              if (!s) return null; const ro = o.getBoundingClientRect(), rs = s.getBoundingClientRect();
              return { dx: rs.left - ro.left, dy: rs.top - ro.top, dw: rs.width - ro.width, dh: rs.height - ro.height, stroke: getComputedStyle(c).stroke, sw: getComputedStyle(c).strokeWidth,
                       night: getComputedStyle(o).getPropertyValue('--pring').trim(), pressBg: getComputedStyle(pr).backgroundColor, fill: getComputedStyle(o).backgroundColor }; })()""")
            ok(f'{scheme} {w}px: ringen er rund og ligger præcis på cirklen', g and max(abs(g['dx']), abs(g['dy']), abs(g['dw']), abs(g['dh'])) < 1.5, g)
            ok(f'{scheme} {w}px: ringen har cirklens bredde (9 px)', g and g['sw'] == '9px', g and g['sw'])
            rgb = lambda x: re.findall(r'\d+', x)[:3]  # farven uden gennemsigtighed (cirklen kan være midt i sin bløde overgang)
            # Cirklens flade har en blød farveovergang: mål igen et par gange, til den er færdig
            for _ in range(6):
                if g and rgb(g['pressBg']) == rgb(g['fill']): break
                p.wait_for_timeout(80); g['fill'] = p.evaluate("getComputedStyle(document.querySelector('.orb')).backgroundColor")
            ok(f'{scheme} {w}px: fladen beholder cirklens farve', g and rgb(g['pressBg']) == rgb(g['fill']), g and (g['pressBg'], g['fill']))
            p.mouse.move(5, 5); p.mouse.up(); p.wait_for_timeout(100)
            ok(f'{scheme} {w}px: slip før tid fjerner ringen igen', p.evaluate("!document.querySelector('.orb .pressring, .orb .press')"))
            ok(f'{scheme} {w}px: ingen fejl', not errs, errs)
            ctx.close()

    print('15. Teksten i den store knap holder sig inden for den runde inderkant')
    JS15 = """() => { const o = document.querySelector('.orb'), r = o.getBoundingClientRect(), cx = r.left + r.width/2, cy = r.top + r.height/2, R = r.width/2 - 9 - 4; let worst = 0;
      for (const sp of o.querySelectorAll(':scope > span')) { const rg = document.createRange(); rg.selectNodeContents(sp);
        for (const q of rg.getClientRects()) for (const [x, y] of [[q.left, q.top], [q.right, q.top], [q.left, q.bottom], [q.right, q.bottom]]) worst = Math.max(worst, Math.hypot(x - cx, y - cy) - R); }
      return Math.round(worst * 10) / 10; }"""
    for state in ('nat', 'vågen om natten'):
        for w in (320, 360, 390, 412):
            d15 = seed('sleep'); now15 = time.time() * 1000
            if state == 'vågen om natten':
                for k, v in d15.items():
                    if '/days/' in k and 'n' in v['sessions'] and v['sessions']['n']['end'] is None: v['sessions']['n']['wakings'].append({'start': now15 - 4 * M, 'end': None, 'feed': False})
            ctx, p, errs = page(b, base, d15)
            p.set_viewport_size({'width': w, 'height': 800})
            p.goto(base + '/index.html'); p.wait_for_selector('.orb'); p.wait_for_timeout(300)
            over = p.evaluate(JS15)
            ok(f'{state} {w}px: al tekst inden for kanten', over <= 0, over)
            ctx.close()

    print('16. Tilbage-knappen i rigtig browser')
    ctx, p, errs = page(b, base, seed('sleep'))
    p.goto(base + '/index.html'); p.wait_for_selector('.orb'); p.wait_for_timeout(200)
    p.click('.tabs [data-v="insights"]'); p.wait_for_timeout(200); p.click('.mcard[data-v="sleep"]'); p.wait_for_timeout(200)
    p.go_back(); p.wait_for_timeout(250)
    ok('tilbage lukker detaljearket og bliver på Indsigt', p.evaluate("document.getElementById('sheet').hidden") and p.is_visible('text=Overblik'))
    p.go_back(); p.wait_for_timeout(250)
    ok('næste tilbage går til Nu', p.is_visible('.orb'))
    ok('ingen fejl', not errs, errs)
    ctx.close()


    print('17. Om morgenen: et søvnigt tryk registrerer stadig en opvågning')
    def morning_page():
        d17 = seed('sleep'); n17 = time.time() * 1000
        d17['families/TESTTESTTEST']['settings'].update({'nightFrom': hhmm(n17 - 8 * H), 'nightTo': hhmm(n17 + 15 * M), 'morningLead': 120})
        c17 = b.new_context(service_workers='block', viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        c17.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
        c17.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        c17.add_init_script('window.__SEED=' + json.dumps(d17) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
        p17 = c17.new_page(); cdp17 = c17.new_cdp_session(p17)
        p17.goto(base + '/index.html'); p17.wait_for_selector('.orb[data-long="1"]'); p17.wait_for_timeout(300)
        xy = p17.evaluate("(() => { const o = document.querySelector('.orb'); o.scrollIntoView({block: 'center'}); const r = o.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
        p17.wait_for_timeout(150)
        return c17, p17, cdp17, xy
    for ms, want in ((250, 'waking'), (700, 'waking'), (900, 'waking'), (1500, 'intet'), (2300, 'op')):
        c17, p17, cdp17, xy = morning_page()
        touch_hold(cdp17, xy[0], xy[1], ms); p17.wait_for_timeout(500)
        cls = p17.evaluate("document.querySelector('.orb').className"); msg = p17.evaluate("document.getElementById('toastMsg').textContent")
        if want == 'waking': ok(f'tryk på {ms} ms registrerer en opvågning', 'waking' in cls, (cls, msg))
        elif want == 'intet': ok(f'tryk på {ms} ms: intet registreret, og beskeden forklarer begge muligheder', 'waking' not in cls and 'Et kort tryk registrerer en opvågning' in msg, (cls, msg))
        else: ok(f'hold i {ms} ms: op for dagen', 'night' not in cls and 'waking' not in cls, (cls, msg))
        c17.close()


    print('18. Træk et ark ned med fingeren')
    import time as _t18
    def drag18(cdp, x, y, dy, steps=8, dur=0.25):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        for i in range(1, steps + 1):
            _t18.sleep(dur / steps); cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y + dy * i / steps}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    for label, setup18, dy, steps, dur, want in (
        ('midt i arket, rullet helt op: lukker', None, 160, 8, 0.25, True),
        ('arket er rullet ned: ruller i stedet for at lukke', "document.querySelector('#sheet .card').scrollTop = 120", 160, 8, 0.25, False),
        ('kort, langsomt træk: bliver åbent', None, 30, 6, 0.6, False),
        ('hurtigt svirp (80 px, under grænsen for et langt træk): lukker', None, 80, 2, 0.03, True)):
        ctx = b.new_context(service_workers='block', viewport={'width': 390, 'height': 700}, device_scale_factor=2, is_mobile=True, has_touch=True)
        ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        ctx.add_init_script('window.__SEED=' + json.dumps(seed('sleep')) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
        p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(base + '/index.html'); p.wait_for_selector('.orb'); p.wait_for_timeout(300)
        p.tap('.tilesnow .tilebtn'); p.wait_for_timeout(500)  # arket er glidet helt op
        if setup18: p.evaluate(setup18)
        r = p.evaluate("(() => { const r = document.querySelector('#sheet .card').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 220]; })()")
        drag18(ctx.new_cdp_session(p), r[0], r[1], dy, steps, dur); p.wait_for_timeout(450)
        ok(label, p.evaluate("document.getElementById('sheet').hidden") == want and not errs, errs)
        ctx.close()

    print('19. Ark glider op ved åbning og ned ved lukning')
    ctx = b.new_context(service_workers='block', viewport={'width': 390, 'height': 800}, is_mobile=True, has_touch=True, reduced_motion='reduce')
    ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    ctx.add_init_script('window.__SEED=' + json.dumps(seed('sleep')) + ';localStorage.setItem("babysovn:family","TESTTESTTEST");')
    p = ctx.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(base + '/index.html'); p.wait_for_selector('.orb'); p.wait_for_timeout(300)
    p.tap('.tilesnow .tilebtn'); p.wait_for_timeout(60)
    mid = p.evaluate("(() => { const c = document.querySelector('#sheet .card'); return [getComputedStyle(c).animationName, new DOMMatrix(getComputedStyle(c).transform).m42]; })()")
    ok('åbning glider op (også med reduceret bevægelse)', mid[0] == 'sheetin' and mid[1] > 5, mid)
    p.wait_for_timeout(400)
    p.touchscreen.tap(195, 20); p.wait_for_timeout(60)  # tryk på baggrunden over arket
    g = p.evaluate("(() => { const g = document.querySelector('.sheet-ghost > .card'); return g ? [getComputedStyle(g).animationName, new DOMMatrix(getComputedStyle(g).transform).m42] : null; })()")
    ok('lukning glider ned', g is not None and g[0] == 'sheetout' and g[1] > 5 and p.evaluate("document.getElementById('sheet').hidden"), g)
    p.wait_for_timeout(400)
    ok('kopien er væk bagefter, ingen fejl', p.evaluate("!document.querySelector('.sheet-ghost')") and not errs, errs)
    ctx.close()
    print('20. Seneste ændringer: knapperne for 5 min … 1 time passer og er centreret')
    for wid in (340, 390, 412):
        ctx, p, errs = page(b, base, seed('sleep'), scheme='light')
        p.set_viewport_size({'width': wid, 'height': 844})
        p.goto(base + '/index.html'); p.wait_for_selector('.orb'); p.wait_for_timeout(300)
        p.click('.tabs [data-v="settings"]'); p.wait_for_timeout(150)
        p.click('[data-act="histSheet"]'); p.wait_for_timeout(500)
        r = p.evaluate("""(() => { const row = document.querySelector('#sheet .chiprow.since'), card = row.closest('.card');
          const cr = card.getBoundingClientRect(), rr = row.getBoundingClientRect(), pad = parseFloat(getComputedStyle(card).paddingRight);
          return { n: row.children.length, inside: rr.left >= cr.left - 0.5 && rr.right <= cr.right - pad + 0.5,
            chips: [...row.children].map(c => { const b = c.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(c); const t = rg.getBoundingClientRect();
              return { txt: c.textContent, fits: c.scrollWidth <= c.clientWidth && t.left >= b.left && t.right <= b.right, off: Math.abs((t.left + t.right) / 2 - (b.left + b.right) / 2), w: Math.round(b.width) }; }) }; })()""")
        ok(f'{wid}px: fem knapper på én række inden for arket', r['n'] == 5 and r['inside'], r)
        ok(f'{wid}px: al tekst er synlig i knappen', all(c['fits'] for c in r['chips']), r['chips'])
        ok(f'{wid}px: teksten står midt i knappen', all(c['off'] < 1.5 for c in r['chips']), r['chips'])
        ok(f'{wid}px: knapperne er lige brede', max(c['w'] for c in r['chips']) - min(c['w'] for c in r['chips']) <= 1, r['chips'])
        if wid == 412: p.screenshot(path=os.path.join(HERE, 'screenshots', 'seneste_aendringer.png'))
        ok(f'{wid}px: ingen fejl', not errs, errs)
        ctx.close()
    print('21. Forslag: felterne med vågentid passer på smalle og brede skærme')
    # Fast klokkeslæt (i dag kl. 13), så forslaget altid vises (det skjules efter puttetid)
    _lt = time.localtime(); T13 = time.mktime((_lt.tm_year, _lt.tm_mon, _lt.tm_mday, 13, 0, 0, 0, 0, -1)) * 1000
    def seed_day(goal=0):
        now = T13; F = 'families/TESTTESTTEST'
        docs = {F: {'members': ['u1'], 'settings': {'name': 'Vincent', 'nightFrom': hhmm(now + 6 * H), 'nightTo': hhmm(now - 6 * H), 'awakeTarget': goal}}}
        def put(i, typ, st, en):
            k = key(st); d = docs.setdefault(F + '/days/' + k, {'date': k, 'sessions': {}}); d['sessions'][i] = {'type': typ, 'start': st, 'end': en, 'wakings': []}
        for i in range(0, 7):
            w = now - i * 24 * H - 5 * H
            put(f'n{i}', 'night', w - 11.5 * H, w)
            if i: put(f'a{i}', 'nap', w + 5 * H, w + 7 * H)
        put('a0', 'nap', now - 3 * H, now - 1.5 * H)
        return docs
    for wid, goal in ((340, 0), (412, 0), (340, 600)):
        ctx, p, errs = page(b, base, seed_day(goal), scheme='light')
        p.set_viewport_size({'width': wid, 'height': 900}); p.clock.install(time=T13 / 1000)
        p.goto(base + '/index.html'); p.wait_for_selector('.orb'); p.wait_for_timeout(300)
        p.click('.fcline'); p.wait_for_timeout(500)
        r = p.evaluate("""(() => { const box = document.querySelector('#sheet .fcawake'); if (!box) return null; const bb = box.getBoundingClientRect();
          return { cells: [...box.children].map(c => { const b = c.getBoundingClientRect(); return { txt: c.textContent.replace(/\\s+/g, ' ').trim(), w: Math.round(b.width), top: Math.round(b.top), clip: c.scrollWidth > c.clientWidth + 0.5 || [...c.children].some(x => x.scrollWidth > x.clientWidth + 0.5) }; }),
            inside: bb.right <= document.querySelector('#sheet .card').getBoundingClientRect().right }; })()""")
        ok(f'{wid}px: to felter side om side, lige brede', r and len(r['cells']) == 2 and r['cells'][0]['top'] == r['cells'][1]['top'] and abs(r['cells'][0]['w'] - r['cells'][1]['w']) <= 1, r)
        ok(f'{wid}px: intet afskåret og inden for arket', r and r['inside'] and not any(c['clip'] for c in r['cells']), r)
        if goal:
            ok(f'{wid}px med mål: feltet viser målet og Derfor forklarer det', 'mål 10 t' in r['cells'][1]['txt'] and 'vågen i alt' in p.inner_text('#sheet'), r['cells'][1]['txt'])
            p.evaluate("document.querySelector('#sheet .fc-h').scrollIntoView()"); p.wait_for_timeout(200)
        p.screenshot(path=os.path.join(HERE, 'screenshots', f'forslag_vaagentid_{wid}{"_maal" if goal else ""}.png'), full_page=False)
        if goal:
            p.evaluate("document.querySelector('[data-act=\"edClose\"]').click()"); p.wait_for_timeout(400); p.click('.tabs [data-v="settings"]'); p.wait_for_timeout(300)
            p.evaluate("document.getElementById('setAwakeT').scrollIntoView({block: 'center'})"); p.wait_for_timeout(150)
            row = p.evaluate("(() => { const r = document.getElementById('setAwakeT').closest('.srow'); return { txt: r.innerText, over: r.scrollWidth > r.clientWidth + 0.5, val: document.getElementById('setAwakeT').value }; })()")
            ok(f'{wid}px: indstillingen "Tilsigtet vågentid" står i Dagsrytme uden at flyde over', row['val'] == '600' and 'Tilsigtet vågentid' in row['txt'] and not row['over'], row)
            p.screenshot(path=os.path.join(HERE, 'screenshots', 'dagsrytme_maal.png'), full_page=False)
        ok(f'{wid}px: ingen fejl', not errs, errs)
        ctx.close()
    print('22. Skrifttyper ligger i appen (ingen forespørgsler til Google)')
    ctx, p, errs = page(b, base, seed('sleep'), scheme='light')
    google = []
    p.on('request', lambda r: google.append(r.url) if 'fonts.googleapis' in r.url or 'fonts.gstatic' in r.url else None)
    p.goto(base + '/index.html'); p.wait_for_selector('.orb'); p.wait_for_timeout(800)
    fonts = p.evaluate("document.fonts.ready.then(() => ({ figtree: document.fonts.check('600 16px Figtree'), fraunces: document.fonts.check('400 32px Fraunces'), loaded: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family) }))")
    ok('ingen forespørgsler til Google Fonts', not google, google[:2])
    ok('Figtree og Fraunces indlæses fra appens egne filer', fonts['figtree'] and fonts['fraunces'] and 'Figtree' in str(fonts['loaded']) and 'Fraunces' in str(fonts['loaded']), fonts)
    ctx.close()

    print('23. Tilgængelighed (axe-core, WCAG 2.1 AA): ingen alvorlige fund på hovedskærmene i lyst og mørkt tema')
    AXE = open(os.path.join(HERE, 'node_modules', 'axe-core', 'axe.min.js')).read()
    def axe_run(p):
        p.wait_for_timeout(700)  # efter skærmens overgang (ellers måles farverne midt i en udtoning)
        if not p.evaluate('!!window.axe'): p.add_script_tag(content=AXE)
        return p.evaluate("""async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'], rules: { 'meta-viewport': { enabled: false } } })).violations.filter(v => v.impact === 'serious' || v.impact === 'critical' || v.id === 'heading-order').map(v => v.id + ' ×' + v.nodes.length + ': ' + v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', '))""")
    for scheme in ('light', 'dark'):
        d = seed('wake')
        ctx, p, errs = page(b, base, d, scheme=scheme)
        p.add_init_script(f'localStorage.setItem("babysovn:theme", "{scheme}")')
        p.goto(base + '/index.html'); p.wait_for_selector('.orb')
        for tab in ('now', 'days', 'insights', 'settings'):
            p.click(f'.tabs [data-v="{tab}"]'); v = axe_run(p)
            ok(f'{scheme} · {tab}: ingen alvorlige fund', not v, v)
        ctx.close()
        ctx, p, errs = page(b, base, seed_day(600), scheme=scheme)
        p.add_init_script(f'localStorage.setItem("babysovn:theme", "{scheme}")'); p.clock.install(time=T13 / 1000)
        p.goto(base + '/index.html'); p.wait_for_selector('.orb'); p.click('.fcline'); v = axe_run(p)
        ok(f'{scheme} · forslagsarket: ingen alvorlige fund', not v, v)
        ctx.close()
    b.close()
srv.shutdown(); shutil.rmtree(tmp)
print(f'\n{"Alle browsertests OK" if not fails else str(fails) + " FEJL"}')
sys.exit(1 if fails else 0)
