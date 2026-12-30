#!/usr/bin/env python3
"""
Builds the Starfighter course: page fragments in pages/ (+ parts/) -> self-contained HTML in learn/.

Placeholders resolved at build time (so code and line numbers always match the real source):
  {{code:PATH|symbol=NAME}}                 whole function/method/class NAME
  {{code:PATH|symbol=NAME|max=40}}          ... truncated after 40 lines
  {{code:PATH|find=literal text|before=2|after=12}}   lines around the first line containing the text
  {{code:PATH|find=text|nth=2|...}}         use the 2nd match
  {{code:PATH|lines=120-140}}               explicit range (avoid: brittle)
  options: hl=text1;text2 (highlight lines containing these), title=Caption, lang=js|glsl|css|html|py
  {{ref:PATH|symbol=NAME}} / {{ref:PATH|find=text}} / {{ref:PATH|lines=N}}  -> inline "path:line" chip
  {{ln:PATH|find=text}}                     -> small "L123" badge (hover highlights that line in code blocks)
  {{lessons}} {{glossary}} {{quizzes}} {{exercises}} {{progress}}   generated sections
Run:  python build.py            (all pages)
      python build.py 03-game-loop 04-player-flight-and-camera   (only these; still validates)
"""
import html
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))  # learn/_build -> repo root
OUT = os.path.join(REPO, 'learn')
def _git_head():
    import subprocess
    try:
        return subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=REPO, text=True).strip()
    except Exception:
        return 'be20648bb59211c982f375c3ea07ba9710855a1b'


COMMIT = _git_head()  # GitHub links point at the commit the course was built from
GITHUB = f'https://github.com/accessallow/star-wars-starfighter/blob/{COMMIT}/'
VSCODE = 'vscode://file/' + REPO.replace(os.sep, '/') + '/'

# Course order (prev/next follows this list)
PAGES = [
    ('index', 'Course Home', 'home'),
    ('00-big-picture', 'The Big Picture', 'core'),
    ('01-web-and-js-foundations', 'Web & JavaScript Foundations', 'core'),
    ('02-threejs-fundamentals', 'Three.js Fundamentals', 'core'),
    ('3d-math-primer', '3D Math Primer', 'core'),
    ('03-game-loop', 'The Game Loop', 'core'),
    ('04-player-flight-and-camera', 'Player Flight & Camera', 'system'),
    ('05-input-and-controls', 'Input & Controls', 'system'),
    ('06-enemies-and-ai', 'Enemies & AI', 'system'),
    ('07-weapons-and-collisions', 'Weapons & Collisions', 'system'),
    ('08-procedural-models', 'Procedural Models', 'system'),
    ('09-environment-and-sky', 'Environment & Sky', 'system'),
    ('10-visual-effects', 'Visual Effects', 'system'),
    ('11-hud-and-cockpit', 'HUD & Cockpit', 'system'),
    ('12-audio', 'Audio', 'system'),
    ('13-game-flow-and-levels', 'Game Flow & Levels', 'system'),
    ('14-performance', 'Performance & Quality', 'system'),
    ('15-world-simulator', 'World Simulator & Builder', 'system'),
    ('16-leaderboards', 'Leaderboards & the Server', 'system'),
    ('exercises', 'Exercises', 'practice'),
    ('quizzes', 'Quizzes', 'practice'),
    ('glossary', 'Glossary', 'reference'),
    ('next-steps', 'Next Steps', 'reference'),
]
SLUGS = [p[0] for p in PAGES]
TITLES = {p[0]: p[1] for p in PAGES}
KIND = {p[0]: p[2] for p in PAGES}
LESSON_NUM = {s: (s[:2] if s[:2].isdigit() else '') for s in SLUGS}

errors = []
WARNINGS = set()
_src_cache = {}


def err(page, msg):
    errors.append(f'[{page}] {msg}')


def src_lines(path):
    if path not in _src_cache:
        full = os.path.join(REPO, path.replace('/', os.sep))
        with open(full, encoding='utf-8') as f:
            _src_cache[path] = f.read().split('\n')
    return _src_cache[path]


