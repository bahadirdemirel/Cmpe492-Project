"""Read-only room indexing and admission signatures; never sends a transaction."""
import json
from urllib.parse import urlsplit
from django.conf import settings
from eth_abi import decode, encode
from eth_keys import keys
from eth_utils import keccak
from .chain import ChainError, rpc


def call(signature, types=(), args=(), result=('uint256',)):
    if not settings.LOCAL_JUKEBOX_ADDRESS:
        raise ChainError('Local jukebox is not deployed. Configure LOCAL_JUKEBOX_ADDRESS first.')
    data = '0x' + (keccak(text=signature)[:4] + encode(list(types), list(args))).hex()
    value = rpc('eth_call', [{'to': settings.LOCAL_JUKEBOX_ADDRESS, 'data': data}, 'latest'])
    try:
        return decode(list(result), bytes.fromhex(value.removeprefix('0x')))
    except Exception as exc:
        raise ChainError('Could not read the configured local jukebox.') from exc


def configuration():
    if int(rpc('eth_chainId', []), 16) != settings.CHAIN_ID:
        raise ChainError('The RPC is connected to the wrong chain.')
    registry = call('registry()', result=('address',))[0].lower()
    if registry != settings.JUKECOIN_ADDRESS.lower():
        raise ChainError('Local and global jukebox deployments use different song registries.')
    return {'chain_id': settings.CHAIN_ID, 'contract_address': settings.LOCAL_JUKEBOX_ADDRESS.lower(),
            'chain_epoch': call('epoch()')[0], 'registry_address': registry,
            'creation_price': str(call('CREATION_PRICE()')[0]),
            'treasury': call('treasury()', result=('address',))[0],
            'admission_signer': call('admissionSigner()', result=('address',))[0]}


def room_state(room_id):
    owner, request_id, session, payout_session, closed = call('getRoom(uint256)', ('uint256',), (room_id,),
        ('(address,bytes32,uint256,uint256,bool)',))[0]
    return {'owner': owner.lower(), 'request_id': '0x' + request_id.hex(), 'session': session,
            'payout_session': payout_session, 'closed': closed}


def room_for_request(owner, request_id):
    return call('roomForRequest(address,bytes32)', ('address', 'bytes32'),
                (owner, bytes.fromhex(request_id.removeprefix('0x'))))[0]


def member_state(room_id, wallet):
    active, blocked, nonce = call('getMember(uint256,address)', ('uint256', 'address'), (room_id, wallet), ('bool', 'bool', 'uint256'))
    return {'active': active, 'banned': blocked, 'nonce': nonce}


def admission(config, room_id, member):
    nonce = call('joinNonces(uint256,address)', ('uint256', 'address'), (room_id, member))[0]
    expires_at = int(rpc('eth_getBlockByNumber', ['latest', False])['timestamp'], 16) + 300
    domain = {'name': 'RadioJukeLocal', 'version': '1', 'chainId': settings.CHAIN_ID, 'verifyingContract': config['contract_address']}
    message = {'roomId': room_id, 'member': member, 'expiresAt': expires_at, 'nonce': nonce, 'epoch': config['chain_epoch']}
    typed = {'types': {'EIP712Domain': [{'name': 'name', 'type': 'string'}, {'name': 'version', 'type': 'string'},
        {'name': 'chainId', 'type': 'uint256'}, {'name': 'verifyingContract', 'type': 'address'}],
        'JoinRoom': [{'name': 'roomId', 'type': 'uint256'}, {'name': 'member', 'type': 'address'},
                     {'name': 'expiresAt', 'type': 'uint256'}, {'name': 'nonce', 'type': 'uint256'}, {'name': 'epoch', 'type': 'uint256'}]},
        'primaryType': 'JoinRoom', 'domain': domain, 'message': message}
    if settings.LOCAL_ADMISSION_PRIVATE_KEY:
        try:
            signer = keys.PrivateKey(bytes.fromhex(settings.LOCAL_ADMISSION_PRIVATE_KEY.removeprefix('0x')))
            if signer.public_key.to_checksum_address().lower() != config['admission_signer'].lower():
                raise ValueError('Signer mismatch')
            domain_hash = keccak(encode(['bytes32', 'bytes32', 'bytes32', 'uint256', 'address'], [
                keccak(text='EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)'),
                keccak(text=domain['name']), keccak(text=domain['version']), settings.CHAIN_ID, config['contract_address']]))
            message_hash = keccak(encode(['bytes32', 'uint256', 'address', 'uint256', 'uint256', 'uint256'], [
                keccak(text='JoinRoom(uint256 roomId,address member,uint256 expiresAt,uint256 nonce,uint256 epoch)'),
                room_id, member, expires_at, nonce, config['chain_epoch']]))
            signed = signer.sign_msg_hash(keccak(b'\x19\x01' + domain_hash + message_hash))
            signature = '0x' + (signed.to_bytes()[:64] + bytes([signed.v + 27])).hex()
        except (ValueError, TypeError) as exc:
            raise ChainError('The admission signer is not configured correctly.') from exc
    elif settings.CHAIN_ID == 31337 and urlsplit(settings.CHAIN_RPC_URL).hostname in {'localhost', '127.0.0.1', '::1'}:
        signature = rpc('eth_signTypedData_v4', [config['admission_signer'], json.dumps(typed)])
    else:
        raise ChainError('Configure a dedicated local-room admission signing key.')
    return {'room_id': room_id, 'expires_at': expires_at, 'nonce': nonce, 'signature': signature}
