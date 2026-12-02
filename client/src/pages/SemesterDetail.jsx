import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import client from '../api/client';
import Banner from '../components/Banner';
import { useRegulationDetail } from '../hooks/useRegulations';

export default function SemesterDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [record, setRecord] = useState(null);
  const [cgpa, setCgpa] = useState(null);
  const [cgpaError, setCgpaError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftSubjects, setDraftSubjects] = useState([]);
  const [saving, setSaving] = useState(false);
  const { detail: regulation, loading: regulationLoading, error: regulationError } = useRegulationDetail(record?.regulationCode);

  useEffect(() => {
    client
      .get(`/semesters/${id}`)
      .then(({ data }) => setRecord(data))
      .catch((err) => setError(err.response?.data?.error || 'Could not load this semester.'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    let active = true;
    client
      .get('/semesters')
      .then(({ data }) => {
        if (active) {
          setCgpa(data.cgpa);
          setCgpaError('');
        }
      })
      .catch((err) => {
        if (active) setCgpaError(err.response?.data?.error || 'Could not load overall CGPA.');
      });

    return () => { active = false; };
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

  function startEditing() {
    setDraftSubjects(record.subjects.map((subject) => ({
      ...subject,
      subjectCode: subject.subjectCode || '',
      credits: subject.isPassing === false ? '0' : String(subject.credits),
    })));
    setError('');
    setEditing(true);
  }

  function updateDraftSubject(index, field, value) {
    setDraftSubjects((subjects) => subjects.map((subject, i) => (
      i === index ? { ...subject, [field]: value } : subject
    )));
  }

  function updateDraftGrade(index, gradeLetter) {
    const grade = regulation?.gradeScale?.find((item) => item.letter === gradeLetter);
    setDraftSubjects((subjects) => subjects.map((subject, i) => {
      if (i !== index) return subject;
      const credits = grade && !grade.isPassing
        ? '0'
        : Number(subject.credits) <= 0 ? '' : subject.credits;
      return { ...subject, gradeLetter, credits };
    }));
  }

  async function handleSaveChanges() {
    setSaving(true);
    setError('');
    try {
      const { data: updatedRecord } = await client.patch(`/semesters/${id}`, { subjects: draftSubjects });
      setRecord(updatedRecord);
      setEditing(false);
      try {
        const { data: summary } = await client.get('/semesters');
        setCgpa(summary.cgpa);
        setCgpaError('');
      } catch (summaryError) {
        setCgpaError(summaryError.response?.data?.error || 'Semester saved, but overall CGPA could not be refreshed.');
      }
    } catch (err) {
      const details = err.response?.data?.details;
      setError(details?.length
        ? details.map((detail) => `${detail.path}: ${detail.message}`).join(' ')
        : err.response?.data?.error || 'Could not update this semester.');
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

  const failedCount = editing && regulation?.gradeScale
    ? draftSubjects.filter((subject) => {
      const grade = regulation.gradeScale.find((item) => (
        item.letter.toUpperCase() === subject.gradeLetter.toUpperCase()
      ));
      return grade && !grade.isPassing;
    }).length
    : record.backlogCount ?? 0;
  const cgpaValue = cgpa == null || !Number.isFinite(Number(cgpa)) ? null : Number(cgpa);

  return (
    <div className="container page">
      <div className="semester-detail-header">
        <button
          type="button"
          className="semester-back-button btn btn-outline btn-icon"
          onClick={() => navigate(-1)}
          aria-label="Go back to previous page"
          title="Go back"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
            <path d="M19 12H5m7 7-7-7 7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="page-header">
          <p className="eyebrow">{record.regulationName}</p>
          <h1>{record.semesterLabel || `Semester ${record.semesterNumber}`}</h1>
        </div>
      </div>

      <Banner type="error">{error || (editing ? regulationError : '') || cgpaError}</Banner>
      <Banner type="info">{record.calculationWarning}</Banner>

      <div className="grid-2">
        <div className="card">
          <div className="edit-actions">
            {editing ? (
              <>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => { setEditing(false); setError(''); }}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveChanges} disabled={saving}>
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-outline btn-sm" onClick={startEditing}>
                Edit subjects
              </button>
            )}
          </div>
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
                {record.subjects.map((s, i) => (
                  <tr key={i}>
                    <td data-label="Code">
                      {editing ? (
                        <input
                          className="table-edit-input"
                          aria-label={`Subject code ${i + 1}`}
                          value={draftSubjects[i].subjectCode}
                          maxLength={30}
                          onChange={(event) => updateDraftSubject(i, 'subjectCode', event.target.value)}
                          disabled={saving}
                        />
                      ) : s.subjectCode || '—'}
                    </td>
                    <td data-label="Subject">
                      {editing ? (
                        <input
                          className="table-edit-input"
                          aria-label={`Subject name ${i + 1}`}
                          value={draftSubjects[i].subjectName}
                          maxLength={160}
                          onChange={(event) => updateDraftSubject(i, 'subjectName', event.target.value)}
                          disabled={saving}
                        />
                      ) : s.subjectName}
                    </td>
                    <td data-label="Credits">
                      {editing ? (
                        <input
                          className="table-edit-input"
                          aria-label={`Credits ${i + 1}`}
                          type="number"
                          min="-5"
                          max="20"
                          step="0.01"
                          value={draftSubjects[i].credits}
                          onChange={(event) => updateDraftSubject(i, 'credits', event.target.value)}
                          disabled={saving || regulation?.gradeScale?.find((grade) => (
                            grade.letter.toUpperCase() === draftSubjects[i].gradeLetter.toUpperCase()
                          ))?.isPassing === false}
                        />
                      ) : s.credits}
                    </td>
                    <td data-label="Grade">
                      {editing ? (
                        <select
                          className="table-edit-input"
                          aria-label={`Grade ${i + 1}`}
                          value={regulation?.gradeScale?.find((grade) => (
                            grade.letter.toUpperCase() === draftSubjects[i].gradeLetter.toUpperCase()
                          ))?.letter || draftSubjects[i].gradeLetter}
                          onChange={(event) => updateDraftGrade(i, event.target.value)}
                          disabled={saving || regulationLoading || !regulation}
                        >
                          {regulation?.gradeScale?.map((grade) => (
                            <option key={grade.letter} value={grade.letter}>{grade.letter}</option>
                          ))}
                        </select>
                      ) : <span className="badge badge-sky">{s.gradeLetter}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <div className="semester-detail-summary">
            <div className="semester-detail-metrics" role="group" aria-label="Semester performance">
              <div className="semester-detail-metric">
                <div
                  className="semester-detail-circle semester-detail-circle--cgpa"
                  role="img"
                  aria-label={`CGPA: ${cgpaValue === null ? 'unavailable' : cgpaValue.toFixed(3)}`}
                >
                  <span className="semester-detail-circle-label">CGPA</span>
                  <strong className="semester-detail-circle-value">
                    {cgpaValue === null ? '—' : cgpaValue.toFixed(3)}
                  </strong>
                </div>
              </div>
              <div className="semester-detail-metric">
                <div
                  className="semester-detail-circle semester-detail-circle--backlogs"
                  role="img"
                  aria-label={`Backlogs: ${failedCount}`}
                >
                  <span className="semester-detail-circle-label">Backlogs</span>
                  <strong className="semester-detail-circle-value">{failedCount}</strong>
                </div>
              </div>
            </div>
            <p className="semester-detail-credits">
              This semester: {record.totalCredits} total credits · {record.earnedCredits} earned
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
