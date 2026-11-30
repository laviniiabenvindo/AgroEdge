from django.urls import path
from .views import OfflineSyncView
from .views import health_check

urlpatterns = [
    path('sync/', OfflineSyncView.as_view(), name='offline-sync'),
    path("health/", health_check, name="health-check"),
]