# ---------------------------------------------------------------- source anchors
def find_symbol(lines, name):
    pats = [
        re.compile(r'^\s*(export\s+)?(default\s+)?class\s+' + re.escape(name) + r'\b'),
        re.compile(r'^\s*(export\s+)?(async\s+)?function\s*\*?\s*' + re.escape(name) + r'\s*\('),
        re.compile(r'^\s*(static\s+)?(async\s+)?(get\s+|set\s+)?' + re.escape(name) + r'\s*\([^)]*\)\s*\{'),
        re.compile(r'^\s*(export\s+)?(const|let|var)\s+' + re.escape(name) + r'\s*='),
        re.compile(r'^\s*def\s+' + re.escape(name) + r'\s*\('),
    ]
    for p in pats:
        for i, l in enumerate(lines):
            if p.search(l):
                return i
    return None


def block_end(lines, start):
    """Index of the line closing the block opened at/after `start` (brace counting, strings/comments skipped)."""
    depth = 0
    opened = False
    in_block_comment = False
    quote = None
    first = lines[start].rstrip()
    if first.endswith('{') and first.count('{') - first.count('}') == 1:
        # `{}` defaults in the parameter list, as in f(a, { b } = {}) {, are not the block
        depth, opened, start = 1, True, start + 1
    for i in range(start, len(lines)):
        l = lines[i]
        j = 0
        while j < len(l):
            c = l[j]
            nxt = l[j + 1] if j + 1 < len(l) else ''
            if in_block_comment:
                if c == '*' and nxt == '/':
                    in_block_comment = False
                    j += 1
            elif quote:
                if c == '\\':
                    j += 1
                elif c == quote:
                    quote = None
            elif c == '/' and nxt == '/':
                break
            elif c == '/' and nxt == '*':
                in_block_comment = True
                j += 1
            elif c in '\'"`':
                quote = c
            elif c == '{':
                depth += 1
                opened = True
            elif c == '}':
                depth -= 1
                if opened and depth == 0:
                    return i
            j += 1
        if quote in ("'", '"'):
            quote = None  # unterminated simple string: reset at line end
    return len(lines) - 1


def find_text(lines, text, nth=1):
    count = 0
    for i, l in enumerate(lines):
        if text in l:
            count += 1
            if count == nth:
                return i
    return None


def parse_args(spec):
    # split only at "|key=" so anchor text may itself contain '|' (e.g. '||')
    parts = re.split(r'\|(?=(?:find|symbol|lines|before|after|nth|max|hl|title|lang|label)=)', spec)
    path = parts[0].strip()
    opts = {}
    for p in parts[1:]:
        k, v = p.split('=', 1)
        opts[k.strip()] = v
    return path, opts


def resolve_range(page, path, opts):
    try:
        lines = src_lines(path)
    except FileNotFoundError:
        err(page, f'missing file {path}')
        return None
    if 'lines' in opts:
        m = re.match(r'^(\d+)(?:-(\d+))?$', opts['lines'].strip())
        if not m:
            err(page, f'bad lines= {opts["lines"]}')
            return None
        a = int(m.group(1)) - 1
        b = int(m.group(2) or m.group(1)) - 1
        if b >= len(lines):
            err(page, f'{path} has only {len(lines)} lines (asked {opts["lines"]})')
            return None
        return lines, a, b
    if 'symbol' in opts:
        s = find_symbol(lines, opts['symbol'].strip())
        if s is None:
            err(page, f'symbol not found: {path}#{opts["symbol"]}')
            return None
        e = block_end(lines, s)
        if 'max' in opts:
            e = min(e, s + int(opts['max']) - 1)
        return lines, s, e
    if 'find' in opts:
        nth = int(opts.get('nth', 1))
        if 'nth' not in opts:
            total = sum(1 for l in lines if opts['find'] in l)
            if total > 1:
                WARNINGS.add(f'[{page}] ambiguous find (matches {total}x, using 1st) in {path}: "{opts["find"]}"')
        i = find_text(lines, opts['find'], nth)
        if i is None:
            err(page, f'text not found in {path}: "{opts["find"]}"')
            return None
        a = max(0, i - int(opts.get('before', 0)))
        b = min(len(lines) - 1, i + int(opts.get('after', 0)))
        return lines, a, b
    err(page, f'no anchor (symbol/find/lines) for {path}')
    return None


