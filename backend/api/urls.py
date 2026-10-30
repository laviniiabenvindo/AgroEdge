from django.urls import path
from .views import OfflineSyncView

urlpatterns = [
    path('sync/', OfflineSyncView.as_view(), name='offline-sync'),
]