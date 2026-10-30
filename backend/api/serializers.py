from rest_framework import serializers
from .models import PestDetection

class PestDetectionSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField()

    class Meta:
        model = PestDetection
        fields = '__all__'