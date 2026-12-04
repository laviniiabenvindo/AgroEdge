import uuid
from django.conf import settings
from django.db import models

class PestDetection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    
    farm_id = models.CharField(max_length=150, db_index=True)
    
    pest_class = models.CharField(max_length=100)
    confidence = models.FloatField()
    
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    
   
    image = models.ImageField(upload_to='detections/', null=True, blank=True)
    image_url = models.URLField(max_length=500, null=True, blank=True)
    
    created_at = models.DateTimeField() 
    updated_at = models.DateTimeField(auto_now=True)
    is_active = models.BooleanField(default=True)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="detections",
        null=True,
        blank=True,
    )

    class Meta:
        db_table = 'pest_detections'
        indexes = [
            models.Index(fields=['farm_id', 'is_active']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"{self.pest_class} ({self.id})"