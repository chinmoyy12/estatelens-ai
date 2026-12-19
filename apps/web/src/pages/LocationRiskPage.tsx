import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Map as MaplibreMap, Marker, Popup, setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

setWorkerUrl(maplibreWorkerUrl);
import { CloudRain, Compass, MapPin, ShieldAlert } from 'lucide-react';
import { apiClient } from '../lib/client';

const CITIES = [
  { name: 'Paris', lat: 48.8566, lon: 2.3522 },
  { name: 'Lyon', lat: 45.7640, lon: 4.8357 },
  { name: 'Bordeaux', lat: 44.8378, lon: -0.5792 },
  { name: 'Nice', lat: 43.7102, lon: 7.2620 },
  { name: 'New York', lat: 40.7128, lon: -74.0060 },
  { name: 'Singapore', lat: 1.3521, lon: 103.8198 },
  { name: 'Guwahati', lat: 26.1445, lon: 91.7362 },
  { name: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
  { name: 'Mumbai', lat: 19.0760, lon: 72.8777 },
];

export function LocationRiskPage() {
  const [city, setCity] = useState('Paris');
  const [customLat, setCustomLat] = useState('');
  const [customLon, setCustomLon] = useState('');
  const [activeCoords, setActiveCoords] = useState<{ lat: number; lon: number } | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MaplibreMap | null>(null);

  const presetMeta = CITIES.find((c) => c.name === city) || CITIES[0];
  const cityMeta = activeCoords || { lat: presetMeta.lat, lon: presetMeta.lon };

  const pois = useQuery({
    queryKey: ['geo-pois', city, cityMeta.lat, cityMeta.lon],
    queryFn: () => apiClient.getGeospatialPois({ city, latitude: cityMeta.lat, longitude: cityMeta.lon }),
  });

  const heatmap = useQuery({
    queryKey: ['geo-heatmap', city],
    queryFn: () => apiClient.getGeospatialHeatmap(city),
  });

  const climate = useQuery({
    queryKey: ['climate-profile', city, cityMeta.lat, cityMeta.lon],
    queryFn: () => apiClient.getClimateProfile({ city, latitude: cityMeta.lat, longitude: cityMeta.lon }),
  });

  const applyCustomCoords = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(customLat);
    const lon = Number(customLon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      setActiveCoords({ lat, lon });
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = new MaplibreMap({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors',
          },
        },
        layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
      },
      center: [cityMeta.lon, cityMeta.lat],
      zoom: 12,
    });

    new Marker({ color: '#102A43' })
      .setLngLat([cityMeta.lon, cityMeta.lat])
      .setPopup(new Popup().setText(`${city} Analysis Anchor`))
      .addTo(map);

    map.on('load', () => {
      const hmFeatures = heatmap.data?.features || [];
      if (hmFeatures.length > 0) {
        map.addSource('ppsf-grid', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: hmFeatures },
        });
        map.addLayer({
          id: 'ppsf-circles',
          type: 'circle',
          source: 'ppsf-grid',
          paint: {
            'circle-radius': 8,
            'circle-color': [
              'interpolate',
              ['linear'],
              ['get', 'median_ppsf_usd'],
              200,
              '#14B8A6',
              700,
              '#F59E0B',
              1400,
              '#E11D48',
            ],
            'circle-opacity': 0.72,
            'circle-stroke-width': 1,
            'circle-stroke-color': '#ffffff',
          },
        });
      }
      const poiList = pois.data?.pois || [];
      poiList.slice(0, 18).forEach((p: Record<string, any>) => {
        new Marker({ color: '#0F766E', scale: 0.7 })
          .setLngLat([p.longitude, p.latitude])
          .setPopup(new Popup().setText(`${p.name} (${p.category}, ${p.distance_m}m)`))
          .addTo(map);
      });
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [city, cityMeta.lat, cityMeta.lon, heatmap.data, pois.data]);

  const env = climate.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Geospatial Digital Twin & Climate Risk</h1>
          <p className="text-sm text-slate-500">
            Interactive MapLibre GL map with verified spatial PPSF grids, live OpenStreetMap POIs, and Open-Meteo environmental telemetry.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setActiveCoords(null);
            }}
            aria-label="Select Geospatial Market"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
          >
            {CITIES.map((c) => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
          </select>
          <form onSubmit={applyCustomCoords} className="flex items-center gap-1.5 text-xs">
            <input
              type="number"
              step="any"
              placeholder="Lat"
              aria-label="Custom Latitude"
              value={customLat}
              onChange={(e) => setCustomLat(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="number"
              step="any"
              placeholder="Lon"
              aria-label="Custom Longitude"
              value={customLon}
              onChange={(e) => setCustomLon(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#102A43] px-3 py-2 font-semibold text-white hover:bg-[#1E3A5F]"
            >
              Locate
            </button>
          </form>
        </div>
      </div>

      {/* Interactive MapLibre Map */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div ref={mapContainerRef} className="h-[420px] w-full" />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800">
          <span>
            Spatial Heatmap Cells: {heatmap.data?.cell_count ?? 0} (minimum 5 verified transactions/cell;{' '}
            {heatmap.data?.status === 'insufficient_geocoded_records' ? 'coordinates unavailable for this market' : 'Geo-DVF WGS-84'})
          </span>
          <span>Live POIs: {pois.data?.pois?.length ?? 0} ({pois.data?.source || 'OSM Overpass'})</span>
        </div>
      </div>

      {/* OSM Neighborhood Amenities + Climate Risk Dashboard */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-teal-600" />
            <h2 className="font-display text-base font-bold">Neighborhood Amenity Density (1.5 km)</h2>
          </div>
          <p className="text-xs text-slate-500">Retrieved live from OpenStreetMap Overpass API</p>

          <div className="mt-4 grid grid-cols-5 gap-2 text-center text-xs">
            {Object.entries(pois.data?.counts || {}).map(([k, v]) => (
              <div key={k} className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800">
                <p className="capitalize text-slate-500">{k}</p>
                <p className="mt-1 text-lg font-bold">{String(v)}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 max-h-52 overflow-y-auto text-xs">
            {(pois.data?.pois || []).slice(0, 12).map((p: Record<string, any>) => (
              <div key={p.id} className="flex items-center justify-between border-b border-slate-100 py-2 dark:border-slate-800">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-teal-600" />
                  <strong>{p.name}</strong>
                  <span className="text-slate-400 capitalize">({p.category})</span>
                </span>
                <span className="font-medium">{p.distance_m} m</span>
              </div>
            ))}
            {pois.data?.status === 'unavailable' && (
              <p className="text-amber-700">Live Overpass query temporarily unavailable: {pois.data.error}</p>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CloudRain className="h-5 w-5 text-teal-600" />
              <h2 className="font-display text-base font-bold">Climate & Environmental Telemetry</h2>
            </div>
            {env?.transparent_composite_exposure_score != null && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold dark:bg-slate-800">
                Exposure Index: {env.transparent_composite_exposure_score}/100
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Source: Open-Meteo Forecast, Copernicus CAMS Air Quality & GloFAS River Flood APIs ({env?.coordinate_precision})
          </p>

          <div className="mt-4 space-y-2.5 text-xs">
            {(env?.indicators || []).map((ind: Record<string, any>) => (
              <div key={ind.id} className="flex items-start justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <div>
                  <p className="font-semibold">{ind.name}</p>
                  <p className="text-slate-600 dark:text-slate-300">{ind.value}</p>
                  <p className="text-[10px] text-slate-400">{ind.source} · {ind.horizon}</p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    ind.risk_level === 'Low'
                      ? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                      : 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  }`}
                >
                  {ind.risk_level}
                </span>
              </div>
            ))}
          </div>

          {env?.climate_scenarios && (
            <div className="mt-4 space-y-1.5 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="h-3.5 w-3.5 text-teal-600" /> Scenario Context (Non-Deterministic)
              </div>
              {env.climate_scenarios.map((s: Record<string, any>) => (
                <p key={s.scenario}>• <strong>{s.scenario} ({s.horizon}):</strong> {s.note}</p>
              ))}
              <p className="text-[10px] text-slate-400">{env.score_methodology}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
