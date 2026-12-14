import React, { useCallback, useEffect, useState } from 'react';
import {
  Link2, Copy, Send, RefreshCw, Ban, FileText, ExternalLink, Search,
  CheckCircle2, X, UserCheck, ShieldAlert, Eye,
} from 'lucide-react';
import { API_BASE_URL } from '../../config/api';
import { useCrm } from '../../context/CrmContext';
import { appointmentService } from '../../services/appointmentService';
import type { PatientSearchResult } from '../../types';

interface Invitation {
  id: string;
  patientName: string;
  registeredPhone: string;
  branch: string;
  status: string;
  expiresAt: string;
  createdAt: string;
  submittedAt?: string | null;
}

interface Submission {
  id: string;
  patientName: string;
  contactNumber: string;
  email?: string;
  branch: string;
  requestedServices: string[];
  concerns?: string;
  medicalHistory?: { existingConditions?: string; previousTreatments?: string };
  currentMedications?: string[];
  allergies?: string[];
  assignedCoordinator?: string | null;
  reviewStatus: string;
  submittedAt: string;
  internalNotes: Array<{ id: string; text: string; byName: string; at: string }>;
  files: Array<{ id: string; originalFilename: string; detectedMimeType: string; fileSize: number }>;
}

const INV_BADGE: Record<string, string> = {
  CREATED: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
  SENT: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  VERIFIED: 'bg-teal-500/15 text-teal-400 border-teal-500/30',
  SUBMITTED: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  EXPIRED: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  REVOKED: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
};