# ---------------------------------------------------------------- syntax highlighting
JS_KW = set('''break case catch class const continue debugger default delete do else export extends finally for
function if import in instanceof let new of return static super switch this throw try typeof var void while with
yield async await get set from as true false null undefined NaN Infinity'''.split())
GLSL_KW = set('''uniform varying attribute const void float int bool vec2 vec3 vec4 mat2 mat3 mat4 sampler2D if else
for return discard in out inout highp mediump lowp precision gl_Position gl_FragColor texture2D main true false
define ifdef ifndef endif include'''.split())
PY_KW = set('def class return if elif else for while in import from as with try except finally True False None not and or is lambda pass'.split())
CSS_KW = set()

TOKEN_RE = {
    'js': re.compile(r'''(?P<com>/\*[\s\S]*?\*/|//[^\n]*)|(?P<str>`(?:\\[\s\S]|[^`\\])*`|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|(?P<num>\b0x[0-9a-fA-F]+\b|\b\d+\.?\d*(?:e[+-]?\d+)?\b|\.\d+\b)|(?P<id>[A-Za-z_$][\w$]*)|(?P<other>[\s\S])'''),
    'glsl': re.compile(r'''(?P<com>/\*[\s\S]*?\*/|//[^\n]*)|(?P<str>"(?:\\.|[^"\\\n])*")|(?P<num>\b\d+\.?\d*(?:e[+-]?\d+)?\b|\.\d+\b)|(?P<id>#?[A-Za-z_][\w]*)|(?P<other>[\s\S])'''),
    'py': re.compile(r'''(?P<com>#[^\n]*)|(?P<str>"""[\s\S]*?"""|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|(?P<num>\b\d+\.?\d*\b)|(?P<id>[A-Za-z_]\w*)|(?P<other>[\s\S])'''),
    'css': re.compile(r'''(?P<com>/\*[\s\S]*?\*/)|(?P<str>'[^'\n]*'|"[^"\n]*")|(?P<num>#[0-9a-fA-F]{3,8}\b|\b\d+\.?\d*(?:px|%|s|ms|deg|vh|vw|em|rem)?\b)|(?P<id>[A-Za-z_-][\w-]*)|(?P<other>[\s\S])'''),
    'html': re.compile(r'''(?P<com><!--[\s\S]*?-->)|(?P<str>"[^"\n]*"|'[^'\n]*')|(?P<tag></?[A-Za-z][\w-]*|/?>)|(?P<id>[A-Za-z_:][\w:.-]*)|(?P<other>[\s\S])'''),
}


def tokenize(code, lang):
    lang = lang if lang in TOKEN_RE else 'js'
    toks = []
    prev_sig = ''
    for m in TOKEN_RE[lang].finditer(code):
        kind = m.lastgroup
        text = m.group(0)
        cls = None
        if kind == 'com':
            cls = 'c'
        elif kind == 'str':
            cls = 's'
        elif kind == 'num':
            cls = 'n'
        elif kind == 'tag':
            cls = 'k'
        elif kind == 'id':
            if lang == 'js':
                if text in JS_KW:
                    cls = 'k'
                elif text == 'THREE':
                    cls = 'lib'
                elif prev_sig == '.':
                    cls = 'p'
                elif text[0].isupper():
                    cls = 't'
                else:
                    nxt = code[m.end():m.end() + 1]
                    cls = 'f' if nxt == '(' else None
            elif lang == 'glsl':
                cls = 'k' if text.lstrip('#') in GLSL_KW or text.startswith('#') else None
            elif lang == 'py':
                cls = 'k' if text in PY_KW else None
            elif lang == 'css':
                nxt = code[m.end():m.end() + 1]
                cls = 'p' if nxt == ':' else None
            elif lang == 'html':
                cls = 'p'
        toks.append((cls, text))
        if text.strip():
            prev_sig = text
    return toks


