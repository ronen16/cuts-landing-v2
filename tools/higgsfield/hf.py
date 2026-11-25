#!/usr/bin/env python3
"""Higgsfield API (pay-per-use) helper.

Usage:
  python3 tools/higgsfield/hf.py estimate MODEL '{"prompt": "..."}'
  python3 tools/higgsfield/hf.py generate MODEL '{"prompt": "..."}' [--max-usd 2] [--yes]
  python3 tools/higgsfield/hf.py status REQUEST_ID
  python3 tools/higgsfield/hf.py spend

MODEL is the endpoint ID from the model's docs page, e.g.
  kling-video/v3.0/pro/text-to-video

Every generation:
  1. gets a price from /estimate first,
  2. stops if the price is above --max-usd, or would push the month over the
     budget in budget.txt (default 20 USD),
  3. asks for confirmation (unless --yes),
  4. saves an idempotency key before sending, so a retry never pays twice,
  5. waits for the result, downloads it to outputs/ and logs it in spend.csv.

Credentials: read from HF_API_KEY_ID / HF_API_KEY_SECRET (environment or
~/.config/higgsfield/.env). In a Claude Code cloud session with the key saved
as a network secret, no local key is needed: the proxy adds it.
The key is never printed or written anywhere.
"""
import csv
import datetime as dt
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

API = "https://api.higgsfield.ai"
HERE = Path(__file__).resolve().parent
OUT = HERE / "outputs"
SPEND = HERE / "spend.csv"
PENDING = HERE / "pending.json"
BUDGET_FILE = HERE / "budget.txt"
TERMINAL = {"completed", "failed", "nsfw", "canceled"}


def load_key():
    kid, sec = os.environ.get("HF_API_KEY_ID"), os.environ.get("HF_API_KEY_SECRET")
    env = Path.home() / ".config/higgsfield/.env"
    if not (kid and sec) and env.exists():
        for line in env.read_text().splitlines():
            k, _, v = line.partition("=")
            if k.strip() == "HF_API_KEY_ID":
                kid = v.strip()
            elif k.strip() == "HF_API_KEY_SECRET":
                sec = v.strip()
    if kid and sec:
        return f"Key {kid}:{sec}"
    # Placeholder: the cloud proxy replaces it with the saved secret.
    return "Key placeholder:placeholder"


AUTH = load_key()


def call(method, url, body=None, headers=None):
    h = {"Authorization": AUTH, "Content-Type": "application/json"}
    h.update(headers or {})
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"detail": raw.decode(errors="replace")[:500]}


def die(msg):
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def budget():
    try:
        return float(BUDGET_FILE.read_text().strip())
    except Exception:
        return 20.0


def month_spent():
    if not SPEND.exists():
        return 0.0
    month = dt.date.today().strftime("%Y-%m")
    total = 0.0
    with SPEND.open() as f:
        for row in csv.DictReader(f):
            if row["date"].startswith(month) and row["status"] == "completed":
                total += float(row["usd"] or 0)
    return total


def log_spend(model, params, usd, status, request_id, file):
    new = not SPEND.exists()
    with SPEND.open("a", newline="") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["date", "model", "seconds", "usd", "status", "request_id", "file"])
        w.writerow([dt.datetime.now().isoformat(timespec="seconds"), model,
                    params.get("duration", ""), usd, status, request_id, file])


def estimate(model, params):
    code, res = call("POST", f"{API}/estimate/{model}", params)
    if code == 401:
        die("Key rejected (401). Check the API key.")
    if code != 200 or "usd" not in res:
        die(f"Estimate failed ({code}): {res}")
    return float(res["usd"])


def poll(status_url):
    delay = 2.0
    while True:
        code, res = call("GET", status_url)
        if code == 200 and res.get("status") in TERMINAL:
            return res
        if code in (401, 404):
            die(f"Status check failed ({code}): {res}")
        print(f"  ...{res.get('status', code)}", flush=True)
        time.sleep(delay + random.uniform(0, 0.5))
        delay = min(delay * 1.5, 10.0)


