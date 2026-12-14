import io
from unittest import mock
from urllib.error import HTTPError

from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from users.models import User
from .suno import MAX_HTML_BYTES, parse_suno_url, resolve_suno


CLIP = '8ef28503-54d3-4d9d-bced-e3c4c3234017'
URL = f'https://suno.com/song/{CLIP}'


def response(html, content_type='text/html'):
    result = io.BytesIO(html.encode())
    result.headers = {'Content-Type': content_type}
    return result


class SunoSourceTests(TestCase):
    def test_valid_urls_normalize_and_short_links_are_identified(self):
        self.assertEqual(parse_suno_url(f'https://www.suno.com/embed/{CLIP.upper()}?sh=x')['url'], URL)
        self.assertTrue(parse_suno_url('https://suno.com/s/ENNq4omguiJ3QSGb')['short'])
        for value in ['http://suno.com/song/' + CLIP, 'https://suno.com.evil.test/song/' + CLIP,
                      'https://user:pass@suno.com/song/' + CLIP, 'https://suno.com:8443/song/' + CLIP,
                      'https://suno.com/@someone', 'https://127.0.0.1/song/' + CLIP]:
            with self.assertRaises(ValueError): parse_suno_url(value)

    def test_short_redirect_and_metadata_resolve_without_audio_download(self):
        opener = mock.Mock()
        opener.open.side_effect = [HTTPError('https://suno.com/s/ENNq4omguiJ3QSGb', 302, '', {'Location': URL}, None),
                                  response(f'<link rel="canonical" href="{URL}"><meta property="og:title" content="Song by Creator | Suno">')]
        data = resolve_suno('https://suno.com/s/ENNq4omguiJ3QSGb', opener)
        self.assertEqual(data['url'], URL)
        self.assertEqual(data['title'], 'Song')
        self.assertEqual(data['artist'], 'Creator')
        self.assertEqual(opener.open.call_count, 2)
        self.assertEqual(opener.open.call_args[0][0].full_url, URL)

    def test_redirect_to_another_host_is_rejected_before_request(self):
        opener = mock.Mock()
        opener.open.side_effect = HTTPError(URL, 302, '', {'Location': 'https://127.0.0.1/internal'}, None)
        with self.assertRaises(ValueError): resolve_suno(URL, opener)
        opener.open.assert_called_once()

    def test_only_explicit_public_cdn_audio_metadata_can_prefill_the_audio_url(self):
        opener = mock.Mock()
        audio = f'https://cdn1.suno.ai/{CLIP}.mp3'
        opener.open.return_value = response(f'<meta property="og:audio" content="{audio}">')
        self.assertEqual(resolve_suno(URL, opener)['audio_url'], audio)
        for bad in ['https://studio-api.prod.suno.com/api/forbidden', 'https://cdn-o.suno.com/sil-100.mp3',
                    'https://127.0.0.1/song.mp3', 'https://cdn1.suno.ai.evil.test/song.mp3']:
            opener.open.return_value = response(f'<meta property="og:audio" content="{bad}">')
            self.assertNotIn('audio_url', resolve_suno(URL, opener))

    def test_forbidden_metadata_keeps_canonical_url_and_allows_manual_fields(self):
        opener = mock.Mock()
        opener.open.side_effect = HTTPError(URL, 403, '', {}, None)
        data = resolve_suno(URL, opener)
        self.assertEqual(data['url'], URL)
        self.assertFalse(data['metadata_available'])
        self.assertIn('manually', data['warning'])

    def test_missing_song_and_mismatched_canonical_are_not_accepted(self):
        opener = mock.Mock()
        opener.open.side_effect = HTTPError(URL, 404, '', {}, None)
        with self.assertRaises(ValueError): resolve_suno(URL, opener)
        opener.open.side_effect = None
        opener.open.return_value = response('<link rel="canonical" href="https://suno.com/song/11111111-1111-1111-1111-111111111111">')
        with self.assertRaises(ValueError): resolve_suno(URL, opener)

    def test_large_or_non_html_responses_are_not_used(self):
        opener = mock.Mock()
        for result in [response('x' * (MAX_HTML_BYTES + 1)), response('audio bytes', 'audio/mpeg')]:
            opener.open.return_value = result
            self.assertFalse(resolve_suno(URL, opener)['metadata_available'])

    def test_lookup_requires_login_and_invalid_input_never_opens_network(self):
        client = APIClient()
        endpoint = reverse('suno-source')
        self.assertEqual(client.post(endpoint, {'url': URL}).status_code, 401)
        client.force_authenticate(User.objects.create_user(username='source_reader'))
        with mock.patch('music.suno.build_opener') as network:
            self.assertEqual(client.post(endpoint, {'url': 'https://example.com/song'}).status_code, 400)
            network.assert_not_called()
        with mock.patch('music.source_views.resolve_suno', return_value={'url': URL, 'short': False}):
            self.assertEqual(client.post(endpoint, {'url': URL}).data['url'], URL)
