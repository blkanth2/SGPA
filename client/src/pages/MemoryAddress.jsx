import { useEffect, useMemo, useState } from 'react';
import client from '../api/client';
import Banner from '../components/Banner';

const filters = [
  { value: 'all', label: 'All activity' },
  { value: 'registered', label: 'Registrations' },
  { value: 'login', label: 'Logins' },
  { value: 'semester_saved', label: 'Semester saves' },
  { value: 'semester_deleted', label: 'Deletions' },
  { value: 'gradecard_download', label: 'Grade cards' },
  { value: 'resource_download', label: 'Notes / papers' },
];

const eventLabels = {
  registered: 'Registered',
  login: 'Signed in',
  semester_saved: 'Semester saved',
  semester_deleted: 'Semester deleted',
  gradecard_download: 'Grade card download',
  resource_download: 'Resource download',
};

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
}

export default function MemoryAddress() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    client
      .get('/admin/activity')
      .then(({ data: response }) => {
        if (active) setData(response);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error || 'Could not load admin activity.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const visibleEvents = useMemo(() => {
    if (!data) return [];
    const query = search.trim().toLowerCase();
    return data.events.filter((event) => {
      const matchesFilter = filter === 'all' || event.event_type === filter;
      const searchable = [
        event.actor_name,
        event.actor_email,
        event.actor_roll_number,
        event.summary,
        event.event_type,
      ].join(' ').toLowerCase();
      return matchesFilter && (!query || searchable.includes(query));
    });
  }, [data, filter, search]);

  return (
    <div className="container page">
      <div className="page-header memory-page-header">
        <div>
          <p className="eyebrow">Admin activity monitor</p>
          <h1>MEMORY ADDRESS</h1>
          <p className="memory-subtitle">
            Account registrations, sign-ins, semester changes and downloads.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => setReloadKey((key) => key + 1)}
          disabled={loading}
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <Banner type="error">{error}</Banner>

      {loading && !data ? (
        <div className="skeleton" style={{ height: 180 }} />
      ) : data ? (
        <>
          <section className="memory-stat-grid" aria-label="Usage summary">
            <article className="memory-stat-card">
              <span className="memory-stat-label">Registered accounts</span>
              <strong>{Number(data.summary.total_users).toLocaleString()}</strong>
              <span>All accounts in the system</span>
            </article>
            <article className="memory-stat-card">
              <span className="memory-stat-label">Active users · 30 days</span>
              <strong>{Number(data.summary.active_users_30d).toLocaleString()}</strong>
              <span>Accounts with recorded activity</span>
            </article>
            <article className="memory-stat-card">
              <span className="memory-stat-label">Logins today</span>
              <strong>{Number(data.summary.logins_today).toLocaleString()}</strong>
              <span>Successful sign-ins</span>
            </article>
            <article className="memory-stat-card">
              <span className="memory-stat-label">Downloads recorded</span>
              <strong>{Number(data.summary.downloads).toLocaleString()}</strong>
              <span>Grade cards, notes and papers</span>
            </article>
            <article className="memory-stat-card">
              <span className="memory-stat-label">Semester deletions</span>
              <strong>{Number(data.summary.semester_deletions).toLocaleString()}</strong>
              <span>Saved records removed</span>
            </article>
          </section>

          <section className="card memory-section">
            <div className="memory-section-heading">
              <div>
                <h2>Recent activity</h2>
                <p>Latest 100 recorded actions. Audit history starts when tracking is enabled.</p>
              </div>
              <input
                className="memory-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, email or roll number"
                aria-label="Search activity"
              />
            </div>

            <div className="memory-filters" aria-label="Filter activity">
              {filters.map((item) => (
                <button
                  type="button"
                  key={item.value}
                  className={`memory-filter ${filter === item.value ? 'active' : ''}`}
                  onClick={() => setFilter(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {visibleEvents.length ? (
              <div className="table-wrap">
                <table className="data-table memory-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Action</th>
                      <th>Account</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEvents.map((event) => (
                      <tr key={event.id}>
                        <td data-label="Time">{formatDate(event.occurred_at)}</td>
                        <td data-label="Action"><span className="badge badge-sky">{eventLabels[event.event_type] || event.event_type}</span></td>
                        <td data-label="Account">
                          <strong>{event.actor_name}</strong>
                          <span className="memory-account-meta">{event.actor_email} · {event.actor_roll_number}</span>
                        </td>
                        <td data-label="Details">{event.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="memory-empty">No activity matches this filter.</p>
            )}
          </section>

          <section className="card memory-section">
            <div className="memory-section-heading">
              <div>
                <h2>Registered accounts</h2>
                <p>Latest {data.users.length} of {Number(data.summary.total_users).toLocaleString()} accounts.</p>
              </div>
            </div>
            {data.users.length ? (
              <div className="table-wrap">
                <table className="data-table memory-table">
                  <thead>
                    <tr>
                      <th>Registered</th>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Roll number</th>
                      <th>Last recorded login</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.users.map((account) => (
                      <tr key={account.id}>
                        <td data-label="Registered">{formatDate(account.created_at)}</td>
                        <td data-label="Name"><strong>{account.full_name}</strong></td>
                        <td data-label="Email">{account.email}</td>
                        <td data-label="Roll number">{account.roll_number}</td>
                        <td data-label="Last recorded login">{account.last_login_at ? formatDate(account.last_login_at) : 'Not recorded yet'}</td>
                        <td data-label="Status">
                          <span className={`badge ${account.is_active ? 'badge-mint' : 'badge-coral'}`}>
                            {account.is_active ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="memory-empty">No registered accounts found.</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
