import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HeartPulse,
  Image as ImageIcon,
  Mail,
  MapPin,
  MessageSquarePlus,
  Phone,
  Printer,
  ShieldCheck,
  Stethoscope,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { API_BASE_URL } from '../../config/api';
import { ButtonSpinner, FormSkeleton } from '../ui/loading';
import { buildPatientAssessmentReportHtml } from './patientAssessmentHtmlReport';

export interface PatientSubmissionFile {
  id: string;
  originalFilename: string;
  detectedMimeType: string;
  fileSize: number;
  uploadedAt?: string;
}

export interface PatientSubmissionNote {
  id: string;
  text: string;
  byName: string;
  at: string;
}

export interface PatientSubmissionRecord {
  id: string;
  patientName: string;
  contactNumber: string;
  email?: string | null;
  branch: string;
  dateOfBirth?: string | null;
  age?: number | null;
  sex?: string | null;
  address?: string | null;
  requestedServices: string[];
  concerns?: string | null;
  medicalHistory?: { existingConditions?: string; previousTreatments?: string } | null;
  currentMedications?: string[];
  allergies?: string[];
  consentGiven?: boolean;
  consentAt?: string | null;
  assignedCoordinator?: string | null;
  reviewStatus: string;
  submittedAt: string;
  updatedAt?: string | null;
  internalNotes: PatientSubmissionNote[];
  files: PatientSubmissionFile[];
}

interface PatientSubmissionDetailViewProps {
  submission: PatientSubmissionRecord;
  authHeaders: () => Record<string, string>;
  onClose: () => void;
  onSubmissionUpdated: (updated: PatientSubmissionRecord) => void;
  onNotify: (title: string, message: string, tone: 'success' | 'warning' | 'info') => void;
}

const STATUS_META: Record<string, { label: string; className: string }> = {
  SUBMITTED_BY_PATIENT: {
    label: 'Submitted by Patient',
    className: 'border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-300',
  },
  UNDER_CLINICAL_REVIEW: {
    label: 'Under Clinical Review',
    className: 'border-teal-500/30 bg-teal-500/10 text-teal-600 dark:text-teal-300',
  },
  CONTACTED: {
    label: 'Contacted',
    className: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300',
  },
  CLOSED: {
    label: 'Closed',
    className: 'border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-300',
  },
};

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(value?: string | null, withTime = false): string {
  if (!value) return 'Not provided';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return withTime ? d.toLocaleString() : d.toLocaleDateString();
}

