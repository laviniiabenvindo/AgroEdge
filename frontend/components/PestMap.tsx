'use client';

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';

export type PestDetection = {
  id: string;
  pest_class: string;
  confidence: number;
  latitude: number | string;
  longitude: number | string;
  created_at: string;
  image_url?: string | null;
};

const FALLBACK_CENTER: [number, number] = [-9.5565, -35.7235];

const PEST_CLASSES: Record<string, { label: string; color: string }> = {
  requeima: { label: 'Requeima', color: '#f28c28' },
  pinta_preta: { label: 'Pinta Preta', color: '#e87918' },
  mancha_bacteriana: { label: 'Mancha Bacteriana', color: '#ffad55' },
  saudavel: { label: 'Folha Saudável', color: '#c7e639' },
};

const formatClassName = (pestClass: string) =>
  PEST_CLASSES[pestClass]?.label ?? pestClass.replaceAll('_', ' ');

function getMarkerIcon(pestClass: string) {
  const color = PEST_CLASSES[pestClass]?.color ?? '#3175a5';

  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:18px;height:18px;border:2px solid white;border-radius:50%;background-color:${color};box-shadow:0 1px 5px #0008"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function MapCenterUpdater({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  const map = useMap();

  useEffect(() => {
    map.setView([latitude, longitude], map.getZoom(), { animate: false });
  }, [latitude, longitude, map]);

  return null;
}

export default function PestMap({ detections }: { detections: PestDetection[] }) {
  const validDetections = detections.flatMap((item) => {
    const latitude = Number(item.latitude);
    const longitude = Number(item.longitude);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return [];
    }

    return [{ ...item, latitude, longitude }];
  });

  const center: [number, number] =
    validDetections.length > 0
      ? [
          validDetections.reduce((sum, item) => sum + item.latitude, 0) /
            validDetections.length,
          validDetections.reduce((sum, item) => sum + item.longitude, 0) /
            validDetections.length,
        ]
      : FALLBACK_CENTER;

  return (
    <MapContainer
      center={center}
      zoom={14}
      zoomAnimation={false}
      markerZoomAnimation={false}
      fadeAnimation={false}
      scrollWheelZoom
      className="h-[65vh] min-h-[420px] w-full rounded-xl"
    >
      <MapCenterUpdater latitude={center[0]} longitude={center[1]} />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {validDetections.map((item) => (
        <Marker
          key={item.id}
          position={[item.latitude, item.longitude]}
          icon={getMarkerIcon(item.pest_class)}
        >
          <Popup>
            <div className="space-y-1 text-sm text-slate-900">
              <p className="font-semibold">
                {formatClassName(item.pest_class)}
              </p>
              <p>Confiança: {(item.confidence * 100).toFixed(1)}%</p>
              <p>
                Coordenadas: {item.latitude.toFixed(6)},{' '}
                {item.longitude.toFixed(6)}
              </p>
              <p>
                {new Date(item.created_at).toLocaleString('pt-BR')}
              </p>
              {item.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.image_url}
                  alt={item.pest_class}
                  loading="lazy"
                  className="mt-2 h-32 w-full rounded-md border border-agro-blue-700 object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              )}
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
