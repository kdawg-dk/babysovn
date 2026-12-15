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
    # Fast port, så app-adressen (vises i Indstillinger) har samme bredde hver gang; ellers en ledig port.
    try:
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', 47123), h)
    except OSError:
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
    # ---------- Visuel referencetest: beregnet stil for hvert element + skærmbilleder (lyst og mørkt tema)
    import datetime, sys, hashlib, io
    from zoneinfo import ZoneInfo
    from PIL import Image, ImageChops
    CPH = ZoneInfo('Europe/Copenhagen')
    G = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'golden'); V = os.path.join(G, 'visual'); os.makedirs(V, exist_ok=True)
    data = json.load(open(os.path.join(G, 'data.json')))
    at = lambda y, m, d, h, mi: datetime.datetime(y, m, d, h, mi, tzinfo=CPH).timestamp() * 1000
    def cut(ref):  # data som de så ud på tidspunktet ref
        out = []
        for s_ in data:
            if s_['start'] >= ref: continue
            s2 = dict(s_); s2['wakings'] = [dict(w) for w in s_['wakings'] if w['start'] < ref]
            if s2['end'] is None or s2['end'] > ref: s2['end'] = None
            for w in s2['wakings']:
                if w['end'] is not None and w['end'] > ref: w['end'] = None
            out.append(s2)
        return out
    def docs_for(ref):
        F = 'families/TESTTESTTEST'
        d = {F: {'members': ['u1'], 'settings': {'name': 'Vincent', 'nightFrom': '19:00', 'nightTo': '07:00', 'mergeWake': 5, 'birthDate': '2026-04-12'}, 'plans': {'ritual': {'steps': ['Bad', 'Nattøj', 'Amning']}}}}
        for s_ in cut(ref):
            k = datetime.datetime.fromtimestamp(s_['start'] / 1000, CPH).date().isoformat()
            d.setdefault(F + '/days/' + k, {'date': k, 'sessions': {}})['sessions'][s_['id']] = {'type': s_['type'], 'start': s_['start'], 'end': s_['end'], 'wakings': s_['wakings'], 'manual': False}
        return d
    night22 = next(s_ for s_ in data if s_['type'] == 'night' and datetime.datetime.fromtimestamp(s_['start'] / 1000, CPH).date().isoformat() == '2026-10-22')
    wk = next(w for w in night22['wakings'] if w['end'] and w['end'] - w['start'] >= 8 * M)
    nap23 = next(s_ for s_ in data if s_['type'] == 'nap' and datetime.datetime.fromtimestamp(s_['start'] / 1000, CPH).date().isoformat() == '2026-10-23')
    STATES = [('nat', at(2026, 10, 23, 21, 30), ['now']), ('opvaagning', wk['start'] + 3 * M, ['now']), ('lur', nap23['start'] + 20 * M, ['now']),
              ('morgen', at(2026, 10, 24, 9, 0), ['now', 'days', 'day', 'insights', 'settings', 'sheet:fc', 'sheet:tiles', 'sheet:report', 'sheet:backup', 'sheet:plan', 'sheet:metric']),
              ('morgen', at(2026, 10, 24, 9, 0), ['sheet:wake']), ('morgen', at(2026, 10, 24, 9, 0), ['picker']), ('morgen', at(2026, 10, 24, 9, 0), ['toast']),
              ('start', at(2026, 10, 24, 9, 0), ['start'])]
    PROPS = ['display','position','top','right','bottom','left','width','height','margin-top','margin-right','margin-bottom','margin-left','padding-top','padding-right','padding-bottom','padding-left','border-top-width','border-right-width','border-bottom-width','border-left-width','border-top-color','border-right-color','border-bottom-color','border-left-color','border-top-style','border-top-left-radius','border-bottom-right-radius','color','background-color','background-image','font-family','font-size','font-weight','font-style','line-height','letter-spacing','text-align','text-transform','text-decoration-line','white-space','opacity','transform','box-shadow','gap','grid-template-columns','flex-grow','flex-shrink','flex-basis','flex-direction','flex-wrap','justify-content','align-items','z-index','visibility','overflow-x','overflow-y','fill','stroke','stroke-width','animation-name','animation-duration','transition-property','cursor','outline-style','outline-color','min-height','max-width','vertical-align','list-style-type','object-fit','filter','backdrop-filter','mix-blend-mode','pointer-events','user-select','touch-action']
    JS = """(P => { const out = []; for (const el of document.querySelectorAll('body *')) { const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      // Inde i SVG-figurer er mål og placering beregnet af JS (fx et bånd, der vokser med tiden), ikke af CSS
      const geo = el instanceof SVGElement && el.tagName.toLowerCase() !== 'svg';
      const row = [el.tagName + '.' + (el.getAttribute('class') || '') + '#' + (el.id || ''), ...(geo ? ['', '', '', ''] : [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]), ...P.map(p => (geo && /^(width|height|top|left|right|bottom)$/.test(p) ? '' : cs.getPropertyValue(p)))];
      out.push(row.join('¦'));
      for (const pe of ['::before', '::after']) { const c = getComputedStyle(el, pe); if (c.content && c.content !== 'none' && c.content !== 'normal') out.push([row[0] + pe, 0, 0, 0, 0, ...P.map(p => c.getPropertyValue(p))].join('¦')); } } return out; })"""
    SETTLE = "(() => { for (const a of document.getAnimations()) { try { const t = a.effect.getComputedTiming(); if (t.iterations === Infinity) { a.pause(); a.currentTime = 0; } else a.finish(); } catch (e) { a.pause(); } } })()"
    # Uden reference (fx første kørsel på en ny maskine – skærmbilleder afhænger af browser og skrifttyper) gemmes en ny.
    save = '--save' in sys.argv or not os.path.exists(os.path.join(V, 'light-morgen-now.styles.txt'))
    got, bad, errs = 0, [], []
    for scheme in ('light', 'dark'):
        for name, ref, views in STATES:
            ctx = b.new_context(service_workers='block', viewport={'width': 390, 'height': 844}, device_scale_factor=1, timezone_id='Europe/Copenhagen', locale='da-DK', color_scheme=scheme)
            ctx.route('https://www.gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/javascript'}, body=mock))
            ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
            ctx.add_init_script('window.__SEED=' + json.dumps(docs_for(ref)) + ';' + ('' if name == 'start' else 'localStorage.setItem("babysovn:family","TESTTESTTEST");') + 'localStorage.setItem("babysovn:theme","' + scheme + '");')
            p = ctx.new_page(); p.on('pageerror', lambda e: errs.append(str(e)))
            # Appen starter med uret kørende lidt før; derefter står uret stille på tidspunktet, og tiden går kun med run_for
            p.clock.install(time=(ref - 20000) / 1000); p.goto(base + '/index.html'); p.wait_for_selector('#view button' if name == 'start' else '.orb'); p.clock.pause_at(ref / 1000); p.clock.run_for(800)
            if name != 'start':  # tegn igen, efter at uret står stille (et igangværende bånd vokser med tiden)
                p.click('.tabs [data-v="days"]'); p.clock.run_for(200); p.click('.tabs [data-v="now"]'); p.clock.run_for(400)
            for v in views:
                if v in ('sheet:plan', 'sheet:metric', 'sheet:wake', 'picker', 'toast'):
                    if v == 'sheet:plan': p.click('.tabs [data-v="settings"]'); p.clock.run_for(300); p.evaluate("document.querySelector('[data-act=\"planOpen\"][data-v=\"ritual\"]').click()")
                    if v == 'sheet:metric': p.click('.tabs [data-v="insights"]'); p.clock.run_for(300); p.evaluate("document.querySelector('[data-act=\"metric\"]').click()")
                    if v in ('sheet:wake', 'picker'):
                        p.click('.tabs [data-v="days"]'); p.clock.run_for(300); p.evaluate("document.querySelectorAll('[data-act=\"openDay\"]')[1].click()"); p.clock.run_for(400)
                        p.evaluate("document.querySelector('.wrow') || [...document.querySelectorAll('.foldline')].find(f => /opvågning/.test(f.textContent)).click()"); p.clock.run_for(300)
                        p.evaluate("document.querySelector('.wrow').click()"); p.clock.run_for(600)
                        if v == 'picker': p.evaluate("document.querySelector('#sheet [data-act=\"pick5\"]').click()"); p.clock.run_for(600)
                    if v == 'toast': p.click('.tabs [data-v="now"]'); p.clock.run_for(300); p.evaluate("document.querySelector('.orb').click()"); p.clock.run_for(400)
                    p.clock.run_for(300)
                elif v.startswith('sheet:'):
                    p.click('.tabs [data-v="' + ('insights' if v in ('sheet:report',) else 'settings' if v == 'sheet:backup' else 'now') + '"]'); p.clock.run_for(300)
                    sel = {'sheet:fc': '.fcline', 'sheet:tiles': '.tilesnow .tilebtn', 'sheet:report': '[data-act="reportSheet"]', 'sheet:backup': '[data-act="backupSheet"]'}[v]
                    p.evaluate(f"document.querySelector('{sel}').click()"); p.clock.run_for(600)
                elif v == 'day':
                    p.click('.tabs [data-v="days"]'); p.clock.run_for(300); p.evaluate("document.querySelectorAll('[data-act=\"openDay\"]')[1].click()"); p.clock.run_for(400)
                elif v == 'start':
                    p.clock.run_for(300)  # startskærmen for en ny bruger optages, som den er
                else:
                    p.click(f'.tabs [data-v="{v}"]'); p.clock.run_for(400)
                p.evaluate(SETTLE); p.evaluate("window.scrollTo(0, 0)")
                p.evaluate("document.querySelectorAll('.orb').forEach(o => o.style.setProperty('--breath', '0.5'))")  # ånden styres af JS (tid), ikke CSS
                styles = '\n'.join(p.evaluate(JS, PROPS))
                png = p.screenshot(full_page=False, mask=[p.locator('canvas')], animations='disabled')
                tag = f'{scheme}-{name}-{v.replace(":", "_")}'
                fs_, fp = os.path.join(V, tag + '.styles.txt'), os.path.join(V, tag + '.png')
                if save:
                    open(fs_, 'w', encoding='utf-8').write(styles); open(fp, 'wb').write(png)
                else:
                    old = open(fs_, encoding='utf-8').read().split('\n'); new = styles.split('\n')
                    if old != new:
                        i = next((j for j in range(max(len(old), len(new))) if (old[j] if j < len(old) else '') != (new[j] if j < len(new) else '')), 0)
                        o_, n_ = (old[i] if i < len(old) else '').split('¦'), (new[i] if i < len(new) else '').split('¦')
                        diff = [f"{(['elem','x','y','w','h'] + PROPS)[k] if k < 5 + len(PROPS) else 'pseudo'}: {o_[k] if k < len(o_) else '–'} → {n_[k] if k < len(n_) else '–'}" for k in range(max(len(o_), len(n_))) if (o_[k] if k < len(o_) else None) != (n_[k] if k < len(n_) else None)]
                        bad.append(f"{tag}: stil afviger ved {o_[0][:60]} – {'; '.join(diff[:4])[:300]}")
                        # Elementer, hvor andet end størrelse/placering er ændret (peger på den regel, der er ændret)
                        GEO = {'x', 'y', 'w', 'h', 'width', 'height', 'top', 'left', 'right', 'bottom'}
                        names = ['elem', 'x', 'y', 'w', 'h'] + PROPS
                        for o2, n2 in zip(old, new):
                            if o2 == n2: continue
                            oa, na = o2.split('¦'), n2.split('¦')
                            d2 = [f"{names[k]}: {oa[k]} → {na[k]}" for k in range(1, min(len(oa), len(na))) if oa[k] != na[k] and names[k] not in GEO]
                            if d2: bad.append(f"    · {oa[0][:50]}: {'; '.join(d2[:3])[:200]}")
                        if len(old) != len(new): bad.append(f"    · antal elementer {len(old)} → {len(new)}")
                    a = Image.open(fp).convert('RGB'); c = Image.open(io.BytesIO(png)).convert('RGB')
                    n = sum(1 for px in ImageChops.difference(a, c).getdata() if px != (0, 0, 0)) if a.size == c.size else -1
                    if n < 0 or n > 200:  # op til 200 pixels (0,06 %) støj fra browserens gengivelse tillades; stilen ovenfor skal være helt ens
                        bad.append(f"{tag}: skærmbillede afviger ({n} pixels, område {ImageChops.difference(a, c).getbbox() if a.size == c.size else 'størrelse'})")
                got += 1
                if v.startswith('sheet:') or v == 'picker':
                    p.evaluate("(() => { for (const id of ['picker', 'sheet']) { const s = document.getElementById(id); if (s && !s.hidden) { const b = s.querySelector('.back'); if (b) b.click(); } } })()"); p.clock.run_for(600)
            ctx.close()
    b.close()
    print(('Visuel reference gemt: ' if save else 'Visuel referencetest: ') + f'{got} optagelser (stil for hvert element + skærmbillede)')
    for x in bad: print('  FEJL', x)
    if errs: print('  FEJL appfejl:', errs[:3])
    print(f"{0 if bad or errs else 1} OK, {len(bad) + (1 if errs else 0)} FEJL")
    srv.shutdown()
    if bad or errs: sys.exit(1)
srv.shutdown()
