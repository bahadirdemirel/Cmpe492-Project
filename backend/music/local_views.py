import hashlib
import secrets
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, serializers
from rest_framework.exceptions import ValidationError, PermissionDenied, NotFound
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from . import local_chain
from .chain import ChainError
from .models import LocalRoom, LocalRoomMember


def scope(config):
    return {key: config[key] for key in ['chain_id', 'contract_address', 'chain_epoch']}


def digest(code):
    return hashlib.sha256(code.encode('ascii')).hexdigest()


def new_invite(room):
    code = ''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(16))
    room.invite_digest = digest(code)
    room.save(update_fields=['invite_digest'])
    return code


def room_data(room, user, state=None):
    return {'id': str(room.pk), 'title': room.title, 'owner': room.owner.username,
            'is_owner': room.owner_id == user.pk, 'onchain_id': room.onchain_id,
            'creation_key': room.creation_key if room.owner_id == user.pk else None,
            'chain_id': room.chain_id, 'contract_address': room.contract_address,
            'chain_epoch': room.chain_epoch, 'state': state}


def reconcile_member(membership):
    """Auth metadata follows membership revocation on-chain, including an interrupted API acknowledgement."""
    user, room = membership.user, membership.room
    permission = {'active': False, 'banned': False, 'nonce': membership.access_nonce}
    if user.wallet_address and room.onchain_id:
        permission = local_chain.member_state(room.onchain_id, user.wallet_address)
        status = 'removed' if permission['banned'] else 'left' if not permission['active'] and permission['nonce'] > membership.access_nonce else membership.status
        if status != membership.status:
            updated = LocalRoomMember.objects.filter(pk=membership.pk, status=membership.status, access_nonce=membership.access_nonce).update(status=status)
            if updated:
                membership.status = status
            else:
                membership.refresh_from_db(fields=['status', 'access_nonce'])
    return permission


class TitleInput(serializers.Serializer):
    title = serializers.CharField(max_length=120)


class IsLocalListener(permissions.BasePermission):
    message = 'Admin accounts cannot participate in local rooms.'

    def has_permission(self, request, view):
        return not request.user.is_staff


class LocalView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsLocalListener]

    def handle_exception(self, exc):
        if isinstance(exc, ChainError):
            return Response({'detail': str(exc)}, status=502)
        return super().handle_exception(exc)

    def visible(self, request, pk, owner=False):
        queryset = LocalRoom.objects.select_related('owner').filter(**scope(local_chain.configuration()))
        queryset = queryset.filter(owner=request.user) if owner else queryset.filter(Q(owner=request.user) | Q(memberships__user=request.user, memberships__status='active')).distinct()
        room = get_object_or_404(queryset, pk=pk)
        if room.owner_id != request.user.pk:
            membership = LocalRoomMember.objects.select_related('user', 'room').get(room=room, user=request.user)
            reconcile_member(membership)
            if membership.status != 'active':
                raise NotFound('Your access to this room has ended.')
        return room


class LocalConfigView(LocalView):
    def get(self, request):
        return Response(local_chain.configuration())


