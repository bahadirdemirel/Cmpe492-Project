from rest_framework import permissions, serializers
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .suno import resolve_suno
from .drive import DriveAudioError, relay_drive_audio


class SunoInput(serializers.Serializer):
    url = serializers.CharField(max_length=2048)


class SunoSourceView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'source_lookup'

    def post(self, request):
        serializer = SunoInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            return Response(resolve_suno(serializer.validated_data['url']))
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=400)


class DriveAudioView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'drive_audio'

    def get(self, request):
        try:
            return relay_drive_audio(request.query_params.get('id', ''),
                                     request.query_params.get('resourcekey', ''),
                                     request.headers.get('Range', ''), head=request.method == 'HEAD')
        except DriveAudioError as exc:
            return Response({'detail': str(exc)}, status=exc.status)

    head = get
