"""Short-lived, single-use EIP-191 challenges for login and account linking."""
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from eth_keys import keys
from eth_utils import keccak
from rest_framework import permissions
from rest_framework.exceptions import ValidationError, PermissionDenied
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework.response import Response

from .models import User, WalletChallenge, ethereum_address_validator
from .views import token_response

# Admin accounts only watch the system: without a wallet they cannot vote, pay for listens or upload.
ADMIN_WALLET_ERROR = 'Admin accounts cannot link a wallet.'


class WalletNamesView(APIView):
    """Usernames of wallet-linked accounts, so signed-in users see names instead of addresses."""

    def get(self, request):
        linked = User.objects.filter(wallet_address__isnull=False).values_list('wallet_address', 'username')
        return Response(dict(linked))


class WalletChallengeView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        address = str(request.data.get('address', '')).lower()
        try:
            ethereum_address_validator(address)
        except DjangoValidationError:
            raise ValidationError({'address': ['Enter a valid Ethereum address.']})
        intent = request.data.get('intent', 'login')
        if intent not in ('login', 'link'):
            raise ValidationError('Unknown wallet action.')
        if intent == 'link' and not request.user.is_authenticated:
            raise PermissionDenied('Sign in before linking a wallet.')
        if intent == 'link' and request.user.is_staff:
            raise PermissionDenied(ADMIN_WALLET_ERROR)
        now = timezone.now()
        user = request.user if intent == 'link' else None
        # Include the intended account in the signed message to prevent login/link substitution.
        message = (f'RadioJuke wallet authentication\nDomain: {settings.WALLET_LOGIN_DOMAIN}\n'
                   f'Address: {address}\nChain ID: {settings.CHAIN_ID}\n'
                   f'Action: {intent}\nAccount: {user.pk if user else "wallet login"}\n'
                   f'Nonce: {secrets.token_hex(24)}\nIssued at: {now.isoformat()}\n'
                   'Signing proves wallet ownership. It does not send a transaction.')
        challenge = WalletChallenge.objects.create(address=address, message=message, user=user,
                                                   expires_at=now + timedelta(minutes=5))
        return Response({'challenge_id': str(challenge.pk), 'message': message})


class WalletVerifyView(WalletChallengeView):
    def post(self, request):
        try:
            challenge = WalletChallenge.objects.get(pk=request.data.get('challenge_id'))
        except (WalletChallenge.DoesNotExist, DjangoValidationError, ValueError, TypeError) as exc:
            # UUID parsing errors must not become a server error.
            raise ValidationError('Invalid wallet challenge.') from exc
        now = timezone.now()
        if challenge.used_at or challenge.expires_at <= now:
            raise ValidationError('Wallet challenge expired or was already used. Request a new one.')
        if challenge.user_id and (not request.user.is_authenticated or request.user.pk != challenge.user_id):
            raise PermissionDenied('This challenge belongs to another account.')
        try:
            signature = bytes.fromhex(str(request.data.get('signature', '')).removeprefix('0x'))
            if len(signature) != 65 or signature[-1] not in (0, 1, 27, 28):
                raise ValueError('Invalid signature encoding')
            signature = signature[:64] + bytes([signature[-1] - 27 if signature[-1] >= 27 else signature[-1]])
            encoded = challenge.message.encode('utf-8')
            digest = keccak(b'\x19Ethereum Signed Message:\n' + str(len(encoded)).encode() + encoded)
            recovered = keys.Signature(signature).recover_public_key_from_msg_hash(digest).to_checksum_address().lower()
        except Exception as exc:
            raise ValidationError('Invalid wallet signature.') from exc
        if recovered != challenge.address:
            raise ValidationError('The signature belongs to a different wallet.')
        try:
            with transaction.atomic():
                consumed = WalletChallenge.objects.filter(pk=challenge.pk, used_at__isnull=True,
                                                           expires_at__gt=now).update(used_at=now)
                if not consumed:
                    raise ValidationError('Wallet challenge was already used.')
                if challenge.user_id:
                    user = User.objects.get(pk=challenge.user_id)
                    if user.is_staff:
                        raise PermissionDenied(ADMIN_WALLET_ERROR)
                    if user.wallet_address and user.wallet_address != recovered:
                        raise ValidationError('This account already has a linked wallet.')
                    user.wallet_address = recovered
                    user.save(update_fields=['wallet_address'])
                else:
                    user, created = User.objects.get_or_create(
                        wallet_address=recovered,
                        defaults={'username': f'wallet_{recovered[2:10]}_{secrets.token_hex(3)}'})
                    if created:
                        user.set_unusable_password()
                        user.save(update_fields=['password'])
                if not user.is_active:
                    raise PermissionDenied('This account is disabled.')
        except IntegrityError:
            raise ValidationError('This wallet is already linked to another account.')
        return token_response(user, 200)
