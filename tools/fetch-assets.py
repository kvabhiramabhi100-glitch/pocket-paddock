"""Downloads the CC0 originals into raw/ and checks each against its SHA-256. Files come from a public GitHub mirror of Poly Haven."""
import hashlib, json, urllib.request
from pathlib import Path
for a in json.loads(Path('tools/assets.lock.json').read_text()):
    p = Path('raw') / a['path']
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(urllib.request.urlopen(a['url']).read())
    assert hashlib.sha256(p.read_bytes()).hexdigest() == a['sha256'], f'checksum mismatch: {p}'
print('all originals present and verified')
