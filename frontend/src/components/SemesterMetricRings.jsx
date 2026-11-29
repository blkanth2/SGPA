function getProgress(value, maximum) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return 0;
  return Math.min(100, Math.max(0, (numericValue / maximum) * 100));
}

export default function SemesterMetricRings({ data, display = 'diamonds' }) {
  const metrics = [
    {
      label: 'CGPA',
      value: data.cgpa != null ? data.cgpa.toFixed(3) : '—',
      variant: 'cgpa',
      progress: getProgress(data.cgpa, 10),
      color: '#D7860B',
    },
    {
      label: 'Approx. Percentage',
      value: data.percentage != null ? `${data.percentage}%` : '—',
      variant: 'percentage',
      progress: getProgress(data.percentage, 100),
      color: '#1E88C7',
    },
    {
      label: 'Backlogs',
      value: data.backlogCount ?? 0,
      variant: 'backlogs',
      progress: data.backlogCount > 0 ? 100 : 0,
      color: '#C0392B',
    },
  ];

  return (
    <div className="semester-summary-rings" role="group" aria-label="Academic performance summary">
      {metrics.map((metric) => (
        <div
          className={`semester-metric semester-metric--${metric.variant}${display === 'rings' ? '' : ' semester-metric--diamond'}`}
          key={metric.label}
        >
          {display === 'rings' ? (
            <>
              <div className="semester-metric-label">{metric.label}</div>
              <div
                className="semester-progress-ring"
                role="img"
                aria-label={`${metric.label}: ${metric.value}`}
                style={{
                  '--ring-progress': `${metric.progress}%`,
                  '--ring-color': metric.color,
                }}
              >
                <div className={`semester-progress-value${metric.variant === 'backlogs' ? ' backlog-progress-value' : ''}`}>
                  {metric.value}
                </div>
              </div>
            </>
          ) : (
            <div
              className={`semester-metric-diamond semester-metric-diamond--${metric.variant}`}
              role="img"
              aria-label={`${metric.label}: ${metric.value}`}
            >
              <div className="semester-diamond-content">
                <div className="semester-diamond-label">{metric.label}</div>
                <div className="semester-diamond-value">{metric.value}</div>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
