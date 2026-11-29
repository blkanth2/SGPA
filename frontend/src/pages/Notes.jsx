import { useEffect, useMemo, useRef, useState } from 'react';
import client, { assetUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Notes({ resourceType = 'notes' }) {
  const isQuestionPaper = resourceType === 'question_paper';
  const { user } = useAuth();
  const fileInput = useRef(null);
  const [regulations, setRegulations] = useState([]);
  const [notes, setNotes] = useState([]);
  const [selectedRegulation, setSelectedRegulation] = useState('all');
  const [selectedSemester, setSelectedSemester] = useState('all');
  const [search, setSearch] = useState('');
  const [viewingNoteId, setViewingNoteId] = useState(null);
  const [form, setForm] = useState({
    regulationCode: '',
    semesterNumber: '1',
    examSession: '',
    subjectCode: '',
    subjectName: '',
    title: '',
    description: '',
  });
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [downloadingNoteId, setDownloadingNoteId] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    setLoading(true);
    setViewingNoteId(null);
    Promise.all([
      client.get('/regulations'),
      client.get('/notes', { params: { type: resourceType } }),
    ])
      .then(([regulationResponse, noteResponse]) => {
        const availableRegulations = regulationResponse.data.regulations;
        setRegulations(availableRegulations);
        setNotes(noteResponse.data.notes);
        setForm((current) => ({
          ...current,
          regulationCode: current.regulationCode || availableRegulations[0]?.code || '',
        }));
      })
      .catch((err) => setError(err.response?.data?.error || 'Could not load notes. Please try again.'))
      .finally(() => setLoading(false));
  }, [resourceType]);

  const filterSemesterCount = selectedRegulation === 'all'
    ? Math.max(...regulations.map((regulation) => Number(regulation.total_semesters) || 0), 1)
    : Number(regulations.find((regulation) => regulation.code === selectedRegulation)?.total_semesters) || 1;
  const uploadSemesterCount = Number(
    regulations.find((regulation) => regulation.code === form.regulationCode)?.total_semesters
  ) || 1;
  const visibleNotes = useMemo(() => {
    const query = search.trim().toLowerCase();
    return notes.filter((note) => {
      const matchesRegulation = selectedRegulation === 'all' || note.regulationCode === selectedRegulation;
      const matchesSemester = !isQuestionPaper
        || selectedSemester === 'all'
        || String(note.semesterNumber) === selectedSemester;
      const searchableText = [
        note.subjectName,
        note.subjectCode,
        note.title,
        note.description,
        note.regulationCode,
        note.examSession,
        note.semesterNumber == null ? '' : `semester ${note.semesterNumber}`,
      ].filter(Boolean).join(' ').toLowerCase();
      return matchesRegulation && matchesSemester && (!query || searchableText.includes(query));
    });
  }, [notes, search, selectedRegulation, selectedSemester, isQuestionPaper]);

  async function handleUpload(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!file) {
      setError(isQuestionPaper ? 'Choose a PDF question paper to upload.' : 'Choose a PDF, DOC, or DOCX file to upload.');
      return;
    }

    const payload = new FormData();
    Object.entries(form).forEach(([key, value]) => {
      if (isQuestionPaper || !['semesterNumber', 'examSession'].includes(key)) {
        payload.append(key, value);
      }
    });
    payload.append('resourceType', resourceType);
    payload.append('file', file);

    setUploading(true);
    try {
      const { data } = await client.post('/notes', payload, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setNotes((current) => [data.note, ...current]);
      setForm((current) => ({
        ...current,
        subjectCode: '',
        subjectName: '',
        title: '',
        description: '',
        examSession: '',
      }));
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setMessage(isQuestionPaper ? 'Question paper uploaded successfully.' : 'Notes uploaded successfully.');
    } catch (err) {
      setError(err.response?.data?.error || 'Could not upload notes. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(note) {
    setError('');
    setDownloadingNoteId(note.id);
    try {
      const { data } = await client.get(`/notes/${note.id}/download`, { responseType: 'blob' });
      const fileUrl = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = fileUrl;
      link.download = note.originalFilename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not download this file. Please try again.');
    } finally {
      setDownloadingNoteId(null);
    }
  }

  return (
    <div className="container page">
      <div className="page-header">
        <p className="eyebrow">Study Resources</p>
        <h1>{isQuestionPaper ? 'Previous Question Papers' : 'Notes'}</h1>
        <p>
          {isQuestionPaper
            ? 'Browse and download previous papers by regulation, semester, and subject.'
            : 'Find downloadable notes by regulation and subject.'}
        </p>
      </div>

      <Banner type="error">{error}</Banner>
      <Banner type="success">{message}</Banner>

      {user?.isAdmin && (
        <section className="card notes-upload-card">
          <h2>{isQuestionPaper ? 'Upload a previous question paper' : 'Upload subject notes'}</h2>
          <p className="notes-admin-hint">
            {isQuestionPaper
              ? 'Only administrators can add papers. PDF files up to 20 MB are supported.'
              : 'Only administrators can add files. PDF, DOC, and DOCX are supported (max 20 MB).'}
          </p>
          <form onSubmit={handleUpload}>
            <div className="field-row">
              <div className="field">
                <label htmlFor="noteRegulation">Regulation</label>
                <select
                  id="noteRegulation"
                  required
                  value={form.regulationCode}
                  onChange={(event) => {
                    const regulationCode = event.target.value;
                    const semesterCount = Number(
                      regulations.find((regulation) => regulation.code === regulationCode)?.total_semesters
                    ) || 1;
                    setForm((current) => ({
                      ...current,
                      regulationCode,
                      semesterNumber: String(Math.min(Number(current.semesterNumber) || 1, semesterCount)),
                    }));
                  }}
                >
                  {regulations.map((regulation) => (
                    <option key={regulation.code} value={regulation.code}>{regulation.code}</option>
                  ))}
                </select>
              </div>
              {isQuestionPaper && (
                <div className="field">
                  <label htmlFor="paperSemester">Semester</label>
                  <select
                    id="paperSemester"
                    required
                    value={form.semesterNumber}
                    onChange={(event) => setForm((current) => ({ ...current, semesterNumber: event.target.value }))}
                  >
                    {Array.from({ length: uploadSemesterCount }, (_, index) => index + 1).map((semesterNumber) => (
                      <option key={semesterNumber} value={semesterNumber}>Semester {semesterNumber}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="noteSubjectCode">Subject code (optional)</label>
                <input
                  id="noteSubjectCode"
                  value={form.subjectCode}
                  maxLength={30}
                  onChange={(event) => setForm((current) => ({ ...current, subjectCode: event.target.value }))}
                />
              </div>
              <div className="field">
                <label htmlFor="noteSubjectName">Subject name</label>
                <input
                  id="noteSubjectName"
                  required
                  value={form.subjectName}
                  maxLength={160}
                  onChange={(event) => setForm((current) => ({ ...current, subjectName: event.target.value }))}
                />
              </div>
            </div>
            <div className="field-row">
              {isQuestionPaper && (
                <div className="field">
                  <label htmlFor="paperExamSession">Exam session (optional)</label>
                  <input
                    id="paperExamSession"
                    value={form.examSession}
                    maxLength={80}
                    placeholder="e.g. November 2024"
                    onChange={(event) => setForm((current) => ({ ...current, examSession: event.target.value }))}
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="noteTitle">{isQuestionPaper ? 'Paper title' : 'Notes title'}</label>
                <input
                  id="noteTitle"
                  required
                  value={form.title}
                  maxLength={160}
                  onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                />
              </div>
              <div className="field">
                <label htmlFor="noteDescription">Description (optional)</label>
                <input
                  id="noteDescription"
                  value={form.description}
                  maxLength={500}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="noteFile">File</label>
              <input
                ref={fileInput}
                id="noteFile"
                type="file"
                required
                accept={isQuestionPaper
                  ? '.pdf,application/pdf'
                  : '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
                onChange={(event) => setFile(event.target.files?.[0] || null)}
              />
            </div>
            <button className="btn btn-primary" type="submit" disabled={uploading || !regulations.length}>
              {uploading ? 'Uploading…' : isQuestionPaper ? 'Upload paper' : 'Upload notes'}
            </button>
          </form>
        </section>
      )}

      <section className={`notes-browser${isQuestionPaper ? ' notes-browser--question-papers' : ''}`}>
        <div className="notes-filters">
          <div className="field">
            <label htmlFor="filterRegulation">Regulation</label>
            <select
              id="filterRegulation"
              value={selectedRegulation}
              onChange={(event) => setSelectedRegulation(event.target.value)}
            >
              <option value="all">All regulations</option>
              {regulations.map((regulation) => (
                <option key={regulation.code} value={regulation.code}>{regulation.code}</option>
              ))}
            </select>
          </div>
          {isQuestionPaper && (
            <div className="field">
              <label htmlFor="filterSemester">Semester</label>
              <select
                id="filterSemester"
                value={selectedSemester}
                onChange={(event) => setSelectedSemester(event.target.value)}
              >
                <option value="all">All semesters</option>
                {Array.from({ length: filterSemesterCount }, (_, index) => index + 1).map((semesterNumber) => (
                  <option key={semesterNumber} value={semesterNumber}>Semester {semesterNumber}</option>
                ))}
              </select>
            </div>
          )}
          <div className="field">
            <label htmlFor="searchNotes">{isQuestionPaper ? 'Search subject or paper' : 'Search subject or notes'}</label>
            <input
              id="searchNotes"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={isQuestionPaper ? 'Subject, code, exam session, or title' : 'Subject name, code, or title'}
            />
          </div>
        </div>

        {loading ? (
          <div className="skeleton" style={{ height: 180 }} />
        ) : visibleNotes.length ? (
          <div className="notes-list">
            {visibleNotes.map((note) => (
              <article className="card notes-card" key={note.id}>
                <div className="notes-card-heading">
                  <span className="badge badge-sky">{note.regulationCode}</span>
                  {isQuestionPaper && (
                    <span className="badge badge-amber">Semester {note.semesterNumber}</span>
                  )}
                  <span className="notes-file-type">{note.originalFilename.split('.').pop().toUpperCase()}</span>
                </div>
                <h2>{note.subjectName}</h2>
                {note.subjectCode && <p className="notes-subject-code">{note.subjectCode}</p>}
                {isQuestionPaper && note.examSession && <p className="notes-subject-code">{note.examSession}</p>}
                <h3>{note.title}</h3>
                {note.description && <p>{note.description}</p>}
                <div className="notes-card-footer">
                  <span>{formatFileSize(note.fileSize)}</span>
                  <div className="notes-card-actions">
                    {note.mimeType === 'application/pdf' && (
                      <button
                        className="btn btn-outline btn-sm"
                        type="button"
                        aria-expanded={viewingNoteId === note.id}
                        aria-controls={`note-preview-${note.id}`}
                        onClick={() => setViewingNoteId((current) => current === note.id ? null : note.id)}
                      >
                        {viewingNoteId === note.id ? 'Close preview' : 'View'}
                      </button>
                    )}
                    <button
                      className="btn btn-outline btn-sm"
                      type="button"
                      onClick={() => handleDownload(note)}
                      disabled={downloadingNoteId !== null}
                    >
                      {downloadingNoteId === note.id ? 'Downloading…' : 'Download'}
                    </button>
                  </div>
                </div>
                {viewingNoteId === note.id && (
                  <iframe
                    id={`note-preview-${note.id}`}
                    className="notes-pdf-viewer"
                    title={`${note.title} PDF preview`}
                    src={assetUrl(`/api/notes/${note.id}/view`)}
                  />
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="card-flat notes-empty">
            {notes.length
              ? (isQuestionPaper ? 'No papers match your filters.' : 'No notes match your filters.')
              : (isQuestionPaper ? 'No previous question papers have been added yet.' : 'No notes have been added yet. Check back later.')}
          </div>
        )}
      </section>
    </div>
  );
}
