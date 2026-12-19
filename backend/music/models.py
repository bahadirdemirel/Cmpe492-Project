import secrets
import uuid

from django.conf import settings
from django.core.validators import FileExtensionValidator
from django.db import models

AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac']


class Song(models.Model):
    title = models.CharField(max_length=200)
    artist = models.CharField(max_length=200, blank=True)
    # Path relative to MEDIA_ROOT, e.g. "music/artist - title.mp3"
    file = models.FileField(
        upload_to='music/',
        max_length=255,
        blank=True,
        null=True,
        validators=[FileExtensionValidator(AUDIO_EXTENSIONS)],
    )
    created_at = models.DateTimeField(auto_now_add=True)
    duration = models.FloatField(default=0)
    content_hash = models.CharField(max_length=64, blank=True, db_index=True)
    remote_url = models.URLField(max_length=2048, blank=True)
    source_url = models.URLField(max_length=2048, blank=True)
    onchain_id = models.PositiveBigIntegerField(null=True, blank=True)
    chain_id = models.PositiveBigIntegerField(null=True, blank=True)
    contract_address = models.CharField(max_length=42, blank=True)
    chain_epoch = models.PositiveBigIntegerField(default=0)
    uploader_address = models.CharField(max_length=42, blank=True)
    published = models.BooleanField(default=True)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                    on_delete=models.SET_NULL, related_name='uploads')

    class Meta:
        ordering = ['artist', 'title']
        constraints = [
            models.UniqueConstraint(fields=['chain_id', 'contract_address', 'chain_epoch', 'onchain_id'], name='unique_chain_song'),
            models.UniqueConstraint(fields=['file'], condition=models.Q(file__isnull=False) & ~models.Q(file=''), name='unique_local_audio_file'),
        ]

    def __str__(self):
        return f'{self.artist} - {self.title}' if self.artist else self.title


def new_play_id():
    return '0x' + secrets.token_hex(32)


class Play(models.Model):
    """One paid playback. Created before payment; confirmed once its on-chain payment is verified."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='plays')
    song = models.ForeignKey(Song, on_delete=models.CASCADE, related_name='plays')
    # bytes32 passed to JukeCoin.payForPlay, so a payment can only confirm the play it was made for
    play_id = models.CharField(max_length=66, unique=True, default=new_play_id, editable=False)
    tx_hash = models.CharField(max_length=66, unique=True, null=True, blank=True)
    listener_address = models.CharField(max_length=42, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.user} → {self.song} ({"paid" if self.paid_at else "pending"})'


class Favorite(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    song = models.ForeignKey(Song, on_delete=models.CASCADE)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'song'], name='unique_favorite')]


class Playlist(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    title = models.CharField(max_length=120)
    share_token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    is_public = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)


class PlaylistSong(models.Model):
    playlist = models.ForeignKey(Playlist, on_delete=models.CASCADE, related_name='items')
    song = models.ForeignKey(Song, on_delete=models.CASCADE)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['position', 'id']
        constraints = [models.UniqueConstraint(fields=['playlist', 'song'], name='unique_playlist_song')]


class LocalRoom(models.Model):
    """Private directory only. Prices, votes and financial state live on-chain."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='local_rooms')
    title = models.CharField(max_length=120)
    creation_key = models.CharField(max_length=66, unique=True, default=new_play_id)
    onchain_id = models.PositiveBigIntegerField(null=True, blank=True)
    chain_id = models.PositiveBigIntegerField()
    contract_address = models.CharField(max_length=42)
    chain_epoch = models.PositiveBigIntegerField()
    invite_digest = models.CharField(max_length=64, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['chain_id', 'contract_address', 'chain_epoch', 'onchain_id'], name='unique_local_chain_room')]


class LocalRoomMember(models.Model):
    room = models.ForeignKey(LocalRoom, on_delete=models.CASCADE, related_name='memberships')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='local_memberships')
    joined_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=10, choices=[('active', 'Active'), ('left', 'Left'), ('removed', 'Removed')], default='active')
    access_nonce = models.PositiveBigIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['room', 'user'], name='unique_local_room_member')]
