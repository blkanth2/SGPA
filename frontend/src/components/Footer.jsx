import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Footer() {
  const { user } = useAuth();

  return (
    <footer className="site-footer">
      <div className={`container site-footer-inner${user?.isAdmin ? ' has-admin' : ''}`}>
        {user?.isAdmin && (
          <Link className="site-footer-admin" to="/memory-address">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="6" y="6" width="12" height="12" rx="2" />
              <path d="M9 10h6M9 14h6M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4" />
            </svg>
            <span>MEMORY ADDRESS</span>
          </Link>
        )}
        <span className="site-footer-copy">
          Built for JNTU students · Free & open to use · Not affiliated with or endorsed by JNTU
        </span>
      </div>
    </footer>
  );
}
