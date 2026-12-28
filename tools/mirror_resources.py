#!/usr/bin/env python3
"""Mirror the text resources referenced by Loon.lcf into this repository.

Only resources listed in tools/resources.json are downloaded.  The script
validates every response before replacing any file and rewrites references to
mirrored resources to this repository.
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW_BASE = "https://raw.githubusercontent.com/qq6116886/loon/main"
USER_AGENT = "Loon/3.5.5 (iPhone; iOS 26.0; Scale/3.00)"


def fetch(url: str) -> str:
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/plain, text/javascript, */*;q=0.8",
        },
    )
    body = b""
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                body = response.read()
            break
        except urllib.error.HTTPError as exc:
            if exc.code not in (408, 425, 429, 500, 502, 503, 504) or attempt == 3:
                raise
            time.sleep(5 * (attempt + 1))
        except urllib.error.URLError:
            if attempt == 3:
                raise
            time.sleep(5 * (attempt + 1))
    if not body:
        raise ValueError("empty response")
    text = body.decode("utf-8")
    lowered = text[:1000].lower()
    if "<!doctype html" in lowered or "<html" in lowered:
        raise ValueError("response is HTML, not a Loon resource")
    return text


def validate(path: str, text: str) -> None:
    if path.startswith("Plugins/"):
        if "#!name" not in text[:4000] and "[Rule]" not in text and "[Rewrite]" not in text:
            raise ValueError("plugin does not look like a Loon plugin")
    elif path.startswith("Rules/"):
        meaningful = [line for line in text.splitlines() if line.strip() and not line.strip().startswith("#")]
        if not meaningful:
            raise ValueError("rule file has no rules")
    elif path.endswith(".js"):
        if len(text) < 1000:
            raise ValueError("script is unexpectedly small")


def main() -> int:
    resources = json.loads((ROOT / "tools" / "resources.json").read_text(encoding="utf-8"))
    replacements = {item["url"]: f"{RAW_BASE}/{item['path']}" for item in resources}
    downloaded: dict[str, str] = {}
    failures: list[str] = []

    for item in resources:
        path, url = item["path"], item["url"]
        try:
            text = fetch(url)
            validate(path, text)
            for source, target in replacements.items():
                text = text.replace(source, target)
            downloaded[path] = text
            print(f"OK {path} {len(text.encode('utf-8'))} bytes")
        except Exception as exc:  # keep every old file if any download fails
            failures.append(f"{path}: {exc}")
            print(f"FAIL {path}: {exc}", file=sys.stderr)

    if failures:
        print("Mirror aborted; existing files were left unchanged.", file=sys.stderr)
        return 1

    for path, text in downloaded.items():
        destination = ROOT / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        temporary = destination.with_suffix(destination.suffix + ".tmp")
        temporary.write_text(text, encoding="utf-8")
        temporary.replace(destination)

    print(f"Mirrored {len(downloaded)} resources.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
