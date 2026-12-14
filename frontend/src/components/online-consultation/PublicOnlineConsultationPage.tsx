import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Phone, ShieldCheck, User } from 'lucide-react';
import { API_BASE_URL } from '../../config/api';
import { ButtonSpinner, DotSpinner, FormSkeleton } from '../ui/loading';

interface SlotOption {
  startTime: string;
  endTime: string;
  available: boolean;
}

interface BookingResult {
  bookingReference: string;
  managementToken?: string;
  status: string;
  clientName: string;
  date: string;
  startTime: string;
  endTime: string;
  bookingSource: string;
}

export const PublicOnlineConsultationPage: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const source = params.get('source') || 'website';
  const manageRef = params.get('ref');
  const manageToken = params.get('token');

  const todayStr = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(todayStr);
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotOption | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [step, setStep] = useState<'form' | 'review' | 'confirmed'>('form');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingResult | null>(null);
  const [idempotencyKey] = useState(() => `oc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);

  // Self-service lookup state
  const [managedBooking, setManagedBooking] = useState<{
    bookingReference: string;
    clientName: string;
    startTime: string;
    endTime: string;
    status: string;
  } | null>(null);
  const [loadingManaged, setLoadingManaged] = useState(false);

  const fetchSlots = async (targetDate: string) => {
    setLoadingSlots(true);
    setSelectedSlot(null);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/online-consultation/availability?date=${encodeURIComponent(targetDate)}`);
      const data = await res.json();
      setSlots(Array.isArray(data.slots) ? data.slots : []);
    } catch {
      setError('Unable to load available slots.');
    } finally {
      setLoadingSlots(false);
    }
  };

  useEffect(() => {
    if (manageRef && manageToken) {
      setLoadingManaged(true);
      fetch(`${API_BASE_URL}/api/online-consultation/bookings/${encodeURIComponent(manageRef)}?token=${encodeURIComponent(manageToken)}`)
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || 'Invalid booking link');
          setManagedBooking(d);
        })
        .catch((err) => setError(err.message))
        .finally(() => setLoadingManaged(false));
    } else {
      fetchSlots(date);
    }
  }, [date, manageRef, manageToken]);

  const handleSubmit = async () => {
    if (!selectedSlot || !fullName.trim() || !phone.trim()) {
      setError('Please select a time slot and enter your name and WhatsApp number.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/online-consultation/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          notes: notes.trim() || undefined,
          date,
          startTime: selectedSlot.startTime,
          source,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Booking failed. Please try another slot.');
        if (res.status === 409) fetchSlots(date);
        return;
      }
      setConfirmation(data);
      setStep('confirmed');
    } catch {
      setError('Network error while submitting your booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelfCancel = async () => {
    if (!manageRef || !manageToken) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/online-consultation/bookings/${encodeURIComponent(manageRef)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: manageToken, reason: 'Cancelled by client' }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Cancellation failed');
      setManagedBooking((prev) => (prev ? { ...prev, status: d.status } : prev));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-[#F5F7F8] dark:bg-[#111B21] py-8 px-4">
      <div className="mx-auto max-w-2xl rounded-2xl border border-[#E0E5E7] dark:border-[#222D34] bg-white dark:bg-[#202C33] p-6 md:p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3 border-b border-[#E0E5E7] dark:border-[#222D34] pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#128C7E] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#111B21] dark:text-[#E9EDEF]">Royal Wellness Online Consultation</h1>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">Asia/Colombo · 20-minute private consultation</p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
            {error}
          </div>
        )}

        {manageRef && manageToken ? (
          loadingManaged ? (
            <FormSkeleton fields={3} />
          ) : managedBooking ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-4 space-y-2 text-sm">
                <p><strong>Reference:</strong> {managedBooking.bookingReference}</p>
                <p><strong>Client:</strong> {managedBooking.clientName}</p>
                <p><strong>Date & Time:</strong> {new Date(managedBooking.startTime).toLocaleString()}</p>
                <p><strong>Status:</strong> <span className="capitalize font-semibold">{managedBooking.status}</span></p>
              </div>
              {managedBooking.status !== 'cancelled' && managedBooking.status !== 'completed' && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSelfCancel}
                  className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white"
                >
                  {submitting ? <><ButtonSpinner /> Cancelling...</> : 'Cancel Booking'}
                </button>
              )}
            </div>
          ) : null
        ) : step === 'confirmed' && confirmation ? (
          <div className="space-y-4 text-center py-4">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[#128C7E]" />
            <h2 className="text-xl font-bold text-[#111B21] dark:text-[#E9EDEF]">Booking Received</h2>
            <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-4 text-left text-sm space-y-1.5">
              <p><strong>Booking Reference:</strong> {confirmation.bookingReference}</p>
              <p><strong>Client:</strong> {confirmation.clientName}</p>
              <p><strong>Date:</strong> {confirmation.date}</p>
              <p><strong>Time:</strong> {confirmation.startTime} – {confirmation.endTime}</p>
              <p><strong>Status:</strong> <span className="capitalize font-semibold">{confirmation.status}</span></p>
            </div>
            {confirmation.managementToken && (
              <a
                href={`/online-consultation?ref=${encodeURIComponent(confirmation.bookingReference)}&token=${encodeURIComponent(confirmation.managementToken)}`}
                className="inline-block text-xs font-semibold text-[#128C7E] underline"
              >
                Manage or Cancel This Booking
              </a>
            )}
          </div>
        ) : step === 'review' ? (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-[#111B21] dark:text-[#E9EDEF]">Review Booking Details</h2>
            <div className="rounded-xl border border-[#E0E5E7] dark:border-[#222D34] p-4 text-sm space-y-2">
              <p><strong>Date:</strong> {date}</p>
              <p><strong>Time:</strong> {selectedSlot?.startTime} – {selectedSlot?.endTime}</p>
              <p><strong>Name:</strong> {fullName}</p>
              <p><strong>WhatsApp / Phone:</strong> {phone}</p>
              {email && <p><strong>Email:</strong> {email}</p>}
              {notes && <p><strong>Notes:</strong> {notes}</p>}
            </div>
            <div className="flex justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep('form')}
                className="rounded-lg border border-[#E0E5E7] dark:border-[#222D34] px-4 py-2 text-sm font-semibold"
              >
                Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="inline-flex items-center gap-2 rounded-lg bg-[#128C7E] px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {submitting ? <><ButtonSpinner /> Submitting...</> : 'Confirm Booking'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <label className="flex items-center gap-2 text-xs font-semibold uppercase text-[#667781] dark:text-[#8696A0] mb-1.5">
                <Calendar className="h-3.5 w-3.5" /> 1. Select Consultation Date
              </label>
              <input
                type="date"
                min={todayStr}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="flex items-center gap-2 text-xs font-semibold uppercase text-[#667781] dark:text-[#8696A0] mb-2">
                <Clock className="h-3.5 w-3.5" /> 2. Select Available Time Slot
              </label>
              {loadingSlots ? (
                <div className="py-4 flex justify-center"><DotSpinner size={24} /></div>
              ) : slots.length === 0 ? (
                <p className="text-sm text-[#667781] dark:text-[#8696A0]">No available slots on this date.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {slots.map((s) => (
                    <button
                      key={s.startTime}
                      type="button"
                      onClick={() => setSelectedSlot(s)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        selectedSlot?.startTime === s.startTime
                          ? 'border-[#128C7E] bg-[#128C7E] text-white'
                          : 'border-[#E0E5E7] dark:border-[#222D34] hover:border-[#128C7E]'
                      }`}
                    >
                      {s.startTime} – {s.endTime}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold mb-1">
                  <User className="h-3.5 w-3.5" /> Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold mb-1">
                  <Phone className="h-3.5 w-3.5" /> WhatsApp / Contact Number *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+94 77 123 4567"
                  className="w-full rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Email (optional)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Additional Information (optional)</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Reason for consultation..."
                className="w-full rounded-lg border border-[#E0E5E7] dark:border-[#222D34] bg-transparent px-3 py-2 text-sm"
              />
            </div>

            <button
              type="button"
              disabled={!selectedSlot || !fullName.trim() || !phone.trim()}
              onClick={() => setStep('review')}
              className="w-full rounded-lg bg-[#128C7E] py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              Review Booking
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default PublicOnlineConsultationPage;
