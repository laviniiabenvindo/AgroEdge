import base64
import os
from supabase import create_client


def upload_detection_image(base64_data: str, file_path: str) -> str | None:
    supabase_url = (os.getenv("SUPABASE_URL") or "").strip()
    supabase_key = (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not supabase_url or not supabase_key or not base64_data:
        print("[Supabase Storage] Upload ignorado: credenciais ou imagem ausentes.")
        return None

    if not supabase_url.endswith("/"):
        supabase_url += "/"

    try:
        if "," in base64_data:
            base64_data = base64_data.split(",", 1)[1]

        image_bytes = base64.b64decode(base64_data)
        client = create_client(supabase_url, supabase_key)

        client.storage.from_("detections").upload(
            path=file_path,
            file=image_bytes,
            file_options={"content-type": "image/jpeg", "upsert": "true"},
        )
        return client.storage.from_("detections").get_public_url(file_path)
    except Exception as exc:
        print(f"[Supabase Storage] Erro ao enviar {file_path}: {exc}")
        return None