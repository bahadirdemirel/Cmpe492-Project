"""Read-only data for the admin panel, and the demo users switch. Staff accounts only."""
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import permissions
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from music import local_chain
from music.chain import ChainError
from music.models import Favorite, LocalRoom, Playlist

User = get_user_model()
# Accounts created by `npm run demo` (users/management/commands/setup_demo_users.py).
DEMO_USERNAME = r'^demo[0-9]+$'


class AdminPanelView(APIView):
    permission_classes = [permissions.IsAdminUser]


class AdminStatsView(AdminPanelView):
    """User and playlist numbers that only the backend knows. Everything else comes from the chain."""

    def get(self, request):
        members = User.objects.filter(is_staff=False)
        today = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        linked = members.filter(wallet_address__isnull=False)
        return Response({
            'users': members.count(),
            'demo_users': members.filter(username__regex=DEMO_USERNAME).count(),
            'linked_wallets': linked.count(),
            'new_today': members.filter(date_joined__gte=today).count(),
            'playlists': Playlist.objects.count(),
            'public_playlists': Playlist.objects.filter(is_public=True).count(),
            'favorites': Favorite.objects.count(),
            # Wallet address -> username, so the transactions table can show names.
            'names': dict(linked.values_list('wallet_address', 'username')),
            **local_rooms(),
        })


def local_rooms():
    """Name rooms only in the current network and contract epoch; unknown names fall back to room ids."""
    address = settings.LOCAL_JUKEBOX_ADDRESS.lower()
    if not address:
        return {'local_jukebox': None, 'room_names': {}}
    try:
        config = local_chain.configuration()
    except ChainError:
        # An unavailable local RPC must not hide the global statistics or reuse stale room names.
        return {'local_jukebox': address, 'room_names': {}}
    rooms = LocalRoom.objects.filter(chain_id=config['chain_id'], chain_epoch=config['chain_epoch'],
                                     contract_address__iexact=config['contract_address'], onchain_id__isnull=False)
    return {'local_jukebox': address, 'room_names': {str(room_id): title for room_id, title in rooms.values_list('onchain_id', 'title')}}


def bots_flag():
    """The pause flag file shared with demo/bots.mjs. Only `npm run demo` tells the backend where it is."""
    return Path(settings.DEMO_BOTS_FLAG) if settings.DEMO_BOTS_FLAG else None


def bots_state():
    flag = bots_flag()
    if not flag:
        return {'available': False, 'paused': False}
    return {'available': True, 'paused': flag.exists()}


class DemoUsersView(AdminPanelView):
    def get(self, request):
        return Response(bots_state())

    def post(self, request):
        flag = bots_flag()
        if not flag:
            raise ValidationError('System is started without demo option.')
        paused = request.data.get('paused')
        if not isinstance(paused, bool):
            raise ValidationError({'paused': ['Send true or false.']})
        if paused:
            flag.parent.mkdir(parents=True, exist_ok=True)
            flag.write_text(timezone.now().isoformat())
        else:
            flag.unlink(missing_ok=True)
        return Response(bots_state())
