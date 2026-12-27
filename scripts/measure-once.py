"""One-off for #1661: loudness of the deck's recordings in the TEST project's private storage.

The log is public, so it gets fixed sentences and numbers only: never a name, a path, the URL,
a response, a header, a traceback or ffmpeg's output. Nothing here prints an exception.
"""

import json
import os
import re
import statistics
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

# waymark-dev, written out so this can never reach the live project.
BASE = "https://zhctvrcvtimkxsbrxyge.supabase.co"
BUCKET = "private-media"
FOLDER = "lingualism-pcav"
PAGE = 1000
MAX_PAGES = 20
WORKERS = 6
TRIES = 3
TIMEOUT = 30


class Failed(Exception):
    """Carries an HTTP status (0: no answer), and nothing else."""

    def __init__(self, status):
        super().__init__()
        self.status = status


class NoRedirect(urllib.request.HTTPRedirectHandler):
    # A redirect would carry the key to wherever it points.
    def redirect_request(self, *args):
        return None


# No proxy from the environment either: the request goes to BASE and nowhere else.
OPENER = urllib.request.build_opener(NoRedirect, urllib.request.ProxyHandler({}))


def fetch(url, key, body=None):
    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    status = 0
    for attempt in range(TRIES):
        if attempt:
            time.sleep(attempt)
        try:
            request = urllib.request.Request(url, data=body, headers=headers)
            with OPENER.open(request, timeout=TIMEOUT) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            status = error.code
            if status < 500 and status != 429:
                break
        except Exception:
            status = 0
    raise Failed(status)


def list_names(base, key):
    names = set()
    for page in range(MAX_PAGES):
        body = {
            "prefix": FOLDER,
            "limit": PAGE,
            "offset": page * PAGE,
            "sortBy": {"column": "name", "order": "asc"},
        }
        url = f"{base}/storage/v1/object/list/{BUCKET}"
        entries = json.loads(fetch(url, key, json.dumps(body).encode()))
        names.update(e["name"] for e in entries if e["name"].endswith(".mp3"))
        if len(entries) < PAGE:
            return sorted(names)
    raise Failed(0)


def measure(path):
    # Half a second of silence on both sides, so a word shorter than the 400 ms window is whole.
    # The file is read as an mp3 and may open nothing but local files.
    run = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-v", "verbose",
         "-protocol_whitelist", "file", "-f", "mp3", "-i", path,
         "-af", "adelay=500:all=1,apad=pad_dur=0.5,ebur128=peak=true", "-f", "null", "-"],
        capture_output=True, timeout=60,
    )
    if run.returncode != 0:
        raise ValueError
    out = run.stderr.decode("utf-8", "replace")
    hours, minutes, seconds = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out).groups()
    return {
        "M": max(float(x) for x in re.findall(r" M:\s*(-?[\d.]+)", out)),
        "I": float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1]),
        "P": float(re.findall(r"Peak:\s+(-?[\d.]+|-inf) dBFS", out)[-1]),
        "d": int(hours) * 3600 + int(minutes) * 60 + float(seconds),
    }


def one(base, key, folder, index, name):
    """(numbers, None), or (None, why): an HTTP status, or "decode" for a file ffmpeg can't read."""
    path = os.path.join(folder, f"{index}.mp3")
    try:
        data = fetch(f"{base}/storage/v1/object/{BUCKET}/{FOLDER}/{urllib.parse.quote(name, safe='')}", key)
        with open(path, "wb") as file:
            file.write(data)
        return measure(path), None
    except Failed as error:
        return None, error.status
    except Exception:
        return None, "decode"
    finally:
        if os.path.exists(path):
            os.remove(path)


def report(title, rows):
    print(f"{title}: count {len(rows)}")
    if not rows:
        return
    m = sorted(r["M"] for r in rows)
    n = len(m)
    peaks = [r["P"] for r in rows]
    print(
        f"  momentary max (LUFS): lowest {m[0]}, 10% {m[n // 10]}, 25% {m[n // 4]}, "
        f"median {statistics.median(m):.2f}, 75% {m[3 * n // 4]}, 90% {m[9 * n // 10]}, highest {m[-1]}"
    )
    print(f"  integrated (LUFS): median {statistics.median(r['I'] for r in rows):.2f}")
    print(f"  true peak (dBFS): median {statistics.median(peaks):.2f}, highest {max(peaks)}")


def run(base, key):
    try:
        names = list_names(base, key)
    except Failed as error:
        print(f"Listing failed. HTTP status {error.status} (0 means no usable answer).")
        return 1
    print(f"mp3 files listed: {len(names)} (about 4823 expected)")
    if not names:
        print("Nothing to measure.")
        return 1
    rows, whys = [], {}
    with tempfile.TemporaryDirectory() as folder, ThreadPoolExecutor(WORKERS) as pool:
        jobs = [pool.submit(one, base, key, folder, i, name) for i, name in enumerate(names)]
        for done, job in enumerate(as_completed(jobs), 1):
            numbers, why = job.result()
            if numbers:
                rows.append(numbers)
            else:
                whys[why] = whys.get(why, 0) + 1
            if done % 500 == 0:
                print(f"{done} files done", flush=True)
    report("All recordings", rows)
    report("Up to 1.5 s", [r for r in rows if r["d"] <= 1.5])
    report("Over 1.5 s, up to 3 s", [r for r in rows if 1.5 < r["d"] <= 3])
    report("Over 3 s", [r for r in rows if r["d"] > 3])
    failed = len(names) - len(rows)
    print(f"Files that couldn't be read: {failed}")
    for why, count in whys.items():
        what = "not readable as audio" if why == "decode" else f"HTTP status {why}"
        print(f"  {what}: {count}")
    if failed > len(names) / 100:
        print("More than 1% couldn't be read: failing.")
        return 1
    return 0


def main(args):
    base = BASE
    # The only override, for the local test: an argument, never the environment, and only this machine.
    if args:
        if not re.fullmatch(r"http://127\.0\.0\.1:\d+", args[0]):
            print("The only other address allowed is http://127.0.0.1:<port>.")
            return 1
        base = args[0]
    key = os.environ.get("SUPABASE_DEV_SECRET_KEY", "").strip()
    if not key:
        print("No key is set.")
        return 1
    return run(base, key)


if __name__ == "__main__":
    try:
        code = main(sys.argv[1:])
    except BaseException:
        # A traceback would show the address and the names.
        print("Stopped by an unexpected error.")
        code = 1
    sys.exit(code)
