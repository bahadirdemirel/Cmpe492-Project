import tempfile
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from music.models import Playlist

User = get_user_model()
WALLET = '0x' + 'ab' * 20


class AdminPanelTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.get(username='admin')
        self.member = User.objects.create_user(username='listener', password='long-test-password-1', wallet_address=WALLET)
        User.objects.create_user(username='demo1', password='long-test-password-1')
        self.client = APIClient()

    def test_default_admin_is_created_by_migration(self):
        self.assertTrue(self.admin.is_staff and self.admin.is_superuser)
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