def output_urls(res):
    urls = []
    for k in ("video", "audio"):
        if isinstance(res.get(k), dict) and res[k].get("url"):
            urls.append(res[k]["url"])
    for k in ("images", "audios"):
        for item in res.get(k) or []:
            if item.get("url") and item["url"] not in urls:
                urls.append(item["url"])
    return urls


def download(urls, request_id):
    OUT.mkdir(exist_ok=True)
    files = []
    for i, u in enumerate(urls):
        ext = Path(u.split("?")[0]).suffix or ".bin"
        p = OUT / f"{request_id[:8]}-{i}{ext}"
        # Output URLs are public CDN links: download without the API key.
        with urllib.request.urlopen(u, timeout=300) as r:
            p.write_bytes(r.read())
        files.append(str(p.relative_to(HERE)))
    return files


def load_pending():
    return json.loads(PENDING.read_text()) if PENDING.exists() else {}


def save_pending(d):
    PENDING.write_text(json.dumps(d, indent=2))


def generate(model, params, max_usd, yes):
    usd = estimate(model, params)
    spent, cap = month_spent(), budget()
    print(f"Price: ${usd:.3f}   (spent this month: ${spent:.2f} of ${cap:.2f})")
    if max_usd is not None and usd > max_usd:
        die(f"Price ${usd:.3f} is above --max-usd ${max_usd}. Not sent.")
    if spent + usd > cap:
        die(f"Would go over the monthly budget (${cap:.2f}). Not sent.")
    if not yes and input("Send? [y/N] ").strip().lower() != "y":
        print("Canceled. Nothing was charged.")
        return

    # Reuse the idempotency key if the same request was sent before but its
    # answer was lost, so it is never paid for twice.
    fingerprint = json.dumps([model, params], sort_keys=True)
    pending = load_pending()
    key = pending.get(fingerprint, {}).get("key") or str(uuid.uuid4())
    pending[fingerprint] = {"key": key}
    save_pending(pending)

    for attempt in range(4):
        try:
            code, res = call("POST", f"{API}/{model}", params, {"Idempotency-Key": key})
        except (urllib.error.URLError, TimeoutError) as e:
            code, res = 0, {"detail": str(e)}
        if code in (200, 201, 202) and res.get("request_id"):
            break
        if code and code < 500:
            pending.pop(fingerprint, None)
            save_pending(pending)
            die(f"Submit failed ({code}): {res}")
        time.sleep(2 ** attempt)
    else:
        die(f"Submit failed after retries: {res}. Run the same command again to resume safely.")

    rid = res["request_id"]
    pending[fingerprint]["request_id"] = rid
    save_pending(pending)
    print(f"Sent. request_id={rid}")

    final = poll(res["status_url"])
    st = final["status"]
    files = download(output_urls(final), rid) if st == "completed" else []
    log_spend(model, params, f"{usd:.3f}" if st == "completed" else "0", st, rid, ";".join(files))
    pending.pop(fingerprint, None)
    save_pending(pending)
    if st != "completed":
        die(f"Finished as '{st}' (not charged). {final.get('error', '')}")
    print("Done:", *files, sep="\n  ")
    print(f"Spent this month: ${month_spent():.2f} of ${cap:.2f}")


def main(argv):
    if not argv:
        print(__doc__)
        return
    cmd, rest = argv[0], argv[1:]
    flags = {a for a in rest if a.startswith("--")}
    max_usd = None
    if "--max-usd" in rest:
        max_usd = float(rest[rest.index("--max-usd") + 1])
    pos = [a for i, a in enumerate(rest)
           if not a.startswith("--") and not (i and rest[i - 1] == "--max-usd")]

    if cmd == "estimate":
        print(f"${estimate(pos[0], json.loads(pos[1])):.3f}")
    elif cmd == "generate":
        generate(pos[0], json.loads(pos[1]), max_usd, "--yes" in flags)
    elif cmd == "status":
        print(json.dumps(call("GET", f"{API}/requests/{pos[0]}/status")[1], indent=2))
    elif cmd == "spend":
        print(f"${month_spent():.2f} of ${budget():.2f} this month")
    else:
        print(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
