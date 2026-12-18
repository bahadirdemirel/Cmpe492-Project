"""Local demo helpers: bundled demo songs and test ETH for gas. Never active on a real network."""
import re
from urllib.parse import urlsplit

from django.conf import settings
from django.http import Http404, HttpResponse, HttpResponseNotAllowed
from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .chain import ChainError, rpc

DEMO_SONG = re.compile(r'JukeBoxDemo(?:[1-9]|10)\.wav')
LOOPBACK_HOSTS = {'localhost', '127.0.0.1', '::1'}
LOCAL_CHAIN_ID = 31337
# Gas money for the demo: top up to TARGET whenever the wallet holds less than MINIMUM.
GAS_MINIMUM_WEI = 10**18
GAS_TARGET_WEI = 100 * 10**18


def local_chain():
    """True only for the Hardhat development chain on this machine."""
    return settings.CHAIN_ID == LOCAL_CHAIN_ID and urlsplit(settings.CHAIN_RPC_URL).hostname in LOOPBACK_HOSTS


def demo_song(request, name):
    """Serve a bundled demo song with HTTP byte ranges, so synchronized playback can seek."""
    if request.method not in ('GET', 'HEAD'):
        return HttpResponseNotAllowed(['GET', 'HEAD'])
    if not DEMO_SONG.fullmatch(name):
        raise Http404
    path = settings.DEMO_SONGS_DIR / name
    if not path.is_file():
        raise Http404
    size = path.stat().st_size
    start, end, code = 0, size - 1, 200
    header = request.headers.get('Range', '').strip()
    if header:
        match = re.fullmatch(r'bytes=(\d*)-(\d*)', header)
        if not match or not (match[1] or match[2]):
            return _unsatisfiable(size)
        if match[1]:
            start = int(match[1])
            end = min(int(match[2]), size - 1) if match[2] else size - 1
        else:
            start = max(0, size - int(match[2]))
        if start > end or start >= size:
            return _unsatisfiable(size)
        code = 206
    with path.open('rb') as file:
        file.seek(start)
        data = file.read(end - start + 1)
    response = HttpResponse(data, status=code, content_type='audio/wav')
    response['Accept-Ranges'] = 'bytes'
    response['Content-Length'] = str(len(data))
    if code == 206:
        response['Content-Range'] = f'bytes {start}-{end}/{size}'
    response['Cache-Control'] = 'public, max-age=3600'
    response['X-Content-Type-Options'] = 'nosniff'
    response['Cross-Origin-Resource-Policy'] = 'cross-origin'
    return response


def _unsatisfiable(size):
    response = HttpResponse(status=416)
    response['Content-Range'] = f'bytes */{size}'
    return response


class LocalGasView(APIView):
    """Give the signed-in user's linked wallet test ETH for gas, on the local Hardhat chain only."""
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'dev_gas'

    def post(self, request):
        if not local_chain():
            raise Http404
        address = request.user.wallet_address
        if not address:
            return Response({'detail': 'Link your wallet to this account first.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            balance = int(rpc('eth_getBalance', [address, 'latest']), 16)
            if balance < GAS_MINIMUM_WEI:
                rpc('hardhat_setBalance', [address, hex(GAS_TARGET_WEI)])
                balance = GAS_TARGET_WEI
        except (ChainError, TypeError, ValueError) as exc:
            return Response({'detail': f'The local chain is unavailable: {exc}'}, status=status.HTTP_502_BAD_GATEWAY)
        return Response({'address': address, 'balance_wei': str(balance)})
