import { useEffect, useRef, useState } from 'react';

// Key build ke waqt admin/.env se aati hai; browser me dikhti hai, isliye Google Cloud me website restriction zaroori
const KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
let loading;

function loadGoogleMaps() {
  loading ??= new Promise((resolve, reject) => {
    if (!KEY) return reject(new Error('Google Maps key is not set (VITE_GOOGLE_MAPS_API_KEY).'));
    window.onGoogleMapsReady = () => resolve(window.google.maps);
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&loading=async&callback=onGoogleMapsReady`;
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error('Google Maps could not load. Check your internet connection and reload.'));
    };
    document.head.append(script);
  });
  return loading;
}

export default function RadiusMap({ center, radiusKm, cars, onPick }) {
  const box = useRef(null);
  const [google, setGoogle] = useState(null); // { maps, map }
  const [error, setError] = useState('');
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    let active = true;
    // Key galat/restricted ya billing band ho to Google ye function bulata hai
    window.gm_authFailure = () =>
      setError('Google rejected the Maps key. Check billing, the Maps JavaScript API and website restrictions.');
    loadGoogleMaps()
      .then(async (maps) => {
        await Promise.all(['maps', 'marker', 'core'].map((name) => maps.importLibrary(name)));
        if (!active) return;
        const map = new maps.Map(box.current, {
          center,
          zoom: 11,
          streetViewControl: false,
          mapTypeControl: false,
          clickableIcons: false,
        });
        map.addListener('click', (e) => pick.current(e.latLng.toJSON()));
        setGoogle({ maps, map });
      })
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!google) return undefined;
    const { maps, map } = google;
    const dot = (position, color, scale, title) =>
      new maps.Marker({
        map,
        position,
        title,
        clickable: Boolean(title),
        icon: { path: maps.SymbolPath.CIRCLE, scale, fillColor: color, fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 2 },
      });
    const circle = new maps.Circle({
      map,
      center,
      radius: radiusKm * 1000,
      clickable: false,
      strokeColor: '#4f46e5',
      strokeWeight: 2,
      fillColor: '#4f46e5',
      fillOpacity: 0.08,
    });
    const overlays = [
      circle,
      dot(center, '#4f46e5', 8),
      ...cars.map((car) => dot({ lat: car.lat, lng: car.lng }, '#059669', 7, car.regNo)),
    ];
    map.fitBounds(circle.getBounds(), 20);
    return () => overlays.forEach((overlay) => overlay.setMap(null));
  }, [google, center, radiusKm, cars]);

  return (
    <>
      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      <div ref={box} className="isolate h-[28rem] w-full rounded-xl border border-slate-200" />
    </>
  );
}
