from django.urls import path
from .views import OfflineSyncView
from .views import health_check
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from .views import health_check, list_detections, register_user

urlpatterns = [
    path('sync/', OfflineSyncView.as_view(), name='offline-sync'),
    path("health/", health_check, name="health-check"),
    path("detections/", list_detections, name="list-detections"),
    path("register/", register_user, name="register-user"),
    path("token/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("token/refresh/", TokenRefreshView.as_view(), name="token_refresh")
]