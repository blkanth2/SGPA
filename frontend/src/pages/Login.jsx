import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';
import client from '../api/client';

export default function Login() {
  const { login, loginWithOtp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState('password');
  const [forgotEmail, setForgotEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [notice, setNotice] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await login(identifier, password);
      const dest = location.state?.from?.pathname || '/dashboard';
      navigate(dest, { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'Could not log in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgot(e) {
    e.preventDefault(); setError(''); setNotice(''); setSubmitting(true);
    try { const { data } = await client.post('/auth/forgot-password', { email: forgotEmail }); setNotice(data.message); }
    catch (err) { setError(err.response?.data?.error || 'Could not send the reset link.'); }
    finally { setSubmitting(false); }
  }

  async function requestOtp() {
    setError(''); setNotice(''); setSubmitting(true);
    try { const { data } = await client.post('/auth/otp/request', { phoneNumber: identifier }); setNotice(data.message); }
    catch (err) { setError(err.response?.data?.error || 'Could not send OTP.'); }
    finally { setSubmitting(false); }
  }

  async function verifyOtp() {
    setError(''); setSubmitting(true);
    try { await loginWithOtp(identifier, otp); navigate('/dashboard', { replace: true }); }
    catch (err) { setError(err.response?.data?.error || 'Could not verify OTP.'); }
    finally { setSubmitting(false); }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-visual">
        <h1>Welcome back.</h1>
        <p>Log in to pick up right where you left off — your saved semesters and CGPA are waiting.</p>
      </div>
      <div className="auth-form-side">
        <div className="auth-card card">
          <h2>Log in</h2>
          <Banner type="error">{error}</Banner>
          <Banner type="success">{notice}</Banner>
          {mode === 'forgot' ? (
            <form onSubmit={handleForgot}>
              <div className="field"><label htmlFor="forgotEmail">Email</label><input id="forgotEmail" type="email" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} required /></div>
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>{submitting ? 'Sending…' : 'Send reset link'}</button>
              <button type="button" className="btn btn-ghost btn-block" onClick={() => setMode('password')}>Back to login</button>
            </form>
          ) : (
          <form onSubmit={mode === 'otp' && otp ? (e) => { e.preventDefault(); verifyOtp(); } : handleSubmit}>
            <div className="field">
              <label htmlFor="identifier">{mode === 'otp' ? 'Mobile number' : 'Roll number or email'}</label>
              <input
                id="identifier"
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </div>
            {mode === 'password' && <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>}
            {mode === 'otp' && otp && <div className="field"><label htmlFor="otp">OTP</label><input id="otp" inputMode="numeric" value={otp} onChange={(e) => setOtp(e.target.value)} required /></div>}
            {mode === 'otp' && !otp ? <button type="button" className="btn btn-primary btn-block" onClick={requestOtp} disabled={submitting}>Send OTP</button> : <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>{submitting ? 'Logging in…' : 'Log in'}</button>}
            {mode === 'password' && <button type="button" className="btn btn-ghost btn-block" onClick={() => setMode('forgot')}>Forgot password?</button>}
            {mode === 'password' && <button type="button" className="btn btn-ghost btn-block" onClick={() => setMode('otp')}>Log in with mobile OTP</button>}
          </form>
          )}
          <p style={{ marginTop: 18, textAlign: 'center', fontSize: '0.9rem' }}>
            New here? <Link to="/register">Create an account</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