def highlight_lines(code, lang):
    """Returns a list of HTML strings, one per source line."""
    out = ['']
    for cls, text in tokenize(code, lang):
        pieces = text.split('\n')
        for k, piece in enumerate(pieces):
            if k > 0:
                out.append('')
            if piece:
                esc = html.escape(piece, quote=False)
                out[-1] += f'<span class="tk-{cls}">{esc}</span>' if cls else esc
    return out


def lang_for(path):
    ext = path.rsplit('.', 1)[-1].lower()
    return {'js': 'js', 'mjs': 'js', 'css': 'css', 'html': 'html', 'py': 'py', 'glsl': 'glsl'}.get(ext, 'js')


_code_id = [0]


def render_code_block(page, spec):
    path, opts = parse_args(spec)
    r = resolve_range(page, path, opts)
    if not r:
        return f'<div class="build-error">Unresolved code reference: {html.escape(spec)}</div>'
    lines, a, b = r
    full_end = b
    if 'symbol' in opts and 'max' in opts:
        full_end = block_end(lines, a)
    code = '\n'.join(lines[a:b + 1])
    # trim common indentation for readability (line numbers stay exact)
    indents = [len(l) - len(l.lstrip()) for l in lines[a:b + 1] if l.strip()]
    cut = min(indents) if indents else 0
    code = '\n'.join(l[cut:] for l in lines[a:b + 1])
    lang = opts.get('lang', lang_for(path))
    hl_texts = [t for t in opts.get('hl', '').split(';') if t]
    rows = highlight_lines(code, lang)
    _code_id[0] += 1
    out = []
    for k, row in enumerate(rows):
        n = a + k + 1
        raw = lines[a + k]
        is_hl = any(t in raw for t in hl_texts)
        out.append(f'<span class="line{" hl" if is_hl else ""}" data-file="{path}" data-n="{n}"><span class="ln">{n}</span><span class="src">{row or " "}</span></span>')
    more = ''
    if full_end > b:
        more = f'<span class="line more"><span class="ln">…</span><span class="src tk-c">// … continues to line {full_end + 1}</span></span>'
    title = opts.get('title', '')
    gh = f'{GITHUB}{path}#L{a + 1}-L{b + 1}'
    vs = f'{VSCODE}{path}:{a + 1}'
    cap = (f'<figcaption><span class="path">{html.escape(path)}</span>'
           f'<span class="range">lines {a + 1}–{full_end + 1 if full_end > b else b + 1}</span>'
           + (f'<span class="ctitle">{html.escape(title)}</span>' if title else '')
           + f'<span class="spacer"></span><a class="ext" href="{vs}" title="Open this line in VS Code">VS Code</a>'
           f'<a class="ext" href="{gh}" target="_blank" rel="noopener" title="View on GitHub at the course commit">GitHub</a>'
           f'<button class="copy" type="button">Copy</button></figcaption>')
    return f'<figure class="codeblock" data-lang="{lang}">{cap}<pre><code>{"".join(out)}{more}</code></pre></figure>'


def render_ref(page, spec, badge=False):
    path, opts = parse_args(spec)
    r = resolve_range(page, path, opts)
    if not r:
        return f'<span class="build-error">?{html.escape(spec)}</span>'
    _, a, b = r
    n = a + 1
    label = opts.get('label')
    if badge:
        return f'<span class="lnref" data-file="{path}" data-n="{n}" title="{path} line {n}">L{n}</span>'
    text = label or f'{path}:{n}'
    return (f'<a class="ref" href="{VSCODE}{path}:{n}" data-file="{path}" data-n="{n}" '
            f'title="Open {path} at line {n} in VS Code (GitHub link: hover menu)" data-gh="{GITHUB}{path}#L{n}">'
            f'<code>{html.escape(text)}</code></a>')


def highlight_pre_blocks(body):
    """<pre class="code" data-lang="js"> ... </pre> written inline in fragments (not from source files)."""
    def repl(m):
        attrs, content = m.group(1), m.group(2)
        lm = re.search(r'data-lang="([^"]+)"', attrs)
        lang = lm.group(1) if lm else 'js'
        raw = html.unescape(content).strip('\n')
        rows = highlight_lines(raw, lang)
        lines = ''.join(f'<span class="line"><span class="src">{r or " "}</span></span>' for r in rows)
        title = re.search(r'data-title="([^"]+)"', attrs)
        cap = f'<figcaption><span class="ctitle">{title.group(1) if title else "Example"}</span><span class="spacer"></span><button class="copy" type="button">Copy</button></figcaption>'
        return f'<figure class="codeblock snippet" data-lang="{lang}">{cap}<pre><code>{lines}</code></pre></figure>'
    return re.sub(r'<pre class="code"([^>]*)>([\s\S]*?)</pre>', repl, body)


