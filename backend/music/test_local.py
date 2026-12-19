from unittest import mock
from django.core.cache import cache
from django.test import SimpleTestCase, TestCase, override_settings
from eth_keys import keys
from . import local_chain
from .chain import ChainError
from rest_framework.test import APIClient
from users.models import User
from .models import LocalRoom, LocalRoomMember
from .local_views import digest

OWNER = '0x' + '11' * 20
GUEST = '0x' + '22' * 20
CONFIG = {'chain_id': 31337, 'contract_address': '0x' + '33' * 20, 'chain_epoch': 123,
          'creation_price': str(10**19), 'treasury': '0x' + '44' * 20, 'admission_signer': '0x' + '55' * 20}


class LocalRoomTests(TestCase):
    def setUp(self):
        cache.clear()
        self.owner = User.objects.create_user('owner', wallet_address=OWNER)
        self.guest = User.objects.create_user('guest', wallet_address=GUEST)
        self.other = User.objects.create_user('other')
        self.client = APIClient()
        self.client.force_authenticate(self.owner)
        self.config = mock.patch('music.local_chain.configuration', return_value=CONFIG)
        self.config.start(); self.addCleanup(self.config.stop)
        permission = mock.patch('music.local_chain.member_state', return_value={'active': False, 'banned': False, 'nonce': 0})
        self.permission = permission.start(); self.addCleanup(permission.stop)
        self.scope = {key: CONFIG[key] for key in ['chain_id', 'contract_address', 'chain_epoch']}

    def draft(self):
        return self.client.post('/api/local/rooms/', {'title': 'Restaurant'}).json()

    def activate(self):
        draft = self.draft()
        state = {'owner': OWNER, 'request_id': draft['creation_key'], 'session': 1, 'payout_session': 1, 'closed': False}
        with mock.patch('music.local_chain.room_for_request', return_value=1), mock.patch('music.local_chain.room_state', return_value=state):
            response = self.client.post(f'/api/local/rooms/{draft["id"]}/activate/')
        self.assertEqual(response.status_code, 200, response.data)
        return response.json(), state

    def test_requires_login_and_linked_wallet_for_creation(self):
        self.assertEqual(APIClient().get('/api/local/rooms/').status_code, 401)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.post('/api/local/rooms/', {'title': 'Room'}).status_code, 400)

    def test_staff_cannot_participate_even_with_an_existing_wallet_and_room(self):
        active, _ = self.activate(); pk = active['room']['id']
        self.owner.is_staff = True
        self.owner.save(update_fields=['is_staff'])
        with mock.patch('music.local_chain.admission') as admission:
            for method, path, data in [
                ('get', '/api/local/config/', {}),
                ('get', '/api/local/rooms/', {}),
                ('post', '/api/local/rooms/', {'title': 'Staff room'}),
                ('post', '/api/local/join/', {'code': active['invite_code']}),
                ('get', f'/api/local/rooms/{pk}/', {}),
                ('patch', f'/api/local/rooms/{pk}/', {'title': 'Changed'}),
                ('post', f'/api/local/rooms/{pk}/activate/', {}),
                ('post', f'/api/local/rooms/{pk}/invite/', {}),
                ('post', f'/api/local/rooms/{pk}/admission/', {}),
                ('get', f'/api/local/rooms/{pk}/members/', {}),
                ('post', f'/api/local/rooms/{pk}/leave/', {}),
                ('post', f'/api/local/rooms/{pk}/members/{self.guest.pk}/remove/', {}),
                ('post', f'/api/local/rooms/{pk}/members/{self.guest.pk}/allow/', {}),
            ]:
                with self.subTest(method=method, path=path):
                    self.assertEqual(getattr(self.client, method)(path, data).status_code, 403)
            admission.assert_not_called()
        self.assertEqual(LocalRoom.objects.get(pk=pk).title, 'Restaurant')

    def test_draft_is_reused_and_cannot_activate_without_an_onchain_payment(self):
        first = self.draft(); second = self.draft()
        self.assertEqual(first['id'], second['id'])
        with mock.patch('music.local_chain.room_for_request', return_value=0):
            self.assertEqual(self.client.post(f'/api/local/rooms/{first["id"]}/activate/').status_code, 400)
        self.assertIsNone(LocalRoom.objects.get(pk=first['id']).onchain_id)

    def test_activation_is_bound_to_owner_and_request_and_is_idempotent(self):
        draft = self.draft()
        with mock.patch('music.local_chain.room_for_request', return_value=1), mock.patch('music.local_chain.room_state', return_value={'owner': GUEST, 'request_id': draft['creation_key']}):
            self.assertEqual(self.client.post(f'/api/local/rooms/{draft["id"]}/activate/').status_code, 403)
        active, state = self.activate()
        code = active['invite_code']
        room = LocalRoom.objects.get(pk=active['room']['id'])
        self.assertEqual(room.invite_digest, digest(code))
        self.assertNotEqual(room.invite_digest, code)
        with mock.patch('music.local_chain.room_for_request', return_value=1), mock.patch('music.local_chain.room_state', return_value=state):
            again = self.client.post(f'/api/local/rooms/{room.pk}/activate/').json()
        self.assertIsNone(again['invite_code'])
        self.assertEqual(LocalRoomMember.objects.filter(room=room).count(), 1)

    def test_rooms_are_not_enumerable_by_non_members_and_uuid_alone_does_not_join(self):
        active, _ = self.activate(); room_id = active['room']['id']
        self.client.force_authenticate(self.guest)
        self.assertEqual(self.client.get('/api/local/rooms/').json(), [])
        self.assertEqual(self.client.get(f'/api/local/rooms/{room_id}/').status_code, 404)
        self.assertEqual(self.client.post(f'/api/local/rooms/{room_id}/admission/').status_code, 404)
        self.assertEqual(self.client.post(f'/api/local/rooms/{room_id}/invite/').status_code, 404)

    def test_join_by_code_is_idempotent_and_does_not_disclose_owner_creation_key(self):
        active, state = self.activate()
        self.client.force_authenticate(self.guest)
        with mock.patch('music.local_chain.room_state', return_value=state):
            for _ in range(2):
                response = self.client.post('/api/local/join/', {'code': active['invite_code'].lower()})
                self.assertEqual(response.status_code, 200)
                self.assertIsNone(response.json()['creation_key'])
        self.assertEqual(LocalRoomMember.objects.filter(user=self.guest).count(), 1)
        self.assertEqual(len(self.client.get('/api/local/rooms/').json()), 1)

    def test_invite_rotation_blocks_old_codes_but_preserves_joined_members(self):
        active, state = self.activate(); pk = active['room']['id']
        with mock.patch('music.local_chain.room_state', return_value=state):
            self.client.force_authenticate(self.guest)
            self.client.post('/api/local/join/', {'code': active['invite_code']})
            self.client.force_authenticate(self.owner)
            fresh = self.client.post(f'/api/local/rooms/{pk}/invite/').json()['invite_code']
            self.assertNotEqual(fresh, active['invite_code'])
            self.client.force_authenticate(self.other)
            self.assertEqual(self.client.post('/api/local/join/', {'code': active['invite_code']}).status_code, 404)
            self.assertEqual(self.client.post('/api/local/join/', {'code': fresh}).status_code, 200)
            self.client.force_authenticate(self.guest)
            self.assertEqual(self.client.get(f'/api/local/rooms/{pk}/').status_code, 200)

    def test_guest_cannot_edit_title_or_rotate_invite(self):
        active, state = self.activate(); pk = active['room']['id']
        self.client.force_authenticate(self.guest)
        with mock.patch('music.local_chain.room_state', return_value=state): self.client.post('/api/local/join/', {'code': active['invite_code']})
        self.assertEqual(self.client.patch(f'/api/local/rooms/{pk}/', {'title': 'Hijacked'}).status_code, 404)
        self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/invite/').status_code, 404)

    def test_admission_is_issued_only_for_the_joined_users_linked_wallet(self):
        active, state = self.activate(); pk = active['room']['id']
        self.client.force_authenticate(self.guest)
        with mock.patch('music.local_chain.room_state', return_value=state):
            self.client.post('/api/local/join/', {'code': active['invite_code']})
            with mock.patch('music.local_chain.admission', return_value={'signature': 'signed'}) as signing:
                response = self.client.post(f'/api/local/rooms/{pk}/admission/', {'member': OWNER})
                self.assertEqual(response.status_code, 200)
                signing.assert_called_once_with(CONFIG, 1, GUEST)

    def test_closed_rooms_reject_joins_invites_and_new_voting_permissions(self):
        active, state = self.activate(); pk = active['room']['id']; state['closed'] = True
        with mock.patch('music.local_chain.room_state', return_value=state):
            self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/invite/').status_code, 400)
            self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/admission/').status_code, 400)
            self.client.force_authenticate(self.guest)
            self.assertEqual(self.client.post('/api/local/join/', {'code': active['invite_code']}).status_code, 400)

    def test_new_chain_epoch_does_not_reuse_old_room_membership(self):
        active, _ = self.activate()
        with mock.patch('music.local_chain.configuration', return_value={**CONFIG, 'chain_epoch': 124}):
            self.assertEqual(self.client.get('/api/local/rooms/').json(), [])
            self.assertEqual(self.client.get(f'/api/local/rooms/{active["room"]["id"]}/').status_code, 404)

    def test_member_list_is_owner_only_and_unlinked_members_can_be_removed_and_allowed(self):
        active, state = self.activate(); pk = active['room']['id']
        with mock.patch('music.local_chain.room_state', return_value=state):
            self.client.force_authenticate(self.other)
            self.client.post('/api/local/join/', {'code': active['invite_code']})
            self.assertEqual(self.client.get(f'/api/local/rooms/{pk}/members/').status_code, 404)
            self.client.force_authenticate(self.owner)
            members = self.client.get(f'/api/local/rooms/{pk}/members/').json()
            self.assertEqual(members['count'], 2)
            self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/members/{self.owner.pk}/remove/').status_code, 400)
            self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/members/{self.other.pk}/remove/').status_code, 204)
            self.client.force_authenticate(self.other)
            self.assertEqual(self.client.post('/api/local/join/', {'code': active['invite_code']}).status_code, 403)
            self.assertEqual(self.client.get(f'/api/local/rooms/{pk}/').status_code, 404)
            self.client.force_authenticate(self.owner)
            self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/members/{self.other.pk}/allow/').status_code, 200)
            self.client.force_authenticate(self.other)
            self.assertEqual(self.client.get(f'/api/local/rooms/{pk}/').status_code, 404)
            self.assertEqual(self.client.post('/api/local/join/', {'code': active['invite_code']}).status_code, 200)

    def test_chain_removal_revokes_access_even_when_api_acknowledgement_was_interrupted(self):
        active, state = self.activate(); pk = active['room']['id']
        with mock.patch('music.local_chain.room_state', return_value=state):
            self.client.force_authenticate(self.guest)
            self.client.post('/api/local/join/', {'code': active['invite_code']})
            self.permission.return_value = {'active': False, 'banned': True, 'nonce': 2}
            self.assertEqual(self.client.get(f'/api/local/rooms/{pk}/').status_code, 404)
            self.assertEqual(self.client.get('/api/local/rooms/').json(), [])
            self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/admission/').status_code, 404)
            self.assertEqual(self.client.post('/api/local/join/', {'code': active['invite_code']}).status_code, 403)

    def test_leaving_requires_chain_confirmation_then_allows_rejoining_by_invite(self):
        active, state = self.activate(); pk = active['room']['id']
        with mock.patch('music.local_chain.room_state', return_value=state):
            self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/leave/').status_code, 400)
            self.client.force_authenticate(self.guest)
            self.client.post('/api/local/join/', {'code': active['invite_code']})
            self.permission.return_value = {'active': True, 'banned': False, 'nonce': 1}
            self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/leave/').status_code, 400)
            self.permission.return_value = {'active': False, 'banned': False, 'nonce': 2}
            self.assertEqual(self.client.post(f'/api/local/rooms/{pk}/leave/').status_code, 204)
            self.assertEqual(self.client.get(f'/api/local/rooms/{pk}/').status_code, 404)
            self.assertEqual(self.client.post('/api/local/join/', {'code': active['invite_code']}).status_code, 200)
            self.assertEqual(self.client.get(f'/api/local/rooms/{pk}/').status_code, 200)

    def test_linked_member_removal_and_allowance_must_match_confirmed_chain_state(self):
        active, state = self.activate(); pk = active['room']['id']
        with mock.patch('music.local_chain.room_state', return_value=state):
            self.client.force_authenticate(self.guest)
            self.client.post('/api/local/join/', {'code': active['invite_code']})
            self.client.force_authenticate(self.owner)
            remove = f'/api/local/rooms/{pk}/members/{self.guest.pk}/remove/'
            allow = f'/api/local/rooms/{pk}/members/{self.guest.pk}/allow/'
            self.assertEqual(self.client.post(remove).status_code, 400)
            self.permission.return_value = {'active': False, 'banned': True, 'nonce': 2}
            self.assertEqual(self.client.post(remove).status_code, 204)
            self.assertEqual(self.client.post(allow).status_code, 400)
            self.permission.return_value = {'active': False, 'banned': False, 'nonce': 3}
            self.assertEqual(self.client.post(allow).status_code, 200)
            membership = LocalRoomMember.objects.get(room_id=pk, user=self.guest)
            self.assertEqual((membership.status, membership.access_nonce), ('left', 3))

    def test_code_validation_and_throttling(self):
        for _ in range(20): self.assertEqual(self.client.post('/api/local/join/', {'code': 'bad'}).status_code, 400)
        self.assertEqual(self.client.post('/api/local/join/', {'code': 'bad'}).status_code, 429)


