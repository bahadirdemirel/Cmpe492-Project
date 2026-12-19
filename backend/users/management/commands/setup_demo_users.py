"""Create the local demo accounts demo1..demoN with linked test wallets (used by `npm run demo`)."""
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import ValidationError
from django.db import transaction

from music.demo import local_chain
from users.models import User, ethereum_address_validator


class Command(BaseCommand):
    help = 'Create or reset demo1..demoN with one shared password and the given wallet addresses (local chain only).'

    def add_arguments(self, parser):
        parser.add_argument('addresses', nargs='+', help='Wallet address for demo1, demo2, ... in order.')
        parser.add_argument('--password', required=True)

    def handle(self, *args, addresses, password, **options):
        # The shared password and public test wallets must never reach a real deployment.
        if not local_chain():
            raise CommandError('Demo users can only be created for the local Hardhat chain (CHAIN_ID 31337 on localhost).')
        for address in addresses:
            try:
                ethereum_address_validator(address)
            except ValidationError as exc:
                raise CommandError(f'Invalid wallet address: {address}') from exc
        with transaction.atomic():
            for number, address in enumerate(addresses, start=1):
                address = address.lower()
                username = f'demo{number}'
                User.objects.filter(wallet_address=address).exclude(username=username).update(wallet_address=None)
                user, created = User.objects.get_or_create(username=username)
                user.wallet_address = address
                user.set_password(password)
                user.is_active = True
                user.save()
                self.stdout.write(f'{"Created" if created else "Reset"} {username} -> {address}')
