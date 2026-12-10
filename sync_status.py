#!/usr/bin/env python3
"""Pull Anya status from the GitHub Pages repo and write it into the local database.

Runs on the Raspberry Pi. Polls status.json from raw.githubusercontent.com; when the
"changed" timestamp is newer than what the database holds, it writes the new value
straight into the gift_status row and refreshes the board payload.
"""

import json
import sqlite3
import sys
import time
import urllib.request

REPO = "Rozen12123/anya-state"
FILE = "status.json"
# raw.githubusercontent.com is frequently reset on mainland networks, while the
# REST API stays reachable, so read the file through the API instead.
API = f"https://api.github.com/repos/{REPO}/contents/{FILE}"
DB = "/home/pi/services/anya/current/PocketCritter/gift_service/.runtime/db/data.db"
ROW_ID = "currentstatus00"
ACTIVITIES = {"sleep", "eat", "study", "sport", "out", "lab", "rest", "busy"}
POLL_SECONDS = 60
TRIES = 3


def fetch_once():
    req = urllib.request.Request(API, headers={
        "Accept": "application/vnd.github.raw",
        "User-Agent": "anya-sync",
        "Cache-Control": "no-cache",
    })
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch():
    last = None
    for attempt in range(TRIES):
        try:
            return fetch_once()
        except Exception as exc:
            last = exc
            time.sleep(3)
    raise last


def apply(payload):
    activity = payload.get("activity")
    note = payload.get("note", "")
    changed = int(payload.get("changed") or 0)
    if activity not in ACTIVITIES:
        raise ValueError(f"invalid activity: {activity!r}")
    if not isinstance(note, str) or len(note) > 24:
        raise ValueError("invalid note")

    conn = sqlite3.connect(DB, timeout=10)
    try:
        current = conn.execute(
            "select activity, note, changed from gift_status where id = ?", (ROW_ID,)
        ).fetchone()
        if not current:
            raise RuntimeError("gift_status row is missing")
        if changed <= current[2]:
            return False
        conn.execute(
            "update gift_status set activity = ?, note = ?, changed = ? where id = ?",
            (activity, note, changed, ROW_ID),
        )
        conn.commit()
        return True
    finally:
        conn.close()


def main():
    once = "--once" in sys.argv
    last_ok = None
    while True:
        try:
            payload = fetch()
            if apply(payload):
                print(f"applied {payload.get('activity')} changed={payload.get('changed')}", flush=True)
        except Exception as exc:  # keep the loop alive through transient network errors
            if str(exc) != last_ok:
                print(f"skip: {type(exc).__name__}: {exc}", flush=True)
                last_ok = str(exc)
        if once:
            return
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
