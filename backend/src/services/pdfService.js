const PDFDocument = require('pdfkit');

const BLUE = '#0B4F86';
const HEADER_FILL = '#DCE6F8';
const BORDER = '#AEB7C5';
const TEXT = '#202020';

function formatGeneratedAt(date = new Date()) {
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function drawTitle(doc) {
  const pageWidth = doc.page.width;
  doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(17).text('JNTUK', 0, 28, {
    width: pageWidth,
    align: 'center',
  });
  doc.fontSize(11).text('GRADE CARD', 0, 50, { width: pageWidth, align: 'center' });
  doc.moveTo(pageWidth / 2 - 48, 70).lineTo(pageWidth / 2 + 48, 70).lineWidth(1).strokeColor(BLUE).stroke();
}

function drawStudentDetails(doc, { student, semester, regulation }) {
  const leftX = 54;
  const rightX = 302;
  const labelWidth = 72;
  const valueWidth = 190;
  const rowGap = 16;
  const left = [
    ['Examination', semester.label || `Semester ${semester.number}`],
    ['Regulation', regulation || '—'],
    ['College', student.collegeName || '—'],
  ];
  const right = [
    ['Hall Ticket No', student.rollNumber || '—'],
    ['Branch', student.branch || '—'],
    ['Student Name', student.fullName || '—'],
  ];

  doc.fillColor(TEXT).font('Helvetica').fontSize(7.5);
  left.forEach(([label, value], index) => {
    const y = 88 + index * rowGap;
    doc.font('Helvetica-Bold').text(`${label}:`, leftX, y, { width: labelWidth });
    doc.font('Helvetica').text(String(value), leftX + labelWidth, y, { width: valueWidth });
  });
  right.forEach(([label, value], index) => {
    const y = 88 + index * rowGap;
    doc.font('Helvetica-Bold').text(`${label}:`, rightX, y, { width: labelWidth + 8 });
    doc.font('Helvetica').text(String(value), rightX + labelWidth + 8, y, { width: 190 });
  });
  doc.y = 161;
}

function drawSubjectsTable(doc, subjects, totalCredits) {
  const startX = 54;
  const width = doc.page.width - 108;
  const headerHeight = 22;
  const rowHeight = 22;
  const columns = [
    { label: 'S.No', width: 36, align: 'center' },
    { label: 'Course Title', width: 205, align: 'left' },
    { label: 'Grade Secured', width: 70, align: 'center' },
    { label: 'Grade Points', width: 64, align: 'center' },
    { label: 'Status', width: 55, align: 'center' },
    { label: 'Credits Obtained', width: width - 430, align: 'center' },
  ];
  let y = doc.y;

  doc.rect(startX, y, width, headerHeight).fill(HEADER_FILL).strokeColor(BORDER).stroke();
  let x = startX;
  doc.fillColor(TEXT).font('Helvetica-Bold').fontSize(7.5);
  columns.forEach((column) => {
    doc.text(column.label, x + 3, y + 7, { width: column.width - 6, align: column.align });
    x += column.width;
  });

  y += headerHeight;
  subjects.forEach((subject, index) => {
    const grade = String(subject.gradeLetter || '').toUpperCase();
    const status = ['F', 'AB'].includes(grade) ? 'Fail' : 'Pass';
    const values = [
      index + 1,
      subject.subjectName || '—',
      grade || '—',
      subject.gradePoint == null ? '—' : Number(subject.gradePoint).toString(),
      status,
      Number(subject.credits).toString(),
    ];
    x = startX;
    doc.rect(startX, y, width, rowHeight).fill(index % 2 === 0 ? '#FFFFFF' : '#FAFAFC').strokeColor(BORDER).stroke();
    doc.fillColor(TEXT).font('Helvetica').fontSize(8);
    columns.forEach((column, columnIndex) => {
      doc.text(String(values[columnIndex]), x + 3, y + 7, { width: column.width - 6, align: column.align });
      x += column.width;
    });
    y += rowHeight;
  });

  x = startX;
  doc.rect(startX, y, width, rowHeight).fill(HEADER_FILL).strokeColor(BORDER).stroke();
  doc.fillColor(TEXT).font('Helvetica-Bold').fontSize(8);
  columns.forEach((column, columnIndex) => {
    const value = columnIndex === 1 ? 'TOTAL' : columnIndex === 5 ? Number(totalCredits).toString() : '';
    doc.text(value, x + 3, y + 7, { width: column.width - 6, align: column.align });
    x += column.width;
  });
  doc.y = y + rowHeight + 12;
}

function drawResult(doc, { sgpa, percentage, generatedAt }) {
  const x = 54;
  const y = doc.y;
  doc.fillColor(TEXT).font('Helvetica-Bold').fontSize(8.5);
  doc.text(`SGPA: ${Number(sgpa).toFixed(3)}`, x, y);
  doc.text(`Percentage: ${percentage == null ? '—' : `${Number(percentage).toFixed(2)}%`}`, x, y + 15);
  doc
    .fillColor('#555555')
    .font('Helvetica')
    .fontSize(7.5)
    .text(`Generated on: ${generatedAt}`, x, y + 30);
}

function renderSemesterGradeCard(stream, { student, regulation, semester, subjects, result }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true });
    doc.on('error', reject);
    doc.pipe(stream);
    stream.on('finish', resolve);

    drawTitle(doc);
    drawStudentDetails(doc, { student, semester, regulation });
    drawSubjectsTable(doc, subjects, result.totalCredits);
    drawResult(doc, { sgpa: result.sgpa, percentage: result.percentage, generatedAt: formatGeneratedAt() });
    doc.end();
  });
}

module.exports = { renderSemesterGradeCard };
