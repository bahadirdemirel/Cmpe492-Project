"""Demo-client metadata probe. Audio stays in memory, never in the API/media folder."""
import io
import json
import math
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from mutagen import File


def probe(url):
    if not url.startswith('https://'):
        raise ValueError('Demo audio must use HTTPS')
    with urllib.request.urlopen(url, timeout=30) as response:
        data = response.read(20 * 1024 * 1024 + 1)
    if len(data) > 20 * 1024 * 1024:
        raise ValueError('Demo sample exceeds the client probe size limit')
    audio = File(io.BytesIO(data))
    if audio is None or not audio.info.length:
        raise ValueError('Unplayable demo audio')
    return {'url': url, 'durationMs': math.ceil(audio.info.length * 1000)}


if __name__ == '__main__':
    with ThreadPoolExecutor(max_workers=4) as pool:
        print(json.dumps(list(pool.map(probe, sys.argv[1:]))))
