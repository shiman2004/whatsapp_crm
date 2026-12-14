import type { PatientSubmissionRecord } from './PatientSubmissionDetailView';

export interface BuildReportHtmlParams {
  detail: PatientSubmissionRecord;
  referenceId: string;
  statusLabel: string;
  imageUrls: Record<string, string | null>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDateTime(value?: string | null): string {
  if (!value) return 'Not provided';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const mon = MONTHS[d.getMonth()];
  const day = String(d.getDate()).padStart(2, '0');
  const year = d.getFullYear();
  let hours = d.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  const hh = String(hours).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${mon} ${day}, ${year}, ${hh}:${mm} ${ampm}`;
}

function formatDateOnly(value?: string | null): string {
  if (!value) return 'Not provided';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const mon = MONTHS[d.getMonth()];
  const day = String(d.getDate()).padStart(2, '0');
  const year = d.getFullYear();
  return `${mon} ${day}, ${year}`;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function textOrPlaceholder(value: string | null | undefined, placeholder: string): string {
  const trimmed = value?.trim();
  return trimmed ? escapeHtml(trimmed) : `<span class="muted-italic">${escapeHtml(placeholder)}</span>`;
}

export function buildPatientAssessmentReportHtml({
  detail,
  referenceId,
  statusLabel,
  imageUrls,
}: BuildReportHtmlParams): string {
  const safeRef = escapeHtml(referenceId);
  const safeSubmittedAt = escapeHtml(formatDateTime(detail.submittedAt));

  const patientGridRows: Array<[string, string, string, string]> = [
    [
      'Full Name',
      textOrPlaceholder(detail.patientName, 'Not provided'),
      'Reference',
      safeRef,
    ],
    [
      'Date of Birth',
      detail.dateOfBirth ? escapeHtml(formatDateOnly(detail.dateOfBirth)) : '<span class="muted-italic">Not provided</span>',
      'Age',
      typeof detail.age === 'number' ? `${escapeHtml(detail.age)} years` : '<span class="muted-italic">Not provided</span>',
    ],
    [
      'Gender',
      textOrPlaceholder(detail.sex, 'Not provided'),
      'Contact Number',
      textOrPlaceholder(detail.contactNumber, 'Not provided'),
    ],
    [
      'Email',
      textOrPlaceholder(detail.email, 'Not provided'),
      'Address',
      textOrPlaceholder(detail.address, 'Not provided'),
    ],
  ];

  const assessmentGridRows: Array<[string, string, string, string]> = [
    ['Title', 'Patient Clinical Assessment', 'Branch', textOrPlaceholder(detail.branch, 'Not provided')],
    ['Status', escapeHtml(statusLabel), 'Submitted', safeSubmittedAt],
  ];

  const renderFourColTable = (rows: Array<[string, string, string, string]>) =>
    `<table class="kv-table kv-table-4">
      <tbody>
        ${rows
          .map(
            ([l1, v1, l2, v2]) => `
          <tr class="avoid-break">
            <td class="label-4">${escapeHtml(l1)}</td>
            <td class="value-4">${v1}</td>
            <td class="label-4">${escapeHtml(l2)}</td>
            <td class="value-4">${v2}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`;

  const responseRows: Array<[string, string]> = [
    [
      'Requested Services',
      detail.requestedServices?.length
        ? escapeHtml(detail.requestedServices.join(', '))
        : '<span class="muted-italic">Not answered</span>',
    ],
    [
      'Main Reason for Consultation & Concerns',
      detail.concerns?.trim()
        ? `<span class="pre-wrap">${escapeHtml(detail.concerns.trim())}</span>`
        : '<span class="muted-italic">Not answered</span>',
    ],
  ];

  const medicalRows: Array<[string, string]> = [
    [
      'Existing Conditions',
      detail.medicalHistory?.existingConditions?.trim()
        ? escapeHtml(detail.medicalHistory.existingConditions.trim())
        : '<span class="muted-italic">None recorded</span>',
    ],
    [
      'Previous Treatments',
      detail.medicalHistory?.previousTreatments?.trim()
        ? escapeHtml(detail.medicalHistory.previousTreatments.trim())
        : '<span class="muted-italic">None recorded</span>',
    ],
    [
      'Current Medications',
      detail.currentMedications?.length
        ? escapeHtml(detail.currentMedications.join(', '))
        : '<span class="muted-italic">None recorded</span>',
    ],
    [
      'Known Allergies',
      detail.allergies?.length
        ? escapeHtml(detail.allergies.join(', '))
        : '<span class="muted-italic">None recorded</span>',
    ],
  ];

  const files = Array.isArray(detail.files) ? detail.files : [];
  const filesHtml = files.length
    ? files
        .map((file) => {
          const isImage = file.detectedMimeType.startsWith('image/');
          const url = imageUrls[file.id];
          const thumbHtml = isImage
            ? url
              ? `<div class="thumb-wrap"><img src="${escapeHtml(url)}" alt="${escapeHtml(file.originalFilename)}" class="thumb-img" /></div>`
              : `<div class="muted-italic">Image preview unavailable</div>`
            : '';
          return `
            <tr class="avoid-break">
              <td class="label-cell">${escapeHtml(file.originalFilename)}</td>
              <td class="value-cell">
                <div>${escapeHtml(file.detectedMimeType || 'Unknown type')} &middot; ${escapeHtml(formatFileSize(file.fileSize))}</div>
                ${thumbHtml}
              </td>
            </tr>`;
        })
        .join('')
    : `<tr><td colspan="2" class="muted-italic">No supporting documents attached</td></tr>`;

  const notes = Array.isArray(detail.internalNotes) ? [...detail.internalNotes].reverse() : [];
  const notesHtml = notes.length
    ? notes
        .map(
          (note) => `
          <div class="note-item avoid-break">
            <div class="pre-wrap">${escapeHtml(note.text)}</div>
            <div class="note-meta">${escapeHtml(note.byName || 'Staff')} &middot; ${escapeHtml(formatDateTime(note.at))}</div>
          </div>`
        )
        .join('')
    : `<p class="muted-italic">No clinician notes recorded yet</p>`;

  const consentText = detail.consentGiven
    ? `Patient informed consent accepted${detail.consentAt ? ` on ${formatDateTime(detail.consentAt)}` : ''}.`
    : 'Patient consent not recorded';

  const renderKeyValueTable = (rows: Array<[string, string]>) =>
    `<table class="kv-table">
      <tbody>
        ${rows
          .map(
            ([label, value]) => `
          <tr class="avoid-break">
            <td class="label-cell">${escapeHtml(label)}</td>
            <td class="value-cell">${value}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Patient-Assessment-${safeRef}</title>
  <style>
    @page {
      size: A4;
      margin: 9mm 12mm 11mm 12mm;

      @bottom-left {
        content: "CONFIDENTIAL: FOR AUTHORIZED HEALTHCARE USE ONLY";
        font-family: "Segoe UI", Arial, sans-serif;
        font-size: 7.5pt;
        color: #6B7280;
      }

      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: "Segoe UI", Arial, sans-serif;
        font-size: 7.5pt;
        color: #6B7280;
      }
    }

    * {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: #111827;
      font-family: "Segoe UI", Arial, sans-serif;
      font-size: 8.5pt;
      line-height: 1.32;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .report {
      width: 100%;
      max-width: 186mm;
      margin: 0 auto;
      background: #FFFFFF;
    }

    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding-bottom: 6px;
      margin-bottom: 10px;
      border-bottom: 1.5px solid #0F6B5C;
    }

    .clinic-name {
      margin: 0;
      font-size: 9.5pt;
      font-weight: 700;
      color: #0F6B5C;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .doc-title {
      margin: 1px 0 0 0;
      font-size: 13pt;
      font-weight: 700;
      color: #111827;
      letter-spacing: -0.01em;
    }

    .header-meta {
      text-align: right;
      font-size: 8pt;
      color: #6B7280;
      line-height: 1.3;
    }

    .section {
      margin-bottom: 9px;
    }

    .section-heading {
      margin: 0 0 4px 0;
      padding-bottom: 2px;
      font-size: 9.5pt;
      font-weight: 700;
      color: #0F6B5C;
      border-bottom: 1px solid #D1D5DB;
      break-after: avoid;
      page-break-after: avoid;
    }

    .kv-table {
      width: 100%;
      border-collapse: collapse;
    }

    .kv-table td {
      padding: 2px 6px 2px 0;
      vertical-align: top;
      text-align: left;
    }

    .label-cell {
      width: 30%;
      font-weight: 600;
      color: #4B5563;
    }

    .value-cell {
      width: 70%;
      color: #111827;
    }

    .label-4 {
      width: 16%;
      font-weight: 600;
      color: #4B5563;
    }

    .value-4 {
      width: 34%;
      color: #111827;
    }

    .muted-italic {
      color: #6B7280;
      font-style: italic;
    }

    .pre-wrap {
      white-space: pre-wrap;
    }

    .thumb-wrap {
      margin-top: 4px;
    }

    .thumb-img {
      max-width: 110px;
      max-height: 65px;
      object-fit: contain;
      display: block;
    }

    .note-item {
      margin-bottom: 4px;
    }

    .note-meta {
      font-size: 7.5pt;
      color: #6B7280;
      margin-top: 1px;
    }

    .consent-line {
      margin: 0 0 10px 0;
      color: #111827;
    }

    .signature-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
    }

    .signature-table td {
      width: 25%;
      padding-right: 12px;
      vertical-align: bottom;
    }

    .signature-table td:last-child {
      padding-right: 0;
    }

    .sig-line {
      border-bottom: 1px solid #374151;
      height: 16px;
    }

    .sig-label {
      margin-top: 3px;
      font-size: 7.5pt;
      color: #4B5563;
      font-weight: 600;
    }

    .avoid-break {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    @media screen {
      body {
        padding: 10mm 12mm;
      }
    }
  </style>
</head>
<body>
  <div class="report">
    <header class="header">
      <div>
        <p class="clinic-name">ROYAL WELLNESS</p>
        <h1 class="doc-title">PATIENT ASSESSMENT REPORT</h1>
      </div>
      <div class="header-meta">
        <div>Ref: ${safeRef}</div>
        <div>Submitted: ${safeSubmittedAt}</div>
      </div>
    </header>

    <section class="section avoid-break">
      <h2 class="section-heading">1. Patient Information</h2>
      ${renderFourColTable(patientGridRows)}
    </section>

    <section class="section avoid-break">
      <h2 class="section-heading">2. Assessment Details</h2>
      ${renderFourColTable(assessmentGridRows)}
    </section>

    <section class="section">
      <h2 class="section-heading">3. Assessment Responses</h2>
      ${renderKeyValueTable(responseRows)}
    </section>

    <section class="section avoid-break">
      <h2 class="section-heading">4. Medical History</h2>
      ${renderKeyValueTable(medicalRows)}
    </section>

    <section class="section">
      <h2 class="section-heading">5. Supporting Documents (${files.length})</h2>
      <table class="kv-table">
        <tbody>${filesHtml}</tbody>
      </table>
    </section>

    <section class="section">
      <h2 class="section-heading">6. Clinical Review</h2>
      <table class="kv-table">
        <tbody>
          <tr>
            <td class="label-cell">Review Status</td>
            <td class="value-cell">${escapeHtml(statusLabel)}</td>
          </tr>
          <tr>
            <td class="label-cell">Clinician Notes</td>
            <td class="value-cell">${notesHtml}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="section avoid-break">
      <h2 class="section-heading">7. Declaration</h2>
      <p class="consent-line">${escapeHtml(consentText)}</p>
      <table class="signature-table">
        <tbody>
          <tr>
            <td>
              <div class="sig-line"></div>
              <div class="sig-label">Patient Signature</div>
            </td>
            <td>
              <div class="sig-line"></div>
              <div class="sig-label">Clinician Signature</div>
            </td>
            <td>
              <div class="sig-line"></div>
              <div class="sig-label">Clinician Name</div>
            </td>
            <td>
              <div class="sig-line"></div>
              <div class="sig-label">Date</div>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</body>
</html>`;
}
