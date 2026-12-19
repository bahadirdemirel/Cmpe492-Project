from unittest import mock

from django.test import TestCase, override_settings
from django.urls import reverse
from eth_abi import encode
from eth_utils import keccak
from rest_framework.test import APIClient

from users.models import User
from .chain import ChainError
from .chain_library import sync_library
from .models import Favorite, Play, Playlist, PlaylistSong, Song

ADDRESS = '0x' + '11' * 20
OTHER = '0x' + '22' * 20
CONTRACT = '0x' + '33' * 20


@override_settings(JUKECOIN_ADDRESS=CONTRACT, CHAIN_ID=31337)
class ChainLibraryTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='alice', wallet_address=ADDRESS)

    def rpc(self, method, params):
        if method == 'eth_chainId':
            return '0x7a69'
        data = params[0]['data']
        selector = data[2:10]
        if selector == keccak(text='epoch()')[:4].hex():
            return '0x' + encode(['uint256'], [1000]).hex()
        if selector == keccak(text='songCount()')[:4].hex():
            return '0x' + encode(['uint256'], [2]).hex()
        song_id = int(data[10:], 16)
        return '0x' + encode(['(string,string,string,uint32,address)'], [(
            f'https://audio.example/{song_id}.mp3', f'Song {song_id}', 'Artist', 180000,
            ADDRESS if song_id == 1 else OTHER,
        )]).hex()

    def test_read_only_index_does_not_download_audio_or_store_transactions(self):
        with mock.patch('music.chain_library.rpc', side_effect=self.rpc):
            songs = list(sync_library())
            sync_library()
        self.assertEqual(len(songs), 2)
        self.assertEqual(Song.objects.count(), 2)
        self.assertFalse(songs[0].file)
        self.assertEqual(songs[0].remote_url, 'https://audio.example/1.mp3')
        self.assertEqual(songs[0].duration, 180)
        self.assertEqual(songs[0].uploaded_by, self.user)
        self.assertEqual(Play.objects.count(), 0)

    def test_late_wallet_link_updates_upload_ownership(self):
        self.user.wallet_address = None
        self.user.save()
        with mock.patch('music.chain_library.rpc', side_effect=self.rpc):
            sync_library()
            self.assertIsNone(Song.objects.get(onchain_id=1).uploaded_by)
            self.user.wallet_address = ADDRESS
            self.user.save()
            sync_library()
        self.assertEqual(Song.objects.get(onchain_id=1).uploaded_by, self.user)

    def test_wrong_chain_and_missing_contract_fail_clearly(self):
        with mock.patch('music.chain_library.rpc', return_value='0x1'):
            with self.assertRaises(ChainError): sync_library()
        with mock.patch('music.chain_library.rpc', side_effect=['0x7a69', '0x']):
            with self.assertRaises(ChainError): sync_library()

    def test_suno_source_is_indexed_from_chain_with_playable_audio_kept_separate(self):
        source = 'https://suno.com/song/8ef28503-54d3-4d9d-bced-e3c4c3234017'
        def with_sources(method, params):
            if method == 'eth_call':
                selector = params[0]['data'][2:10]
                if selector == keccak(text='supportsSunoImport()')[:4].hex(): return '0x' + encode(['bool'], [True]).hex()
                if selector == keccak(text='sunoSource(uint256)')[:4].hex(): return '0x' + encode(['string'], [source]).hex()
            return self.rpc(method, params)
        with mock.patch('music.chain_library.rpc', side_effect=with_sources):
            songs = list(sync_library())
        self.assertEqual(songs[0].source_url, source)
        self.assertEqual(songs[0].remote_url, 'https://audio.example/1.mp3')
        self.assertFalse(songs[0].file)


class ProfileAndPlaylistTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='alice', wallet_address=ADDRESS)
        self.other = User.objects.create_user(username='bob', wallet_address=OTHER)
        self.song = Song.objects.create(title='Own', onchain_id=1, file=None, remote_url='https://audio.example/one.mp3',
                                       duration=120, uploaded_by=self.user, uploader_address=ADDRESS)
        self.foreign = Song.objects.create(title='Other', onchain_id=2, file=None, duration=180, uploaded_by=self.other)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def profile(self):
        with mock.patch('music.platform_views.sync_library', return_value=Song.objects.all()):
            return self.client.get(reverse('profile'))

    def test_profile_contains_only_own_uploads_and_playlists(self):
        own = Playlist.objects.create(user=self.user, title='My list')
        Playlist.objects.create(user=self.other, title='Other private list')
        response = self.profile()
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.data['uploads']], [self.song.pk])
        self.assertEqual([item['id'] for item in response.data['playlists']], [own.pk])
        self.assertEqual(APIClient().get(reverse('profile')).status_code, 401)

    def test_favorites_are_personal_and_idempotent(self):
        url = reverse('favorite', args=[self.song.pk])
        self.client.put(url); self.client.put(url)
        self.assertEqual(Favorite.objects.count(), 1)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(reverse('favorites')).json(), [])

    def test_playlist_privacy_and_ownership(self):
        created = self.client.post(reverse('playlists'), {'title': 'List'}).json()
        item_url = reverse('playlist-item', args=[created['id'], self.song.pk])
        self.client.put(item_url); self.client.put(item_url)
        shared_url = reverse('shared-playlist', args=[created['share_token']])
        self.assertEqual(APIClient().get(shared_url).status_code, 404)
        self.client.patch(reverse('playlist', args=[created['id']]), {'is_public': True})
        self.assertEqual(len(APIClient().get(shared_url).json()['songs']), 1)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.delete(item_url).status_code, 404)

    def test_server_upload_and_payment_endpoints_are_not_exposed(self):
        for path in ['/api/uploads/', '/api/operations/', '/api/rounds/']:
            self.assertEqual(self.client.post(path, {}).status_code, 404)

    def test_playlist_order_persists_in_shared_view_and_is_owner_only(self):
        playlist = Playlist.objects.create(user=self.user, title='Ordered', is_public=True)
        for position, song in enumerate([self.song, self.foreign]):
            PlaylistSong.objects.create(playlist=playlist, song=song, position=position)
        url = reverse('playlist-order', args=[playlist.pk])
        response = self.client.put(url, {'song_ids': [self.foreign.pk, self.song.pk]}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        shared = APIClient().get(reverse('shared-playlist', args=[playlist.share_token])).json()
        self.assertEqual([song['id'] for song in shared['songs']], [self.foreign.pk, self.song.pk])
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.put(url, {'song_ids': []}, format='json').status_code, 404)

    def test_playlist_order_rejects_stale_or_duplicate_items_and_preserves_hidden_songs(self):
        playlist = Playlist.objects.create(user=self.user, title='Ordered')
        PlaylistSong.objects.create(playlist=playlist, song=self.song, position=1)
        PlaylistSong.objects.create(playlist=playlist, song=self.foreign, position=2)
        url = reverse('playlist-order', args=[playlist.pk])
        self.assertEqual(self.client.put(url, {'song_ids': [self.song.pk]}, format='json').status_code, 409)
        self.assertEqual(self.client.put(url, {'song_ids': [self.song.pk, self.song.pk]}, format='json').status_code, 400)
        self.foreign.published = False; self.foreign.save()
        response = self.client.put(url, {'song_ids': [self.song.pk]}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(playlist.items.filter(song=self.foreign).exists())
