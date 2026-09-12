import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRegulations } from '../hooks/useRegulations';
import Banner from '../components/Banner';

const initialForm = {
  rollNumber: '',
  fullName: '',
  email: '',
  phoneNumber: '',
  password: '',
  collegeName: '',
  branch: '',
  admissionYear: '',
  regulationCode: '',
};

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const { regulations } = useRegulations();
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setSubmitting(true);
    try {
      const payload = { ...form };
      if (!payload.admissionYear) delete payload.admissionYear;
      if (!payload.regulationCode) delete payload.regulationCode;
      await register(payload);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const data = err.response?.data;
      if (data?.details) {
        const map = {};
        data.details.forEach((d) => { map[d.path] = d.message; });
        setFieldErrors(map);
        setError('Please fix the highlighted fields.');
      } else {
        setError(data?.error || 'Registration failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-visual">
        <h1>Create your free account.</h1>
        <p>
          Just your roll number, name, email and a password. Photo and college details are optional
          and can be added anytime from your profile.
        </p>
      </div>
      <div className="auth-form-side">
        <div className="auth-card card">
          <h2>Create account</h2>
          <Banner type="error">{error}</Banner>
          <form onSubmit={handleSubmit}>
            <div className="field-row">
              <div className="field">
                <label htmlFor="rollNumber">Roll number</label>
                <input
                  id="rollNumber"
                  value={form.rollNumber}
                  onChange={(e) => update('rollNumber', e.target.value)}
                  placeholder="e.g. 21A91A0501"
                  required
                />
                {fieldErrors.rollNumber && <div className="error">{fieldErrors.rollNumber}</div>}
              </div>
              <div className="field">
                <label htmlFor="fullName">Full name</label>
                <input id="fullName" value={form.fullName} onChange={(e) => update('fullName', e.target.value)} required />
                {fieldErrors.fullName && <div className="error">{fieldErrors.fullName}</div>}
              </div>
            </div>

            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                required
              />
              {fieldErrors.email && <div className="error">{fieldErrors.email}</div>}
            </div>

            <div className="field">
              <label htmlFor="phoneNumber">Mobile number (for OTP login)</label>
              <input id="phoneNumber" type="tel" value={form.phoneNumber} onChange={(e) => update('phoneNumber', e.target.value)} placeholder="e.g. +919876543210" />
              {fieldErrors.phoneNumber && <div className="error">{fieldErrors.phoneNumber}</div>}
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                required
              />
              <div className="hint">At least 8 characters, with an uppercase letter, a lowercase letter, and a number.</div>
              {fieldErrors.password && <div className="error">{fieldErrors.password}</div>}
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="collegeName">College (optional)</label>
                <input id="collegeName" value={form.collegeName} onChange={(e) => update('collegeName', e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="branch">Branch (optional)</label>
                <input id="branch" value={form.branch} onChange={(e) => update('branch', e.target.value)} placeholder="e.g. CSE" />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="admissionYear">Admission year (optional)</label>
                <input
                  id="admissionYear"
                  type="number"
                  value={form.admissionYear}
                  onChange={(e) => update('admissionYear', e.target.value)}
                  placeholder="e.g. 2021"
                />
              </div>
              <div className="field">
                <label htmlFor="regulationCode">Regulation (optional)</label>
                <select id="regulationCode" value={form.regulationCode} onChange={(e) => update('regulationCode', e.target.value)}>
                  <option value="">Choose later</option>
                  {regulations.map((r) => (
                    <option key={r.code} value={r.code}>{r.display_name}</option>
                  ))}
                </select>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Creating account…' : 'Create account'}
            </button>
          </form>
          <p style={{ marginTop: 18, textAlign: 'center', fontSize: '0.9rem' }}>
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
