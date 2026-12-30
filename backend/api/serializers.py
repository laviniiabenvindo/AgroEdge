from rest_framework import serializers
from .models import PestDetection

class PestDetectionSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField()
    farm_id = serializers.CharField(read_only=True)
    user = serializers.PrimaryKeyRelatedField(read_only=True)
    image = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        write_only=True,
    )

    class Meta:
        model = PestDetection
        fields = "__all__"

class PestDetectionMapSerializer(serializers.ModelSerializer):
    latitude = serializers.FloatField()
    longitude = serializers.FloatField()
    confidence = serializers.FloatField()

    class Meta:
        model = PestDetection
        fields = [
            "id",
            "farm_id",  
            "pest_class",
            "confidence",
            "latitude",
            "longitude",
            "image_url",
            "created_at",
        ]        