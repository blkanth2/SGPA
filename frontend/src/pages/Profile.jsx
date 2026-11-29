import { useEffect, useState } from 'react';
import client, { assetUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';

export default function Profile() {
  const { refreshProfile } = useAuth();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  useEffect(() => {
    client.get('/profile').then(({ data }) => {
      setProfile(data);
      setForm({
        rollNumber: data.rollNumber || '',
        fullName: data.fullName || '',
        collegeName: data.collegeName || '',
        branch: data.branch || '',
        admissionYear: data.admissionYear || '',
        cgpaMethod: data.cgpaMethod || 'credit_weighted',
      });
    });
  }, []);

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const payload = { ...form };
      if (!payload.admissionYear) delete payload.admissionYear;
      await client.patch('/profile', payload);
      const updatedProfile = await refreshProfile();
      setProfile((current) => ({ ...current, ...updatedProfile }));
      setForm((current) => ({ ...current, rollNumber: updatedProfile.rollNumber }));
      setSuccess('Profile updated.');
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePhotoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const { data } = await client.post('/profile/photo', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setProfile((p) => ({ ...p, photoUrl: data.photoUrl }));
      await refreshProfile();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not upload photo.');
    } finally {
      setUploading(false);
    }
  }

  async function handlePasswordChange(e) {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');
    setPwSaving(true);
    try {
      await client.post('/profile/change-password', pwForm);
      setPwSuccess('Password updated.');
      setPwForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      setPwError(err.response?.data?.error || 'Could not change password.');
    } finally {
      setPwSaving(false);
    }
  }

  if (!profile || !form) {
    return (
      <div className="container page">
        <div className="skeleton" style={{ height: 200 }} />
      </div>
    );
  }

  const initials = (profile.fullName || '?')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="container page">
      <div className="page-header">
        <p className="eyebrow">Profile</p>
        <h1>Your profile</h1>
      </div>

      <div className="card" style={{ marginBottom: 24 }}>
        <div className="profile-header">
          <div className="photo-upload">
            {profile.photoUrl ? (
              <img src={assetUrl(profile.photoUrl)} alt="Profile" className="avatar" width={96} height={96} />
            ) : (
              <div className="avatar avatar-placeholder">{initials}</div>
            )}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange} disabled={uploading} />
            <div className="edit-badge">✎</div>
          </div>
          <div>
            <h2 style={{ margin: 0 }}>{profile.fullName}</h2>
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
              {profile.rollNumber} {profile.branch ? `· ${profile.branch}` : ''}
            </p>
            {uploading && <p style={{ fontSize: '0.8rem', color: 'var(--sky-600)' }}>Uploading photo…</p>}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Profile details</h3>
          <Banner type="error">{error}</Banner>
          <Banner type="success">{success}</Banner>
          <form onSubmit={handleSave}>
            <div className="field">
              <label htmlFor="fullName">Full name</label>
              <input id="fullName" value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="rollNumber">Roll number</label>
              <input
                id="rollNumber"
                value={form.rollNumber}
                onChange={(e) => setForm((f) => ({ ...f, rollNumber: e.target.value }))}
                placeholder="e.g. 21A91A0501"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={20}
                required
              />
              <div className="hint">Use 6–20 letters or numbers.</div>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="collegeName">College</label>
                <input id="collegeName" value={form.collegeName} onChange={(e) => setForm((f) => ({ ...f, collegeName: e.target.value }))} />
              </div>
              <div className="field">
                <label htmlFor="branch">Branch</label>
                <input id="branch" value={form.branch} onChange={(e) => setForm((f) => ({ ...f, branch: e.target.value }))} />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="admissionYear">Admission year</label>
                <input
                  id="admissionYear"
                  type="number"
                  value={form.admissionYear}
                  onChange={(e) => setForm((f) => ({ ...f, admissionYear: e.target.value }))}
                />
              </div>
              <div className="field">
                <label htmlFor="cgpaMethod">CGPA calculation method</label>
                <select
                  id="cgpaMethod"
                  value={form.cgpaMethod}
                  onChange={(e) => setForm((f) => ({ ...f, cgpaMethod: e.target.value }))}
                >
                  <option value="credit_weighted">Credit-weighted (JNTU standard)</option>
                  <option value="sgpa_average">Average of SGPAs</option>
                </select>
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </form>
        </div>

        <div className="card">
          <h3>Change password</h3>
          <Banner type="error">{pwError}</Banner>
          <Banner type="success">{pwSuccess}</Banner>
          <form onSubmit={handlePasswordChange}>
            <div className="field">
              <label htmlFor="currentPassword">Current password</label>
              <input
                id="currentPassword"
                type="password"
                autoComplete="current-password"
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="newPassword">New password</label>
              <input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                value={pwForm.newPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
                required
              />
              <div className="hint">At least 8 characters, with an uppercase, lowercase and a number.</div>
            </div>
            <button type="submit" className="btn btn-outline" disabled={pwSaving}>
              {pwSaving ? 'Updating…' : 'Update password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
