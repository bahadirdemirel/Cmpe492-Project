import tempfile
from importlib import import_module
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from django.apps import apps
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from music.models import LocalRoom, Playlist
from music.chain import ChainError

User = get_user_model()
WALLET = '0x' + 'ab' * 20


class AdminPanelTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_user(username='admin', password='admin', is_staff=True)
        self.member = User.objects.create_user(username='listener', password='long-test-password-1', wallet_address=WALLET)
        User.objects.create_user(username='demo1', password='long-test-password-1')
        self.client = APIClient()

    def test_staff_viewer_can_log_in_without_superuser_privileges(self):
        self.assertTrue(self.admin.is_staff)
        self.assertFalse(self.admin.is_superuser)
        self.assertTrue(self.admin.check_password('admin'))
        response = self.client.post(reverse('auth-login'), {'username': 'admin', 'password': 'admin'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data['user']['is_staff'])

    def test_stats_are_for_staff_only(self):
        self.assertEqual(self.client.get(reverse('admin-stats')).status_code, 401)
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(reverse('admin-stats')).status_code, 403)
        self.assertEqual(self.client.get(reverse('admin-demo-users')).status_code, 403)
        self.assertEqual(self.client.post(reverse('admin-demo-users'), {'paused': True}, format='json').status_code, 403)

    def test_stats_count_members_without_admins(self):
        Playlist.objects.create(user=self.member, title='Mine', is_public=True)
        self.client.force_authenticate(self.admin)
        data = self.client.get(reverse('admin-stats')).data
        self.assertEqual((data['users'], data['demo_users'], data['linked_wallets'], data['new_today']), (2, 1, 1, 2))
        self.assertEqual((data['playlists'], data['public_playlists']), (1, 1))
        self.assertEqual(data['names'], {WALLET: 'listener'})

    def test_stats_name_the_local_jukebox_and_its_paid_rooms(self):
        local = '0x' + 'CD' * 20
        scope = {'chain_id': 31337, 'contract_address': local.lower(), 'chain_epoch': 1}
        LocalRoom.objects.create(owner=self.member, title='Friday Mix', onchain_id=3, **scope)
        LocalRoom.objects.create(owner=self.member, title='Never paid', **scope)
        LocalRoom.objects.create(owner=self.member, title='Other deployment', onchain_id=4, **{**scope, 'contract_address': '0x' + '11' * 20})
        self.client.force_authenticate(self.admin)
        with override_settings(LOCAL_JUKEBOX_ADDRESS=local), mock.patch('api.admin_panel.local_chain.configuration', return_value=scope):
            data = self.client.get(reverse('admin-stats')).data
        self.assertEqual((data['local_jukebox'], data['room_names']), (local.lower(), {'3': 'Friday Mix'}))
        with override_settings(LOCAL_JUKEBOX_ADDRESS=''):
            data = self.client.get(reverse('admin-stats')).data
        self.assertEqual((data['local_jukebox'], data['room_names']), (None, {}))

    def test_room_names_exclude_other_chains_and_old_epochs_even_when_ids_match(self):
        local = '0x' + 'cd' * 20
        scope = {'chain_id': 31337, 'contract_address': local, 'chain_epoch': 200}
        LocalRoom.objects.create(owner=self.member, title='Current room', onchain_id=3, **scope)
        for room_id in [3, 4]:
            LocalRoom.objects.create(owner=self.member, title='Old epoch', onchain_id=room_id,
                                     **{**scope, 'chain_epoch': 100})
            LocalRoom.objects.create(owner=self.member, title='Other chain', onchain_id=room_id,
                                     **{**scope, 'chain_id': 1})
        self.client.force_authenticate(self.admin)
        with override_settings(LOCAL_JUKEBOX_ADDRESS=local), mock.patch('api.admin_panel.local_chain.configuration', return_value=scope):
            data = self.client.get(reverse('admin-stats')).data
        self.assertEqual(data['room_names'], {'3': 'Current room'})

    def test_global_stats_survive_a_local_rpc_failure_and_room_names_recover(self):
        local = '0x' + 'cd' * 20
        scope = {'chain_id': 31337, 'contract_address': local, 'chain_epoch': 200}
        LocalRoom.objects.create(owner=self.member, title='Recovered room', onchain_id=3, **scope)
        self.client.force_authenticate(self.admin)
        with override_settings(LOCAL_JUKEBOX_ADDRESS=local), mock.patch('api.admin_panel.local_chain.configuration',
                side_effect=[ChainError('Temporary RPC failure'), scope]):
            response = self.client.get(reverse('admin-stats'))
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data['users'], 2)
            self.assertEqual((response.data['local_jukebox'], response.data['room_names']), (local, {}))
            self.assertEqual(self.client.get(reverse('admin-stats')).data['room_names'], {'3': 'Recovered room'})

    @override_settings(DEMO_BOTS_FLAG='')
    def test_demo_switch_is_unavailable_without_demo(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get(reverse('admin-demo-users')).data, {'available': False, 'paused': False})
        response = self.client.post(reverse('admin-demo-users'), {'paused': True}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_demo_switch_writes_and_removes_the_bots_flag(self):
        flag = Path(tempfile.mkdtemp()) / 'runtime' / 'bots-paused'
        self.client.force_authenticate(self.admin)
        with override_settings(DEMO_BOTS_FLAG=str(flag)):
            self.assertEqual(self.client.get(reverse('admin-demo-users')).data, {'available': True, 'paused': False})
            paused = self.client.post(reverse('admin-demo-users'), {'paused': True}, format='json')
            self.assertEqual(paused.data, {'available': True, 'paused': True})
            self.assertTrue(flag.exists())
            resumed = self.client.post(reverse('admin-demo-users'), {'paused': False}, format='json')
            self.assertEqual(resumed.data, {'available': True, 'paused': False})
            self.assertFalse(flag.exists())
            self.assertEqual(self.client.post(reverse('admin-demo-users'), {'paused': 'yes'}, format='json').status_code, 400)

    def test_admin_cannot_link_a_wallet(self):
        self.client.force_authenticate(self.admin)
        response = self.client.post(reverse('wallet-challenge'), {'address': WALLET, 'intent': 'link'})
        self.assertEqual(response.status_code, 403)


class DefaultAdminMigrationTests(TestCase):
    def migrate_admin(self):
        migration = import_module('users.migrations.0003_default_admin')
        migration.create_admin(apps, SimpleNamespace(connection=SimpleNamespace(alias='default')))

    def test_normal_and_nonlocal_deployments_do_not_install_known_credentials(self):
        for debug, chain, flag in [(False, 31337, '/demo/bots-paused'), (True, 31337, ''), (True, 1, '/demo/bots-paused')]:
            with self.subTest(debug=debug, chain=chain, flag=flag), override_settings(DEBUG=debug, CHAIN_ID=chain, DEMO_BOTS_FLAG=flag):
                self.migrate_admin()
                self.assertFalse(User.objects.filter(username='admin').exists())

    @override_settings(DEBUG=True, CHAIN_ID=31337, DEMO_BOTS_FLAG='/demo/bots-paused')
    def test_demo_creates_a_staff_viewer_and_never_resets_its_password(self):
        self.migrate_admin()
        admin = User.objects.get(username='admin')
        self.assertTrue(admin.is_staff)
        self.assertFalse(admin.is_superuser)
        self.assertTrue(admin.check_password('admin'))
        admin.set_password('changed-local-password'); admin.save()
        self.migrate_admin(); admin.refresh_from_db()
        self.assertTrue(admin.check_password('changed-local-password'))

    @override_settings(DEBUG=True, CHAIN_ID=31337, DEMO_BOTS_FLAG='/demo/bots-paused')
    def test_existing_username_is_not_promoted_or_replaced(self):
        existing = User.objects.create_user(username='admin', password='existing-user-password')
        self.migrate_admin(); existing.refresh_from_db()
        self.assertFalse(existing.is_staff)
        self.assertTrue(existing.check_password('existing-user-password'))
