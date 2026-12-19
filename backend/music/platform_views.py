from django.db import transaction
from django.db.models import Max, Q
from django.shortcuts import get_object_or_404
from rest_framework import permissions, serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .chain import ChainError
from .chain_library import sync_library
from .models import Favorite, Playlist, PlaylistSong, Song


class TrackSerializer(serializers.ModelSerializer):
    is_favorite = serializers.SerializerMethodField()

    class Meta:
        model = Song
        fields = ['id', 'onchain_id', 'contract_address', 'chain_epoch', 'title', 'artist', 'duration', 'remote_url', 'source_url', 'uploader_address', 'is_favorite']

    def get_is_favorite(self, song):
        return song.pk in self.context.get('favorites', set())


def tracks(songs, user=None):
    favorites = set(Favorite.objects.filter(user=user).values_list('song_id', flat=True)) if user and user.is_authenticated else set()
    return TrackSerializer(songs, many=True, context={'favorites': favorites}).data


class LibraryView(APIView):
    def get(self, request):
        try:
            songs = sync_library()
        except ChainError as exc:
            return Response({'detail': str(exc)}, status=502)
        query = request.query_params.get('q', '').strip()
        if query:
            songs = songs.filter(Q(title__icontains=query) | Q(artist__icontains=query))
        return Response(tracks(songs, request.user))


class ProfileView(APIView):
    def get(self, request):
        # URL/song metadata is only an index; this endpoint never stores money or transactions.
        try:
            uploads = sync_library().filter(uploaded_by=request.user).order_by('-created_at')
        except ChainError as exc:
            return Response({'detail': str(exc)}, status=502)
        lists = Playlist.objects.filter(user=request.user).select_related('user').order_by('id')
        return Response({'username': request.user.username, 'wallet_address': request.user.wallet_address,
                         'uploads': tracks(uploads, request.user),
                         'playlists': [playlist_data(item, request.user) for item in lists]})


class FavoritesView(APIView):
    def get(self, request):
        return Response(tracks(Song.objects.filter(published=True, favorite__user=request.user), request.user))


class FavoriteView(APIView):
    def put(self, request, pk):
        song = get_object_or_404(Song, pk=pk, published=True)
        Favorite.objects.get_or_create(user=request.user, song=song)
        return Response({'is_favorite': True})

    def delete(self, request, pk):
        Favorite.objects.filter(user=request.user, song_id=pk).delete()
        return Response(status=204)


def playlist_data(playlist, user=None):
    return {'id': playlist.pk, 'title': playlist.title, 'owner': playlist.user.username,
            'is_public': playlist.is_public, 'share_token': str(playlist.share_token),
            'songs': tracks([item.song for item in playlist.items.select_related('song').filter(song__published=True)], user)}


class PlaylistInput(serializers.Serializer):
    title = serializers.CharField(max_length=120)
    is_public = serializers.BooleanField(required=False)


class PlaylistsView(APIView):
    def get(self, request):
        return Response([playlist_data(item, request.user) for item in Playlist.objects.filter(user=request.user).select_related('user').order_by('id')])

    def post(self, request):
        serializer = PlaylistInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(playlist_data(Playlist.objects.create(user=request.user, **serializer.validated_data), request.user), status=201)


class PlaylistView(APIView):
    def patch(self, request, pk):
        playlist = get_object_or_404(Playlist, pk=pk, user=request.user)
        serializer = PlaylistInput(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        for key, value in serializer.validated_data.items():
            setattr(playlist, key, value)
        playlist.save()
        return Response(playlist_data(playlist, request.user))

    def delete(self, request, pk):
        get_object_or_404(Playlist, pk=pk, user=request.user).delete()
        return Response(status=204)


class PlaylistItemView(APIView):
    def put(self, request, pk, song_id):
        with transaction.atomic():
            playlist = get_object_or_404(Playlist.objects.select_for_update(), pk=pk, user=request.user)
            song = get_object_or_404(Song, pk=song_id, published=True)
            position = (playlist.items.aggregate(value=Max('position'))['value'] or 0) + 1
            PlaylistSong.objects.get_or_create(playlist=playlist, song=song, defaults={'position': position})
        return Response(playlist_data(playlist, request.user))

    def delete(self, request, pk, song_id):
        with transaction.atomic():
            playlist = get_object_or_404(Playlist.objects.select_for_update(), pk=pk, user=request.user)
            playlist.items.filter(song_id=song_id).delete()
        return Response(status=204)


class PlaylistOrderInput(serializers.Serializer):
    song_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), allow_empty=True, max_length=1000)

    def validate_song_ids(self, values):
        if len(values) != len(set(values)):
            raise serializers.ValidationError('Each song must appear exactly once.')
        return values


class PlaylistOrderView(APIView):
    def put(self, request, pk):
        serializer = PlaylistOrderInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = serializer.validated_data['song_ids']
        with transaction.atomic():
            playlist = get_object_or_404(Playlist.objects.select_for_update(), pk=pk, user=request.user)
            items = list(playlist.items.select_related('song').order_by('position', 'id'))
            visible = {item.song_id: item for item in items if item.song.published}
            if set(ids) != set(visible):
                return Response({'detail': 'The playlist changed. Refresh before saving a new order.'}, status=409)
            ordered = [visible[song_id] for song_id in ids] + [item for item in items if not item.song.published]
            for index, item in enumerate(ordered, start=1):
                item.position = index
            PlaylistSong.objects.bulk_update(ordered, ['position'])
        return Response(playlist_data(playlist, request.user))


class SharedPlaylistView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, token):
        return Response(playlist_data(get_object_or_404(Playlist.objects.select_related('user'),
                                                       share_token=token, is_public=True), request.user))
