from io import StringIO
from unittest import mock

from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from users.models import User

ADDRESS = '0x' + 'ab' * 20


class DemoSongTests(TestCase):
    def url(self, name='JukeBoxDemo1.wav'):
        return reverse('demo-song', args=[name])

    def test_serves_a_bundled_song_without_login(self):
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'audio/wav')
        self.assertEqual(response['Accept-Ranges'], 'bytes')
        self.assertEqual(response.content[:4], b'RIFF')
        self.assertEqual(int(response['Content-Length']), len(response.content))

    def test_supports_byte_ranges_for_seeking(self):
        full = self.client.get(self.url()).content
        response = self.client.get(self.url(), HTTP_RANGE='bytes=100-199')
        self.assertEqual(response.status_code, 206)
        self.assertEqual(response.content, full[100:200])
        self.assertEqual(response['Content-Range'], f'bytes 100-199/{len(full)}')
        tail = self.client.get(self.url(), HTTP_RANGE='bytes=-10')
        self.assertEqual(tail.content, full[-10:])
        self.assertEqual(self.client.get(self.url(), HTTP_RANGE=f'bytes={len(full)}-').status_code, 416)
        self.assertEqual(self.client.get(self.url(), HTTP_RANGE='bytes=a-b').status_code, 416)

    def test_only_serves_the_ten_demo_files(self):
        for name in ['JukeBoxDemo11.wav', 'JukeBoxDemo0.wav', '..%2Fsettings.py', 'JukeBoxDemo1.mp3']:
            self.assertEqual(self.client.get(f'/api/demo-songs/{name}').status_code, 404, name)
        self.assertEqual(self.client.post(self.url()).status_code, 405)


class LocalGasTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user('alice', password='Strong-pass-123', wallet_address=ADDRESS)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    @mock.patch('music.demo.rpc')
    def test_adds_100_test_eth_to_an_empty_wallet(self, rpc):
        rpc.side_effect = lambda method, params: '0x0' if method == 'eth_getBalance' else True
        response = self.client.post(reverse('dev-gas'))
        self.assertEqual(response.status_code, 200, response.data)
        rpc.assert_any_call('hardhat_setBalance', [ADDRESS, hex(100 * 10**18)])
        self.assertEqual(response.data['balance_wei'], str(100 * 10**18))

    @mock.patch('music.demo.rpc')
    def test_adds_100_test_eth_on_top_of_a_funded_wallet(self, rpc):
        rpc.side_effect = lambda method, params: hex(5 * 10**18) if method == 'eth_getBalance' else True
        response = self.client.post(reverse('dev-gas'))
        rpc.assert_any_call('hardhat_setBalance', [ADDRESS, hex(105 * 10**18)])
        self.assertEqual(response.data['balance_wei'], str(105 * 10**18))

    @mock.patch('music.demo.rpc')
    def test_requires_a_linked_wallet_and_login(self, rpc):
        self.user.wallet_address = None
        self.user.save()
        self.assertEqual(self.client.post(reverse('dev-gas')).status_code, 400)
        self.assertEqual(APIClient().post(reverse('dev-gas')).status_code, 401)
        rpc.assert_not_called()

    @mock.patch('music.demo.rpc')
    def test_is_disabled_outside_the_local_chain(self, rpc):
        for overrides in [{'CHAIN_ID': 11155111}, {'CHAIN_RPC_URL': 'https://rpc.example.org'}]:
            with override_settings(**overrides):
                self.assertEqual(self.client.post(reverse('dev-gas')).status_code, 404)
        rpc.assert_not_called()


class WalletNamesTests(TestCase):
    def test_maps_linked_wallets_to_usernames_for_signed_in_users(self):
        user = User.objects.create_user('alice', password='Strong-pass-123', wallet_address=ADDRESS)
        User.objects.create_user('bob', password='Strong-pass-123')
        client = APIClient()
        self.assertEqual(client.get(reverse('wallet-names')).status_code, 401)
        client.force_authenticate(user)
        self.assertEqual(client.get(reverse('wallet-names')).json(), {ADDRESS: 'alice'})


class SetupDemoUsersTests(TestCase):
    addresses = ['0x' + f'{n:02x}' * 20 for n in range(1, 6)]

    def test_creates_and_resets_demo_accounts_with_linked_wallets(self):
        call_command('setup_demo_users', *self.addresses, password='demo.user!1', stdout=StringIO())
        call_command('setup_demo_users', *self.addresses, password='demo.user!1', stdout=StringIO())
        self.assertEqual(User.objects.filter(username__startswith='demo').count(), 5)
        demo3 = User.objects.get(username='demo3')
        self.assertEqual(demo3.wallet_address, self.addresses[2])
        self.assertTrue(demo3.check_password('demo.user!1'))
        response = APIClient().post(reverse('auth-login'), {'username': 'demo3', 'password': 'demo.user!1'})
        self.assertEqual(response.status_code, 200)

    def test_refuses_anything_but_the_local_chain(self):
        with override_settings(CHAIN_ID=1):
            with self.assertRaises(CommandError):
                call_command('setup_demo_users', *self.addresses, password='demo.user!1', stdout=StringIO())
        self.assertFalse(User.objects.filter(username='demo1').exists())

    def test_rejects_invalid_addresses(self):
        with self.assertRaises(CommandError):
            call_command('setup_demo_users', 'not-an-address', password='demo.user!1', stdout=StringIO())
