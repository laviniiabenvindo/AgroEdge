import base64
import binascii
import logging
import os

from supabase import create_client


logger = logging.getLogger(__name__)


class DetectionImageUploadError(Exception):
    pass


def upload_detection_image(base64_data: str, file_path: str) -> str:
    supabase_url = (os.getenv("SUPABASE_URL") or "").strip()
    supabase_key = (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    missing_configuration = [
        name
        for name, value in (
            ("SUPABASE_URL", supabase_url),
            ("SUPABASE_SERVICE_ROLE_KEY", supabase_key),
        )
        if not value
    ]
    if missing_configuration:
        raise DetectionImageUploadError(
            "Variáveis ausentes no backend: "
            + ", ".join(missing_configuration)
            + "."
        )
    if not base64_data:
        raise DetectionImageUploadError("A imagem recebida está vazia.")

    if not supabase_url.endswith("/"):
        supabase_url += "/"

    try:
        if "," in base64_data:
            base64_data = base64_data.split(",", 1)[1]

        image_bytes = base64.b64decode(base64_data, validate=True)
        if not image_bytes:
            raise DetectionImageUploadError("A imagem recebida está vazia.")
    except (binascii.Error, ValueError) as exc:
        raise DetectionImageUploadError(
            "A imagem recebida não está em um formato Base64 válido."
        ) from exc

    try:
        client = create_client(supabase_url, supabase_key)

        client.storage.from_("detections").upload(
            path=file_path,
            file=image_bytes,
            file_options={"content-type": "image/jpeg", "upsert": "true"},
        )
        return client.storage.from_("detections").get_public_url(file_path)
    except Exception as exc:
        logger.exception("Falha ao enviar imagem %s para Supabase Storage.", file_path)
        raise DetectionImageUploadError(
            "Supabase Storage não conseguiu salvar a imagem."
        ) from exc
