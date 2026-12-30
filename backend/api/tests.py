import uuid
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .models import PestDetection
from .storage import DetectionImageUploadError, upload_detection_image


class RegistrationValidationTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_register_accepts_username_and_password_matching_the_rules(self):
        response = self.client.post(
            "/api/register/",
            {"username": "Field_One.2", "password": "SecurePass1"},
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["username"], "Field_One.2")
        self.assertTrue(User.objects.filter(username="Field_One.2").exists())

    def test_register_rejects_username_outside_the_allowed_format(self):
        response = self.client.post(
            "/api/register/",
            {"username": "-invalid", "password": "SecurePass1"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("nome de usuário", response.data["detail"])
        self.assertEqual(User.objects.count(), 0)

    def test_register_rejects_password_missing_a_required_character_type(self):
        for password in ("password1", "Abc1"):
            with self.subTest(password=password):
                response = self.client.post(
                    "/api/register/",
                    {"username": "valid-user", "password": password},
                    format="json",
                )

                self.assertEqual(response.status_code, 400)
                self.assertIn(
                    "senha deve ter pelo menos 8 caracteres",
                    response.data["detail"],
                )
        self.assertEqual(User.objects.count(), 0)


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
        self.assertEqual(detection.user, self.user)
        self.assertEqual(detection.farm_id, self.user.username)

    def test_sync_does_not_update_another_users_detection(self):
        other_user = User.objects.create_user(username="another-worker", password="test")
        detection = PestDetection.objects.create(
            id=uuid.uuid4(),
            farm_id=other_user.username,
            user=other_user,
            pest_class="requeima",
            confidence=0.5,
            created_at=timezone.now(),
        )
        payload = {
            **self.payload,
            "id": str(detection.id),
            "farm_id": self.user.username,
            "image": "",
        }

        response = self.client.post("/api/sync/", [payload], format="json")

        self.assertEqual(response.status_code, 207)
        detection.refresh_from_db()
        self.assertEqual(detection.user, other_user)
        self.assertEqual(detection.pest_class, "requeima")

    def test_sync_does_not_claim_a_legacy_detection_without_a_user(self):
        detection = PestDetection.objects.create(
            id=uuid.uuid4(),
            farm_id=self.user.username,
            user=None,
            pest_class="requeima",
            confidence=0.5,
            created_at=timezone.now(),
        )
        payload = {**self.payload, "id": str(detection.id), "image": ""}

        response = self.client.post("/api/sync/", [payload], format="json")

        self.assertEqual(response.status_code, 207)
        detection.refresh_from_db()
        self.assertIsNone(detection.user)
        self.assertEqual(detection.pest_class, "requeima")

    def test_sync_rejects_a_different_farm_id(self):
        payload = {**self.payload, "farm_id": "another-worker"}

        response = self.client.post("/api/sync/", [payload], format="json")

        self.assertEqual(response.status_code, 207)
        self.assertFalse(PestDetection.objects.filter(pk=self.payload["id"]).exists())

    def test_sync_preserves_missing_gps_coordinates_as_null(self):
        payload = {
            **self.payload,
            "id": str(uuid.uuid4()),
            "latitude": None,
            "longitude": None,
            "image": "",
        }

        response = self.client.post("/api/sync/", [payload], format="json")

        self.assertEqual(response.status_code, 200)
        detection = PestDetection.objects.get(pk=payload["id"])
        self.assertIsNone(detection.latitude)
        self.assertIsNone(detection.longitude)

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


class DetectionOwnershipTests(TestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(username="worker-a", password="test")
        self.user_b = User.objects.create_user(username="worker-b", password="test")
        self.detection_a = self.create_detection(self.user_a)
        self.detection_b = self.create_detection(self.user_b)

    @staticmethod
    def create_detection(user):
        return PestDetection.objects.create(
            farm_id=user.username,
            user=user,
            pest_class="mancha_bacteriana",
            confidence=0.9,
            latitude=-23.5,
            longitude=-46.6,
            created_at=timezone.now(),
        )

    def test_user_sees_their_own_detections(self):
        client = APIClient()
        client.force_authenticate(user=self.user_a)

        response = client.get("/api/detections/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [item["id"] for item in response.data],
            [str(self.detection_a.id)],
        )

    def test_user_does_not_see_another_users_detections(self):
        client = APIClient()
        client.force_authenticate(user=self.user_b)

        response = client.get("/api/detections/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [item["id"] for item in response.data],
            [str(self.detection_b.id)],
        )

    def test_map_omits_detections_saved_without_gps(self):
        PestDetection.objects.create(
            farm_id=self.user_a.username,
            user=self.user_a,
            pest_class="requeima",
            confidence=0.5,
            latitude=0,
            longitude=0,
            created_at=timezone.now(),
        )
        client = APIClient()
        client.force_authenticate(user=self.user_a)

        response = client.get("/api/detections/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [item["id"] for item in response.data],
            [str(self.detection_a.id)],
        )

    def test_detections_require_authentication(self):
        response = APIClient().get("/api/detections/")

        self.assertEqual(response.status_code, 401)
