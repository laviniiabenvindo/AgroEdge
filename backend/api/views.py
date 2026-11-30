from rest_framework.views import APIView
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status
from django.db import transaction
from .models import PestDetection
from .serializers import PestDetectionSerializer
from django.http import JsonResponse
from .serializers import PestDetectionMapSerializer

class OfflineSyncView(APIView):
    
    def post(self, request):
        data_list = request.data if isinstance(request.data, list) else [request.data]
        synced_ids = []
        errors = []
        with transaction.atomic():
            for item in data_list:
                serializer = PestDetectionSerializer(data=item)
                
                if serializer.is_valid():
                    validated_data = serializer.validated_data
                    detection_id = validated_data.pop('id')
                    
                    obj, created = PestDetection.objects.update_or_create(
                        id=detection_id,
                        defaults=validated_data
                    )
                    synced_ids.append(str(obj.id))
                else:
                    errors.append({"id": item.get("id"), "errors": serializer.errors})
        if errors:
            return Response({"synced": synced_ids, "errors": errors}, status=status.HTTP_207_MULTI_STATUS)
            
        return Response({"synced": synced_ids}, status=status.HTTP_200_OK)

def health_check(request):
    return JsonResponse({"status": "ok"})

@api_view(["GET"])
def list_detections(request):
    queryset = PestDetection.objects.filter(
        is_active=True,
        latitude__isnull=False,
        longitude__isnull=False,
    ).order_by("-created_at")

    pest_class = request.query_params.get("pest_class")
    if pest_class and pest_class != "all":
        queryset = queryset.filter(pest_class=pest_class)

    serializer = PestDetectionMapSerializer(queryset, many=True)
    return Response(serializer.data)