# ---------------------------------------------------------------- generated sections
def front_matter(text):
    m = re.match(r'\s*<!--([\s\S]*?)-->', text)
    meta = {}
    if m:
        for line in m.group(1).strip().split('\n'):
            if ':' in line:
                k, v = line.split(':', 1)
                meta[k.strip()] = v.strip()
        text = text[m.end():]
    return meta, text


def read_parts(suffix):
    out = []
    pdir = os.path.join(HERE, 'parts')
    for slug in SLUGS:
        p = os.path.join(pdir, f'{slug}{suffix}')
        if os.path.exists(p):
            with open(p, encoding='utf-8') as f:
                out.append((slug, f.read()))
    return out


def gen_lessons():
    groups = [('core', 'Foundations'), ('system', 'System deep dives'), ('practice', 'Practice'), ('reference', 'Reference')]
    html_out = []
    for kind, label in groups:
        items = []
        for slug, title, k in PAGES:
            if k != kind:
                continue
            meta = PAGE_META.get(slug, {})
            num = LESSON_NUM[slug]
            items.append(
                f'<li class="lesson-card" data-slug="{slug}"><label class="check"><input type="checkbox" data-progress="{slug}"><span></span></label>'
                f'<a href="{slug}.html"><span class="num">{num or "★"}</span><span class="t">{html.escape(title)}</span>'
                f'<span class="sub">{html.escape(meta.get("subtitle", ""))}</span>'
                f'<span class="mins">{meta.get("minutes", "")}{" min" if meta.get("minutes") else ""}</span></a></li>')
        html_out.append(f'<h3 class="group">{label}</h3><ul class="lesson-grid">{"".join(items)}</ul>')
    return '\n'.join(html_out)


def gen_glossary():
    entries = {}
    for slug, text in read_parts('.glossary.json'):
        try:
            data = json.loads(text)
        except json.JSONDecodeError as e:
            err('glossary', f'bad JSON in parts/{slug}.glossary.json: {e}')
            continue
        for e in data:
            gid = e['id']
            if gid not in entries:
                entries[gid] = {'term': e['term'], 'def': e['def'], 'refs': []}
            entries[gid]['refs'].append((e.get('lesson', slug), e.get('anchor', '')))
    items = sorted(entries.items(), key=lambda kv: kv[1]['term'].lower())
    letters = sorted({v['term'][0].upper() for _, v in items})
    nav = ''.join(f'<a href="#letter-{l}">{l}</a>' for l in letters)
    out = [f'<nav class="az">{nav}</nav>', '<div class="glossary-filter"><input type="search" placeholder="Filter terms…" id="gfilter" aria-label="Filter glossary"></div>', '<dl class="glossary">']
    cur = None
    for gid, v in items:
        l = v['term'][0].upper()
        if l != cur:
            out.append(f'<h3 class="letter" id="letter-{l}">{l}</h3>')
            cur = l
        refs = []
        seen = set()
        for lesson, anchor in v['refs']:
            if (lesson, anchor) in seen:
                continue
            seen.add((lesson, anchor))
            href = f'{lesson}.html' + (f'#{anchor}' if anchor else '')
            refs.append(f'<a href="{href}">{html.escape(TITLES.get(lesson, lesson))}</a>')
        out.append(f'<div class="gentry" id="{gid}"><dt>{html.escape(v["term"])}</dt><dd>{v["def"]}<div class="seen">Seen in: {" · ".join(refs)}</div></dd></div>')
    out.append('</dl>')
    GLOSSARY_IDS.update(entries.keys())
    return '\n'.join(out)