export const PatientPortalManager: React.FC = () => {
  const { currentUser, getAuthToken, notify, leads, sendMessage, setSelectedLeadId: openLeadChat, setActiveNavTab } = useCrm();
  const isSuperAdmin = String(currentUser?.role || '').toLowerCase() === 'super_admin';
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(false);

  // Invitation generator
  const [leadSearch, setLeadSearch] = useState('');
  const [searchResults, setSearchResults] = useState<PatientSearchResult[]>([]);
  const [searchingClients, setSearchingClients] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [patientName, setPatientName] = useState('');
  const [registeredPhone, setRegisteredPhone] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [branch, setBranch] = useState('Colombo');
  const [creating, setCreating] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [successDialog, setSuccessDialog] = useState<{ id?: string; url: string; expiresAt: string; patientName: string; registeredPhone?: string; leadId?: string | null } | null>(null);

  // Invitations table filters & confirmation
  const [invSearch, setInvSearch] = useState('');
  const [invStatus, setInvStatus] = useState('ALL');
  const [confirmAction, setConfirmAction] = useState<{ type: 'revoke' | 'resend'; id: string; name: string } | null>(null);

  // Submissions table & detail drawer
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedSub, setSelectedSub] = useState<Submission | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'medical' | 'documents' | 'review'>('overview');
  const [noteText, setNoteText] = useState('');

  const authHeaders = useCallback(() => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${getAuthToken()}`,
  }), [getAuthToken]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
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
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    const q = leadSearch.trim();
    if (!q) {
      setSearchResults([]);
      setSearchError(null);
      setSearchingClients(false);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingClients(true);
      setSearchError(null);
      try {
        const rows = await appointmentService.searchPatients(q);
        setSearchResults(rows);
      } catch {
        setSearchResults([]);
        setSearchError('Network error while searching clients.');
      } finally {
        setSearchingClients(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [leadSearch]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/clinical/patient-invitations`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          patientName: patientName.trim(),
          registeredPhone: registeredPhone.trim(),
          branch,
          customerId: selectedCustomerId,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const url = data.data.invitationUrl && String(data.data.invitationUrl).startsWith('http')
          ? data.data.invitationUrl
          : `${window.location.origin}/patient-assessment/${data.data.rawToken}`;
        const phoneDigits = registeredPhone.replace(/\D/g, '').replace(/^94/, '').replace(/^0/, '');
        const matchedLead = selectedLeadId
          ? { id: selectedLeadId }
          : (leads || []).find((l: any) => String(l.customer?.whatsappNumber || l.phone || '').replace(/\D/g, '').replace(/^94/, '').replace(/^0/, '') === phoneDigits);
        setSuccessDialog({
          id: data.data.id,
          url,
          expiresAt: data.data.expiresAt,
          patientName: data.data.patientName,
          registeredPhone: registeredPhone.trim(),
          leadId: matchedLead?.id || null,
        });
        setPatientName('');
        setRegisteredPhone('');
        setSelectedCustomerId(null);
        setSelectedLeadId(null);
        setBranch('Colombo');
        void loadData();
      } else {
        notify('Error', data.error || 'Failed to generate link.', 'warning');
      }
    } catch {
      notify('Error', 'Network error while generating link.', 'warning');
    } finally {
      setCreating(false);
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    if (confirmAction.type === 'revoke') {
      await fetch(`${API_BASE_URL}/api/clinical/patient-invitations/${confirmAction.id}/revoke`, { method: 'POST', headers: authHeaders() });
      notify('Revoked', 'Invitation has been revoked.', 'info');
    } else {
      const res = await fetch(`${API_BASE_URL}/api/clinical/patient-invitations/${confirmAction.id}/resend`, { method: 'POST', headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.success) {
        const url = `${window.location.origin}/patient-assessment/${data.data.rawToken}`;
        setSuccessDialog({ id: confirmAction.id, url, expiresAt: data.data.expiresAt, patientName: confirmAction.name });
      }
    }
    setConfirmAction(null);
    void loadData();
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

  const normalizedQuery = leadSearch.trim().toLowerCase();
  const queryDigits = normalizedQuery.replace(/\D/g, '').replace(/^94/, '').replace(/^0/, '');

  const matchingLeads = normalizedQuery
    ? (leads || []).filter((l: any) => {
        const leadName = String(l.customer?.displayName || l.name || '');
        const rawPhone = String(l.customer?.whatsappNumber || l.phone || '');
        const leadEmail = String(l.customer?.email || l.email || '');
        const nameMatch = leadName.toLowerCase().includes(normalizedQuery);
        const phoneDigits = rawPhone.replace(/\D/g, '').replace(/^94/, '').replace(/^0/, '');
        const phoneMatch = rawPhone.toLowerCase().includes(normalizedQuery) ||
          (queryDigits.length >= 2 && phoneDigits.includes(queryDigits));
        const emailMatch = leadEmail.toLowerCase().includes(normalizedQuery);
        return nameMatch || phoneMatch || emailMatch;
      }).slice(0, 8)
    : [];

  const filteredInvitations = invitations.filter((inv) => {
    const matchesSearch = !invSearch.trim() ||
      inv.patientName.toLowerCase().includes(invSearch.toLowerCase()) ||
      inv.registeredPhone.includes(invSearch.trim());
    const matchesStatus = invStatus === 'ALL' || inv.status === invStatus;
    return matchesSearch && matchesStatus;
  });

  const filteredSubmissions = submissions.filter((s) => statusFilter === 'ALL' || s.reviewStatus === statusFilter);

  if (!isSuperAdmin) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-2">
        <ShieldAlert className="mx-auto h-8 w-8 text-rose-400" />
        <h3 className="text-sm font-bold text-[#111B21] dark:text-[#E9EDEF]">Super Admin Access Required</h3>
        <p className="text-xs text-[#667781] dark:text-[#8696A0]">
          Only Super Admins can manage Patient Portals and Public Patient Assessment Portal invitations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Create Patient Assessment Invitation */}
      <div className="rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 sm:p-6 space-y-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-teal-500/10 p-2.5 text-teal-500 ring-1 ring-teal-500/20">
            <Link2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight">Create Patient Assessment Invitation</h2>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">Generate a secure, single-use patient assessment link.</p>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            placeholder="Search existing CRM leads by patient name or phone number..."
            value={leadSearch}
            onChange={(e) => setLeadSearch(e.target.value)}
            className="w-full rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F0F2F5] dark:bg-[#202C33] pl-10 pr-4 py-2.5 text-xs transition focus:border-teal-500 focus:outline-none"
          />
          {leadSearch.trim().length > 0 && (
            <div className="absolute z-20 mt-1.5 w-full rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] shadow-xl divide-y divide-slate-100 dark:divide-[#222D34] overflow-hidden">
              {searchingClients ? (
                <div className="px-4 py-3 text-xs text-[#667781] dark:text-[#8696A0]">
                  Searching CRM &amp; WhatsApp clients...
                </div>
              ) : searchError ? (
                <div className="px-4 py-3 text-xs text-rose-500">
                  {searchError}
                </div>
              ) : searchResults.length > 0 ? (
                searchResults.map((c) => (
                  <button
                    key={`${c.patientId}-${c.leadId || 'none'}`}
                    type="button"
                    onClick={() => {
                      setPatientName(c.displayName || '');
                      setRegisteredPhone(c.whatsappNumber || c.phoneNumber || '');
                      setSelectedCustomerId(c.patientId);
                      setSelectedLeadId(c.leadId || null);
                      setLeadSearch('');
                    }}
                    className="w-full text-left px-4 py-2.5 text-xs hover:bg-teal-500/10 transition flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold truncate">{c.displayName || 'Unnamed Client'}</span>
                      <span className="shrink-0 rounded-md bg-teal-500/10 px-1.5 py-0.5 text-[10px] font-medium text-teal-600 dark:text-teal-400">
                        {c.leadId ? 'Lead' : 'Patient'}
                      </span>
                    </div>
                    <span className="text-[#667781] dark:text-[#8696A0] font-mono shrink-0">{c.whatsappNumber || c.phoneNumber}</span>
                  </button>
                ))
              ) : (
                <div className="px-4 py-3 text-xs text-[#667781] dark:text-[#8696A0]">
                  No matching CRM or WhatsApp clients found for &ldquo;{leadSearch.trim()}&rdquo;.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="relative flex items-center">
          <div className="flex-grow border-t border-[#E0E5E7] dark:border-[#222D34]" />
          <span className="mx-3 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[#667781] dark:text-[#8696A0]">
            Or enter patient details
          </span>
          <div className="flex-grow border-t border-[#E0E5E7] dark:border-[#222D34]" />
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[#667781] dark:text-[#8696A0]">
                Patient Name
              </label>
              <input
                required
                placeholder="e.g. Nimal Perera"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F0F2F5] dark:bg-[#202C33] px-3.5 py-2.5 text-xs transition focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[#667781] dark:text-[#8696A0]">
                Registered Mobile Number (+94)
              </label>
              <input
                required
                placeholder="+94 77 123 4567"
                value={registeredPhone}
                onChange={(e) => setRegisteredPhone(e.target.value)}
                className="w-full rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F0F2F5] dark:bg-[#202C33] px-3.5 py-2.5 text-xs font-mono transition focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={creating || !patientName.trim() || !registeredPhone.trim()}
            className="w-full rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold px-4 py-2.5 transition shadow-xs flex items-center justify-center gap-2"
          >
            <Link2 className="h-3.5 w-3.5" />
            {creating ? 'Generating Assessment Link...' : 'Generate Assessment Link'}
          </button>
        </form>
      </div>

      {/* Recent Invitations Table */}
      <div className="rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold">Recent Invitations ({filteredInvitations.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              placeholder="Search invitations..."
              value={invSearch}
              onChange={(e) => setInvSearch(e.target.value)}
              className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F0F2F5] dark:bg-[#202C33] px-3 py-1.5 text-xs"
            />
            <select value={invStatus} onChange={(e) => setInvStatus(e.target.value)}
              className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F0F2F5] dark:bg-[#202C33] px-3 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="CREATED">Pending</option>
              <option value="VERIFIED">Verified</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="EXPIRED">Expired</option>
              <option value="REVOKED">Revoked</option>
            </select>
            <button type="button" onClick={() => void loadData()} disabled={loading} className="inline-flex items-center gap-1 rounded-xl border border-[#E0E5E7] dark:border-[#222D34] px-3 py-1.5 text-xs font-semibold">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[#667781] dark:text-[#8696A0] border-b border-[#E0E5E7] dark:border-[#222D34]">
              <tr>
                <th className="py-2.5 pr-3">Patient</th>
                <th className="py-2.5 pr-3">Contact Number</th>
                <th className="py-2.5 pr-3">Branch</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Expiry Date</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E0E5E7] dark:divide-[#222D34]">
              {filteredInvitations.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/50 dark:hover:bg-[#202C33]/40">
                  <td className="py-2.5 pr-3 font-semibold">{inv.patientName}</td>
                  <td className="py-2.5 pr-3">{inv.registeredPhone}</td>
                  <td className="py-2.5 pr-3">{inv.branch}</td>
                  <td className="py-2.5 pr-3">
                    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${INV_BADGE[inv.status] || INV_BADGE.CREATED}`}>
                      {inv.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">{new Date(inv.expiresAt).toLocaleDateString()}</td>
                  <td className="py-2.5 text-right space-x-3">
                    {inv.status !== 'SUBMITTED' && (
                      <>
                        <button type="button" onClick={() => setConfirmAction({ type: 'resend', id: inv.id, name: inv.patientName })} className="text-teal-500 hover:underline font-semibold">Resend</button>
                        {inv.status !== 'REVOKED' && (
                          <button type="button" onClick={() => setConfirmAction({ type: 'revoke', id: inv.id, name: inv.patientName })} className="text-rose-500 hover:underline font-semibold inline-flex items-center gap-0.5">
                            <Ban className="h-3 w-3" /> Revoke
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {filteredInvitations.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#667781] dark:text-[#8696A0]">No invitations found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Patient Portal Submissions */}
      <div className="rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Patient Portal Submissions ({filteredSubmissions.length})</h3>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F0F2F5] dark:bg-[#202C33] px-3 py-1.5 text-xs">
            <option value="ALL">All</option>
            <option value="SUBMITTED_BY_PATIENT">Pending</option>
            <option value="UNDER_CLINICAL_REVIEW">Under Review</option>
            <option value="ADDITIONAL_INFORMATION_REQUESTED">Additional Info Required</option>
            <option value="REVIEWED">Reviewed</option>
            <option value="CONTACTED">Contacted</option>
            <option value="CLOSED">Closed</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[#667781] dark:text-[#8696A0] border-b border-[#E0E5E7] dark:border-[#222D34]">
              <tr>
                <th className="py-2.5 pr-3">Patient Name</th>
                <th className="py-2.5 pr-3">Contact Number</th>
                <th className="py-2.5 pr-3">Branch</th>
                <th className="py-2.5 pr-3">Submission Date</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E0E5E7] dark:divide-[#222D34]">
              {filteredSubmissions.map((sub) => (
                <tr key={sub.id} className="hover:bg-slate-50/50 dark:hover:bg-[#202C33]/40">
                  <td className="py-2.5 pr-3 font-semibold">{sub.patientName}</td>
                  <td className="py-2.5 pr-3">{sub.contactNumber}</td>
                  <td className="py-2.5 pr-3">{sub.branch}</td>
                  <td className="py-2.5 pr-3">{new Date(sub.submittedAt).toLocaleDateString()}</td>
                  <td className="py-2.5 pr-3">
                    <span className="inline-flex rounded-full border border-teal-500/30 bg-teal-500/10 px-2.5 py-0.5 text-[10px] font-bold text-teal-400">
                      {sub.reviewStatus}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    <button type="button" onClick={() => { setSelectedSub(sub); setDetailTab('overview'); }}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-600/10 text-teal-500 px-2.5 py-1 font-semibold hover:bg-teal-600/20">
                      <Eye className="h-3.5 w-3.5" /> View Assessment
                    </button>
                  </td>
                </tr>
              ))}
              {filteredSubmissions.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#667781] dark:text-[#8696A0]">No submissions match the selected filter.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Assessment Details Side Panel */}
      {selectedSub && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-white dark:bg-[#111B21] h-full overflow-y-auto p-6 space-y-5 shadow-2xl border-l border-[#E0E5E7] dark:border-[#222D34]">
            <div className="flex items-center justify-between border-b border-[#E0E5E7] dark:border-[#222D34] pb-4">
              <div>
                <h3 className="text-lg font-bold">{selectedSub.patientName}</h3>
                <p className="text-xs text-[#667781] dark:text-[#8696A0]">{selectedSub.contactNumber} · {selectedSub.branch}</p>
              </div>
              <button type="button" onClick={() => setSelectedSub(null)} className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-[#202C33]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-2 border-b border-[#E0E5E7] dark:border-[#222D34] pb-2 text-xs font-semibold">
              {(['overview', 'medical', 'documents', 'review'] as const).map((t) => (
                <button key={t} type="button" onClick={() => setDetailTab(t)}
                  className={`px-3 py-1.5 rounded-lg capitalize ${detailTab === t ? 'bg-teal-600 text-white' : 'text-[#667781] dark:text-[#8696A0]'}`}>
                  {t}
                </button>
              ))}
            </div>

            {detailTab === 'overview' && (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3 space-y-1.5">
                  <div><span className="text-slate-400">Email:</span> {selectedSub.email || '—'}</div>
                  <div><span className="text-slate-400">Requested Services:</span> {selectedSub.requestedServices?.join(', ') || '—'}</div>
                  <div><span className="text-slate-400">Submitted:</span> {new Date(selectedSub.submittedAt).toLocaleString()}</div>
                  <div><span className="text-slate-400">Status:</span> {selectedSub.reviewStatus}</div>
                </div>
              </div>
            )}

            {detailTab === 'medical' && (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3 space-y-2">
                  <div><span className="font-semibold">Concerns:</span> {selectedSub.concerns || 'None'}</div>
                  <div><span className="font-semibold">Existing Conditions:</span> {selectedSub.medicalHistory?.existingConditions || 'None'}</div>
                  <div><span className="font-semibold">Medications:</span> {selectedSub.currentMedications?.join(', ') || 'None'}</div>
                  <div><span className="font-semibold">Allergies:</span> {selectedSub.allergies?.join(', ') || 'None'}</div>
                </div>
              </div>
            )}

            {detailTab === 'documents' && (
              <div className="space-y-2 text-xs">
                {selectedSub.files?.length ? selectedSub.files.map((f) => (
                  <button key={f.id} type="button" onClick={() => handleOpenFile(selectedSub.id, f.id)}
                    className="w-full flex items-center justify-between rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-3 hover:border-teal-500">
                    <span className="flex items-center gap-2 font-medium"><FileText className="h-4 w-4 text-teal-500" /> {f.originalFilename}</span>
                    <ExternalLink className="h-4 w-4 text-slate-400" />
                  </button>
                )) : <p className="text-slate-400">No documents uploaded.</p>}
              </div>
            )}

            {detailTab === 'review' && (
              <div className="space-y-4 text-xs">
                <textarea rows={3} placeholder="Add internal note..." value={noteText} onChange={(e) => setNoteText(e.target.value)}
                  className="w-full rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-[#F0F2F5] dark:bg-[#202C33] p-3" />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => handleUpdateSubmission(selectedSub.id, 'UNDER_CLINICAL_REVIEW')}
                    className="rounded-xl bg-teal-600 text-white px-3.5 py-2 font-semibold">Mark Under Review</button>
                  <button type="button" onClick={() => handleUpdateSubmission(selectedSub.id, 'CONTACTED')}
                    className="rounded-xl bg-indigo-600 text-white px-3.5 py-2 font-semibold inline-flex items-center gap-1"><UserCheck className="h-3.5 w-3.5" /> Mark Contacted</button>
                  <button type="button" onClick={() => handleUpdateSubmission(selectedSub.id, 'CLOSED')}
                    className="rounded-xl bg-slate-600 text-white px-3.5 py-2 font-semibold">Close</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Invitation Success Dialog */}
      {successDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-teal-500 font-bold">
              <CheckCircle2 className="h-5 w-5" />
              <span>Assessment Link Ready</span>
            </div>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              Share this secure link with <strong>{successDialog.patientName}</strong>. Expires on {new Date(successDialog.expiresAt).toLocaleString()}.
            </p>
            <div className="rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] p-3 text-xs font-mono break-all select-all">
              {successDialog.url}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(successDialog.url);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                  notify('Copied', 'Assessment link copied to clipboard.', 'success');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E0E5E7] dark:border-[#222D34] px-3.5 py-2 text-xs font-semibold transition hover:bg-slate-100 dark:hover:bg-[#202C33]"
              >
                {copiedLink ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLink ? 'Copied!' : 'Copy Link'}
              </button>
              <button
                type="button"
                disabled={sendingWa}
                onClick={async () => {
                  if (sendingWa) return;
                  setSendingWa(true);
                  try {
                    if (successDialog.id) {
                      const res = await fetch(`${API_BASE_URL}/api/clinical/patient-invitations/${successDialog.id}/send-whatsapp`, {
                        method: 'POST',
                        headers: authHeaders(),
                        body: JSON.stringify({ url: successDialog.url }),
                      });
                      const data = await res.json();
                      if (!res.ok || !data.success) {
                        notify('WhatsApp Send Failed', data.error || 'Unable to send WhatsApp message.', 'warning');
                        return;
                      }
                      notify('Sent via CRM WhatsApp', `Assessment link sent to ${successDialog.patientName}.`, 'success');
                      const targetLeadId = data.data?.leadId || successDialog.leadId;
                      setSuccessDialog(null);
                      void loadData();
                      if (targetLeadId) {
                        openLeadChat(targetLeadId);
                        setActiveNavTab('chat');
                        window.history.pushState({}, '', '/inbox');
                        window.dispatchEvent(new PopStateEvent('popstate'));
                      }
                      return;
                    }
                    if (!successDialog.leadId) {
                      notify('No CRM Lead Found', 'Select an existing CRM lead to send via CRM WhatsApp, or use Copy Link.', 'warning');
                      return;
                    }
                    const msg = `Hello ${successDialog.patientName}, please complete your secure patient assessment using this link: ${successDialog.url}`;
                    sendMessage(successDialog.leadId, msg, 'coordinator');
                    notify('Sent via CRM WhatsApp', `Assessment link sent to ${successDialog.patientName}.`, 'success');
                    const targetLeadId = successDialog.leadId;
                    setSuccessDialog(null);
                    openLeadChat(targetLeadId);
                    setActiveNavTab('chat');
                    window.history.pushState({}, '', '/inbox');
                    window.dispatchEvent(new PopStateEvent('popstate'));
                  } catch {
                    notify('WhatsApp Send Failed', 'Network error while sending WhatsApp message.', 'warning');
                  } finally {
                    setSendingWa(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3.5 py-2 text-xs font-semibold transition"
              >
                <Send className="h-3.5 w-3.5" /> {sendingWa ? 'Sending...' : 'Send via CRM WhatsApp'}
              </button>
              <button type="button" onClick={() => setSuccessDialog(null)}
                className="rounded-xl bg-teal-600 text-white px-4 py-2 text-xs font-semibold">
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#111B21] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 font-bold text-sm">
              <ShieldAlert className="h-5 w-5 text-amber-500" />
              <span>Confirm {confirmAction.type === 'revoke' ? 'Revocation' : 'Resend'}</span>
            </div>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              Are you sure you want to {confirmAction.type} the assessment invitation for <strong>{confirmAction.name}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmAction(null)} className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] px-3.5 py-1.5 text-xs font-semibold">Cancel</button>
              <button type="button" onClick={() => void executeConfirmAction()} className="rounded-xl bg-rose-600 text-white px-3.5 py-1.5 text-xs font-semibold">Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
