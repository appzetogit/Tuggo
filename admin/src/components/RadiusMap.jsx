import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export default function RadiusMap({ center, radiusKm, cars, onPick }) {
  const box = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    map.current = L.map(box.current).setView([center.lat, center.lng], 11);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    map.current.on('click', (e) => pick.current(e.latlng.wrap()));
    return () => map.current.remove();
  }, []);

  useEffect(() => {
    layer.current.clearLayers();
    const point = [center.lat, center.lng];
    const circle = L.circle(point, { radius: radiusKm * 1000, color: '#4f46e5', fillOpacity: 0.08 }).addTo(layer.current);
    L.circleMarker(point, { radius: 7, color: '#4f46e5', fillOpacity: 1 }).addTo(layer.current);
    for (const car of cars) {
      L.circleMarker([car.lat, car.lng], { radius: 6, color: '#059669', fillOpacity: 0.9 })
        .bindTooltip(car.regNo)
        .addTo(layer.current);
    }
    map.current.fitBounds(circle.getBounds(), { padding: [20, 20] });
  }, [center, radiusKm, cars]);

  return <div ref={box} className="isolate h-[28rem] w-full rounded-xl border border-slate-200" />;
}
