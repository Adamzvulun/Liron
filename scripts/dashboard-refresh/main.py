# scripts/dashboard-refresh.sh, which documents it. The chats' numbers come from the chat's own
# transcript; refresh.py and more.py beside this file bring the data up to date.
import argparse, base64, filecmp, glob, json, math, os, re, shutil, subprocess, sys, tempfile, time
import datetime as D
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.realpath(__file__))
SCRIPTS = os.path.dirname(HERE)
TOOLS = {'mcp__claude-code-remote__get_session', 'mcp__claude-code-remote__list_sessions'}
TOKENS = ('input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_write_tokens')
ARCHIVED, RUNNING, IDLE = (f'SESSION_STATUS_{s}' for s in ('ARCHIVED', 'RUNNING', 'IDLE'))
DAY = 86400
DESK = 'front desk'
# The two chats that are no work chat: each its own stream, with what it does when nothing says more.
ROLES = {DESK: ('Front desk', 'Talks with you'), 'dispatcher': ('Dispatcher', 'Opens and watches the work chats')}
WRITTEN = ('index.html', 'source/data.json', 'source/extra.json', 'source/rows.json')
# The page’s files that nothing reads once these scripts are in.
DEAD = ('how.txt', 'gather.txt', 'refresh.txt', 'more.txt', 'sessions.json')


class Refused(Exception):
    pass


def ts(s):
    return int(D.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp())


def load(path):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError) as e:
        raise Refused(f'can’t read {path}: {e}')


# ---------------------------------------------------------------- the transcript: untrusted text

def need(ok, what):
    if not ok:
        raise Refused(f'a chat answer is malformed: {what}')


def count(v):
    return type(v) is int and v >= 0


