import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  RefreshCw,
  Settings,
  XCircle,
} from 'lucide-react';
import { API_BASE_URL } from '../../config/api';
import { ButtonSpinner, DashboardSkeleton, TableSkeleton } from '../ui/loading';

type SubTab = 'dashboard' | 'calendar' | 'bookings' | 'settings' | 'links';

interface AppointmentItem {
  id: string;
  bookingReference?: string | null;
  bookingSource?: string | null;
  status: string;
  startTime: string;
  endTime: string;
  notes?: string | null;
  patient?: { displayName?: string | null; phoneNumber?: string | null } | null;
  doctor?: { fullName?: string | null } | null;
}

interface OcSettings {
  workingDays: number[];
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  maxCapacityPerSlot: number;
  timezone: string;
  autoConfirm: boolean;
  pendingExpiryMinutes: number;
  reminderMinutesBefore: number;
}

interface OcException {
  id: string;
  date: string;
  type: string;
  startTime?: string | null;
  endTime?: string | null;
  reason?: string | null;
}

const DAY_LABELS = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 0, label: 'Sun' },
];

export const OnlineConsultationWorkspace: React.FC = () => {
  const [tab, setTab] = useState<SubTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [bookings, setBookings] = useState<AppointmentItem[]>([]);
  const [settings, setSettings] = useState<OcSettings | null>(null);
  const [exceptions, setExceptions] = useState<OcException[]>([]);
  const [shareLinks, setShareLinks] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [newExDate, setNewExDate] = useState('');
  const [newExType, setNewExType] = useState('blocked_date');
  const [newExReason, setNewExReason] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [aptRes, setRes, exRes, linkRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/appointments?appointmentType=online_consultation`, { credentials: 'include' }),
        fetch(`${API_BASE_URL}/api/online-consultation/settings`, { credentials: 'include' }),
        fetch(`${API_BASE_URL}/api/online-consultation/exceptions`, { credentials: 'include' }),
        fetch(`${API_BASE_URL}/api/online-consultation/share-links`, { credentials: 'include' }),
      ]);
      if (aptRes.ok) {
        const d = await aptRes.json();
        setBookings(Array.isArray(d.appointments) ? d.appointments : Array.isArray(d) ? d : []);
      }
      if (setRes.ok) {
        const d = await setRes.json();
        if (d.settings) setSettings(d.settings);
      }
      if (exRes.ok) {
        const d = await exRes.json();
        setExceptions(d.exceptions || []);
      }
      if (linkRes.ok) {
        const d = await linkRes.json();
        setShareLinks(d.links || {});
      }
    } catch {
      notify('Failed to load online consultation data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const stats = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date();
    return {
      total: bookings.length,
      today: bookings.filter((b) => b.startTime?.slice(0, 10) === today).length,
      upcoming: bookings.filter((b) => new Date(b.startTime) > now && ['pending', 'confirmed', 'rescheduled'].includes(b.status)).length,
      pending: bookings.filter((b) => b.status === 'pending').length,
      completed: bookings.filter((b) => b.status === 'completed').length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
      noShow: bookings.filter((b) => b.status === 'no_show').length,
    };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && (b.bookingSource || 'crm') !== sourceFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const name = (b.patient?.displayName || '').toLowerCase();
        const phone = (b.patient?.phoneNumber || '').toLowerCase();
        const ref = (b.bookingReference || '').toLowerCase();
        if (!name.includes(q) && !phone.includes(q) && !ref.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, statusFilter, sourceFilter, searchQuery]);

  const updateBookingStatus = async (id: string, status: string) => {
    setActionId(id);
    try {
      const endpoint = status === 'cancelled'
        ? `${API_BASE_URL}/api/appointments/${id}/cancel`
        : `${API_BASE_URL}/api/appointments/${id}`;
      const res = await fetch(endpoint, {
        method: status === 'cancelled' ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(status === 'cancelled' ? { reason: 'Cancelled by CRM staff' } : { status }),
      });
      if (res.ok) {
        notify(`Booking updated to ${status}`);
        await fetchAll();
      } else {
        notify('Failed to update booking.');
      }
    } finally {
      setActionId(null);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/online-consultation/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(settings),
      });
      if (res.ok) {
        notify('Availability settings saved.');
      } else {
        notify('Failed to save settings.');
      }
    } finally {
      setSaving(false);
    }
  };

  const addException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExDate) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/online-consultation/exceptions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ date: newExDate, type: newExType, reason: newExReason }),
      });
      if (res.ok) {
        setNewExDate('');
        setNewExReason('');
        notify('Exception added.');
        await fetchAll();
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteException = async (id: string) => {
    await fetch(`${API_BASE_URL}/api/online-consultation/exceptions/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    notify('Exception removed.');
    await fetchAll();
  };

  const copyLink = async (url: string) => {
    await navigator.clipboard.writeText(url);
    notify('Booking link copied to clipboard.');
  };

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6 space-y-6 bg-[#F5F7F8] dark:bg-[#111B21]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111B21] dark:text-[#E9EDEF]">Online Consultation</h1>
          <p className="text-sm text-[#667781] dark:text-[#8696A0]">
            Manage public consultation bookings, schedule availability, and channel links
          </p>
        </div>
        <button
          type="button"
          onClick={fetchAll}
          className="inline-flex items-center gap-2 rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] px-3 py-2 text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {toast && (
        <div className="rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-2.5 text-sm font-medium text-teal-700 dark:text-teal-300">
          {toast}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[#E0E5E7] dark:border-[#222D34] pb-3">
        {[
          { id: 'dashboard', label: 'Consultation Dashboard' },
          { id: 'calendar', label: 'Consultation Calendar' },
          { id: 'bookings', label: 'All Bookings' },
          { id: 'settings', label: 'Availability Settings' },
          { id: 'links', label: 'Booking Links' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as SubTab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === item.id
                ? 'bg-[#128C7E] text-white'
                : 'bg-white dark:bg-[#202C33] text-[#667781] dark:text-[#8696A0] border border-[#E0E5E7] dark:border-[#222D34]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        tab === 'dashboard' ? <DashboardSkeleton /> : <TableSkeleton rows={5} columns={5} />
      ) : (
        <>
          {tab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {[
                  { label: 'Total', value: stats.total },
                  { label: 'Today', value: stats.today },
                  { label: 'Upcoming', value: stats.upcoming },
                  { label: 'Pending', value: stats.pending },
                  { label: 'Completed', value: stats.completed },
                  { label: 'Cancelled', value: stats.cancelled },
                  { label: 'No-Show', value: stats.noShow },
                ].map((c) => (
                  <div key={c.label} className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] p-4">
                    <p className="text-xs text-[#667781] dark:text-[#8696A0]">{c.label}</p>
                    <p className="mt-1 text-2xl font-bold text-[#111B21] dark:text-[#E9EDEF]">{c.value}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(tab === 'bookings' || tab === 'calendar') && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search client name, phone, or reference..."
                  className="flex-1 min-w-[220px] rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] px-3 py-2 text-sm"
                />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] px-3 py-2 text-sm"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="no_show">No-show</option>
                  <option value="rescheduled">Rescheduled</option>
                </select>
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  className="rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] px-3 py-2 text-sm"
                >
                  <option value="all">All Sources</option>
                  <option value="website">Website</option>
                  <option value="facebook">Facebook</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="crm">CRM</option>
                </select>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33]">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E0E5E7] dark:border-[#222D34] text-xs uppercase text-[#667781] dark:text-[#8696A0]">
                    <tr>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">Client</th>
                      <th className="px-4 py-3">Date & Time</th>
                      <th className="px-4 py-3">Source</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E5E7] dark:divide-[#222D34]">
                    {filteredBookings.map((b) => (
                      <tr key={b.id}>
                        <td className="px-4 py-3 font-mono text-xs">{b.bookingReference || b.id.slice(0, 8)}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#111B21] dark:text-[#E9EDEF]">{b.patient?.displayName || 'Client'}</div>
                          <div className="text-xs text-[#667781] dark:text-[#8696A0]">{b.patient?.phoneNumber || '-'}</div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div>{new Date(b.startTime).toLocaleDateString()}</div>
                          <div className="text-[#667781] dark:text-[#8696A0]">
                            {new Date(b.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                            {new Date(b.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </td>
                        <td className="px-4 py-3 capitalize text-xs">{b.bookingSource || 'crm'}</td>
                        <td className="px-4 py-3">
                          <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 capitalize">
                            {b.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right space-x-1.5">
                          {actionId === b.id ? (
                            <ButtonSpinner />
                          ) : (
                            <>
                              {b.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => updateBookingStatus(b.id, 'confirmed')}
                                  className="rounded px-2 py-1 text-xs font-semibold bg-emerald-600 text-white"
                                >
                                  Confirm
                                </button>
                              )}
                              {['confirmed', 'rescheduled'].includes(b.status) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => updateBookingStatus(b.id, 'completed')}
                                    className="rounded px-2 py-1 text-xs font-semibold bg-teal-600 text-white"
                                  >
                                    Complete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateBookingStatus(b.id, 'no_show')}
                                    className="rounded px-2 py-1 text-xs font-semibold bg-amber-600 text-white"
                                  >
                                    No-Show
                                  </button>
                                </>
                              )}
                              {['pending', 'confirmed', 'rescheduled'].includes(b.status) && (
                                <button
                                  type="button"
                                  onClick={() => updateBookingStatus(b.id, 'cancelled')}
                                  className="rounded px-2 py-1 text-xs font-semibold bg-rose-600 text-white"
                                >
                                  Cancel
                                </button>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filteredBookings.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-sm text-[#667781] dark:text-[#8696A0]">
                          No online consultation bookings found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'settings' && settings && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={saveSettings} className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] p-5 space-y-4">
                <div className="flex items-center gap-2 font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  <Settings className="h-4 w-4 text-[#128C7E]" /> Schedule Configuration
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-2">Working Days</label>
                  <div className="flex flex-wrap gap-2">
                    {DAY_LABELS.map((d) => {
                      const active = settings.workingDays.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? settings.workingDays.filter((x) => x !== d.id)
                              : [...settings.workingDays, d.id];
                            setSettings({ ...settings, workingDays: next });
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            active ? 'bg-[#128C7E] text-white' : 'border border-[#E0E5E7] dark:border-[#222D34]'
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Start Time</label>
                    <input
                      type="time"
                      value={settings.startTime}
                      onChange={(e) => setSettings({ ...settings, startTime: e.target.value })}
                      className="w-full rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">End Time</label>
                    <input
                      type="time"
                      value={settings.endTime}
                      onChange={(e) => setSettings({ ...settings, endTime: e.target.value })}
                      className="w-full rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Duration (minutes)</label>
                    <input
                      type="number"
                      min={5}
                      value={settings.slotDurationMinutes}
                      onChange={(e) => setSettings({ ...settings, slotDurationMinutes: Number(e.target.value) })}
                      className="w-full rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Max Clients / Slot</label>
                    <input
                      type="number"
                      min={1}
                      value={settings.maxCapacityPerSlot}
                      onChange={(e) => setSettings({ ...settings, maxCapacityPerSlot: Number(e.target.value) })}
                      className="w-full rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.autoConfirm}
                    onChange={(e) => setSettings({ ...settings, autoConfirm: e.target.checked })}
                  />
                  Auto-confirm public bookings immediately
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#128C7E] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {saving ? <><ButtonSpinner /> Saving...</> : 'Save Settings'}
                </button>
              </form>

              <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] p-5 space-y-4">
                <div className="flex items-center gap-2 font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  <Calendar className="h-4 w-4 text-[#128C7E]" /> Date Exceptions & Holidays
                </div>
                <form onSubmit={addException} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="date"
                    value={newExDate}
                    onChange={(e) => setNewExDate(e.target.value)}
                    required
                    className="rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
                  />
                  <select
                    value={newExType}
                    onChange={(e) => setNewExType(e.target.value)}
                    className="rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] px-3 py-2 text-sm"
                  >
                    <option value="blocked_date">Blocked Date</option>
                    <option value="holiday">Holiday</option>
                    <option value="special_hours">Special Hours</option>
                  </select>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-[#128C7E] px-3 py-2 text-sm font-semibold text-white"
                  >
                    Add
                  </button>
                </form>
                <div className="space-y-2">
                  {exceptions.map((ex) => (
                    <div key={ex.id} className="flex items-center justify-between rounded-lg border border-[#E0E5E7] dark:border-[#222D34] px-3 py-2 text-sm">
                      <span>{ex.date} · <span className="capitalize">{ex.type.replace('_', ' ')}</span></span>
                      <button type="button" onClick={() => deleteException(ex.id)} className="text-rose-500 text-xs font-semibold">
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'links' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(shareLinks).map(([channel, link]) => (
                <div key={channel} className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 font-semibold capitalize text-[#111B21] dark:text-[#E9EDEF]">
                      <Link2 className="h-4 w-4 text-[#128C7E]" /> {channel} Booking Link
                    </span>
                    <a href={link} target="_blank" rel="noreferrer" className="text-xs text-[#128C7E] inline-flex items-center gap-1">
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={link}
                      className="flex-1 rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => copyLink(link)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#128C7E] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default OnlineConsultationWorkspace;
