import React, { useCallback, useEffect, useState } from 'react';
import { Link2, Copy, Send, RefreshCw, Ban, FileText, ExternalLink } from 'lucide-react';
import { API_BASE_URL } from '../../config/api';
import { useCrm } from '../../context/CrmContext';

interface Invitation {
  id: string;
  patientName: string;
  registeredPhone: string;
  branch: string;
  status: string;
  expiresAt: string;
  submittedAt?: string | null;
}

interface Submission {
  id: string;
  patientName: string;
  contactNumber: string;
  branch: string;
  requestedServices: string[];
  concerns?: string;
  reviewStatus: string;
  submittedAt: string;
  internalNotes: Array<{ id: string; text: string; byName: string; at: string }>;
  files: Array<{ id: string; originalFilename: string; detectedMimeType: string; fileSize: number }>;
}

export const PatientPortalManager: React.FC = () => {
  const { getAuthToken, notify } = useCrm();
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [patientName, setPatientName] = useState('');
  const [registeredPhone, setRegisteredPhone] = useState('');
  const [branch, setBranch] = useState('Colombo');
  const [generatedLink, setGeneratedLink] = useState('');
  const [selectedSub, setSelectedSub] = useState<Submission | null>(null);
  const [noteText, setNoteText] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const authHeaders = useCallback(() => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${getAuthToken()}`,
  }), [getAuthToken]);

  const loadData = useCallback(async () => {
    const [invRes, subRes] = await Promise.all([
      fetch(`${API_BASE_URL}/api/clinical/patient-invitations`, { headers: authHeaders() }),
      fetch(`${API_BASE_URL}/api/clinical/patient-submissions`, { headers: authHeaders() }),
    ]);
    if (invRes.ok) {
      const d = await invRes.json();
      setInvitations(d.data || []);
    }
    if (subRes.ok) {
      const d = await subRes.json();
      setSubmissions(d.data || []);
    }
  }, [authHeaders]);

  useEffect(() => { void loadData(); }, [loadData]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`${API_BASE_URL}/api/clinical/patient-invitations`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ patientName, registeredPhone, branch }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      const url = `${window.location.origin}/patient-assessment/${data.data.rawToken}`;
      setGeneratedLink(url);
      setPatientName('');
      setRegisteredPhone('');
      notify('Assessment Link Generated', 'Copy or send the link to the patient.', 'success');
      void loadData();
    } else {
      notify('Error', data.error || 'Failed to generate link.', 'warning');
    }
  };

  const handleRevoke = async (id: string) => {
    await fetch(`${API_BASE_URL}/api/clinical/patient-invitations/${id}/revoke`, { method: 'POST', headers: authHeaders() });
    void loadData();
  };

  const handleResend = async (id: string) => {
    const res = await fetch(`${API_BASE_URL}/api/clinical/patient-invitations/${id}/resend`, { method: 'POST', headers: authHeaders() });
    const data = await res.json();
    if (res.ok && data.success) {
      const url = `${window.location.origin}/patient-assessment/${data.data.rawToken}`;
      setGeneratedLink(url);
      notify('Link Renewed', 'A new assessment link has been generated.', 'success');
      void loadData();
    }
  };

  const handleUpdateSubmission = async (id: string, reviewStatus: string) => {
    const res = await fetch(`${API_BASE_URL}/api/clinical/patient-submissions/${id}/status`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ reviewStatus, note: noteText }),
    });
    if (res.ok) {
      setNoteText('');
      const d = await res.json();
      setSelectedSub(d.data);
      void loadData();
      notify('Updated', 'Submission status updated.', 'success');
    }
  };

  const handleOpenFile = async (submissionId: string, fileId: string) => {
    const res = await fetch(`${API_BASE_URL}/api/clinical/patient-submissions/${submissionId}/files/${fileId}`, {
      headers: authHeaders(),
    });
    const data = await res.json();
    if (res.ok && data.data?.signedUrl) {
      window.open(data.data.signedUrl, '_blank', 'noopener,noreferrer');
    } else {
      notify('File Error', data.error || 'Unable to open file.', 'warning');
    }
  };

  const filteredSubmissions = submissions.filter((s) => statusFilter === 'ALL' || s.reviewStatus === statusFilter);

  return (
    <div className="space-y-6">
      {/* Generate Invitation */}
      <div className="rounded-2xl border border-slate-200 dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 space-y-4">
        <div className="flex items-center gap-2 font-bold text-sm">
          <Link2 className="h-4 w-4 text-teal-600" />
          <span>Generate Patient Assessment Link</span>
        </div>
        <form onSubmit={handleGenerate} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input required placeholder="Patient Name" value={patientName} onChange={(e) => setPatientName(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
          <input required placeholder="Registered Phone (+94...)" value={registeredPhone} onChange={(e) => setRegisteredPhone(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
          <select value={branch} onChange={(e) => setBranch(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs">
            <option value="Colombo">Colombo</option>
            <option value="Kandy">Kandy</option>
            <option value="Galle">Galle</option>
          </select>
          <button type="submit" className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold px-4 py-2">
            Generate Assessment Link
          </button>
        </form>

        {generatedLink && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-teal-500/10 border border-teal-500/30 p-3 text-xs">
            <span className="truncate font-mono">{generatedLink}</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => { void navigator.clipboard.writeText(generatedLink); notify('Copied', 'Link copied to clipboard.', 'success'); }}
                className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#202C33] px-2.5 py-1 font-semibold border border-slate-200 dark:border-[#222D34]">
                <Copy className="h-3.5 w-3.5" /> Copy
              </button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`Please complete your secure patient assessment: ${generatedLink}`)}`}
                target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 font-semibold">
                <Send className="h-3.5 w-3.5" /> WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Invitations List */}
      <div className="rounded-2xl border border-slate-200 dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Recent Invitations ({invitations.length})</h3>
          <button type="button" onClick={() => void loadData()} className="text-xs text-teal-600 inline-flex items-center gap-1">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-slate-100 dark:border-[#222D34]">
              <tr>
                <th className="py-2">Patient</th>
                <th className="py-2">Phone</th>
                <th className="py-2">Status</th>
                <th className="py-2">Expires</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#222D34]">
              {invitations.map((inv) => (
                <tr key={inv.id}>
                  <td className="py-2 font-medium">{inv.patientName}</td>
                  <td className="py-2">{inv.registeredPhone}</td>
                  <td className="py-2">{inv.status}</td>
                  <td className="py-2">{new Date(inv.expiresAt).toLocaleDateString()}</td>
                  <td className="py-2 text-right space-x-2">
                    {inv.status !== 'SUBMITTED' && (
                      <>
                        <button type="button" onClick={() => handleResend(inv.id)} className="text-teal-600 hover:underline">Resend</button>
                        {inv.status !== 'REVOKED' && (
                          <button type="button" onClick={() => handleRevoke(inv.id)} className="text-rose-500 hover:underline inline-flex items-center gap-0.5">
                            <Ban className="h-3 w-3" /> Revoke
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Submissions Dashboard */}
      <div className="rounded-2xl border border-slate-200 dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Patient Portal Submissions ({filteredSubmissions.length})</h3>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-1.5 text-xs">
            <option value="ALL">All</option>
            <option value="SUBMITTED_BY_PATIENT">Pending</option>
            <option value="UNDER_CLINICAL_REVIEW">Under Review</option>
            <option value="ADDITIONAL_INFORMATION_REQUESTED">Additional Info Required</option>
            <option value="REVIEWED">Reviewed</option>
            <option value="CONTACTED">Contacted</option>
            <option value="CLOSED">Closed</option>
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            {filteredSubmissions.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setSelectedSub(sub)}
                className={`w-full text-left rounded-xl border p-3 text-xs transition ${
                  selectedSub?.id === sub.id ? 'border-teal-500 bg-teal-500/5' : 'border-slate-200 dark:border-[#222D34]'
                }`}
              >
                <div className="flex justify-between font-semibold">
                  <span>{sub.patientName}</span>
                  <span className="text-teal-600">{sub.reviewStatus}</span>
                </div>
                <div className="text-slate-500 mt-1">{sub.contactNumber} · {sub.branch} · {sub.files?.length || 0} files</div>
              </button>
            ))}
          </div>

          {selectedSub && (
            <div className="rounded-xl border border-slate-200 dark:border-[#222D34] p-4 space-y-3 text-xs">
              <div className="font-bold text-sm">{selectedSub.patientName}</div>
              <p className="text-slate-500">Concerns: {selectedSub.concerns || 'None specified'}</p>
              {selectedSub.files?.length > 0 && (
                <div className="space-y-1">
                  <div className="font-semibold">Documents:</div>
                  {selectedSub.files.map((f) => (
                    <button key={f.id} type="button" onClick={() => handleOpenFile(selectedSub.id, f.id)}
                      className="flex items-center gap-1.5 text-teal-600 hover:underline">
                      <FileText className="h-3.5 w-3.5" /> {f.originalFilename} <ExternalLink className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              )}
              <textarea rows={2} placeholder="Add internal note..." value={noteText} onChange={(e) => setNoteText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] p-2 text-xs" />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => handleUpdateSubmission(selectedSub.id, 'UNDER_CLINICAL_REVIEW')}
                  className="rounded-lg bg-teal-600 text-white px-3 py-1.5 font-semibold">Mark Under Review</button>
                <button type="button" onClick={() => handleUpdateSubmission(selectedSub.id, 'CONTACTED')}
                  className="rounded-lg bg-indigo-600 text-white px-3 py-1.5 font-semibold">Mark Contacted</button>
                <button type="button" onClick={() => handleUpdateSubmission(selectedSub.id, 'CLOSED')}
                  className="rounded-lg bg-slate-600 text-white px-3 py-1.5 font-semibold">Close</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