def gen_quizzes():
    out = []
    for slug, text in read_parts('.quiz.html'):
        out.append(f'<section class="quiz" id="quiz-{slug}" data-lesson="{slug}"><h2>{html.escape(TITLES.get(slug, slug))} <a class="small" href="{slug}.html">(lesson)</a></h2>'
                   f'<div class="quiz-score" aria-live="polite"></div>{text}</section>')
    return '\n'.join(out)


def gen_exercises():
    buckets = {'easy': [], 'medium': [], 'hard': []}
    for slug, text in read_parts('.exercises.html'):
        for m in re.finditer(r'<article class="exercise"[^>]*data-level="(easy|medium|hard)"[^>]*>[\s\S]*?</article>', text):
            art = m.group(0).replace('<article class="exercise"', f'<article class="exercise" data-lesson="{slug}"', 1)
            # tag with lesson link
            art = re.sub(r'(<h3[^>]*>)', rf'\1<a class="tag" href="{slug}.html">{html.escape(TITLES.get(slug, slug))}</a> ', art, count=1)
            buckets[m.group(1)].append(art)
    labels = {'easy': ('Easy', 'Small tweaks: change a number, see what happens.'),
              'medium': ('Medium', 'New behaviour inside an existing system.'),
              'hard': ('Hard', 'New features that touch several systems.')}
    out = []
    for lvl in ('easy', 'medium', 'hard'):
        lab, desc = labels[lvl]
        out.append(f'<section class="ex-level" id="{lvl}"><h2><span class="lvl lvl-{lvl}">{lab}</span> <small>{desc}</small></h2>{"".join(buckets[lvl])}</section>')
    return '\n'.join(out)


# ---------------------------------------------------------------- page assembly
PAGE_META = {}
GLOSSARY_IDS = set()


def resolve_placeholders(page, body):
    def repl(m):
        kind, spec = m.group(1), m.group(2)
        if kind == 'code':
            return render_code_block(page, spec)
        if kind == 'ref':
            return render_ref(page, spec)
        if kind == 'ln':
            return render_ref(page, spec, badge=True)
        err(page, f'unknown placeholder {kind}')
        return m.group(0)
    # generated sections first: their content (exercises, quizzes) may itself contain {{code}}/{{ref}}
    body = body.replace('{{commit}}', COMMIT[:7])
    body = body.replace('{{lessons}}', gen_lessons())
    if '{{glossary}}' in body:
        body = body.replace('{{glossary}}', gen_glossary())
    if '{{quizzes}}' in body:
        body = body.replace('{{quizzes}}', gen_quizzes())
    if '{{exercises}}' in body:
        body = body.replace('{{exercises}}', gen_exercises())
    # lazy match up to the first "}}" not followed by another "}", so anchor text may contain '}'
    body = re.sub(r'\{\{(code|ref|ln):([^\n]+?)\}\}(?!\})', repl, body)
    for leftover in re.findall(r'\{\{(?:code|ref|ln):[^\n]{0,80}', body):
        err(page, f'unresolved placeholder (a "}}" inside find=/hl= text breaks parsing): {leftover}')
    left = re.findall(r'\{\{[^}]*\}\}', body)
    for l in left:
        if not l.startswith('{{progress'):
            err(page, f'unresolved {l[:60]}')
    return body


CALLOUT_LABELS = {'key': 'Key idea', 'warn': 'Watch out', 'try': 'Try it', 'why': "Why it's done this way",
                  'bug': 'Weak spot / possible bug', 'analogy': 'Analogy', 'alt': 'Alternatives & trade-offs', 'note': 'Note'}


def add_callout_labels(body):
    def repl(m):
        cls = m.group(1)
        rest = m.group(2)
        kinds = cls.split()
        kind = next((k for k in kinds if k in CALLOUT_LABELS), None)
        if kind and not re.match(r'\s*<p class="label"', rest):
            return f'<aside class="callout {cls}"><p class="label">{CALLOUT_LABELS[kind]}</p>{rest}'
        return m.group(0)
    return re.sub(r'<aside class="callout ([^"]+)">([\s\S]{0,40})', repl, body)


def slugify(t):
    t = re.sub(r'<[^>]+>', '', t)
    return re.sub(r'[^a-z0-9]+', '-', html.unescape(t).lower()).strip('-')[:60]


