import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Home() {
  const { user } = useAuth();

  return (
    <div className="container page">
      <section className="hero">
        <div>
          <p className="page-header eyebrow">Free · Multi-user · All JNTU regulations</p>
          <h1>Your SGPA & CGPA, calculated the way JNTU actually grades it.</h1>
          <p style={{ fontSize: '1.05rem', color: 'var(--ink-700)' }}>
            Works with R16, R19, R20, R23 — and any future regulation, since grading rules live in
            data, not code. Save every semester, track your CGPA as it grows, and download a clean
            grade card PDF whenever you need one.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 24 }}>
            {user ? (
              <Link to="/dashboard" className="btn btn-primary">Go to Dashboard</Link>
            ) : (
              <>
                <Link to="/register" className="btn btn-primary">Create free account</Link>
                <Link to="/calculator" className="btn btn-outline">Try the calculator</Link>
              </>
            )}
          </div>
        </div>

        <div className="hero-card">
          <h3 style={{ color: '#fff' }}>What you get</h3>
          <ul className="feature-list">
            <li><span className="dot">✓</span> Regulation-aware SGPA calculator (R16–R23+)</li>
            <li><span className="dot">✓</span> Save semesters and auto-track CGPA</li>
            <li><span className="dot">✓</span> Choose credit-weighted or SGPA-average CGPA</li>
            <li><span className="dot">✓</span> Downloadable, original-design grade card PDFs</li>
            <li><span className="dot">✓</span> Secure account with your own private data</li>
            <li><span className="dot">✓</span> Works great on phone and desktop</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
