from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from eth_keys import keys
from eth_utils import keccak
from rest_framework.test import APIClient

from .models import User, WalletChallenge


class WalletLoginTests(TestCase):
    def setUp(self):
        cache.clear()
        self.key = keys.PrivateKey(bytes.fromhex('11' * 32))
        self.address = self.key.public_key.to_checksum_address().lower()
        self.client = APIClient()

    def challenge(self, intent='login'):
        response = self.client.post(reverse('wallet-challenge'), {'address': self.address, 'intent': intent})
        self.assertEqual(response.status_code, 200, response.data)
        return response.json()

    def sign(self, message, key=None):
        encoded = message.encode()
        digest = keccak(b'\x19Ethereum Signed Message:\n' + str(len(encoded)).encode() + encoded)
        signature = (key or self.key).sign_msg_hash(digest).to_bytes()
        return '0x' + (signature[:64] + bytes([signature[-1] + 27])).hex()

    def verify(self, challenge, signature=None):
        return self.client.post(reverse('wallet-verify'), {
            'challenge_id': challenge['challenge_id'],
            'signature': signature or self.sign(challenge['message']),
        })

    def test_signed_wallet_creates_account_and_logs_in_again(self):
        first = self.verify(self.challenge())
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(first.data['user']['wallet_address'], self.address)
        self.assertFalse(User.objects.get(wallet_address=self.address).has_usable_password())
        again = self.verify(self.challenge())
        self.assertEqual(again.data['user']['id'], first.data['user']['id'])
        self.assertIn(settings.WALLET_LOGIN_DOMAIN, self.challenge()['message'])

    def test_rejects_wrong_wallet_and_replayed_signature(self):
        challenge = self.challenge()
        wrong = keys.PrivateKey(bytes.fromhex('22' * 32))
        self.assertEqual(self.verify(challenge, self.sign(challenge['message'], wrong)).status_code, 400)
        self.assertEqual(self.verify(challenge).status_code, 200)
        self.assertEqual(self.verify(challenge).status_code, 400)

    def test_expiration_and_invalid_input(self):
        challenge = self.challenge()
        WalletChallenge.objects.filter(pk=challenge['challenge_id']).update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.verify(challenge).status_code, 400)
        self.assertEqual(self.client.post(reverse('wallet-verify'), {'challenge_id': 'garbage'}).status_code, 400)
        self.assertEqual(self.client.post(reverse('wallet-challenge'), {'address': 'garbage'}).status_code, 400)
        challenge = self.challenge()
        self.assertEqual(self.verify(challenge, '0x00').status_code, 400)

    def test_link_requires_owner_and_does_not_merge_other_account(self):
        self.assertIn(self.client.post(reverse('wallet-challenge'), {'address': self.address, 'intent': 'link'}).status_code, (401, 403))
        user = User.objects.create_user(username='existing')
        self.client.force_authenticate(user)
        challenge = self.challenge('link')
        other = User.objects.create_user(username='other')
        self.client.force_authenticate(other)
        self.assertEqual(self.verify(challenge).status_code, 403)
        self.client.force_authenticate(user)
        linked = self.verify(challenge)
        self.assertEqual(linked.status_code, 200, linked.data)
        self.assertEqual(linked.data['user']['id'], user.pk)
        self.client.force_authenticate(other)
        self.assertEqual(self.verify(self.challenge('link')).status_code, 400)

    def test_disabled_wallet_user_cannot_log_in(self):
        User.objects.create_user(username='disabled', wallet_address=self.address, is_active=False)
        self.assertEqual(self.verify(self.challenge()).status_code, 403)

    def test_password_username_cannot_block_an_unlinked_wallet_login(self):
        User.objects.create_user(username=f'wallet_{self.address[2:]}')
        response = self.verify(self.challenge())
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['user']['wallet_address'], self.address)
