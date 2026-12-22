"""Save the verified LRCLIB lines used by the local arrangements. Run manually only."""
import hashlib
import json
from pathlib import Path
import re
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError

root = Path(__file__).resolve().parent
catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
output = root / "lyrics.json"
saved = {}
for song in catalog.values():
    sync = song.get("sync")
    if not sync:
        continue
    ident = int(sync["id"])
    request = Request(f"https://lrclib.net/api/get/{ident}", headers={"User-Agent": "Pitchline offline karaoke"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=20) as response:
                record = json.load(response)
            break
        except HTTPError as exc:
            if exc.code not in (429, 502, 503, 504) or attempt == 2:
                raise
            time.sleep(5 * (attempt+1))
    texts = [line.strip() for line in re.findall(r"\[\d+:\d+(?:\.\d+)?\]([^\n]*)", record["syncedLyrics"]) if line.strip()]
    if record["id"] != ident or hashlib.sha256("\n".join(texts).encode()).hexdigest() != sync["sha256"]:
        raise ValueError(f"歌詞が照合済みの版と異なります {song['title']}")
    saved[ident] = {line: texts[line] for line, _, _ in sync["cues"]}
    print(song["title"], len(saved[ident]), flush=True)
    time.sleep(1.6)
output.write_text(json.dumps(saved, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