def add_heading_ids(body):
    used = set()

    def repl(m):
        tag, attrs, inner = m.group(1), m.group(2), m.group(3)
        if 'id=' in attrs:
            idm = re.search(r'id="([^"]+)"', attrs)
            used.add(idm.group(1))
            return m.group(0)
        hid = slugify(inner) or 'section'
        base = hid
        k = 2
        while hid in used:
            hid = f'{base}-{k}'
            k += 1
        used.add(hid)
        return f'<{tag}{attrs} id="{hid}">{inner}</{tag}>'
    return re.sub(r'<(h2|h3)([^>]*)>([\s\S]*?)</\1>', repl, body)


def build_toc(body):
    items = re.findall(r'<h2[^>]*id="([^"]+)"[^>]*>([\s\S]*?)</h2>', body)
    if len(items) < 2:
        return ''
    lis = ''.join(f'<li><a href="#{i}">{re.sub(r"<[^>]+>", "", t)}</a></li>' for i, t in items)
    return f'<nav class="toc" aria-label="On this page"><p class="toc-title">On this page</p><ol>{lis}</ol></nav>'


def sidebar(current):
    groups = [('home', ''), ('core', 'Foundations'), ('system', 'Systems'), ('practice', 'Practice'), ('reference', 'Reference')]
    out = []
    for kind, label in groups:
        if label:
            out.append(f'<p class="sb-group">{label}</p>')
        out.append('<ul>')
        for slug, title, k in PAGES:
            if k != kind:
                continue
            num = LESSON_NUM[slug]
            cur = ' aria-current="page"' if slug == current else ''
            out.append(f'<li><a href="{slug}.html"{cur} data-slug="{slug}"><span class="sb-num">{num}</span>{html.escape(title)}<span class="sb-done" aria-hidden="true">✓</span></a></li>')
        out.append('</ul>')
    return ''.join(out)


def load_asset(name):
    with open(os.path.join(HERE, 'assets', name), encoding='utf-8') as f:
        return f.read()


