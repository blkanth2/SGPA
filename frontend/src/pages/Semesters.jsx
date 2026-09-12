import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../api/client';
import Banner from '../components/Banner';

export default function Semesters() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);

  function load() {
    setLoading(true);
    client
      .get('/semesters')
      .then(({ data }) => setData(data))
      .catch((err) => setError(err.response?.data?.error || 'Could not load semesters.'))
      .finally(() => setLoading(false));
  }

  useEffect(load, []);

  async function handleDelete(id) {
    if (!window.confirm('Delete this saved semester? This cannot be undone.')) return;
    setDeletingId(id);
    try {
      await client.delete(`/semesters/${id}`);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not delete this semester.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="container page">
      <div className="page-header">
        <p className="eyebrow">My Semesters</p>
        <h1>Saved semester results</h1>
      </div>

      <Banner type="error">{error}</Banner>

      {loading ? (
        <div className="skeleton" style={{ height: 220 }} />
      ) : data?.semesters.length ? (
        <>
          <div className="grid-3" style={{ marginBottom: 24 }}>
            <div className="stat-tile semester-cgpa-circle">
              <div className="stat-label">CGPA</div>
              <div className="stat-value">{data.cgpa != null ? data.cgpa.toFixed(3) : '—'}</div>
            </div>
            <div className="stat-tile amber semester-percentage-circle">
              <div className="stat-label">Approx. Percentage</div>
              <div className="stat-value">{data.percentage != null ? `${data.percentage}%` : '—'}</div>
            </div>
            <div className="stat-tile backlog-circle">
              <div className="stat-label">Backlogs</div>
              <div className="stat-value">{data.backlogCount ?? 0}</div>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Semester</th>
                  <th>Regulation</th>
                  <th>Academic Year</th>
                  <th>SGPA</th>
                  <th>Credits</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.semesters.map((s) => (
                  <tr key={s.id}>
                    <td>{s.semesterLabel || `Semester ${s.semesterNumber}`}</td>
                    <td><span className="badge badge-sky">{s.regulationCode}</span></td>
                    <td>{s.academicYear || '—'}</td>
                    <td><strong>{s.sgpa.toFixed(3)}</strong></td>
                    <td>{s.totalCredits}</td>
                    <td style={{ display: 'flex', gap: 8 }}>
                      <Link to={`/semesters/${s.id}`} className="btn btn-outline btn-sm">View</Link>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDelete(s.id)}
                        disabled={deletingId === s.id}
                      >
                        {deletingId === s.id ? '…' : 'Delete'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="card-flat">
          <p style={{ margin: 0 }}>
            No saved semesters yet. Head to the <Link to="/calculator">SGPA Calculator</Link> to add your first one.
          </p>
        </div>
      )}
    </div>
  );
}
