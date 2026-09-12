import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import client from '../api/client';
import Banner from '../components/Banner';

export default function SemesterDetail() {
  const { id } = useParams();
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftSubjects, setDraftSubjects] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    client
      .get(`/semesters/${id}`)
      .then(({ data }) => {
        setRecord(data);
        setDraftSubjects(data.subjects);
      })
      .catch((err) => setError(err.response?.data?.error || 'Could not load this semester.'))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleDownload() {
    setDownloading(true);
    setError('');
    try {
      const response = await client.get(`/gradecards/${id}/pdf`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `GradeCard_${record.regulationCode}_Sem${record.semesterNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError('Could not generate the grade card PDF. Please try again.');
    } finally {
      setDownloading(false);
    }
  }

  function updateSubject(index, field, value) {
    setDraftSubjects((current) => current.map((subject, subjectIndex) => (
      subjectIndex === index ? { ...subject, [field]: value } : subject
    )));
  }

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      const { data } = await client.patch(`/semesters/${id}`, { subjects: draftSubjects });
      setRecord((current) => ({ ...current, ...data }));
      setDraftSubjects(data.subjects);
      setEditing(false);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update this semester.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="container page">
        <div className="skeleton" style={{ height: 260 }} />
      </div>
    );
  }

  if (!record) {
    return (
      <div className="container page">
        <Banner type="error">{error || 'Semester not found.'}</Banner>
        <Link to="/semesters" className="btn btn-outline">Back to semesters</Link>
      </div>
    );
  }

  return (
    <div className="container page">
      <div className="page-header">
        <p className="eyebrow">{record.regulationName}</p>
        <h1>{record.semesterLabel || `Semester ${record.semesterNumber}`}</h1>
      </div>

      <Banner type="error">{error}</Banner>

      <div className="grid-2">
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Subject</th>
                  <th>Credits</th>
                  <th>Grade</th>
                </tr>
              </thead>
              <tbody>
                {(editing ? draftSubjects : record.subjects).map((s, i) => (
                  <tr key={i}>
                    {editing ? (
                      <>
                        <td><input className="table-edit-input" value={s.subjectCode || ''} onChange={(e) => updateSubject(i, 'subjectCode', e.target.value)} /></td>
                        <td><input className="table-edit-input" value={s.subjectName} onChange={(e) => updateSubject(i, 'subjectName', e.target.value)} /></td>
                        <td><input className="table-edit-input" type="number" min="0" max="20" step="0.5" value={s.credits} onChange={(e) => updateSubject(i, 'credits', e.target.value)} /></td>
                        <td><input className="table-edit-input" value={s.gradeLetter} onChange={(e) => updateSubject(i, 'gradeLetter', e.target.value.toUpperCase())} /></td>
                      </>
                    ) : (
                      <>
                        <td>{s.subjectCode || '—'}</td>
                        <td>{s.subjectName}</td>
                        <td>{s.credits}</td>
                        <td><span className="badge badge-sky">{s.gradeLetter}</span></td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="edit-actions">
            {editing ? (
              <>
                <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={saving}>
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
                <button className="btn btn-outline btn-sm" onClick={() => { setDraftSubjects(record.subjects); setEditing(false); }} disabled={saving}>
                  Cancel
                </button>
              </>
            ) : (
              <button className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>Edit subjects</button>
            )}
          </div>
        </div>

        <div>
          <div className="stat-tile sgpa-octagon" style={{ marginBottom: 16 }}>
            <div className="stat-label sgpa-label-hexagon">SGPA</div>
            <div className="stat-value">{record.sgpa.toFixed(3)}</div>
            <p style={{ color: '#EAF6FC', margin: '10px 0 0' }}>
              {record.totalCredits} total credits · {record.earnedCredits} earned
            </p>
          </div>

          <div className="card">
            <h3>Grade card</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Verification code: <strong>{record.verificationCode}</strong>
            </p>
            <button className="btn btn-accent btn-block" onClick={handleDownload} disabled={downloading}>
              {downloading ? 'Preparing PDF…' : 'Download grade card (PDF)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
