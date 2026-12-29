import uuid
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework.test import APIClient

from .models import PestDetection
from .storage import DetectionImageUploadError, upload_detection_image


class OfflineSyncStorageTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="field-worker", password="test")
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.payload = {
            "id": str(uuid.uuid4()),
            "farm_id": self.user.username,
            "pest_class": "mancha_bacteriana",
            "confidence": 0.95,
            "latitude": -23.5,
            "longitude": -46.6,
            "image": "data:image/jpeg;base64,aW1hZ2U=",
            "created_at": "2026-01-01T12:00:00Z",
        }

    def test_missing_storage_configuration_names_missing_variables(self):
        with patch.dict(
            "os.environ",
            {"SUPABASE_URL": "", "SUPABASE_SERVICE_ROLE_KEY": ""},
        ):
            with self.assertRaises(DetectionImageUploadError) as error:
                upload_detection_image("aW1hZ2U=", "field-worker/image.jpg")

        self.assertEqual(
            str(error.exception),
            "Variáveis ausentes no backend: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.",
        )

    @patch(
        "api.views.upload_detection_image",
        return_value="https://example.com/image.jpg",
    )
    def test_successful_image_upload_saves_detection_and_marks_it_synced(self, upload):
        response = self.client.post("/api/sync/", [self.payload], format="json")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["synced"], [self.payload["id"]])
        upload.assert_called_once_with(
            self.payload["image"],
            f"{self.user.username}/{self.payload['id']}.jpg",
        )
        detection = PestDetection.objects.get(pk=self.payload["id"])
        self.assertEqual(detection.image_url, "https://example.com/image.jpg")

    @patch(
        "api.views.upload_detection_image",
        side_effect=DetectionImageUploadError(
            "Variáveis ausentes no backend: SUPABASE_SERVICE_ROLE_KEY."
        ),
    )
    def test_failed_image_upload_keeps_detection_unsynced(self, upload):
        response = self.client.post("/api/sync/", [self.payload], format="json")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.data["detail"],
            "Variáveis ausentes no backend: SUPABASE_SERVICE_ROLE_KEY.",
        )
        upload.assert_called_once()
        self.assertFalse(PestDetection.objects.filter(pk=self.payload["id"]).exists())
