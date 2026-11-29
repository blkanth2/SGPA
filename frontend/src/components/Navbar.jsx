import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  const links = user
    ? [
        { to: '/question-papers', label: 'P.Q' },
        { to: '/notes', label: 'Notes' },
        { to: '/dashboard', label: 'Dashboard' },
        { to: '/calculator', label: 'SGPA Calculator' },
        { to: '/semesters', label: 'My Semesters' },
        { to: '/profile', label: 'Profile' },
      ]
    : [
        { to: '/calculator', label: 'SGPA Calculator' },
        { to: '/login', label: 'Log in' },
        { to: '/register', label: 'Create account' },
      ];

  return (
    <header className="top-nav">
      <div className="top-nav-inner">
        <NavLink to="/" className="brand" onClick={() => setOpen(false)}>
          <img className="brand-mark" src="/university-logo.png" alt="JNTU university logo" />
          JNTU Calculator
        </NavLink>

        <button
          className="btn btn-ghost btn-icon nav-toggle"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle menu"
        >
          {open ? '✕' : '☰'}
        </button>

        <nav className={`nav-links ${open ? 'open' : ''}`}>
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setOpen(false)}
            >
              {l.label}
            </NavLink>
          ))}
          {user && (
            <button className="btn btn-outline btn-sm" onClick={handleLogout} style={{ marginTop: 8 }}>
              Log out
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
