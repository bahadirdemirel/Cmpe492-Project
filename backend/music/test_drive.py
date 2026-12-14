import io
from unittest import mock
from urllib.error import HTTPError

from django.test import SimpleTestCase
from django.urls import reverse
from rest_framework.test import APIClient

from .drive import MAX_DRIVE_BYTES


FILE_ID = '1DemoPublicAudioFileId_492Example'


def audio_response(body=b'audio', **headers):
    response = io.BytesIO(body)
    response.headers = {'Content-Type': 'audio/mpeg', 'Content-Length': str(len(body)), **headers}
    return response


class DriveAudioTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_public_audio_streams_without_authentication_or_a_saved_file(self):
        upstream = audio_response()
        with mock.patch('music.drive.build_opener') as build:
            build.return_value.open.return_value = upstream
            response = self.client.get(reverse('drive-audio'), {'id': FILE_ID})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(b''.join(response.streaming_content), b'audio')
            response.close()
            self.assertTrue(upstream.closed)
            request = build.return_value.open.call_args.args[0]
            self.assertEqual(request.full_url, f'https://drive.usercontent.google.com/download?id={FILE_ID}&export=download')
            self.assertEqual(request.get_header('Range'), f'bytes=0-{MAX_DRIVE_BYTES - 1}')
            self.assertIsNone(request.get_header('Authorization'))
            self.assertIsNone(request.get_header('Cookie'))

    def test_seek_ranges_preserve_partial_response_headers(self):
        with mock.patch('music.drive.build_opener') as build:
            build.return_value.open.return_value = audio_response(b'part', **{'Content-Range': 'bytes 10-13/100'})
            response = self.client.get(reverse('drive-audio'), {'id': FILE_ID}, HTTP_RANGE='bytes=10-13')
            self.assertEqual(response.status_code, 206)
            self.assertEqual(response['Content-Range'], 'bytes 10-13/100')
            self.assertEqual(b''.join(response.streaming_content), b'part')
            response.close()

    def test_invalid_file_ids_and_multiranges_never_reach_the_network(self):
        with mock.patch('music.drive.build_opener') as build:
            self.assertEqual(self.client.get(reverse('drive-audio'), {'id': 'https://127.0.0.1/secret'}).status_code, 400)
            self.assertEqual(self.client.get(reverse('drive-audio'), {'id': FILE_ID}, HTTP_RANGE='bytes=0-1,3-4').status_code, 416)
            self.assertEqual(self.client.get(reverse('drive-audio'), {'id': FILE_ID, 'resourcekey': 'http://evil.test'}).status_code, 400)
            build.assert_not_called()

    def test_private_html_and_oversized_recordings_close_upstream(self):
        for headers, expected in [({'Content-Type': 'text/html'}, 502),
                                  ({'Content-Range': f'bytes 0-4/{MAX_DRIVE_BYTES}'}, 413)]:
            upstream = audio_response(**headers)
            with mock.patch('music.drive.build_opener') as build:
                build.return_value.open.return_value = upstream
                self.assertEqual(self.client.get(reverse('drive-audio'), {'id': FILE_ID}).status_code, expected)
                self.assertTrue(upstream.closed)

    def test_redirects_are_not_followed_to_an_arbitrary_host(self):
        with mock.patch('music.drive.build_opener') as build:
            build.return_value.open.side_effect = HTTPError('https://drive.usercontent.google.com/download', 302, '', {'Location': 'http://127.0.0.1/'}, None)
            self.assertEqual(self.client.get(reverse('drive-audio'), {'id': FILE_ID}).status_code, 502)
            handler = build.call_args.args[0]
            self.assertIsNone(handler.redirect_request(None, None, 302, '', {}, 'http://127.0.0.1/'))

    def test_head_does_not_read_audio_and_client_disconnect_closes_the_stream(self):
        for method in ['head', 'get']:
            upstream = audio_response()
            with mock.patch('music.drive.build_opener') as build:
                build.return_value.open.return_value = upstream
                response = getattr(self.client, method)(reverse('drive-audio'), {'id': FILE_ID})
                self.assertEqual(response.status_code, 200)
                response.close()
                self.assertTrue(upstream.closed)
