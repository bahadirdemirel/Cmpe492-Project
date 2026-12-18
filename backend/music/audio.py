"""Validated audio ingestion and bounded public-URL downloads."""
import hashlib
import http.client
import ipaddress
import math
import socket
import ssl
import time
import wave
from io import BytesIO
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import mutagen
from django.conf import settings
from rest_framework.exceptions import ValidationError

from .models import AUDIO_EXTENSIONS


def audio_info(data, filename):
    extension = Path(filename).suffix.lower().lstrip('.')
    if extension not in AUDIO_EXTENSIONS:
        raise ValidationError('Supported files: MP3, WAV, OGG, FLAC, M4A and AAC.')
    if not data or len(data) > settings.MAX_AUDIO_BYTES:
        raise ValidationError('Audio must be nonempty and at most 50 MB.')
    title = artist = ''
    try:
        audio = mutagen.File(BytesIO(data), easy=True)
        if audio is not None:
            duration = float(audio.info.length)
            tags = audio.tags or {}
            title = (tags.get('title') or [''])[0]
            artist = (tags.get('artist') or [''])[0]
        elif extension == 'wav':
            with wave.open(BytesIO(data)) as audio:
                duration = audio.getnframes() / audio.getframerate()
        else:
            raise ValueError('Unknown audio format')
    except (mutagen.MutagenError, ValueError, OSError, EOFError, wave.Error, AttributeError) as exc:
        raise ValidationError('The file is not a valid, supported audio recording.') from exc
    if not math.isfinite(duration) or not 0.5 <= duration <= 3600:
        raise ValidationError('Audio duration must be between 0.5 seconds and one hour.')
    return {'duration': duration, 'content_hash': hashlib.sha256(data).hexdigest(),
            'title': str(title or Path(filename).stem)[:200], 'artist': str(artist)[:200]}


def public_target(url):
    parsed = urlsplit(url)
    try:
        port = parsed.port or (443 if parsed.scheme == 'https' else 80)
    except ValueError:
        raise ValidationError('Invalid URL port.')
    if (parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username
            or parsed.password or port not in (80, 443) or '\\' in url):
        raise ValidationError('Use a public HTTP(S) audio URL on port 80 or 443 without credentials.')
    try:
        addresses = socket.getaddrinfo(parsed.hostname, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise ValidationError('The audio host could not be resolved.') from exc
    if not addresses or any(not ipaddress.ip_address(item[4][0]).is_global for item in addresses):
        raise ValidationError('Local, private and reserved network addresses are not allowed.')
    return parsed, port, addresses[0][4][0]


def download_audio(url):
    deadline = time.monotonic() + 30
    for _ in range(4):
        parsed, port, address = public_target(url)
        connection = http.client.HTTPConnection(parsed.hostname, port, timeout=10)
        try:
            # Pin the validated IP. A second DNS lookup would permit DNS rebinding.
            connection.sock = socket.create_connection((address, port), timeout=10)
            if parsed.scheme == 'https':
                connection.sock = ssl.create_default_context().wrap_socket(
                    connection.sock, server_hostname=parsed.hostname)
            path = parsed.path or '/'
            if parsed.query:
                path += '?' + parsed.query
            connection.request('GET', path, headers={'User-Agent': 'Jukebox-Audio-Importer/1.0',
                                                      'Accept-Encoding': 'identity'})
            response = connection.getresponse()
            if response.status in (301, 302, 303, 307, 308):
                location = response.getheader('Location')
                if not location:
                    raise ValidationError('The audio host returned an invalid redirect.')
                url = urljoin(url, location)
                continue
            if response.status != 200:
                raise ValidationError(f'The audio host returned HTTP {response.status}.')
            length = response.getheader('Content-Length')
            if length and int(length) > settings.MAX_AUDIO_BYTES:
                raise ValidationError('The linked audio exceeds 50 MB.')
            chunks, size = [], 0
            while True:
                if time.monotonic() > deadline:
                    raise ValidationError('The audio download timed out.')
                chunk = response.read(min(65536, settings.MAX_AUDIO_BYTES + 1 - size))
                if not chunk:
                    break
                size += len(chunk)
                if size > settings.MAX_AUDIO_BYTES:
                    raise ValidationError('The linked audio exceeds 50 MB.')
                chunks.append(chunk)
            return b''.join(chunks), Path(parsed.path).name or 'audio.mp3'
        except (OSError, ValueError, http.client.HTTPException) as exc:
            raise ValidationError('The audio link could not be downloaded. Use a direct audio-file URL.') from exc
        finally:
            connection.close()
    raise ValidationError('The audio link redirects too many times.')
