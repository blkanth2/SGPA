/** Generates a student-generated semester grade card PDF. */
const PDFDocument = require('pdfkit');
const path = require('path');

const NAVY = '#17365D';
const BLUE_PALE = '#E8EEF9';
const BORDER = '#AEB8C5';
const INK = '#1F2937';
const MUTED = '#6B7280';
const MARGIN = 56;
const HEADER_IMAGE = path.join(__dirname, 'jntuk-grade-card-heading.png');

function fitText(doc, value, font, fontSize, width) {
  let text = value == null ? '—' : String(value).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  doc.font(font).fontSize(fontSize);
  if (doc.widthOfString(text) <= width) return text;
  while (text.length && doc.widthOfString(`${text}...`) > width) {
    text = text.slice(0, -1);
  }
  return text ? `${text.trimEnd()}...` : '...';
}

function formatNumber(value, decimals = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return number.toFixed(decimals).replace(/\.?0+$/, '');
}

function semesterExamName(semester) {
  const number = Number(semester.number);
  if (!Number.isInteger(number) || number < 1) return semester.label || '—';
  return `${Math.ceil(number / 2)}-${number % 2 === 1 ? 1 : 2} Semester`;
}

function drawHeader(doc) {
  const pageWidth = doc.page.width;

  doc.image(HEADER_IMAGE, (pageWidth - 145) / 2, 10, { width: 145 });

  doc.y = 78;
}

function drawMetadataField(doc, x, y, width, label, value) {
  const labelText = `${label}:`;
  const labelFontSize = 7.5;
  doc.font('Helvetica-Bold').fontSize(labelFontSize);
  const labelWidth = doc.widthOfString(labelText) + 5;
  doc
    .fillColor(NAVY)
    .font('Helvetica-Bold')
    .fontSize(labelFontSize)
    .text(labelText, x, y, { width: labelWidth, height: 11 });
  doc
    .fillColor(INK)
    .font('Helvetica')
    .fontSize(labelFontSize)
    .text(fitText(doc, value, 'Helvetica', labelFontSize, width - labelWidth), x + labelWidth, y, {
      width: width - labelWidth,
      height: 11,
    });
}

function drawStudentDetails(doc, { student, semester }) {
  const startX = MARGIN;
  const width = doc.page.width - MARGIN * 2;
  const gap = 14;
  const columnWidth = (width - gap) / 2;
  const exam = semesterExamName(semester);
  const rows = [
    [['Examination', exam], ['Hall Ticket No', student.rollNumber]],
    [['Course', student.course || 'B.Tech'], ['Branch', student.branch]],
    [['College', student.collegeName], ['Student Name', student.fullName]],
  ];
  let y = doc.y;

  rows.forEach(([left, right]) => {
    drawMetadataField(doc, startX, y, columnWidth, left[0], left[1]);
    drawMetadataField(doc, startX + columnWidth + gap, y, columnWidth, right[0], right[1]);
    y += 16;
  });

  doc.y = y + 13;
}

function drawSubjectsTable(doc, subjects, totalCredits) {
  const startX = MARGIN;
  const width = doc.page.width - MARGIN * 2;
  const labels = ['S.No', 'Course Title', 'Grade Secured', 'Grade Points', 'Status', 'Credits Obtained'];
  const colWidths = [30, 164, 84, 65, 58, width - 401];
  const aligns = ['center', 'left', 'center', 'center', 'center', 'center'];
  const headerHeight = 20;
  const rowHeight = 18;
  let y = doc.y;

  function drawCell(text, column, rowY, rowHeightValue, fill, options = {}) {
    const x = startX + colWidths.slice(0, column).reduce((sum, value) => sum + value, 0);
    const cellWidth = colWidths[column];
    doc.rect(x, rowY, cellWidth, rowHeightValue).fillAndStroke(fill, BORDER);
    const font = options.bold ? 'Helvetica-Bold' : 'Helvetica';
    const fontSize = options.fontSize || 8;
    const value = fitText(doc, text, font, fontSize, cellWidth - 8);
    doc
      .fillColor(options.color || INK)
      .font(font)
      .fontSize(fontSize)
      .text(value, x + 4, rowY + (rowHeightValue - fontSize) / 2 - 1, {
        width: cellWidth - 8,
        height: rowHeightValue - 4,
        align: options.align || aligns[column],
      });
  }

  labels.forEach((label, column) => {
    drawCell(label, column, y, headerHeight, BLUE_PALE, {
      bold: true,
      color: NAVY,
      fontSize: 7.8,
    });
  });
  y += headerHeight;

  subjects.forEach((subject, index) => {
    const fill = index % 2 === 0 ? '#FFFFFF' : '#F6F8FB';
    const values = [
      String(index + 1),
      subject.subjectName,
      subject.gradeLetter,
      formatNumber(subject.gradePoint),
      subject.isPassing ? 'Pass' : 'Fail',
      formatNumber(subject.credits),
    ];
    values.forEach((value, column) => {
      drawCell(value, column, y, rowHeight, fill, {
        color: INK,
        fontSize: 8.2,
      });
    });
    y += rowHeight;
  });

  const totalValues = ['', 'TOTAL', '', '', '', formatNumber(totalCredits)];
  totalValues.forEach((value, column) => {
    drawCell(value, column, y, headerHeight, BLUE_PALE, {
      bold: true,
      color: NAVY,
      fontSize: 8,
      align: column === 1 ? 'left' : aligns[column],
    });
  });

  doc.y = y + headerHeight + 16;
}

function drawResultSummary(doc, { sgpa, percentage }) {
  const startX = MARGIN;
  const y = doc.y;

  doc
    .fillColor(INK)
    .font('Helvetica-Bold')
    .fontSize(10)
    .text(`SGPA: ${Number(sgpa).toFixed(2)}`, startX, y);
  doc
    .fillColor(INK)
    .font('Helvetica-Bold')
    .fontSize(10)
    .text(`Percentage: ${percentage == null ? '—' : `${Number(percentage).toFixed(2)}%`}`, startX, y + 18);

  doc.y = y + 36;
}

function drawFooter(doc, { generatedAt }) {
  const startX = MARGIN;
  const width = doc.page.width - MARGIN * 2;
  const generatedAtY = doc.y + 5;
  doc
    .fillColor(MUTED)
    .font('Helvetica')
    .fontSize(6.5)
    .text(`Generated on: ${generatedAt}`, startX, generatedAtY, { width });
  doc.text('Student-generated report', startX, doc.page.height - 28, {
    width,
    align: 'center',
  });
}

/**
 * Renders a semester grade card PDF into the given writable stream (e.g. an
 * HTTP response) and resolves when finished.
 */
function renderSemesterGradeCard(stream, {
  student,
  semester,
  subjects,
  result,
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0 });
    doc.on('error', reject);
    doc.pipe(stream);
    stream.on('finish', resolve);

    drawHeader(doc);
    drawStudentDetails(doc, { student, semester });
    drawSubjectsTable(doc, subjects, result.earnedCredits);
    drawResultSummary(doc, result);

    const now = new Date();
    const generatedAt = `${now.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })} ${now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).toLowerCase()}`;
    drawFooter(doc, { generatedAt });

    doc.end();
  });
}

module.exports = { renderSemesterGradeCard };