export const PatientSubmissionDetailView: React.FC<PatientSubmissionDetailViewProps> = ({
  submission: initialSubmission,
  authHeaders,
  onClose,
  onSubmissionUpdated,
  onNotify,
}) => {
  const [detail, setDetail] = useState<PatientSubmissionRecord>(initialSubmission);
  const [loadingDetail, setLoadingDetail] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [savingAction, setSavingAction] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [loadingFileId, setLoadingFileId] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<{ url: string; filename: string; mimeType: string } | null>(null);
  const [preparingPrint, setPreparingPrint] = useState<'print' | 'pdf' | null>(null);

  useEffect(() => {
    let active = true;
    setDetail(initialSubmission);
    setLoadingDetail(true);
    setDetailError(null);
    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/clinical/patient-submissions/${initialSubmission.id}`, {
          headers: authHeaders(),
        });
        const data = await res.json();
        if (!active) return;
        if (res.ok && data.success && data.data) {
          setDetail(data.data);
        } else {
          setDetailError(data.error || 'Unable to load full assessment details.');
        }
      } catch {
        if (active) setDetailError('Network error while loading full assessment details.');
      } finally {
        if (active) setLoadingDetail(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialSubmission, authHeaders]);

  const handleStatusOrNoteUpdate = async (nextStatus: string, actionKey: string, requireNote = false) => {
    const trimmedNote = noteText.trim();
    if (requireNote && !trimmedNote) {
      onNotify('Note Required', 'Please enter a clinical note before saving.', 'warning');
      return;
    }
    setSavingAction(actionKey);
    try {
      const res = await fetch(`${API_BASE_URL}/api/clinical/patient-submissions/${detail.id}/status`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({
          reviewStatus: nextStatus,
          ...(trimmedNote ? { note: trimmedNote } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        onNotify('Update Failed', data.error || 'Could not update assessment.', 'warning');
        return;
      }
      setDetail(data.data);
      onSubmissionUpdated(data.data);
      if (trimmedNote) setNoteText('');
      setConfirmClose(false);
      onNotify('Assessment Updated', requireNote ? 'Clinical note added.' : 'Review status updated.', 'success');
    } catch {
      onNotify('Network Error', 'Failed to save assessment update.', 'warning');
    } finally {
      setSavingAction(null);
    }
  };

  const handleAccessFile = async (file: PatientSubmissionFile, mode: 'open' | 'preview') => {
    setLoadingFileId(file.id);
    setFileError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/clinical/patient-submissions/${detail.id}/files/${file.id}`, {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || !data.data?.signedUrl) {
        const msg = data.error || 'Unable to access attachment.';
        setFileError(msg);
        onNotify('File Error', msg, 'warning');
        return;
      }
      if (mode === 'preview' && file.detectedMimeType.startsWith('image/')) {
        setPreviewFile({
          url: data.data.signedUrl,
          filename: data.data.filename || file.originalFilename,
          mimeType: data.data.mimeType || file.detectedMimeType,
        });
      } else {
        window.open(data.data.signedUrl, '_blank', 'noopener,noreferrer');
      }
    } catch {
      setFileError('Network error while generating secure file link.');
      onNotify('File Error', 'Network error while accessing attachment.', 'warning');
    } finally {
      setLoadingFileId(null);
    }
  };

  const statusMeta = STATUS_META[detail.reviewStatus] || {
    label: detail.reviewStatus,
    className: 'border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-300',
  };
  const referenceId = `SUB-${detail.id.slice(0, 8).toUpperCase()}`;
  const notesList = Array.isArray(detail.internalNotes) ? [...detail.internalNotes].reverse() : [];

  const prepareAndPrint = async (mode: 'print' | 'pdf') => {
    if (preparingPrint) return;
    setPreparingPrint(mode);
    const previousTitle = document.title;
    try {
      const imageFiles = (detail.files || []).filter((f) => f.detectedMimeType.startsWith('image/'));
      const resolvedUrls: Record<string, string | null> = {};

      await Promise.allSettled(
        imageFiles.map(async (file) => {
          try {
            const res = await fetch(`${API_BASE_URL}/api/clinical/patient-submissions/${detail.id}/files/${file.id}`, {
              headers: authHeaders(),
            });
            const data = await res.json();
            if (res.ok && data.data?.signedUrl) {
              const url = String(data.data.signedUrl);
              resolvedUrls[file.id] = url;
              await new Promise<void>((resolve) => {
                const img = new Image();
                const timer = window.setTimeout(() => resolve(), 4000);
                img.onload = () => {
                  window.clearTimeout(timer);
                  resolve();
                };
                img.onerror = () => {
                  window.clearTimeout(timer);
                  resolvedUrls[file.id] = null;
                  resolve();
                };
                img.src = url;
              });
            } else {
              resolvedUrls[file.id] = null;
            }
          } catch {
            resolvedUrls[file.id] = null;
          }
        })
      );

      const html = buildPatientAssessmentReportHtml({
        detail,
        referenceId,
        statusLabel: statusMeta.label,
        imageUrls: resolvedUrls,
      });

      const safePatientName = detail.patientName.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'Patient';
      document.title = `Patient-Assessment-${referenceId}-${safePatientName}`;

      if (mode === 'pdf') {
        onNotify('Download PDF', 'Choose "Save as PDF" as the destination in the print dialog.', 'info');
      }

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
      }

      const cleanup = () => {
        document.title = previousTitle;
        iframe.remove();
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);

      window.setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        window.setTimeout(cleanup, 2000);
      }, 150);
    } finally {
      setPreparingPrint(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 lg:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="view-assessment-title"
    >
      <div className="flex h-full sm:h-auto sm:max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden sm:rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F8FAFC] dark:bg-[#0B141A] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl">
        {/* Assessment Overview Header */}
        <header className="flex flex-col gap-3 border-b border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={onClose}
                className="mt-0.5 inline-flex items-center gap-1.5 rounded-xl border border-[#E0E5E7] dark:border-[#222D34] px-3 py-1.5 text-xs font-semibold text-[#667781] dark:text-[#8696A0] hover:bg-slate-100 dark:hover:bg-[#202C33] hover:text-[#111B21] dark:hover:text-white transition"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="view-assessment-title" className="text-base sm:text-lg font-bold tracking-tight truncate">
                    {detail.patientName}
                  </h2>
                  <span className="rounded-md bg-slate-100 dark:bg-[#202C33] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#667781] dark:text-[#8696A0]">
                    {referenceId}
                  </span>
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}>
                    {statusMeta.label}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#667781] dark:text-[#8696A0]">
                  Patient Clinical Assessment · Submitted {formatDate(detail.submittedAt, true)}
                  {detail.updatedAt ? ` · Updated ${formatDate(detail.updatedAt, true)}` : ''}
                  {detail.assignedCoordinator ? ` · Assigned: ${detail.assignedCoordinator}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={preparingPrint !== null || loadingDetail}
                onClick={() => prepareAndPrint('print')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] px-3 py-1.5 text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] hover:border-teal-500/50 transition disabled:opacity-50"
              >
                {preparingPrint === 'print' ? <ButtonSpinner /> : <Printer className="h-3.5 w-3.5" />}
                {preparingPrint === 'print' ? 'Preparing...' : 'Print Assessment'}
              </button>
              <button
                type="button"
                disabled={preparingPrint !== null || loadingDetail}
                onClick={() => prepareAndPrint('pdf')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50"
              >
                {preparingPrint === 'pdf' ? <ButtonSpinner /> : <Download className="h-3.5 w-3.5" />}
                {preparingPrint === 'pdf' ? 'Preparing PDF...' : 'Download PDF'}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close assessment view"
                className="rounded-xl p-1.5 text-[#667781] dark:text-[#8696A0] hover:bg-slate-100 dark:hover:bg-[#202C33] transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {detailError && (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-700 dark:text-amber-300">
              {detailError}
            </div>
          )}

          {loadingDetail ? (
            <div className="rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-6">
              <FormSkeleton fields={6} />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Main Column: Patient Info + Clinical Responses + Attachments */}
              <div className="lg:col-span-8 space-y-5">
                {/* 1. Patient Information */}
                <section className="rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 shadow-xs space-y-4">
                  <div className="flex items-center gap-2 border-b border-[#E0E5E7] dark:border-[#222D34] pb-3">
                    <User className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                    <h3 className="text-sm font-bold">Patient Information</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#202C33]/60 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">Full Name</p>
                      <p className="mt-1 font-semibold">{detail.patientName}</p>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#202C33]/60 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">Verified Mobile</p>
                      <p className="mt-1 font-mono font-semibold flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-teal-500" /> {detail.contactNumber}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#202C33]/60 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">Email Address</p>
                      <p className="mt-1 font-medium flex items-center gap-1.5 truncate">
                        <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{detail.email || 'Not provided'}</span>
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#202C33]/60 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">Date of Birth &amp; Age</p>
                      <p className="mt-1 font-medium flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>
                          {detail.dateOfBirth ? formatDate(detail.dateOfBirth) : 'Not provided'}
                          {typeof detail.age === 'number' ? ` (${detail.age} yrs)` : ''}
                        </span>
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#202C33]/60 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">Sex</p>
                      <p className="mt-1 font-medium">{detail.sex || 'Not provided'}</p>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#202C33]/60 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">Address</p>
                      <p className="mt-1 font-medium flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>{detail.address || 'Not provided'}</span>
                      </p>
                    </div>
                  </div>
                </section>

                {/* 2. Submitted Assessment Responses */}
                <section className="rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E0E5E7] dark:border-[#222D34] pb-3">
                    <div className="flex items-center gap-2">
                      <HeartPulse className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                      <h3 className="text-sm font-bold">Patient Assessment Responses</h3>
                    </div>
                    <span className="text-[11px] text-[#667781] dark:text-[#8696A0]">Submitted directly by patient</span>
                  </div>

                  <div className="space-y-4 text-xs">
                    {/* Requested Services */}
                    <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">
                        Preferred / Requested Services
                      </p>
                      {detail.requestedServices?.length ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {detail.requestedServices.map((svc) => (
                            <span
                              key={svc}
                              className="inline-flex items-center gap-1 rounded-full border border-teal-500/30 bg-teal-500/10 px-2.5 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300"
                            >
                              <CheckCircle2 className="h-3 w-3" /> {svc}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1.5 italic text-[#667781] dark:text-[#8696A0]">Not reported</p>
                      )}
                    </div>

                    {/* Main Health Concerns */}
                    <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">
                        Main Reason for Consultation &amp; Concerns
                      </p>
                      {detail.concerns?.trim() ? (
                        <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-[#111B21] dark:text-[#E9EDEF]">
                          {detail.concerns}
                        </p>
                      ) : (
                        <p className="mt-1.5 italic text-[#667781] dark:text-[#8696A0]">Not reported</p>
                      )}
                    </div>

                    {/* Structured Medical Q&A Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">
                          Existing Medical Conditions
                        </p>
                        <p className={`mt-1.5 ${detail.medicalHistory?.existingConditions ? 'font-medium' : 'italic text-[#667781] dark:text-[#8696A0]'}`}>
                          {detail.medicalHistory?.existingConditions || 'Not reported'}
                        </p>
                      </div>

                      <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">
                          Previous Treatments / Procedures
                        </p>
                        <p className={`mt-1.5 ${detail.medicalHistory?.previousTreatments ? 'font-medium' : 'italic text-[#667781] dark:text-[#8696A0]'}`}>
                          {detail.medicalHistory?.previousTreatments || 'Not reported'}
                        </p>
                      </div>

                      <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">
                          Current Medications
                        </p>
                        <p className={`mt-1.5 ${detail.currentMedications?.length ? 'font-medium' : 'italic text-[#667781] dark:text-[#8696A0]'}`}>
                          {detail.currentMedications?.length ? detail.currentMedications.join(', ') : 'None / Not reported'}
                        </p>
                      </div>

                      <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">
                          Known Allergies
                        </p>
                        <p className={`mt-1.5 ${detail.allergies?.length ? 'font-medium text-rose-600 dark:text-rose-300' : 'italic text-[#667781] dark:text-[#8696A0]'}`}>
                          {detail.allergies?.length ? detail.allergies.join(', ') : 'None / Not reported'}
                        </p>
                      </div>
                    </div>

                    {/* Consent Confirmation */}
                    <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F8FAFC] dark:bg-[#202C33]/50 p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className={`h-4 w-4 ${detail.consentGiven ? 'text-emerald-500' : 'text-amber-500'}`} />
                        <span className="font-semibold">Patient Informed Consent</span>
                      </div>
                      <span className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                        {detail.consentGiven
                          ? `Accepted${detail.consentAt ? ` on ${formatDate(detail.consentAt, true)}` : ''}`
                          : 'Not recorded'}
                      </span>
                    </div>
                  </div>
                </section>

                {/* 3. Medical Attachments */}
                <section className="rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E0E5E7] dark:border-[#222D34] pb-3">
                    <div className="flex items-center gap-2">
                      <ClipboardList className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                      <h3 className="text-sm font-bold">Medical Attachments ({detail.files?.length || 0})</h3>
                    </div>
                    <span className="text-[11px] text-[#667781] dark:text-[#8696A0]">Private signed access (120s TTL)</span>
                  </div>

                  {fileError && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
                      {fileError}
                    </div>
                  )}

                  {detail.files?.length ? (
                    <div className="space-y-2.5">
                      {detail.files.map((f) => {
                        const isImage = f.detectedMimeType.startsWith('image/');
                        const isLoading = loadingFileId === f.id;
                        return (
                          <div
                            key={f.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3 text-xs"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="rounded-lg bg-teal-500/10 p-2 text-teal-600 dark:text-teal-400 shrink-0">
                                {isImage ? <ImageIcon className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold truncate">{f.originalFilename}</p>
                                <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                                  {f.detectedMimeType} · {formatFileSize(f.fileSize)}
                                  {f.uploadedAt ? ` · Uploaded ${formatDate(f.uploadedAt, true)}` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {isImage && (
                                <button
                                  type="button"
                                  disabled={isLoading}
                                  onClick={() => handleAccessFile(f, 'preview')}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E0E5E7] dark:border-[#222D34] px-2.5 py-1.5 font-semibold hover:border-teal-500/50 transition disabled:opacity-50"
                                >
                                  {isLoading ? <ButtonSpinner /> : <Eye className="h-3.5 w-3.5" />} Preview
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isLoading}
                                onClick={() => handleAccessFile(f, 'open')}
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-600/10 text-teal-600 dark:text-teal-400 px-2.5 py-1.5 font-semibold hover:bg-teal-600/20 transition disabled:opacity-50"
                              >
                                {isLoading ? <ButtonSpinner /> : isImage ? <Download className="h-3.5 w-3.5" /> : <ExternalLink className="h-3.5 w-3.5" />}
                                {isImage ? 'Open / Download' : 'View Document'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs italic text-[#667781] dark:text-[#8696A0]">No medical documents were uploaded with this assessment.</p>
                  )}
                </section>
              </div>

              {/* Right Panel: Clinical Review & Internal Notes */}
              <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-0">
                <section className="rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 shadow-xs space-y-4">
                  <div className="flex items-center gap-2 border-b border-[#E0E5E7] dark:border-[#222D34] pb-3">
                    <Stethoscope className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                    <h3 className="text-sm font-bold">Clinical Review Panel</h3>
                  </div>

                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#202C33]/60 p-3 text-xs space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">Current Review Status</p>
                    <p className="font-bold text-teal-600 dark:text-teal-400">{statusMeta.label}</p>
                    <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">Branch: {detail.branch}</p>
                  </div>

                  {/* Add Clinical Note */}
                  <div className="space-y-2 text-xs">
                    <label htmlFor="clinical-review-note" className="block font-semibold">
                      Add Clinical / Internal Note
                    </label>
                    <textarea
                      id="clinical-review-note"
                      rows={3}
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Enter clinician observations or follow-up instructions..."
                      className="w-full rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F8FAFC] dark:bg-[#202C33] p-3 text-xs focus:border-teal-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingAction !== null || !noteText.trim()}
                      onClick={() => handleStatusOrNoteUpdate(detail.reviewStatus, 'note', true)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300 px-3.5 py-2 font-semibold hover:bg-teal-500/20 transition disabled:opacity-50"
                    >
                      {savingAction === 'note' ? <ButtonSpinner /> : <MessageSquarePlus className="h-3.5 w-3.5" />}
                      Save Clinical Note
                    </button>
                  </div>

                  {/* Review Status Actions */}
                  <div className="space-y-2 pt-2 border-t border-[#E0E5E7] dark:border-[#222D34] text-xs">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">
                      Update Workflow Status
                    </p>
                    <button
                      type="button"
                      disabled={savingAction !== null || detail.reviewStatus === 'UNDER_CLINICAL_REVIEW'}
                      onClick={() => handleStatusOrNoteUpdate('UNDER_CLINICAL_REVIEW', 'review')}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-3.5 py-2 font-semibold transition disabled:opacity-50"
                    >
                      {savingAction === 'review' ? <ButtonSpinner /> : <Stethoscope className="h-3.5 w-3.5" />}
                      Mark Under Clinical Review
                    </button>
                    <button
                      type="button"
                      disabled={savingAction !== null || detail.reviewStatus === 'CONTACTED'}
                      onClick={() => handleStatusOrNoteUpdate('CONTACTED', 'contacted')}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 font-semibold transition disabled:opacity-50"
                    >
                      {savingAction === 'contacted' ? <ButtonSpinner /> : <UserCheck className="h-3.5 w-3.5" />}
                      Mark Patient Contacted
                    </button>

                    {!confirmClose ? (
                      <button
                        type="button"
                        disabled={savingAction !== null || detail.reviewStatus === 'CLOSED'}
                        onClick={() => setConfirmClose(true)}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E0E5E7] dark:border-[#222D34] px-3.5 py-2 font-semibold text-[#667781] dark:text-[#8696A0] hover:bg-slate-100 dark:hover:bg-[#202C33] transition disabled:opacity-50"
                      >
                        Close Assessment
                      </button>
                    ) : (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
                        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Confirm closing this patient assessment?
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={savingAction !== null}
                            onClick={() => handleStatusOrNoteUpdate('CLOSED', 'closed')}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-700 hover:bg-slate-800 text-white py-1.5 font-semibold disabled:opacity-50"
                          >
                            {savingAction === 'closed' && <ButtonSpinner />} Confirm Close
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClose(false)}
                            className="rounded-lg border border-[#E0E5E7] dark:border-[#222D34] px-3 py-1.5 font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Clinical Notes History */}
                  <div className="space-y-2.5 pt-2 border-t border-[#E0E5E7] dark:border-[#222D34]">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667781] dark:text-[#8696A0]">
                      Clinical Notes History ({notesList.length})
                    </p>
                    {notesList.length ? (
                      <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                        {notesList.map((note) => (
                          <div key={note.id} className="rounded-xl bg-[#F8FAFC] dark:bg-[#202C33]/60 p-3 text-xs space-y-1">
                            <p className="whitespace-pre-wrap">{note.text}</p>
                            <p className="text-[10px] text-[#667781] dark:text-[#8696A0]">
                              {note.byName} · {formatDate(note.at, true)}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs italic text-[#667781] dark:text-[#8696A0]">No clinical notes recorded yet.</p>
                    )}
                  </div>
                </section>
              </aside>
            </div>
          )}
        </div>
      </div>

      {/* Inline Image Preview Lightbox */}
      {previewFile && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="max-w-3xl w-full rounded-2xl bg-white dark:bg-[#111B21] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E0E5E7] dark:border-[#222D34] px-4 py-3 text-xs">
              <span className="font-semibold truncate">{previewFile.filename}</span>
              <div className="flex items-center gap-2">
                <a
                  href={previewFile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-600 text-white px-2.5 py-1 font-semibold hover:bg-teal-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open Full
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-[#202C33]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="max-h-[75vh] overflow-auto bg-slate-950 flex items-center justify-center p-4">
              <img src={previewFile.url} alt={previewFile.filename} className="max-h-[70vh] w-auto rounded-lg object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
