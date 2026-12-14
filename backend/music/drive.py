"""Stateless relay for public Google Drive audio. No files, cookies or credentials."""
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, build_opener

from django.http import HttpResponse, StreamingHttpResponse

from .suno import NoRedirect

MAX_DRIVE_BYTES = 20 * 1024 * 1024
FILE_ID = re.compile(r'[a-zA-Z0-9_-]{10,200}')


class DriveAudioError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class AudioStream:
    def __init__(self, upstream, size):
        self.upstream, self.remaining = upstream, size

    def __iter__(self):
        return self

    def __next__(self):
        if self.remaining <= 0:
            self.close()
            raise StopIteration
        data = self.upstream.read(min(self.remaining, 65536))
        if not data:
            self.close()
            raise StopIteration
        self.remaining -= len(data)
        return data

    def close(self):
        self.upstream.close()


def relay_drive_audio(file_id, resource_key='', byte_range='', head=False):
    if not FILE_ID.fullmatch(file_id or '') or (resource_key and not re.fullmatch(r'[a-zA-Z0-9_-]{1,256}', resource_key)):
        raise DriveAudioError('Use a Google Drive link to one public audio file.')
    start, end = 0, MAX_DRIVE_BYTES - 1
    if byte_range:
        if len(byte_range) > 80:
            raise DriveAudioError('The audio byte range is invalid.', 416)
        match = re.fullmatch(r'bytes=(\d+)-(\d*)', byte_range)
        if not match:
            raise DriveAudioError('Only one explicit byte range is supported.', 416)
        start = int(match[1])
        end = min(int(match[2]), end) if match[2] else end
        if start > end:
            raise DriveAudioError('The audio byte range is invalid.', 416)
    query = {'id': file_id, 'export': 'download'}
    if resource_key:
        query['resourcekey'] = resource_key
    request = Request('https://drive.usercontent.google.com/download?' + urlencode(query),
                      headers={'Range': f'bytes={start}-{end}', 'User-Agent': 'CommunityJukebox/1.0 public-audio'},
                      method='HEAD' if head else 'GET')
    try:
        upstream = build_opener(NoRedirect()).open(request, timeout=12)
    except HTTPError as exc:
        exc.close()
        raise DriveAudioError('Google Drive did not return public audio. Check Anyone with the link → Viewer sharing.', 502) from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise DriveAudioError('Google Drive audio is temporarily unavailable.', 502) from exc
    try:
        mime = upstream.headers.get('Content-Type', '').split(';')[0].strip().lower()
        length = int(upstream.headers.get('Content-Length', '0'))
        content_range = upstream.headers.get('Content-Range', '')
        match = re.fullmatch(r'bytes (\d+)-(\d+)/(\d+)', content_range)
        total = int(match[3]) if match else length
        if not mime.startswith('audio/') or length <= 0:
            raise DriveAudioError('Google Drive returned a preview or sign-in page instead of public audio.', 502)
        if total >= MAX_DRIVE_BYTES or length >= MAX_DRIVE_BYTES:
            raise DriveAudioError('Use a Google Drive audio file smaller than 20 MB.', 413)
        if match and (int(match[1]) != start or int(match[2]) - start + 1 != length):
            raise DriveAudioError('Google Drive returned an unexpected audio range.', 502)
        if start and not match:
            raise DriveAudioError('Google Drive did not honor the requested audio range.', 502)
        status = 206 if byte_range and match else 200
        response = (HttpResponse(content_type=mime, status=status) if head else
                    StreamingHttpResponse(AudioStream(upstream, length), content_type=mime, status=status))
        response['Content-Length'] = str(length)
        response['Accept-Ranges'] = 'bytes'
        if status == 206:
            response['Content-Range'] = content_range
        response['Cache-Control'] = 'no-store'
        response['Cross-Origin-Resource-Policy'] = 'cross-origin'
        response['X-Content-Type-Options'] = 'nosniff'
        if head:
            upstream.close()
        return response
    except DriveAudioError:
        upstream.close()
        raise
    except (ValueError, TypeError) as exc:
        upstream.close()
        raise DriveAudioError('Google Drive returned invalid audio metadata.', 502) from exc
    except Exception:
        upstream.close()
        raise
