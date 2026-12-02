import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useRegulations, useRegulationDetail } from '../hooks/useRegulations';
import SubjectRow from '../components/SubjectRow';
import Banner from '../components/Banner';

function blankSubject() {
  return { subjectName: '', subjectCode: '', credits: '', gradeLetter: '' };
}

function getCalculationSubjects(subjects) {
  const completedSubjects = [];

  subjects.forEach((subject, index) => {
    const subjectName = subject.subjectName.trim();
    const subjectCode = subject.subjectCode.trim();
    const creditsValue = String(subject.credits).trim();
    const gradeLetter = subject.gradeLetter.trim();
    const hasInput = subjectName || subjectCode || creditsValue || gradeLetter;

    if (!hasInput) return;
    if (!subjectName) throw new Error(`Subject ${index + 1}: enter a subject name.`);
    if (!creditsValue) throw new Error(`Subject ${index + 1}: enter the credits.`);

    const credits = Number(creditsValue);
    if (!Number.isFinite(credits) || credits < -5 || credits > 20) {
      throw new Error(`Subject ${index + 1}: credits must be between -5 and 20.`);
    }
    if (!gradeLetter) throw new Error(`Subject ${index + 1}: select a grade.`);

    completedSubjects.push({ subjectName, subjectCode, credits, gradeLetter });
  });

  if (!completedSubjects.length) {
    throw new Error('Add at least one subject with a name, credits, and grade before calculating.');
  }
  if (completedSubjects.length > 20) {
    throw new Error('You can calculate up to 20 subjects at a time.');
  }

  return completedSubjects;
}

export default function SgpaCalculator() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { regulations } = useRegulations();
  const [regulationCode, setRegulationCode] = useState('');
  const { detail } = useRegulationDetail(regulationCode);

  const [subjects, setSubjects] = useState([blankSubject(), blankSubject(), blankSubject()]);
  const [semesterNumber, setSemesterNumber] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (regulations.length && !regulationCode) {
      setRegulationCode(regulations[0].code);
    }
  }, [regulations, regulationCode]);

  function updateSubject(index, next) {
    setSubjects((rows) => rows.map((r, i) => (i === index ? next : r)));
  }
  function addSubject() {
    setSubjects((rows) => [...rows, blankSubject()]);
  }
  function removeSubject(index) {
    setSubjects((rows) => rows.filter((_, i) => i !== index));
  }

  async function handleCalculate(e) {
    e.preventDefault();
    setError('');
    setResult(null);
    setSaveMessage('');
    let calculationSubjects;
    try {
      calculationSubjects = getCalculationSubjects(subjects);
    } catch (validationError) {
      setError(validationError.message);
      return;
    }

    setCalculating(true);
    try {
      const { data } = await client.post('/calculate/sgpa', {
        regulationCode,
        subjects: calculationSubjects,
      });
      setResult(data);
    } catch (err) {
      const details = err.response?.data?.details;
      if (Array.isArray(details) && details.length) {
        setError(details.map(({ path, message }) => {
          const subjectField = path.match(/^subjects\.(\d+)\.(subjectName|credits|gradeLetter)$/);
          if (!subjectField) return message;
          const fieldLabel = {
            subjectName: 'name',
            credits: 'credits',
            gradeLetter: 'grade',
          }[subjectField[2]];
          return `Subject ${Number(subjectField[1]) + 1} ${fieldLabel}: ${message}`;
        }).join(' '));
      } else {
        setError(err.response?.data?.error || 'Could not calculate SGPA. Please check your entries.');
      }
    } finally {
      setCalculating(false);
    }
  }

  async function handleSave() {
    if (!user) {
      navigate('/login');
      return;
    }
    setSaveMessage('');
    setError('');
    setSaving(true);
    try {
      await client.post('/semesters', {
        regulationCode,
        semesterNumber: Number(semesterNumber),
        academicYear,
        subjects: result.subjects.map(({ subjectName, subjectCode, credits, gradeLetter }) => ({
          subjectName,
          subjectCode: subjectCode || '',
          credits,
          gradeLetter,
        })),
      });
      setSaveMessage('Saved! View it anytime under "My Semesters".');
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save this semester.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="container page">
      <div className="page-header">
        <p className="eyebrow">SGPA Calculator</p>
        <h1>Calculate your SGPA</h1>
        <p>Pick your regulation, enter each subject's credits and grade, and get your SGPA instantly.</p>
      </div>

      <div className="grid-2">
        <div className="card">
          <Banner type="error">{error}</Banner>
          <form onSubmit={handleCalculate}>
            <div className="field-row">
              <div className="field">
                <label htmlFor="regulationCode">Regulation</label>
                <select id="regulationCode" value={regulationCode} onChange={(e) => setRegulationCode(e.target.value)}>
                  {regulations.map((r) => (
                    <option key={r.code} value={r.code}>{r.display_name}</option>
                  ))}
                </select>
              </div>
              {user && (
                <div className="field">
                  <label htmlFor="semesterNumber">Semester (to save)</label>
                  <select id="semesterNumber" value={semesterNumber} onChange={(e) => setSemesterNumber(e.target.value)}>
                    <option value="">Select semester</option>
                    {(detail?.semesters || []).map((s) => (
                      <option key={s.semester_number} value={s.semester_number}>{s.label}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {user && (
              <div className="field">
                <label htmlFor="academicYear">Academic year (optional)</label>
                <input
                  id="academicYear"
                  placeholder="e.g. 2023-2024"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                />
              </div>
            )}

            <label style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--sky-700)' }}>Subjects</label>
            <div style={{ marginTop: 8 }}>
              {subjects.map((s, i) => (
                <SubjectRow
                  key={i}
                  index={i}
                  subject={s}
                  gradeScale={detail?.gradeScale || []}
                  onChange={updateSubject}
                  onRemove={removeSubject}
                  removable={subjects.length > 1}
                />
              ))}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={addSubject} style={{ marginBottom: 20 }}>
              + Add subject
            </button>

            <button type="submit" className="btn btn-primary btn-block" disabled={calculating}>
              {calculating ? 'Calculating…' : 'Calculate SGPA'}
            </button>
          </form>
        </div>

        <div>
          {result ? (
            <div className="stat-tile" style={{ marginBottom: 16 }}>
              <div className="stat-label">Your SGPA</div>
              <div className="stat-value">{result.sgpa.toFixed(3)}</div>
              <p style={{ color: '#EAF6FC', marginTop: 10, marginBottom: 0 }}>
                {result.totalCredits} total credits · {result.earnedCredits} earned · {result.failedCount} failed
              </p>
            </div>
          ) : (
            <div className="card-flat" style={{ marginBottom: 16 }}>
              <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                Fill in your subjects and press "Calculate SGPA" to see your result here.
              </p>
            </div>
          )}

          {result && (
            <div className="card">
              <h3>Save this semester</h3>
              {user ? (
                <>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                    Choose a semester above, then save to keep this result and track it in your CGPA.
                  </p>
                  <Banner type="success">{saveMessage}</Banner>
                  <button
                    className="btn btn-accent btn-block"
                    onClick={handleSave}
                    disabled={saving || !semesterNumber}
                  >
                    {saving ? 'Saving…' : 'Save semester result'}
                  </button>
                </>
              ) : (
                <>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                    Log in or create a free account to save this result and track your CGPA over time.
                  </p>
                  <button className="btn btn-primary btn-block" onClick={() => navigate('/register')}>
                    Create free account
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
