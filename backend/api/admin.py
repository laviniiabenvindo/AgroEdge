from django.contrib import admin
from .models import PestDetection

@admin.register(PestDetection)
class PestDetectionAdmin(admin.ModelAdmin):
    list_display = ("id", "pest_class", "confidence", "latitude", "longitude", "created_at")
    list_filter = ("pest_class", "is_active")