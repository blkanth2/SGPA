import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import client from '../api/client';
import Banner from '../components/Banner';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(''); setMessage(''); setSubmitting(true);
    try {
      const { data } = await client.post('/auth/reset-password', { token: params.get('token') || '', password });
      setMessage(data.message);
      setTimeout(() => navigate('/login'), 900);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not reset the password.');
    } finally { setSubmitting(false); }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-visual"><h1>Choose a new password.</h1><p>Reset your JNTU Calculator account password securely.</p></div>
      <div className="auth-form-side"><div className="auth-card card">
        <h2>Reset password</h2>
        <Banner type="error">{error}</Banner><Banner type="success">{message}</Banner>
        <form onSubmit={handleSubmit}>
          <div className="field"><label htmlFor="newPassword">New password</label><input id="newPassword" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          <button className="btn btn-primary btn-block" disabled={submitting}>{submitting ? 'Updating…' : 'Update password'}</button>
        </form>
        <p style={{ textAlign: 'center' }}><Link to="/login">Back to login</Link></p>
      </div></div>
    </div>
  );
}
