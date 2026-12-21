"""Read-only materialized song index. Financial state lives exclusively on-chain."""
from django.conf import settings
from eth_abi import decode, encode
from eth_utils import keccak

from users.models import User
from .chain import ChainError, rpc
from .models import Song


def call(signature, args=(), types=()):
    if not settings.JUKECOIN_ADDRESS:
        raise ChainError('Deploy CommunityJukebox and configure JUKECOIN_ADDRESS first.')
    data = '0x' + (keccak(text=signature)[:4] + encode(list(types), list(args))).hex()
    result = rpc('eth_call', [{'to': settings.JUKECOIN_ADDRESS, 'data': data}, 'latest'])
    if not isinstance(result, str) or result == '0x':
        raise ChainError('CommunityJukebox is not deployed at the configured address.')
    return bytes.fromhex(result.removeprefix('0x'))


def current_scope():
    """Identify the current registry before using an indexed song in a payment."""
    try:
        if int(rpc('eth_chainId', []), 16) != settings.CHAIN_ID:
            raise ChainError('The RPC is connected to the wrong network.')
        epoch = decode(['uint256'], call('epoch()'))[0]
        return {'chain_id': settings.CHAIN_ID, 'contract_address': settings.JUKECOIN_ADDRESS.lower(), 'chain_epoch': epoch}
    except ChainError:
        raise
    except Exception as exc:
        raise ChainError('Could not read the current music registry.') from exc


def sync_library():
    try:
        scope = current_scope()
        count = decode(['uint256'], call('songCount()'))[0]
        try:
            suno_supported = decode(['bool'], call('supportsSunoImport()'))[0]
        except (ChainError, ValueError):
            suno_supported = False
        known = set(Song.objects.filter(**scope).values_list('onchain_id', flat=True))
        for song_id in range(1, count + 1):
            if song_id in known:
                continue
            url, title, artist, duration_ms, uploader = decode(
                ['(string,string,string,uint32,address)'], call('getSong(uint256)', (song_id,), ('uint256',)))[0]
            owner = User.objects.filter(wallet_address=uploader.lower()).first()
            source_url = decode(['string'], call('sunoSource(uint256)', (song_id,), ('uint256',)))[0] if suno_supported else ''
            Song.objects.get_or_create(**scope, onchain_id=song_id, defaults={
                'remote_url': url, 'source_url': source_url, 'title': title, 'artist': artist, 'duration': duration_ms / 1000,
                'uploader_address': uploader.lower(), 'uploaded_by': owner, 'file': None, 'published': True,
            })
        # A wallet linked after indexing must still see its own existing uploads.
        for user in User.objects.exclude(wallet_address__isnull=True).only('id', 'wallet_address'):
            Song.objects.filter(**scope, uploader_address=user.wallet_address).exclude(uploaded_by=user).update(uploaded_by=user)
        return Song.objects.filter(**scope, published=True).order_by('onchain_id')
    except ChainError:
        raise
    except Exception as exc:
        raise ChainError('Could not read the music registry. Check the deployed contract and RPC.') from exc
