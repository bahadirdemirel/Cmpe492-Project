"""Resolve public Suno page metadata only. Never fetch or proxy audio or credentials."""
import re
from html.parser import HTMLParser
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


HOSTS = {'suno.com', 'www.suno.com'}
CDN_HOSTS = {'cdn1.suno.ai', 'cdn2.suno.ai', 'cdn.suno.ai', 'cdn.suno.com', 'cdn-o.suno.com'}
CLIP_ID = r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
MAX_HTML_BYTES = 2 * 1024 * 1024


def parse_suno_url(value):
    try:
        url = urlsplit(str(value).strip())
        if url.scheme != 'https' or url.hostname not in HOSTS or url.username or url.password or url.port not in (None, 443):
            raise ValueError
        path = url.path.rstrip('/')
        match = re.fullmatch(rf'/(?:song|embed)/({CLIP_ID})', path)
        if match:
            clip_id = match[1].lower()
            return {'id': clip_id, 'url': f'https://suno.com/song/{clip_id}',
                    'embed_url': f'https://suno.com/embed/{clip_id}', 'short': False}
        match = re.fullmatch(r'/s/([a-zA-Z0-9]{8,32})', path)
        if match:
            return {'url': f'https://suno.com/s/{match[1]}', 'short': True}
    except (ValueError, TypeError):
        pass
    raise ValueError('Use a Suno HTTPS song, embed or share link. Profiles and playlists are not supported.')


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class SongPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta = {}
        self.canonical = ''
        self.title = ''
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta':
            self.meta[attrs.get('property') or attrs.get('name')] = attrs.get('content', '')
        elif tag == 'link' and attrs.get('rel') == 'canonical':
            self.canonical = attrs.get('href', '')
        elif tag == 'title':
            self.in_title = True

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def resolve_suno(value, opener=None):
    source = parse_suno_url(value)
    fetch = opener or build_opener(NoRedirect())
    warning = 'Suno did not provide public metadata. You can enter title/artist manually and check the playable audio URL.'
    for _ in range(4):
        try:
            response = fetch.open(Request(source['url'], headers={
                'Accept': 'text/html', 'User-Agent': 'CommunityJukebox/1.0 (public song metadata)',
            }), timeout=4)
        except HTTPError as exc:
            if exc.code in (301, 302, 303, 307, 308):
                # Validate every redirect before requesting it. No arbitrary remote URLs.
                source = parse_suno_url(urljoin(source['url'], exc.headers.get('Location', '')))
                continue
            if exc.code in (404, 410):
                raise ValueError('This Suno song is unavailable or was removed.') from exc
            return {**source, 'metadata_available': False, 'warning': warning}
        except (URLError, TimeoutError, OSError):
            return {**source, 'metadata_available': False, 'warning': warning}
        with response:
            if 'text/html' not in response.headers.get('Content-Type', ''):
                return {**source, 'metadata_available': False, 'warning': warning}
            data = response.read(MAX_HTML_BYTES + 1)
            if len(data) > MAX_HTML_BYTES:
                return {**source, 'metadata_available': False, 'warning': warning}
        page = SongPage()
        page.feed(data.decode('utf-8', errors='replace'))
        canonical = page.canonical or page.meta.get('og:url')
        if canonical:
            resolved = parse_suno_url(canonical)
            if not source['short'] and source.get('id') != resolved.get('id'):
                raise ValueError('Suno returned metadata for a different song.')
            source = resolved
        title = page.meta.get('og:title') or page.title
        title = re.sub(r'\s*\|\s*Suno\s*$', '', title).strip()
        artist = page.meta.get('author', '').strip()
        if ' by ' in title:
            title, inferred_artist = title.rsplit(' by ', 1)
            artist = artist or inferred_artist
        result = {**source, 'title': title[:200], 'artist': artist[:200], 'metadata_available': bool(title)}
        audio_url = page.meta.get('og:audio:secure_url') or page.meta.get('og:audio:url') or page.meta.get('og:audio')
        if audio_url:
            try:
                audio = urlsplit(audio_url)
                if (audio.scheme == 'https' and audio.hostname in CDN_HOSTS and not audio.username and not audio.password
                        and audio.port in (None, 443) and re.search(r'\.(mp3|m4a|ogg|wav)$', audio.path, re.I)
                        and 'sil-' not in audio.path.lower() and 'forbidden' not in audio.path.lower()):
                    result['audio_url'] = audio_url
            except ValueError:
                pass
        return result
    return {**source, 'metadata_available': False, 'warning': warning}
