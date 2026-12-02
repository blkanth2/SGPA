export default function SubjectRow({ subject, index, gradeScale, onChange, onRemove, removable }) {
  const selectedGrade = gradeScale.find((grade) => (
    grade.letter.toUpperCase() === subject.gradeLetter.toUpperCase()
  ));
  const isFailed = selectedGrade && !selectedGrade.isPassing;

  function update(field, value) {
    onChange(index, { ...subject, [field]: value });
  }

  function updateGrade(gradeLetter) {
    const grade = gradeScale.find((item) => item.letter === gradeLetter);
    const credits = grade && !grade.isPassing
      ? '0'
      : Number(subject.credits) === 0 ? '' : subject.credits;
    onChange(index, { ...subject, gradeLetter, credits });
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
        min="-5"
        max="20"
        step="0.01"
        value={isFailed ? '0' : subject.credits}
        onChange={(e) => update('credits', e.target.value)}
        disabled={isFailed}
        aria-label={`Subject ${index + 1} credits`}
        className="subject-credits"
      />
      <select
        value={subject.gradeLetter}
        onChange={(e) => updateGrade(e.target.value)}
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
