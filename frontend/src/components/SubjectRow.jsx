export default function SubjectRow({ subject, index, gradeScale, onChange, onRemove, removable }) {
  function update(field, value) {
    onChange(index, { ...subject, [field]: value });
  }

  return (
    <div className="subject-row">
      <input
        type="text"
        placeholder="Subject name"
        value={subject.subjectName}
        onChange={(e) => update('subjectName', e.target.value)}
        aria-label={`Subject ${index + 1} name`}
        className="subject-name"
      />
      <input
        type="text"
        placeholder="Code (optional)"
        value={subject.subjectCode}
        onChange={(e) => update('subjectCode', e.target.value)}
        aria-label={`Subject ${index + 1} code`}
        className="subject-code"
      />
      <input
        type="number"
        placeholder="Credits"
        min="0"
        max="20"
        step="0.5"
        value={subject.credits}
        onChange={(e) => update('credits', e.target.value)}
        aria-label={`Subject ${index + 1} credits`}
        className="subject-credits"
      />
      <select
        value={subject.gradeLetter}
        onChange={(e) => update('gradeLetter', e.target.value)}
        aria-label={`Subject ${index + 1} grade`}
        className="subject-grade"
      >
        <option value="">Grade</option>
        {gradeScale.map((g) => (
          <option key={g.letter} value={g.letter}>
            {g.letter} ({g.points})
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn btn-icon btn-outline"
        onClick={() => onRemove(index)}
        disabled={!removable}
        aria-label={`Remove subject ${index + 1}`}
        title="Remove subject"
      >
        ✕
      </button>
    </div>
  );
}