class AdmissionSigningTests(SimpleTestCase):
    @override_settings(LOCAL_ADMISSION_PRIVATE_KEY='01' * 32, CHAIN_ID=31337)
    @mock.patch('music.local_chain.call', return_value=(0,))
    @mock.patch('music.local_chain.rpc', return_value={'timestamp': hex(1700000000)})
    def test_production_signer_matches_an_independent_ethers_eip712_vector(self, rpc, call):
        config = {**CONFIG, 'admission_signer': '0x1a642f0E3c3aF545E7AcBD38b07251B3990914F1'}
        result = local_chain.admission(config, 1, GUEST)
        raw = bytes.fromhex(result['signature'][2:])
        signature = keys.Signature(raw[:64] + bytes([raw[64] - 27]))
        # Independent TypedDataEncoder.hash result, generated with ethers rather than this signer.
        digest_bytes = bytes.fromhex('32e4fe50c7fbabf269421b6ebd2de7a069dbdd70050adb26cc642a0ed5c7d84e')
        self.assertEqual(signature.recover_public_key_from_msg_hash(digest_bytes).to_checksum_address(), config['admission_signer'])
        self.assertEqual(result['expires_at'], 1700000300)
        self.assertTrue(all(call.args[0] != 'eth_sendTransaction' for call in rpc.call_args_list))

    @override_settings(LOCAL_ADMISSION_PRIVATE_KEY='01' * 32)
    @mock.patch('music.local_chain.call', return_value=(0,))
    @mock.patch('music.local_chain.rpc', return_value={'timestamp': hex(1700000000)})
    def test_wrong_signer_configuration_does_not_issue_an_admission(self, rpc, call):
        with self.assertRaises(ChainError):
            local_chain.admission(CONFIG, 1, GUEST)
