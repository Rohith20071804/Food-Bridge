import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { apiRequest } from '../../api/client';
import EmptyState from '../../components/EmptyState';

export default function NgoPhotoReviewPage() {
  const [donations, setDonations] = useState([]);
  const [approvedNgo, setApprovedNgo] = useState(true);
  const [loading, setLoading] = useState(true);
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const [reasons, setReasons] = useState({});

  const load = () => {
    setLoading(true);
    apiRequest('/api/ngo/review-queue')
      .then((res) => {
        setApprovedNgo(res.approved !== false);
        setDonations(res.donations || []);
      })
      .catch((err) => setError(err.message || 'Could not load review queue.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleReview = async (id, decision) => {
    setError('');
    setFlash('');
    try {
      const res = await apiRequest(`/api/ngo/donations/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason: reasons[id] || '' }),
      });
      setFlash(res.message);
      load();
    } catch (err) {
      setError(err.message || 'Could not submit review decision.');
    }
  };

  const handleReportFake = async (id) => {
    setError('');
    setFlash('');
    try {
      const res = await apiRequest(`/api/ngo/donations/${id}/report-fake`, {
        method: 'POST',
        body: JSON.stringify({ reason: reasons[id] || 'Flagged as fake food post during NGO photo review' }),
      });
      setFlash(res.message);
      load();
    } catch (err) {
      setError(err.message || 'Could not report fake post.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-stone-900">NGO Photo Review Queue</h1>
        <p className="mt-1 text-sm text-stone-600">
          Posts flagged by Sightengine AI detection, Google Web Detection, or uploaded from gallery wait here before volunteers are alerted.
        </p>
      </div>

      {flash && <div role="status" className="rounded-xl bg-brand-50 border border-brand-200 p-4 text-sm text-brand-800 font-medium">{flash}</div>}
      {error && <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800">{error}</div>}

      {!approvedNgo ? (
        <EmptyState
          title="NGO verification required"
          message="Your NGO must be verified by an administrator before reviewing flagged food posts."
        />
      ) : loading ? (
        <p className="text-stone-600">Loading review queue…</p>
      ) : donations.length === 0 ? (
        <EmptyState
          title="No posts waiting for review"
          message="All submitted food photos have been screened and reviewed."
        />
      ) : (
        <div className="space-y-5">
          {donations.map((d) => (
            <div key={d.id} className="card-surface p-5 sm:p-6 grid md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-4">
                {d.photoPath ? (
                  <img
                    src={d.photoPath}
                    alt={d.foodName}
                    className="w-full aspect-video object-cover rounded-xl border border-stone-300"
                  />
                ) : (
                  <div className="w-full aspect-video rounded-xl bg-stone-100 flex items-center justify-center text-xs text-stone-500">
                    No photo
                  </div>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className="px-2.5 py-0.5 rounded-full bg-brand-100 text-brand-800">
                    {d.photoSource || 'Uploaded photo'}
                  </span>
                  {d.aiScore !== null && d.aiScore !== undefined && (
                    <span className="px-2.5 py-0.5 rounded-full bg-warm-100 text-warm-800">
                      AI Score: {(d.aiScore * 100).toFixed(0)}%
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700">
                    Web Match: {d.webMatch || 'none'}
                  </span>
                </div>
              </div>

              <div className="md:col-span-8 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-500">{d.code}</span>
                  <span className="text-xs text-stone-500">Donor: {d.donor?.fullName} ({d.pickupArea})</span>
                </div>
                <h2 className="text-xl font-bold text-stone-900">
                  {d.foodName} ({d.quantity} {d.unit})
                </h2>
                <p className="text-sm text-stone-700">
                  Pickup: {d.pickupAddress} · Prepared: {new Date(d.preparedAt).toLocaleString()}
                </p>

                {d.screeningReason && (
                  <div className="rounded-xl bg-warm-50 border border-warm-500/30 p-3 text-xs text-warm-800 flex items-start gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{d.screeningReason}</span>
                  </div>
                )}

                <div>
                  <label htmlFor={`reason-${d.id}`} className="block text-xs font-semibold text-stone-700 mb-1">
                    Review note / rejection reason (optional)
                  </label>
                  <input
                    id={`reason-${d.id}`}
                    type="text"
                    className="input-field py-2 text-xs min-h-[38px]"
                    placeholder="e.g., Photo looks like a stock image or wrong food"
                    value={reasons[d.id] || ''}
                    onChange={(e) => setReasons({ ...reasons, [d.id]: e.target.value })}
                  />
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleReview(d.id, 'approve')}
                    className="btn-primary text-xs px-4 py-2 min-h-[38px]"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReview(d.id, 'reject')}
                    className="btn-danger text-xs px-4 py-2 min-h-[38px]"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReportFake(d.id)}
                    className="btn-secondary text-xs px-4 py-2 min-h-[38px]"
                  >
                    <AlertTriangle className="h-4 w-4 text-warm-600" aria-hidden="true" /> Report fake post
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
