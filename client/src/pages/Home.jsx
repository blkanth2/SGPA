import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Home() {
  const { user } = useAuth();

  return (
    <div className="container page">
      <section className="hero">
        <div className="hero-copy">
          <p className="page-header eyebrow">Free · Multi-user · All JNTU regulations</p>
          <h1>Your SGPA & CGPA, calculated the way JNTU actually grades it.</h1>
          <p className="hero-description">
            Works with R16, R19, R20, R23, R24, R25 — and any future regulation, since grading rules live in
            data, not code. Save every semester, track your CGPA as it grows, and download a clean
            grade card PDF whenever you need one.
          </p>
          <div className="hero-actions">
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

        <article className="hero-photo-card">
          <img
            className="hero-photo-image"
            src="/graduation-celebration.webp"
            alt="Graduates celebrating together with their caps raised"
          />
          <div className="hero-photo-overlay" />
          <div className="hero-photo-badge">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m2 9 10-5 10 5-10 5L2 9Z" />
              <path d="M6 11v5c3.5 2.5 8.5 2.5 12 0v-5M22 9v6" />
            </svg>
            <span>YOUR JNTU JOURNEY</span>
          </div>
          <div className="hero-photo-copy">
            <p className="hero-photo-kicker">Every semester. Every milestone.</p>
            <h2>Your hard work is taking you somewhere.</h2>
            <p>Keep track of the progress behind every achievement.</p>
          </div>
        </article>
      </section>

      <section className="home-features" aria-labelledby="home-features-title">
        <div className="hero-card">
          <div className="home-features-heading">
            <div>
              <p>Made for your academic journey</p>
              <h2 id="home-features-title">What you get</h2>
            </div>
            <span className="home-features-mark" aria-hidden="true">✓</span>
          </div>
          <ul className="feature-list">
            <li><span className="dot">✓</span> Regulation-aware SGPA calculator (R16–R25+)</li>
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
