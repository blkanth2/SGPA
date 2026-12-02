import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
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
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="identifier">Roll number or email</label>
              <input
                id="identifier"
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Logging in…' : 'Log in'}
            </button>
          </form>
          <p style={{ marginTop: 18, textAlign: 'center', fontSize: '0.9rem' }}>
            New here? <Link to="/register">Create an account</Link>
          </p>
          <p style={{ marginTop: 8, textAlign: 'center', fontSize: '0.9rem' }}>
            <Link to="/reset-password">Forgot your password?</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
