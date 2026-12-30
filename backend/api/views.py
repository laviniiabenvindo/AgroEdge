import logging
import re
from django.contrib.auth.models import User
from django.db import transaction
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import PestDetection
from .serializers import PestDetectionMapSerializer, PestDetectionSerializer
from .storage import DetectionImageUploadError, upload_detection_image


logger = logging.getLogger(__name__)

USERNAME_PATTERN = re.compile(r"\A[A-Za-z0-9][A-Za-z0-9_.-]{2,29}\Z")
PASSWORD_PATTERN = re.compile(
    r"\A(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])[\s\S]{8,}\Z"
)


class OfflineSyncView(APIView):

    def post(self, request):
        try:
            data_list = request.data if isinstance(request.data, list) else [request.data]
            synced_ids = []
            errors = []
            model_fields = {f.name for f in PestDetection._meta.get_fields()}

            with transaction.atomic():
                for item in data_list:
                    if item.get("farm_id") != request.user.username:
                        errors.append(
                            {
                                "id": item.get("id"),
                                "errors": {
                                    "farm_id": [
                                        "A detecção não pertence ao usuário autenticado."
                                    ]
                                },
                            }
                        )
                        continue

                    serializer = PestDetectionSerializer(data=item)

                    if serializer.is_valid():
                        validated_data = serializer.validated_data
                        detection_id = validated_data.pop("id")

                        existing = (
                            PestDetection.objects.select_for_update()
                            .only("user_id")
                            .filter(pk=detection_id)
                            .first()
                        )
                        if existing is not None and existing.user_id != request.user.pk:
                            errors.append(
                                {
                                    "id": str(detection_id),
                                    "errors": {
                                        "id": ["Esta detecção pertence a outro usuário."]
                                    },
                                }
                            )
                            continue

                        image_base64 = (
                            validated_data.pop("image", None)
                            or validated_data.pop("image_base64", None)
                            or item.get("image")
                            or item.get("image_base64")
                        )
                        if image_base64:
                            image_url = upload_detection_image(
                                image_base64,
                                f"{request.user.username}/{detection_id}.jpg",
                            )
                            if image_url:
                                validated_data["image_url"] = image_url

                        if "image" in model_fields:
                            validated_data["image"] = ""

                        validated_data["farm_id"] = request.user.username
                        validated_data["user"] = request.user

                        obj, created = PestDetection.objects.update_or_create(
                            id=detection_id,
                            user=request.user,
                            defaults=validated_data,
                        )
                        synced_ids.append(str(obj.id))
                    else:
                        errors.append({"id": item.get("id"), "errors": serializer.errors})

            if errors:
                return Response(
                    {"synced": synced_ids, "errors": errors},
                    status=status.HTTP_207_MULTI_STATUS,
                )

            return Response({"synced": synced_ids}, status=status.HTTP_200_OK)

        except DetectionImageUploadError as exc:
            logger.warning("Falha na sincronização de imagem: %s", exc)
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except Exception as exc:
            logger.exception("Erro inesperado ao sincronizar detecções.")
            return Response(
                {"detail": f"{type(exc).__name__}: {exc}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def list_detections(request):
    queryset = PestDetection.objects.filter(
        user=request.user,
        is_active=True,
        latitude__isnull=False,
        longitude__isnull=False,
    ).exclude(latitude=0, longitude=0).order_by("-created_at")

    pest_class = request.query_params.get("pest_class")
    if pest_class and pest_class != "all":
        queryset = queryset.filter(pest_class=pest_class)

    serializer = PestDetectionMapSerializer(queryset, many=True)
    return Response(serializer.data)


@api_view(["GET"])
@permission_classes([AllowAny])
def health_check(request):
    return Response({"status": "ok"})


@api_view(["POST"])
@permission_classes([AllowAny])
def register_user(request):
    raw_username = request.data.get("username")
    username = raw_username.strip() if isinstance(raw_username, str) else ""
    password = request.data.get("password")
    password = password if isinstance(password, str) else ""

    if not username or not password:
        return Response(
            {"detail": "Usuário e senha são obrigatórios."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not USERNAME_PATTERN.fullmatch(username):
        return Response(
            {
                "detail": (
                    "O nome de usuário deve ter de 3 a 30 caracteres, começar "
                    "com uma letra ou número e conter apenas letras sem acento, "
                    "números, ponto, hífen ou sublinhado."
                )
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not PASSWORD_PATTERN.fullmatch(password):
        return Response(
            {
                "detail": (
                    "A senha deve ter pelo menos 8 caracteres, incluindo uma "
                    "letra maiúscula, uma minúscula e um número."
                )
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    if User.objects.filter(username=username).exists():
        return Response(
            {"detail": "Este nome de usuário já está em uso."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    user = User.objects.create_user(username=username, password=password)
    return Response(
        {"id": user.id, "username": user.username},
        status=status.HTTP_201_CREATED,
    )