def assemble(slug, meta, body):
    i = SLUGS.index(slug)
    prev_s = SLUGS[i - 1] if i > 0 else None
    next_s = SLUGS[i + 1] if i + 1 < len(SLUGS) else None
    title = meta.get('title', TITLES[slug])
    subtitle = meta.get('subtitle', '')
    minutes = meta.get('minutes', '')
    num = LESSON_NUM[slug]
    toc = build_toc(body) if meta.get('toc', 'yes') != 'no' else ''
    needs_mermaid = 'class="mermaid"' in body
    pager = '<nav class="pager">'
    pager += f'<a class="prev" href="{prev_s}.html"><small>Previous</small>{html.escape(TITLES[prev_s])}</a>' if prev_s else '<span></span>'
    pager += f'<a class="next" href="{next_s}.html"><small>Next</small>{html.escape(TITLES[next_s])}</a>' if next_s else '<span></span>'
    pager += '</nav>'
    complete = '' if slug == 'index' else f'<div class="complete-row"><button type="button" class="mark-complete" data-slug="{slug}">Mark this page complete</button></div>'
    css = load_asset('style.css')
    js = load_asset('runtime.js')
    mermaid = ''
    if needs_mermaid:
        mermaid = '<script type="module">' + load_asset('mermaid-loader.js') + '</script>'
    eyebrow = f'Lesson {num}' if num else {'home': 'Course', 'core': 'Foundations', 'practice': 'Practice', 'reference': 'Reference', 'system': 'System'}[KIND[slug]]
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} · Starfighter Academy</title>
<meta name="color-scheme" content="light dark">
<script>(function(){{var r=document.documentElement;try{{var t=localStorage.getItem('swsf-learn-theme');if(t)r.dataset.theme=t;}}catch(e){{}}
var ls=[];window.Academy={{theme:function(){{return r.dataset.theme||(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');}},
onTheme:function(cb){{ls.push(cb);}},_listeners:ls,css:function(n){{return getComputedStyle(r).getPropertyValue(n).trim();}}}};}})();</script>
<style>{css}</style>
</head>
<body data-slug="{slug}">
<a class="skip" href="#main">Skip to content</a>
<header class="topbar">
  <button class="sb-toggle" type="button" aria-label="Toggle course menu" aria-expanded="false">☰</button>
  <a class="brand" href="index.html"><span class="logo" aria-hidden="true">✦</span> Starfighter Academy</a>
  <span class="crumb">{html.escape(title)}</span>
  <span class="spacer"></span>
  <span class="progress-pill" title="Pages marked complete"><span class="pp-n">0</span>/{len(SLUGS) - 1}</span>
  <button class="theme-toggle" type="button" aria-label="Switch light/dark mode">◐</button>
</header>
<div class="layout">
<aside class="sidebar" aria-label="Course navigation">{sidebar(slug)}</aside>
<main id="main">
<article class="page">
<header class="page-head">
  <p class="eyebrow">{eyebrow}{f" · {minutes} min" if minutes else ""}</p>
  <h1>{html.escape(title)}</h1>
  {f'<p class="lede">{subtitle}</p>' if subtitle else ''}
</header>
{toc}
<div class="content">
{body}
</div>
{complete}
{pager}
<footer class="foot">Built for the <em>star-wars-starfighter</em> codebase at commit <code>{COMMIT[:7]}</code>. Line numbers refer to that commit.</footer>
</article>
</main>
</div>
<script>{js}</script>
{mermaid}
</body>
</html>
'''


def check_links(slug, page_html, all_ids):
    for m in re.finditer(r'href="([^"#:]*\.html)?(#[^"]*)?"', page_html):
        target, anchor = m.group(1), m.group(2)
        if target and target not in (f'{s}.html' for s in SLUGS):
            err(slug, f'broken link to {target}')
            continue
        tslug = target[:-5] if target else slug
        if anchor and len(anchor) > 1 and tslug in all_ids and anchor[1:] not in all_ids[tslug]:
            err(slug, f'missing anchor {target or ""}{anchor}')


def main():
    only = set(sys.argv[1:])
    os.makedirs(OUT, exist_ok=True)
    # first pass: meta for all pages (lesson cards need subtitles)
    raw = {}
    for slug in SLUGS:
        p = os.path.join(HERE, 'pages', f'{slug}.html')
        if not os.path.exists(p):
            continue
        with open(p, encoding='utf-8') as f:
            meta, body = front_matter(f.read())
        PAGE_META[slug] = meta
        raw[slug] = body
    # glossary ids for link checking
    gen_glossary()
    built = {}
    for slug, body in raw.items():
        body = resolve_placeholders(slug, body)
        body = highlight_pre_blocks(body)
        body = add_callout_labels(body)
        body = add_heading_ids(body)
        built[slug] = assemble(slug, PAGE_META[slug], body)
    all_ids = {s: set(re.findall(r'\sid="([^"]+)"', h)) for s, h in built.items()}
    for slug, h in built.items():
        check_links(slug, h, all_ids)
        for gm in re.finditer(r'href="glossary\.html#([^"]+)"', h):
            if gm.group(1) not in GLOSSARY_IDS and not gm.group(1).startswith('letter-'):
                err(slug, f'glossary term not defined: #{gm.group(1)}')
        if not only or slug in only:
            with open(os.path.join(OUT, f'{slug}.html'), 'w', encoding='utf-8', newline='\n') as f:
                f.write(h)
    missing = [s for s in SLUGS if s not in raw]
    print(f'built {len([s for s in built if not only or s in only])} page(s); missing sources: {", ".join(missing) or "none"}')
    warns = sorted(w for w in WARNINGS if not only or any(f'[{s}]' in w for s in only))
    if warns and '--warn' in os.environ.get('BUILD_FLAGS', '--warn'):
        print(f'{len(warns)} warning(s) (check these point at the intended code; add |nth=N if not):')
        for w in warns:
            print('  ' + w)
    relevant = [e for e in errors if not only or any(f'[{s}]' in e for s in only)]
    if relevant:
        print(f'{len(relevant)} problem(s):')
        for e in relevant:
            print('  ' + e)
        sys.exit(1)


if __name__ == '__main__':
    main()
