from django.urls import path

from . import views
from . import platform_views as platform
from .demo import LocalGasView, demo_song
from .source_views import DriveAudioView, SunoSourceView
from . import local_views as local

urlpatterns = [
    path('local/config/', local.LocalConfigView.as_view()),
    path('local/rooms/', local.LocalRoomsView.as_view()),
    path('local/join/', local.LocalJoinView.as_view()),
    path('local/rooms/<uuid:pk>/', local.LocalRoomView.as_view()),
    path('local/rooms/<uuid:pk>/activate/', local.LocalActivateView.as_view()),
    path('local/rooms/<uuid:pk>/invite/', local.LocalInviteView.as_view()),
    path('local/rooms/<uuid:pk>/admission/', local.LocalAdmissionView.as_view()),
    path('local/rooms/<uuid:pk>/members/', local.LocalMembersView.as_view()),
    path('local/rooms/<uuid:pk>/leave/', local.LocalLeaveView.as_view()),
    path('local/rooms/<uuid:pk>/members/<int:user_id>/remove/', local.LocalMemberRemoveView.as_view()),
    path('local/rooms/<uuid:pk>/members/<int:user_id>/allow/', local.LocalMemberAllowView.as_view()),
    path('demo-songs/<str:name>', demo_song, name='demo-song'),
    path('dev/gas/', LocalGasView.as_view(), name='dev-gas'),
    path('sources/suno/', SunoSourceView.as_view(), name='suno-source'),
    path('sources/drive/audio/', DriveAudioView.as_view(), name='drive-audio'),
    path('library/', platform.LibraryView.as_view(), name='library'),
    path('profile/', platform.ProfileView.as_view(), name='profile'),
    path('favorites/', platform.FavoritesView.as_view(), name='favorites'),
    path('favorites/<int:pk>/', platform.FavoriteView.as_view(), name='favorite'),
    path('playlists/', platform.PlaylistsView.as_view(), name='playlists'),
    path('playlists/<int:pk>/', platform.PlaylistView.as_view(), name='playlist'),
    path('playlists/<int:pk>/order/', platform.PlaylistOrderView.as_view(), name='playlist-order'),
    path('playlists/<int:pk>/songs/<int:song_id>/', platform.PlaylistItemView.as_view(), name='playlist-item'),
    path('shared/playlists/<uuid:token>/', platform.SharedPlaylistView.as_view(), name='shared-playlist'),
    path('tracks/', views.SongListView.as_view(), name='track-list'),
    path('tracks/<int:pk>/plays/', views.PlayCreateView.as_view(), name='play-create'),
    path('plays/<int:pk>/confirm/', views.PlayConfirmView.as_view(), name='play-confirm'),
    path('plays/<int:pk>/stream/', views.stream_play, name='play-stream'),
]