def chat(c, full):
    """Only what the page needs, each value checked. A wrong shape is refused, never read as zero."""
    need(isinstance(c, dict), 'not an object')
    i = c.get('id')
    need(isinstance(i, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,100}', i), 'id')
    out = {'id': i}
    for k, name in (('created_at', 'created'), ('updated_at', 'updated')):
        try:
            ts(c[k])
        except (KeyError, TypeError, ValueError, AttributeError):
            need(False, f'{k} of {i}')
        out[name] = c[k]
    tags, title, status = c.get('tags') or [], c.get('title') or '', c.get('session_status') or ''
    need(isinstance(tags, list) and all(isinstance(t, str) for t in tags), f'tags of {i}')
    need(isinstance(title, str) and isinstance(status, str), f'title or status of {i}')
    out.update(tags=tags, title=title[:200], status=status, origin=c.get('origin') if isinstance(c.get('origin'), str) else None)
    if not full:
        return out
    meta, context = c.get('external_metadata') or {}, c.get('session_context') or {}
    need(isinstance(meta, dict) and isinstance(context, dict), f'metadata of {i}')
    usage = meta.get('usage') or None
    if usage is not None:
        need(isinstance(usage, dict), f'usage of {i}')
        usd, have = usage.get('cost_usd'), [k for k in TOKENS if k in usage]
        need(type(usd) in (int, float) and math.isfinite(usd) and usd >= 0, f'cost of {i}')
        need(not have or len(have) == 4 and all(count(usage[k]) for k in TOKENS), f'tokens of {i}')
        usage = {k: usage[k] for k in (*have, 'cost_usd')}
    used = meta.get('context_usage') or {}
    need(isinstance(used, dict), f'context of {i}')
    used = [used.get('used_tokens'), used.get('max_tokens')]
    need(all(v is None or count(v) for v in used), f'context of {i}')
    repo = []
    sources = context.get('sources') or []
    need(isinstance(sources, list), f'sources of {i}')
    for s in sources:
        url = ((s.get('git_repository') or {}) if isinstance(s, dict) else {}).get('url')
        if isinstance(url, str):
            repo.append(re.sub(r'^https?://[^/]+/|\.git$', '', url))
    out.update(usage=usage, context=used, repo=repo)
    return out


def texts(o):
    if isinstance(o, str):
        yield o
    elif isinstance(o, list):
        for x in o:
            yield from texts(x)
    elif isinstance(o, dict):
        for x in o.values():
            yield from texts(x)


def ccr_in(text):
    """The first {"ccr": …} object in the text, or None when there is none or it is cut short."""
    at = text.find('{"ccr":')
    if at < 0:
        return None
    try:
        ccr = json.JSONDecoder().raw_decode(text[at:])[0]['ccr']
    except (ValueError, KeyError):
        return None
    return ccr if isinstance(ccr, dict) else None


def answer(content, results):
    """A session tool’s answer, from a wrapper tag or the file a long one was saved to."""
    inline = '\n'.join(texts(content))
    ccr = ccr_in(inline)
    if ccr is not None:
        return ccr
    # A long answer is saved beside the transcript; the result names the file, at most with a cut preview.
    for name in re.findall(r'/[^\s"\'<>]+\.(?:txt|json)', inline):
        if os.path.realpath(name).startswith(results + os.sep) and os.path.isfile(name):
            with open(name, encoding='utf-8') as f:
                saved = f.read()
            if saved.lstrip().startswith('['):
                try:
                    saved = '\n'.join(texts(json.loads(saved)))
                except ValueError:
                    pass
            return ccr_in(saved)
    return None


def transcript(path, since):
    """(full, listed): the latest get_session answer per chat, and the latest list_sessions answer
    with its later pages. Only results of those two tools count. A malformed answer is refused, unless
    it is from before the page was built (`since`): those are not used."""
    results = os.path.realpath(os.path.join(os.path.splitext(path)[0], 'tool-results'))
    uses, full, listed, more = {}, {}, {}, False
    listed_at = None
    try:
        lines = open(path, encoding='utf-8')
    except OSError as e:
        raise Refused(f'can’t read the transcript: {e}')
    with lines:
        for line in lines:
            try:
                m = json.loads(line)
                blocks, kind = m['message']['content'], m['type']
                at = ts(m['timestamp'])
            except (ValueError, KeyError, TypeError, AttributeError):
                continue  # other kinds of line, and a last line still being written
            if not isinstance(blocks, list):
                continue
            for b in blocks:
                if not isinstance(b, dict):
                    continue
                if kind == 'assistant' and b.get('type') == 'tool_use' and b.get('name') in TOOLS:
                    uses[b.get('id')] = (b['name'], b.get('input') or {})
                if kind != 'user' or b.get('type') != 'tool_result' or b.get('tool_use_id') not in uses or b.get('is_error'):
                    continue
                name, asked = uses[b['tool_use_id']]
                ccr = answer(b.get('content'), results)
                if ccr is None:
                    continue
                try:
                    if name.endswith('get_session'):
                        c = chat(ccr, True)
                        if c['id'] not in full or at >= full[c['id']]['at']:
                            full[c['id']] = dict(c, at=at)
                    else:
                        need(isinstance(ccr.get('data'), list), 'the list has no rows')
                        rows = [chat(c, False) for c in ccr['data']]
                        if not asked.get('after_id'):
                            listed = {}
                        listed.update((c['id'], c) for c in rows)
                        listed_at, more = at, ccr.get('has_more') is True
                except Refused:
                    if at > since:
                        raise
    return full, (listed, listed_at, more)


def newest_transcript():
    where = os.path.join(os.path.expanduser('~'), '.claude', 'projects', re.sub(r'[^A-Za-z0-9]', '-', os.getcwd()))
    found = sorted(glob.glob(os.path.join(glob.escape(where), '*.jsonl')), key=os.path.getmtime)
    if not found:
        raise Refused(f'no transcript in {where}: give --transcript')
    return found[-1]


# ---------------------------------------------------------------- which chats

def wanted(rows, chats, listed, since):
    """Listed and not archived or changed since its row was last read; and any the page has as open or
    running that the list left out (a short list drops old chats). An ended chat already read: never.
    Nor an idle one that was read idle, hasn’t moved and is on the page as that. Also one last read as
    open that began before the oldest listed chat, out of the list’s sight: once it has been unseen as
    long as it had stood still when last seen (a day at least), and for six days from then (after that
    it is gone), counted to when the page was built (`since`). Each answer about a still chat so
    doubles its wait; one that comes back to life is read when its turn comes, its total whole."""
    out = []
    for i, c in listed.items():
        r, k = rows.get(i), chats.get(i) or {}
        if r and r.get('ended'):
            continue
        # A running chat is always read: its `updated` stands still in a long turn.
        if (c['status'] == IDLE and r and r.get('read') and r.get('running') is False
                and ts(c['updated']) <= ts(r['updated']) and (not k or k.get('open') and not k.get('running'))):
            continue
        if (c['status'] != ARCHIVED or not r or not (r.get('read') or r.get('known')) or not r.get('updated')
                or ts(c['updated']) > ts(r['updated']) or k.get('running') or k.get('open')):
            out.append(i)
    out += [i for i, k in chats.items() if i not in listed and (k.get('running') or k.get('open'))
            and not rows.get(i, {}).get('ended')]
    oldest = min((ts(c['created']) for c in listed.values()), default=since)
    def due(r):
        seen = max(r.get('seenAt', 0), r.get('readAt', 0))
        wait = max(DAY, seen - ts(r['updated'])) if r.get('updated') else DAY
        return wait < since - seen < wait + 6 * DAY

    return out + [i for i, r in rows.items()
                  if r.get('ended') is False and i not in listed and i not in chats and ts(r['created']) < oldest
                  and due(r)]


def gather(rows, full, since):
    """gather.py’s rows: each answer newer than its row is taken in, and never one from before the page
    was built (`since`), whose numbers are older than the page’s. Returns the ids taken."""
    fresh = []
    for i, c in full.items():
        r = rows.setdefault(i, {'id': i})
        if c['at'] <= r.get('readAt', since):
            continue
        fresh.append(i)
        r.update({k: c[k] for k in ('created', 'updated', 'repo', 'origin', 'tags', 'title', 'context')},
                 read=True, readAt=c['at'], ended=c['status'] == ARCHIVED,
                 running=c['status'] == RUNNING)
        if c['usage'] or not r.get('usage'):
            r['usage'] = c['usage']  # a known number is never replaced by nothing
    return fresh


def sessions(full, fresh, data, extra, repository, doing):
    """sessions.json, from the fresh answers about this project’s chats."""
    chats = {c['id']: c for c in data['chats']}
    titles = {str(x['number']): x['title'] for x in (data.get('line') or []) + (data.get('working') or [])}
    project = repository.split('/')[-1].lower()
    out, left = {}, 0
    for i in fresh:
        c, old = full[i], chats.get(i)
        if not old and project not in [r.split('/')[-1].lower() for r in c['repo']]:
            continue
        tags = {k: int(m[2]) for t in c['tags'] if (m := re.fullmatch(r'(ask|part)-(\d{1,9})', t)) for k in [m[1]]}
        ask = tags.get('ask')
        stream = tags.get('part', ask)
        name = re.sub(r'\s*\([^()]*\)\s*$', '', c['title'].split('·')[-1]).strip()
        role = next((r for r in ROLES if (old or {}).get('stream') == r or r.replace(' ', '-') in c['tags']
                     or r in c['title'].lower()), None)
        # A replaced chat renames itself and may still run: never to be taken for the live one.
        finished = re.search(r'·\s*finished\b', c['title'].lower())
        if finished:
            name = None
        if role:
            stream, ask, name = role, None, ROLES[role][0]
        elif stream is None and old:
            stream, ask = old.get('stream'), old.get('ask')
        if stream is None:
            left += 1
            continue
        running, opened = c['status'] == RUNNING, c['status'] != ARCHIVED
        if finished:
            running = opened = False
        if not opened:
            doing.pop(i, None)
        if not running and not opened:
            said = 'Finished'
        elif role:
            said = (old or {}).get('doing') or ROLES[role][1]
        else:
            said = 'Works on ' + (extra['names'].get(str(stream)) or titles.get(str(stream)) or f'#{stream}')
        s = dict(running=running, open=opened, doing=doing.get(i) or said, updated=c['updated'],
                 start=ts(c['created']), name=name or (old or {}).get('name') or 'at work', stream=stream, ask=ask)
        usage = c['usage'] or {}
        known = dict(usd=usage.get('cost_usd'),
                     tokens={k: usage[k] for k in TOKENS} if 'input_tokens' in usage else None,
                     context=c['context'] if None not in c['context'] else None)
        # None never replaces a number; a new chat carries the keys, empty.
        s.update({k: v for k, v in known.items() if v is not None or not old})
        out[i] = s
    return out, left


# ---------------------------------------------------------------- the words

def text_map(v):
    return isinstance(v, dict) and all(isinstance(x, str) for x in v.values())


def read_words(path):
    if not path:
        return {}
    w = load(path)
    maps = ('names', 'doing', 'waitingWords', 'issueTitles', 'issueKinds')
    if not isinstance(w, dict) or set(w) - {'summary', 'waitingExtra', 'judges', *maps}:
        raise Refused('words: not an object with the known keys')
    if not all(text_map(w[k]) for k in maps if k in w):
        raise Refused('words: each of ' + ', '.join(maps) + ' maps to text')
    if not isinstance(w.get('judges', ''), str):
        raise Refused('words: judges is one line of text')
    s = w.get('summary', {})
    if not text_map(s) or set(s) - {'done', 'now', 'stuck', 'next', 'you'}:
        raise Refused('words: summary has done, now, stuck, next and you, each text')
    extra = w.get('waitingExtra', [])
    if not (isinstance(extra, list) and all(text_map(x) and set(x) == {'title', 'question', 'url'}
                                            and x['url'].startswith('https://') for x in extra)):
        raise Refused('words: waitingExtra is a list of {title, question, url}, the url https')
    return w


def merge_words(extra, words, at):
    for k in ('names', 'doing', 'waitingWords', 'issueTitles', 'issueKinds'):
        extra[k] = {**extra.get(k, {}), **words.get(k, {})}
    extra['names'].setdefault('dispatcher', 'Dispatcher')  # else the page labels that stream “#dispatcher”
    verdict = ' '.join(words.get('judges', '').split())
    if verdict:  # the last one stays until a newer one is given
        extra['judges'] = dict(text=verdict[:300], at=at)
    extra['waitingExtra'] = words.get('waitingExtra', extra.get('waitingExtra', []))
    items = [dict(k=k, text=words.get('summary', {})[k].strip()) for k in ('done', 'now', 'stuck', 'next', 'you')
             if words.get('summary', {}).get(k, '').strip()]
    if items:  # only a new summary gets a new time
        extra['summary'] = dict(writtenAt=at, by=(extra.get('summary') or {}).get('by') or 'the front desk', items=items)


# ---------------------------------------------------------------- the run

def error_of(done):
    """A failed step in one short line: its FAIL line, else its error’s message, else its last line."""
    said = (done.stdout + done.stderr).strip().splitlines()
    line = next((x for x in said if x.startswith('FAIL')), None)
    if line is None:
        # Node ends a crash with its own version: the message stands after the `^`, before the first frame.
        err = done.stderr.splitlines()
        frame = next((i for i, x in enumerate(err) if re.match(r'\s+at ', x)), 0)
        caret = max((i + 1 for i, x in enumerate(err[:frame]) if re.fullmatch(r'\s*\^+\s*', x)), default=0)
        said = [x for x in said if x and not x.startswith(('Node.js v', '(Use `node '))]
        line = ' '.join(err[caret:frame]).strip() or (said[-1] if said else '')
    line = ''.join(c if c.isprintable() else ' ' for c in re.sub(r'\x1b\[[0-9;]*m', '', line))
    return ' '.join(line.split())[:300] or f'exit {done.returncode}'


def child(what, args, **how):
    try:
        done = subprocess.run(args, capture_output=True, text=True, timeout=420, **how)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise Refused(f'{what}: {type(e).__name__}')
    if done.returncode:
        raise Refused(f'{what}: {error_of(done)}')
    return done.stdout


def private(paths):
    # dashboard.sh’s own rule for what may hold private numbers, all in one start of it.
    checks = [x for p in paths for x in ('--check', p)]
    child('refused', ['bash', os.path.join(SCRIPTS, 'dashboard.sh'), *checks])


def open_page(a):
    page = os.path.realpath(a.page)
    source = os.path.join(page, 'source')
    if not os.path.isdir(source):
        raise Refused(f'no source/ directory in {a.page}')
    data = load(os.path.join(source, 'data.json'))
    extra = load(os.path.join(source, 'extra.json'))
    rows = {r['id']: r for r in load(os.path.join(source, 'rows.json'))}
    full, listing = transcript(a.transcript or newest_transcript(), data['at'])
    return page, source, data, extra, rows, full, listing


def which(a):
    page, source, data, extra, rows, full, (listed, listed_at, more) = open_page(a)
    if listed_at is None:
        raise Refused('no list_sessions answer in the transcript: call list_sessions first')
    if listed_at <= data['at']:
        raise Refused('the list_sessions answer is older than the page: call list_sessions again')
    written = (extra.get('summary') or {}).get('writtenAt')
    print('summary: none' if written is None else f'summary: {max(0, int(time.time() - written)) // 60} min old')
    gather(rows, full, data['at'])   # an ended chat answered already needs no second call
    chats = {c['id']: c for c in data['chats']}
    for i in wanted(rows, chats, listed, data['at']):
        print(i)
    # A list that reaches back past the page has every chat begun since.
    if more and all(ts(c['created']) > data['at'] for c in listed.values()):
        print('note: there are chats past this list that may have changed: list again with a higher limit')


def run(a):
    words = read_words(a.words)
    page, source, data, extra, rows, full, (listed, listed_at, _) = open_page(a)
    targets = [os.path.realpath(os.path.join(page, p)) for p in WRITTEN]
    private([p for t in targets
             for p in (t, os.path.join(os.path.dirname(t), '.part-XXXXXX.' + os.path.basename(t)))])
    try:
        with open(os.path.join(page, 'index.html'), encoding='utf-8') as f:
            font = re.search(r'data:font/woff2;base64,([A-Za-z0-9+/=]+)', f.read())
    except OSError as e:
        raise Refused(f'can’t read index.html: {e}')
    if not font:
        raise Refused('no font in index.html')

    soft = {}  # template source -> why
    with tempfile.TemporaryDirectory() as tmp:
        def at(name):
            return os.path.join(tmp, name)

        def put(name, value, **how):
            with open(at(name), 'w', encoding='utf-8') as f:
                json.dump(value, f, ensure_ascii=False, **how)

        for name, to in (('template.txt', 'template.html'), ('build.txt', 'build.js'), ('check.txt', 'check.js'),
                         ('fake.txt', 'fake.js'), ('sample.json', 'sample.json')):
            try:
                shutil.copyfile(os.path.join(source, name), at(to))
            except OSError as e:
                raise Refused(f'can’t read source/{name}: {e}')
        with open(at('font.woff2'), 'wb') as f:
            f.write(base64.b64decode(font[1]))

        child('the facts', ['bash', os.path.join(SCRIPTS, 'dashboard.sh'), '-o', at('facts.json')])
        facts = load(at('facts.json'))
        said = facts['sources']
        if not any(said[s]['ok'] for s in ('asks', 'work', 'done')):
            raise Refused('the facts: no asks, work or merged pull requests could be read')
        # A source that failed keeps what the page had.
        for key, name, shown in (('waiting', 'asks', 'work'), ('line', 'asks', 'work'), ('working', 'work', 'work'),
                                 ('done', 'done', 'work'), ('live', 'live', 'work'), ('ahead', 'ahead', 'work'),
                                 ('dev', 'dev', 'checks')):
            if not said[name]['ok']:
                soft[shown] = f'{name}: {said[name].get("why")}'
                facts[key] = [] if key == 'done' else data.get(key)
                if key == 'waiting':  # the extras are added again
                    facts[key] = [w for w in facts[key] or [] if 'number' in w]
        now = ts(facts['at'])

        before = wanted(rows, {c['id']: c for c in data['chats']}, listed, data['at'])
        fresh = gather(rows, full, data['at'])
        missed = [i for i in before if not (i in full and full[i]['at'] > data['at'])]
        # One that is neither listed nor on the page (maybe deleted) takes nothing from what the page shows.
        shown_ids = listed.keys() | {c['id'] for c in data['chats']}
        unseen = [i for i in missed if i not in shown_ids]
        missed = [i for i in missed if i in shown_ids]
        if listed_at is None or listed_at <= data['at']:
            soft['chats'] = 'no new list_sessions answer'
        elif missed:
            soft['chats'] = f'{len(missed)} chats not read'
        for i, c in listed.items():
            r = rows.setdefault(i, {'id': i})
            r['seenAt'] = listed_at
            if not r.get('read'):
                r.update(created=c['created'], updated=c['updated'], origin=c['origin'])
        # A chat the old data knows and no answer has read: the data’s numbers are its row.
        for c in data['chats']:
            r = rows.get(c['id'])
            if r and not r.get('read') and c.get('tokens') and not c.get('running'):
                r.update(repo=[facts['project']['repository']], usage=dict(c['tokens'], cost_usd=c['usd']), known=True)

        merge_words(extra, words, now)
        repository = facts['project']['repository']
        # The name the history already shows this project under, kept in extra.json from now on.
        if 'projectNames' not in extra:
            repos = {(r.get('repo') or ['No project'])[0].split('/')[-1] for r in rows.values()} | {'No project'}
            other = [p['name'] for p in (data.get('history') or {}).get('projects', []) if p['name'] not in repos]
            extra['projectNames'] = {repository.split('/')[-1].lower(): other[0]} if len(other) == 1 else {}
        derived, left = sessions(full, fresh, data, extra, repository, extra['doing'])

        history = [r for r in rows.values() if r.get('created') and r.get('updated')]
        history.sort(key=lambda r: r['created'])
        put('old.json', data)
        put('extra.json', extra)
        put('sessions.json', derived)
        put('rows.json', history, indent=0)
        for what, args in (
                ('the data', ['refresh.py', at('old.json'), at('facts.json'), at('sessions.json'), at('extra.json'), at('data.json')]),
                ('issues and history', ['more.py', at('data.json'), at('extra.json'), at('rows.json')])):
            out = child(what, ['python3', '-I', os.path.join(HERE, args[0]), *args[1:]])
            for line in out.splitlines():
                if line.startswith('SOFT '):
                    _, shown, why = line.split(' ', 2)
                    soft[shown] = why

        # The scorecard says itself which number it lacks, so its failures put no banner on the page.
        unscored = []
        lacking = [*(['chats'] if 'chats' in soft else []), *([] if said['done']['ok'] else ['done'])]
        try:
            out = child('the scorecard', ['python3', '-I', os.path.join(HERE, 'scorecard.py'), at('data.json'),
                                          at('extra.json'), at('rows.json'), *lacking])
            unscored = [x.split(' ', 2)[2] for x in out.splitlines() if x.startswith('SOFT scorecard ')]
        except Refused as e:
            unscored = [str(e)]

        new = load(at('data.json'))
        for c in new['chats']:   # words about a chat that wasn’t read this time
            if c['id'] in words.get('doing', {}):
                c['doing'] = words['doing'][c['id']]
        was = {f['source']: f['last'] for f in data.get('failed') or []}
        failed = [dict(source=s, last=was[s] if s in was else data['at']) for s in soft]
        new.pop('failed', None)
        put('data.json', new)

        how = dict(cwd=tmp, env=dict(os.environ, TMPDIR=tmp, NODE_PATH=os.pathsep.join(
            filter(None, [os.path.join(os.path.dirname(SCRIPTS), 'node_modules'), os.environ.get('NODE_PATH')]))))
        child('the build', ['node', 'build.js', 'data.json', 'index.html'], **how)
        child('the page’s check failed', ['node', 'check.js', 'data.json'], **how)
        # The check compares every panel’s numbers, which a failed source’s panel words otherwise (its own
        # ?state=failed pages cover that), so the banner goes in after it.
        if failed:
            new['failed'] = failed
            put('data.json', new)
            child('the build', ['node', 'build.js', 'data.json', 'index.html'], **how)

        # Everything passed. Each file is written whole beside its place first, then renamed.
        parts, changed = [], []
        try:
            for t, path in zip(targets, WRITTEN):
                name = os.path.basename(path)
                # The page itself is always published; a source file only when it changed.
                if path != 'index.html' and os.path.exists(t) and filecmp.cmp(at(name), t, shallow=False):
                    continue
                changed.append(path)
                fd, part = tempfile.mkstemp(dir=os.path.dirname(t), prefix='.part-', suffix='.' + os.path.basename(t))
                os.close(fd)
                parts.append((part, t))
                shutil.copyfile(at(name), part)
                if os.path.exists(t):
                    shutil.copymode(t, part)
            for part, t in parts:
                os.replace(part, t)
        except OSError as e:
            raise Refused(f'can’t write the page: {e}')
        finally:
            for part, _ in parts:
                if os.path.exists(part):
                    os.remove(part)

    print(f'built: {D.datetime.fromtimestamp(new["at"], ZoneInfo(new["zone"])):%Y-%m-%d %H:%M} {new["zone"]}')
    for shown, why in soft.items():
        print(f'not read, {shown}: {why[:160]}')
    for why in unscored:
        print(f'not read, scorecard: {why[:160]}')
    if unseen:
        print(f'no answer for chats off the list and the page, asked again next time: {len(unseen)}')
    if left:
        print(f'left off: {left} chats with no ask or part tag')
    print(f'publish {page}:', *changed, sep='\n')
    dead = [f'source/{name}' for name in DEAD if os.path.exists(os.path.join(page, 'source', name))]
    if dead:
        print('remove:', *dead, sep='\n')


def main():
    p = argparse.ArgumentParser(prog='dashboard-refresh.sh')
    p.add_argument('command', choices=['which', 'run'])
    p.add_argument('page')
    p.add_argument('--words')
    p.add_argument('--transcript')
    a = p.parse_args()
    try:
        (which if a.command == 'which' else run)(a)
    except Refused as e:
        print(f'dashboard-refresh: {" ".join(str(e).split())}', file=sys.stderr)
        sys.exit(1)
    except (KeyError, TypeError, ValueError, AttributeError, IndexError, OSError) as e:
        # The page’s own files in a shape nobody expected: nothing was put in place.
        print(f'dashboard-refresh: unexpected {type(e).__name__}: {" ".join(str(e).split())[:200]}', file=sys.stderr)
        sys.exit(1)


main()
