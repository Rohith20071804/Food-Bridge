import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  Recycle,
  Sprout,
  Truck,
} from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import EmptyState from '../../components/EmptyState';
import RouteMap from '../../components/RouteMap';

export default function ComposterDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState({
    composterCoords: null,
    availableBatches: [],
    myBatches: [],
    notifications: [],
    summary: { availableCount: 0, claimedCount: 0, collectedCount: 0, totalKgCollected: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const [liveCoords, setLiveCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [selectedBatch, setSelectedBatch] = useState(null);

  const load = (customCoords = liveCoords) => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (customCoords?.lat != null && customCoords?.lng != null) {
      qs.set('lat', String(customCoords.lat));
      qs.set('lng', String(customCoords.lng));
    }
    const q = qs.toString() ? `?${qs.toString()}` : '';
    apiRequest(`/api/composting/composter/dashboard${q}`)
      .then((res) => setData(res))
      .catch((err) => setError(err.message || 'Could not load composter dashboard.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleUseLiveGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS is not supported by your browser.');
      return;
    }
    setGpsStatus('Detecting your live GPS location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setLiveCoords(next);
        setGpsStatus(`Live GPS: ${next.lat}, ${next.lng}`);
        load(next);
      },
      () => setGpsStatus('Could not access GPS. Using your registered area coordinates.')
    );
  };

  const handleClaim = async (id) => {
    setError('');
    setFlash('');
    try {
      const res = await apiRequest(`/api/composting/${id}/claim`, { method: 'POST' });
      setFlash(res.message);
      load();
    } catch (err) {
      setError(err.message || 'Could not claim batch.');
    }
  };

  const handleCollect = async (id) => {
    setError('');
    setFlash('');
    try {
      const res = await apiRequest(`/api/composting/${id}/collect`, { method: 'POST' });
      setFlash(res.message);
      load();
    } catch (err) {
      setError(err.message || 'Could not mark batch collected.');
    }
  };

  const originLat = liveCoords?.lat ?? data.composterCoords?.lat ?? 12.9784;
  const originLng = liveCoords?.lng ?? data.composterCoords?.lng ?? 77.6408;

  const googleMapsUrl = (b) => {
    if (b.latitude != null && b.longitude != null) {
      return `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${b.latitude},${b.longitude}&travelmode=driving`;
    }
    return `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${encodeURIComponent(b.area)}&travelmode=driving`;
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-100 px-3 py-1 text-xs font-semibold text-brand-800 mb-2">
            <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
            Composter Portal
          </div>
          <h1 className="text-3xl font-bold text-stone-900">
            Welcome, {user?.fullName || 'Composter'}
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Get notified when surplus food expires before pickup, view distance to each pickup, and navigate via Google Maps.
          </p>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <button type="button" onClick={handleUseLiveGps} className="btn-secondary text-xs py-2 px-3.5 min-h-[38px]">
            <Navigation className="h-4 w-4 text-brand-600" aria-hidden="true" />
            Use My Live GPS
          </button>
          {gpsStatus && <span className="text-xs text-brand-700 font-medium">{gpsStatus}</span>}
        </div>
      </div>

      {flash && <div role="status" className="rounded-xl bg-brand-50 border border-brand-200 p-4 text-sm text-brand-800 font-medium">{flash}</div>}
      {error && <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800">{error}</div>}

      {data.notifications?.filter((n) => !n.isRead).length > 0 && (
        <div className="rounded-xl bg-warm-50 border border-warm-200 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-warm-900">
              Expired Food Pickup Alerts ({data.notifications.filter((n) => !n.isRead).length} new)
            </span>
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/notifications/read-all', { method: 'POST' });
                setData((prev) => ({
                  ...prev,
                  notifications: (prev.notifications || []).map((n) => ({ ...n, isRead: true })),
                }));
              }}
              className="text-xs font-semibold text-warm-800 hover:underline"
            >
              Mark all read
            </button>
          </div>
          <ul className="space-y-1 text-xs text-warm-900">
            {data.notifications
              .filter((n) => !n.isRead)
              .map((n) => (
                <li key={n.id}>
                  <span className="font-semibold">{n.title}:</span> {n.message}
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* Summary metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-5">
          <div className="text-2xl font-bold text-warm-600">{data.summary.availableCount}</div>
          <div className="text-xs text-stone-500 mt-1">Expired / Ready for Pickup</div>
        </div>
        <div className="card-surface p-5">
          <div className="text-2xl font-bold text-brand-600">{data.summary.claimedCount}</div>
          <div className="text-xs text-stone-500 mt-1">Accepted by You</div>
        </div>
        <div className="card-surface p-5">
          <div className="text-2xl font-bold text-brand-700">{data.summary.collectedCount}</div>
          <div className="text-xs text-stone-500 mt-1">Batches Collected</div>
        </div>
        <div className="card-surface p-5">
          <div className="text-2xl font-bold text-stone-900">{data.summary.totalKgCollected} kg</div>
          <div className="text-xs text-stone-500 mt-1">Total Composted</div>
        </div>
      </div>

      {selectedBatch && (
        <div className="card-surface p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                Route to {selectedBatch.batchCode} ({selectedBatch.area})
              </h2>
              <p className="text-xs text-stone-600">
                Showing live distance &amp; ETA from {liveCoords ? 'your live GPS' : 'your registered area'} to the expired food location.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={googleMapsUrl(selectedBatch)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-warm text-xs px-3 py-1.5 min-h-[34px]"
              >
                Open in Google Maps <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => setSelectedBatch(null)}
                className="btn-secondary text-xs px-3 py-1.5 min-h-[34px]"
              >
                Close Map
              </button>
            </div>
          </div>

          <RouteMap
            userLat={originLat}
            userLng={originLng}
            pickupLat={selectedBatch.latitude}
            pickupLng={selectedBatch.longitude}
            userLabel={liveCoords ? 'Your Live GPS' : (user?.fullName || 'Composter')}
            pickupLabel={`${selectedBatch.batchCode} (${selectedBatch.area})`}
            heightClass="h-80"
          />
        </div>
      )}

      {/* Expired & Available Batches */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-stone-900 flex items-center gap-2">
          <Recycle className="h-5 w-5 text-brand-600" aria-hidden="true" />
          Expired Food &amp; Compost Batches Available for Collection
        </h2>

        {loading ? (
          <p className="text-stone-600">Loading available batches…</p>
        ) : data.availableBatches.length === 0 ? (
          <EmptyState
            title="No expired batches waiting"
            message="When available food expires before pickup or donors log food waste, it will appear here for collection."
          />
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {data.availableBatches.map((b) => (
              <div key={b.id} className="card-surface p-5 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-stone-500">{b.batchCode}</span>
                    <div className="flex items-center gap-1.5">
                      {b.distanceKm !== null && b.distanceKm !== undefined && (
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-brand-100 text-brand-800">
                          {b.distanceKm} km away
                        </span>
                      )}
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-warm-100 text-warm-800">
                        {b.status}
                      </span>
                    </div>
                  </div>
                  <h3 className="text-base font-bold text-stone-900">{b.foodDescription}</h3>
                  <p className="text-xs text-stone-700 font-semibold">
                    Estimated Weight: {b.weightKg} kg · {b.method}
                  </p>
                  <p className="text-xs text-stone-600 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                    Area: {b.area}
                  </p>
                  <p className="text-xs text-stone-600 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                    Contact: {b.contactName} ({b.contactPhone})
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleClaim(b.id)}
                    className="btn-primary flex-1 text-xs py-2"
                  >
                    <Truck className="h-4 w-4" aria-hidden="true" /> Accept Pickup
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBatch(b)}
                    className="btn-secondary text-xs px-3 py-2"
                  >
                    <Navigation className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                    Show Distance
                  </button>
                  <a
                    href={googleMapsUrl(b)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary text-xs px-3 py-2"
                  >
                    Google Maps <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* My Claimed & Collected Batches */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-stone-900">My Composting Pickups</h2>
        {data.myBatches.length === 0 ? (
          <p className="text-sm text-stone-600">You have not claimed any batches yet.</p>
        ) : (
          <div className="space-y-3">
            {data.myBatches.map((b) => (
              <div key={b.id} className="card-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-stone-500">{b.batchCode}</span>
                    {b.distanceKm !== null && b.distanceKm !== undefined && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-brand-100 text-brand-800">
                        {b.distanceKm} km away
                      </span>
                    )}
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-warm-100 text-warm-800">
                      {b.status}
                    </span>
                  </div>
                  <div className="font-bold text-sm text-stone-900 mt-1">
                    {b.foodDescription} ({b.weightKg} kg)
                  </div>
                  <div className="text-xs text-stone-600 mt-0.5">
                    {b.area} · Contact: {b.contactName} ({b.contactPhone})
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedBatch(b)}
                    className="btn-secondary text-xs px-3 py-2 min-h-[38px]"
                  >
                    <Navigation className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                    Route Map
                  </button>
                  <a
                    href={googleMapsUrl(b)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary text-xs px-3 py-2 min-h-[38px]"
                  >
                    Google Maps <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  {b.status !== 'Collected for Composting' ? (
                    <button
                      type="button"
                      onClick={() => handleCollect(b.id)}
                      className="btn-warm text-xs px-4 py-2 min-h-[38px]"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Mark Collected
                    </button>
                  ) : (
                    <span className="text-xs font-semibold text-brand-700">
                      ✓ Collected {b.collectedAt ? new Date(b.collectedAt).toLocaleString() : ''}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
