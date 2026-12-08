#!/usr/bin/env python3
"""
speedZine: move fonts and icons from Google Fonts / jsDelivr to our own domain.

Run once from the project folder:
    python3 scripts/self_host_assets.py

It downloads every font (UI + the 63 zine fonts) into /fonts and the Lucide
icons into /js/vendor, and only if everything downloaded fine it updates
index.html, privacy/index.html and js/app.js to use the local copies.
Then commit and push as usual.
"""
import os, re, sys, urllib.request, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = ('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/124.0 Safari/537.36')  # modern UA -> woff2
LUCIDE = 'https://cdn.jsdelivr.net/npm/lucide@0.460.0/dist/umd/lucide.min.js'
UI_QUERY = ('family=Archivo:wdth,wght@62..125,400..900&family=Geist:wght@400;500;600;700'
            '&family=Geist+Mono:wght@400;500&family=Anton&family=Barlow+Condensed:wght@500;700;800&display=swap')

def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()

def slug(name):
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')

def zine_fonts():
    src = open(os.path.join(ROOT, 'js/app.js'), encoding='utf-8').read()
    m = re.search(r'const FONTS = \[(.*?)\];', src, re.S)
    return re.findall(r"'([^']+)'", m.group(1))

def localize(css_text, out_dir, web_dir):
    """Download every font file referenced in a Google CSS and point to it locally."""
    os.makedirs(out_dir, exist_ok=True)
    def repl(m):
        url = m.group(1)
        fname = os.path.basename(urllib.parse.urlparse(url).path)
        path = os.path.join(out_dir, fname)
        if not os.path.exists(path):
            open(path, 'wb').write(get(url))
        return f'url({web_dir}/{fname})'
    return re.sub(r'url\((https://fonts\.gstatic\.com/[^)]+)\)', repl, css_text)

def replace_once(rel, old, new):
    p = os.path.join(ROOT, rel)
    s = open(p, encoding='utf-8').read()
    if new in s and old not in s:
        return  # already done
    if s.count(old) != 1:
        sys.exit(f'Could not find the expected text in {rel}; nothing changed there.')
    open(p, 'w', encoding='utf-8').write(s.replace(old, new))

def main():
    files_dir = os.path.join(ROOT, 'fonts', 'files')

    print('UI fonts…')
    css = get('https://fonts.googleapis.com/css2?' + UI_QUERY).decode()
    os.makedirs(os.path.join(ROOT, 'fonts'), exist_ok=True)
    open(os.path.join(ROOT, 'fonts', 'ui.css'), 'w', encoding='utf-8').write(
        localize(css, files_dir, '/fonts/files'))

    zdir = os.path.join(ROOT, 'fonts', 'zine')
    os.makedirs(zdir, exist_ok=True)
    names = zine_fonts()
    for i, name in enumerate(names, 1):
        print(f'Zine font {i}/{len(names)}: {name}')
        q = 'family=' + urllib.parse.quote(name).replace('%20', '+') + '&display=swap'
        css = get('https://fonts.googleapis.com/css2?' + q).decode()
        open(os.path.join(zdir, slug(name) + '.css'), 'w', encoding='utf-8').write(
            localize(css, files_dir, '/fonts/files'))

    print('Icons…')
    os.makedirs(os.path.join(ROOT, 'js', 'vendor'), exist_ok=True)
    open(os.path.join(ROOT, 'js', 'vendor', 'lucide.min.js'), 'wb').write(get(LUCIDE))

    print('Updating pages…')
    google_links = ('<link rel="preconnect" href="https://fonts.googleapis.com">\n'
                    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
                    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?' + UI_QUERY + '">')
    for page in ('index.html', 'privacy/index.html'):
        replace_once(page, google_links, '<link rel="stylesheet" href="/fonts/ui.css">')
    replace_once('index.html',
                 '<script src="https://cdn.jsdelivr.net/npm/lucide@0.460.0/dist/umd/lucide.min.js"></script>',
                 '<script src="/js/vendor/lucide.min.js"></script>')
    replace_once('js/app.js',
                 "l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(name).replace(/%20/g, '+') + '&display=swap';",
                 "l.href = '/fonts/zine/' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.css';")
    replace_once('privacy/index.html',
                 '    <li><strong>Google Fonts</strong> and <strong>jsDelivr</strong> deliver the fonts and icons, so they receive your IP address when the page loads. '
                 '<a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google privacy policy</a> · '
                 '<a href="https://www.jsdelivr.com/terms/privacy-policy-jsdelivr-net" target="_blank" rel="noopener">jsDelivr privacy policy</a>.</li>\n',
                 '')
    replace_once('privacy/index.html',
                 'Some of these providers are based in the United States.',
                 'Vercel and Ko-fi may process data outside the EU.')
    replace_once('privacy/index.html',
                 '<strong>Vercel</strong> hosts the site and provides the analytics.',
                 '<strong>Vercel</strong> hosts the site, its fonts and icons, and provides the analytics.')
    print('\nDone! Fonts and icons now load from speedZine itself. Commit and push.')

if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        sys.exit(f'\nSomething went wrong ({e}). No pages were changed if downloads failed; just run it again.')
