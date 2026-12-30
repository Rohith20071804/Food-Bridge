import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sprout } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export default function ComposterRegisterPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    area: '',
    pinCode: '',
    address: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/auth/register/composter', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      login(res.token, res.user, false);
      navigate('/composter/dashboard');
    } catch (err) {
      setError(err.message || 'Could not create composter account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <div className="card-surface p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-brand-600 text-white flex items-center justify-center">
            <Sprout className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-stone-900">Register as a Composter</h1>
            <p className="text-xs text-stone-600">
              Receive alerts when surplus food expires and collect it for composting.
            </p>
          </div>
        </div>

        {error && <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-800">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="comp-name" className="block text-sm font-semibold text-stone-800">Composter / Hub Name</label>
            <input id="comp-name" type="text" className="input-field mt-1" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="comp-email" className="block text-sm font-semibold text-stone-800">Email</label>
              <input id="comp-email" type="email" className="input-field mt-1" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label htmlFor="comp-phone" className="block text-sm font-semibold text-stone-800">Phone</label>
              <input id="comp-phone" type="tel" className="input-field mt-1" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="comp-area" className="block text-sm font-semibold text-stone-800">Area</label>
              <input id="comp-area" type="text" className="input-field mt-1" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
            </div>
            <div>
              <label htmlFor="comp-pin" className="block text-sm font-semibold text-stone-800">PIN Code</label>
              <input id="comp-pin" type="text" className="input-field mt-1" value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="comp-pass" className="block text-sm font-semibold text-stone-800">Password</label>
              <input id="comp-pass" type="password" className="input-field mt-1" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <div>
              <label htmlFor="comp-pass2" className="block text-sm font-semibold text-stone-800">Confirm Password</label>
              <input id="comp-pass2" type="password" className="input-field mt-1" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} />
            </div>
          </div>
          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? 'Creating account…' : 'Create Composter Account'}
          </button>
        </form>

        <p className="text-xs text-stone-600 text-center">
          Already registered? <Link to="/login?role=composter" className="font-semibold text-brand-700 hover:underline">Log in as Composter</Link>
        </p>
      </div>
    </div>
  );
}
