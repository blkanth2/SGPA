import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';
import SemesterMetricRings from '../components/SemesterMetricRings';

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    client
      .get('/semesters')
      .then(({ data }) => setData(data))
      .catch((err) => setError(err.response?.data?.error || 'Could not load your dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="container page">
      <div className="page-header">
        <p className="eyebrow">Dashboard</p>
        <h1>Welcome back, {user?.fullName?.split(' ')[0] || 'there'}.</h1>
      </div>

      <Banner type="error">{error}</Banner>
      <Banner type="info">{data?.warnings?.join(' ')}</Banner>

      {loading ? (
        <div className="skeleton" style={{ height: 160 }} />
      ) : (
        <>
          <div className="dashboard-overview">
            <SemesterMetricRings data={data || {}} display="rings" />
            <div className="card-flat">
              <div className="stat-label" style={{ color: 'var(--sky-700)' }}>Semesters saved</div>
              <div className="stat-value" style={{ color: 'var(--sky-800)' }}>{data?.semesters.length || 0}</div>
              <p style={{ margin: '8px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                CGPA method: <strong>{data?.cgpaMethod === 'sgpa_average' ? 'Average of SGPAs' : 'Credit-weighted'}</strong>
                {' '}— change this in your <Link to="/profile">profile</Link>.
              </p>
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Your semesters</h3>
              <Link to="/calculator" className="btn btn-primary btn-sm">+ Add a semester</Link>
            </div>

            {data?.semesters.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Semester</th>
                      <th>Regulation</th>
                      <th>SGPA</th>
                      <th>Credits</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.semesters.map((s) => (
                      <tr key={s.id}>
                        <td data-label="Semester">{s.semesterLabel || `Semester ${s.semesterNumber}`}</td>
                        <td data-label="Regulation"><span className="badge badge-sky">{s.regulationCode}</span></td>
                        <td data-label="SGPA"><strong>{s.sgpa.toFixed(3)}</strong></td>
                        <td data-label="Credits">{s.totalCredits}</td>
                        <td data-label="Open">
                          <Link to={`/semesters/${s.id}`} className="btn btn-outline btn-sm">View</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={{ color: 'var(--text-muted)' }}>
                You haven't saved any semesters yet. Use the SGPA calculator to add your first one.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