class LocalRoomsView(LocalView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'local_create'

    def get_throttles(self):
        return super().get_throttles() if self.request.method == 'POST' else []

    def get(self, request):
        config = local_chain.configuration()
        rooms = LocalRoom.objects.filter(**scope(config)).filter(Q(owner=request.user) | Q(memberships__user=request.user, memberships__status='active')).select_related('owner').distinct().order_by('-created_at')
        visible = []
        for room in rooms:
            if room.owner_id != request.user.pk:
                membership = LocalRoomMember.objects.select_related('user', 'room').get(room=room, user=request.user)
                reconcile_member(membership)
                if membership.status != 'active':
                    continue
            visible.append(room_data(room, request.user))
        return Response(visible)

    def post(self, request):
        if not request.user.wallet_address:
            raise ValidationError('Link a wallet before creating a room.')
        serializer = TitleInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        config = local_chain.configuration()
        room = LocalRoom.objects.filter(owner=request.user, onchain_id__isnull=True, **scope(config)).first()
        if room:
            room.title = serializer.validated_data['title']
            room.save(update_fields=['title'])
        else:
            room = LocalRoom.objects.create(owner=request.user, **serializer.validated_data, **scope(config))
        return Response(room_data(room, request.user), status=201)


class LocalActivateView(LocalView):
    def post(self, request, pk):
        room = self.visible(request, pk, owner=True)
        if not request.user.wallet_address:
            raise ValidationError('Link the room owner wallet first.')
        room_id = local_chain.room_for_request(request.user.wallet_address, room.creation_key)
        if not room_id:
            raise ValidationError('The room creation payment has not been confirmed on this deployment.')
        state = local_chain.room_state(room_id)
        if state['owner'] != request.user.wallet_address or state['request_id'] != room.creation_key:
            raise PermissionDenied('The on-chain room belongs to another owner or creation request.')
        code = None
        with transaction.atomic():
            room = LocalRoom.objects.select_for_update().get(pk=room.pk)
            if room.onchain_id is None:
                room.onchain_id = room_id
                room.save(update_fields=['onchain_id'])
                code = new_invite(room)
            LocalRoomMember.objects.get_or_create(room=room, user=request.user)
        return Response({'room': room_data(room, request.user, state), 'invite_code': code})


class LocalJoinView(LocalView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'local_join'

    def post(self, request):
        code = str(request.data.get('code', '')).strip().upper().replace('-', '').replace(' ', '')
        if len(code) != 16 or any(c not in 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' for c in code):
            raise ValidationError('Enter a valid room invitation code.')
        room = get_object_or_404(LocalRoom.objects.select_related('owner'), invite_digest=digest(code), onchain_id__isnull=False,
                                 **scope(local_chain.configuration()))
        state = local_chain.room_state(room.onchain_id)
        if state['closed']:
            raise ValidationError('This room has been closed.')
        permission = local_chain.member_state(room.onchain_id, request.user.wallet_address) if request.user.wallet_address else {'banned': False, 'nonce': 0}
        if permission['banned']:
            raise PermissionDenied('The room owner must allow your wallet to rejoin first.')
        with transaction.atomic():
            membership, _ = LocalRoomMember.objects.select_for_update().get_or_create(room=room, user=request.user)
            if membership.status == 'removed':
                raise PermissionDenied('The room owner must allow you to rejoin first.')
            membership.status = 'active'
            membership.access_nonce = permission['nonce']
            membership.joined_at = timezone.now()
            membership.save(update_fields=['status', 'access_nonce', 'joined_at'])
        return Response(room_data(room, request.user, state))


class LocalRoomView(LocalView):
    def get(self, request, pk):
        room = self.visible(request, pk)
        return Response(room_data(room, request.user, local_chain.room_state(room.onchain_id) if room.onchain_id else None))

    def patch(self, request, pk):
        room = self.visible(request, pk, owner=True)
        serializer = TitleInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        room.title = serializer.validated_data['title']
        room.save(update_fields=['title'])
        return Response(room_data(room, request.user))


class LocalInviteView(LocalView):
    def post(self, request, pk):
        room = self.visible(request, pk, owner=True)
        if not room.onchain_id:
            raise ValidationError('Complete room creation first.')
        if local_chain.room_state(room.onchain_id)['closed']:
            raise ValidationError('This room has been closed.')
        return Response({'invite_code': new_invite(room)})


class LocalAdmissionView(LocalView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'local_join'

    def post(self, request, pk):
        room = self.visible(request, pk)
        if not room.onchain_id or not request.user.wallet_address:
            raise ValidationError('Join a created room and link your wallet first.')
        if local_chain.room_state(room.onchain_id)['closed']:
            raise ValidationError('This room has been closed.')
        return Response(local_chain.admission(local_chain.configuration(), room.onchain_id, request.user.wallet_address))


class LocalMembersView(LocalView):
    def get(self, request, pk):
        room = self.visible(request, pk, owner=True)
        try:
            page = int(request.query_params.get('page', 1))
            if page < 1:
                raise ValueError
        except (ValueError, TypeError):
            raise ValidationError('Enter a valid members page.')
        memberships = room.memberships.select_related('user', 'room').order_by('joined_at', 'pk')
        total = memberships.count()
        result = []
        for membership in memberships[(page - 1) * 20:page * 20]:
            permission = reconcile_member(membership)
            result.append({'id': membership.user_id, 'username': membership.user.username, 'wallet_address': membership.user.wallet_address,
                'status': membership.status, 'onchain_member': permission['active'], 'banned': permission['banned'],
                'is_owner': membership.user_id == room.owner_id, 'joined_at': membership.joined_at.isoformat()})
        return Response({'members': result, 'page': page, 'count': total, 'has_more': page * 20 < total})


class LocalLeaveView(LocalView):
    def post(self, request, pk):
        room = get_object_or_404(LocalRoom, pk=pk, **scope(local_chain.configuration()))
        if room.owner_id == request.user.pk:
            raise ValidationError('The owner can pause or close the room instead of leaving.')
        membership = get_object_or_404(LocalRoomMember.objects.select_related('user', 'room'), room=room, user=request.user)
        permission = reconcile_member(membership)
        if permission['active']:
            raise ValidationError('Confirm the leave transaction in your wallet first.')
        if membership.status != 'removed':
            LocalRoomMember.objects.filter(pk=membership.pk, status__in=['active', 'left']).update(status='left')
        return Response(status=204)


class LocalMemberRemoveView(LocalView):
    def post(self, request, pk, user_id):
        room = self.visible(request, pk, owner=True)
        membership = get_object_or_404(LocalRoomMember.objects.select_related('user', 'room'), room=room, user_id=user_id)
        if membership.user_id == room.owner_id:
            raise ValidationError('The room owner cannot be removed.')
        if membership.user.wallet_address:
            permission = local_chain.member_state(room.onchain_id, membership.user.wallet_address)
            if permission['active'] or not permission['banned']:
                raise ValidationError('Confirm the remove-member transaction in the owner wallet first.')
        membership.status = 'removed'
        membership.save(update_fields=['status'])
        return Response(status=204)


class LocalMemberAllowView(LocalView):
    def post(self, request, pk, user_id):
        room = self.visible(request, pk, owner=True)
        if local_chain.room_state(room.onchain_id)['closed']:
            raise ValidationError('This room is closed.')
        membership = get_object_or_404(LocalRoomMember.objects.select_related('user', 'room'), room=room, user_id=user_id, status='removed')
        permission = local_chain.member_state(room.onchain_id, membership.user.wallet_address) if membership.user.wallet_address else {'banned': False, 'nonce': 0}
        if permission['banned']:
            raise ValidationError('Confirm the allow-rejoin transaction in the owner wallet first.')
        membership.status = 'left'
        membership.access_nonce = permission['nonce']
        membership.save(update_fields=['status', 'access_nonce'])
        return Response({'detail': 'This user can join again using the current invitation.'})
