import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  FileUp,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Check,
  ChevronDown,
  FileText,
  Phone,
} from 'lucide-react';
import { ButtonSpinner, DotSpinner, FormSkeleton } from '../ui/loading';
import { ShadcnDatePicker } from '../ui/calendar';
import { API_BASE_URL } from '../../config/api';

interface UploadedFile {
  id: string;
  originalFilename: string;
  detectedMimeType: string;
  fileSize: number;
}

const STEPS = ['Personal Info', 'Medical & Services', 'Documents', 'Consent & Submit'];

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-teal-600/10';

const labelClass = 'block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5';

const MEDICAL_CONDITION_OPTIONS = [
  'None',
  'Diabetes',
  'Hypertension',
  'Thyroid Disorder',
  'Asthma',
  'PCOS / Hormonal',
  'Eczema / Psoriasis',
  'Heart Condition',
  'High Cholesterol',
];

const PREVIOUS_TREATMENT_OPTIONS = [
  'None',
  'Laser Therapy',
  'Chemical Peel',
  'PRP Therapy',
  'Microneedling',
  'Oral Medication',
  'Topical Cream / Ointment',
  'Surgery',
];

const MEDICATION_OPTIONS = [
  'None',
  'Metformin',
  'Vitamin D',
  'Multivitamin',
  'Thyroxine',
  'Antihistamine',
  'Blood Pressure Medication',
  'Insulin',
];

const ALLERGY_OPTIONS = [
  'None',
  'Penicillin',
  'Sulfa Drugs',
  'Aspirin / NSAIDs',
  'Peanuts',
  'Seafood / Shellfish',
  'Dairy / Lactose',
  'Dust / Pollen',
  'Latex',
];

const EditableSelectInput: React.FC<{
  value: string;
  onChange: (next: string) => void;
  options: string[];
  placeholder: string;
}> = ({ value, onChange, options, placeholder }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const currentTokens = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const handleSelectOption = (option: string) => {
    if (option === 'None') {
      onChange('None');
      setOpen(false);
      return;
    }
    const filtered = currentTokens.filter((t) => t.toLowerCase() !== 'none');
    const exists = filtered.some((t) => t.toLowerCase() === option.toLowerCase());
    const nextTokens = exists
      ? filtered.filter((t) => t.toLowerCase() !== option.toLowerCase())
      : [...filtered, option];
    onChange(nextTokens.join(', '));
  };

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          className={`${inputClass} pr-9`}
        />
        <button
          type="button"
          aria-label="Toggle options"
          onClick={() => setOpen((prev) => !prev)}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition"
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1.5 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl ring-1 ring-slate-900/5">
          {options.map((opt) => {
            const isSelected = currentTokens.some((t) => t.toLowerCase() === opt.toLowerCase());
            return (
              <button
                key={opt}
                type="button"
                onClick={() => handleSelectOption(opt)}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                  isSelected
                    ? 'bg-teal-50 font-semibold text-teal-700'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{opt}</span>
                {isSelected && <Check className="h-3.5 w-3.5 text-teal-600" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const PublicPatientAssessmentPortal: React.FC<{ token: string }> = ({ token }) => {
  const [stage, setStage] = useState<'validating' | 'invalid' | 'verify_phone' | 'form' | 'submitted'>('validating');
  const [errorMsg, setErrorMsg] = useState('');
  const [countryCode, setCountryCode] = useState('+94');
  const [phoneInput, setPhoneInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [csrfToken, setCsrfToken] = useState('');
  const [patientSessionToken, setPatientSessionToken] = useState('');
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [services, setServices] = useState<string[]>([]);
  const [files, setFiles] = useState<UploadedFile[]>([]);

  const [form, setForm] = useState({
    patientName: '',
    registeredPhone: '',
    email: '',
    dateOfBirth: '',
    age: '',
    sex: '',
    address: '',
    requestedServices: [] as string[],
    concerns: '',
    existingConditions: '',
    previousTreatments: '',
    currentMedications: '',
    allergies: '',
    consentAccepted: false,
  });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/patient-assessment/invitations/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ token }),
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok || !data.success) {
          setErrorMsg(data.error || 'This assessment link is invalid or has expired.');
          setStage('invalid');
          return;
        }
        if (data.data?.status === 'SUBMITTED') {
          setStage('submitted');
          return;
        }
        setStage('verify_phone');
      } catch {
        if (active) {
          setErrorMsg('Unable to validate assessment link. Please try again later.');
          setStage('invalid');
        }
      }
    })();
    return () => { active = false; };
  }, [token]);

  const loadPortal = async (sessionOverride?: string) => {
    const activeSession = sessionOverride || patientSessionToken;
    const res = await fetch(`${API_BASE_URL}/api/patient-assessment/portal`, {
      headers: activeSession ? { 'X-Patient-Session': activeSession } : undefined,
      credentials: 'include',
    });
    const data = await res.json();
    if (res.ok && data.success) {
      setForm((prev) => ({
        ...prev,
        patientName: data.data.patientName || prev.patientName,
        registeredPhone: data.data.registeredPhone || prev.registeredPhone,
      }));
      setServices(data.data.services || []);
      setFiles(data.data.files || []);
      setStage('form');
    }
  };

  const handleVerifyPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setVerifying(true);
    try {
      const trimmedPhone = phoneInput.trim();
      const formattedPhone = trimmedPhone.startsWith('+') || !countryCode
        ? trimmedPhone
        : `${countryCode}${trimmedPhone.replace(/^0+/, '')}`;
      const res = await fetch(`${API_BASE_URL}/api/patient-assessment/verify-phone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ token, phone: formattedPhone }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Verification failed.');
        return;
      }
      setCsrfToken(data.data.csrfToken);
      setPatientSessionToken(data.data.sessionToken || '');
      await loadPortal(data.data.sessionToken);
    } catch {
      setErrorMsg('Network error during verification.');
    } finally {
      setVerifying(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setUploading(true);
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const res = await fetch(`${API_BASE_URL}/api/patient-assessment/files`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
          ...(patientSessionToken ? { 'X-Patient-Session': patientSessionToken } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ fileName: file.name, contentBase64: base64 }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'File upload failed.');
        return;
      }
      setFiles((prev) => [...prev, data.data]);
    } catch {
      setErrorMsg('Failed to upload file.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteFile = async (id: string) => {
    const res = await fetch(`${API_BASE_URL}/api/patient-assessment/files/${id}`, {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': csrfToken,
        ...(patientSessionToken ? { 'X-Patient-Session': patientSessionToken } : {}),
      },
      credentials: 'include',
    });
    if (res.ok) {
      setFiles((prev) => prev.filter((f) => f.id !== id));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.consentAccepted) {
      setErrorMsg('Please accept the informed consent before submitting.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/patient-assessment/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
          ...(patientSessionToken ? { 'X-Patient-Session': patientSessionToken } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({
          patientName: form.patientName,
          email: form.email,
          dateOfBirth: form.dateOfBirth,
          age: form.age ? Number(form.age) : null,
          sex: form.sex,
          address: form.address,
          requestedServices: form.requestedServices,
          concerns: form.concerns,
          medicalHistory: {
            existingConditions: form.existingConditions,
            previousTreatments: form.previousTreatments,
          },
          currentMedications: form.currentMedications.split(',').map((s) => s.trim()).filter(Boolean),
          allergies: form.allergies.split(',').map((s) => s.trim()).filter(Boolean),
          consent: { accepted: form.consentAccepted },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Submission failed.');
        return;
      }
      setStage('submitted');
    } catch {
      setErrorMsg('Network error during submission.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleService = (svc: string) => {
    setForm((prev) => ({
      ...prev,
      requestedServices: prev.requestedServices.includes(svc)
        ? prev.requestedServices.filter((s) => s !== svc)
        : [...prev.requestedServices, svc],
    }));
  };

  return (
    <div
      className={`fixed inset-0 z-40 overflow-y-auto bg-[#F8FAFC] text-slate-900 flex flex-col items-center px-4 sm:px-6 overflow-x-hidden ${
        stage === 'form' ? 'justify-start py-6 sm:py-10' : 'justify-center py-8'
      }`}
    >
      <div className="w-full max-w-2xl">
        {/* Main Clinical Card */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          {/* Refined Clinic Header */}
          <header className="border-b border-slate-200/80 bg-gradient-to-r from-teal-50/70 via-white to-slate-50/60 px-6 py-5 sm:px-8">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                    Royal Wellness Clinical Assessment
                  </h1>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                    <Lock className="h-3 w-3 text-teal-600 shrink-0" />
                    <span>Encrypted &amp; Confidential · Single-Use Patient Portal</span>
                  </p>
                </div>
              </div>
            </div>
          </header>

          <div className="p-6 sm:p-8">
            {errorMsg && (
              <div
                role="alert"
                className="mb-6 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-800"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {stage === 'validating' && (
              <div className="flex flex-col items-center py-14 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 mb-4">
                  <FormSkeleton fields={4} />
                </div>
                <h2 className="text-sm font-semibold text-slate-800">Verifying your secure link</h2>
                <p className="text-xs text-slate-500 mt-1">Please wait a moment while we prepare your assessment...</p>
              </div>
            )}

            {stage === 'invalid' && (
              <div className="py-12 text-center space-y-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 mx-auto">
                  <AlertTriangle className="h-6 w-6 text-rose-600" />
                </div>
                <h2 className="text-base font-bold text-slate-900">Assessment Link Unavailable</h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">{errorMsg}</p>
              </div>
            )}

            {stage === 'verify_phone' && (
              <form onSubmit={handleVerifyPhone} className="space-y-5">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Phone className="h-4 w-4 text-teal-600" />
                    <span>Verify Your Registered Mobile Number</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    To protect your medical privacy, please enter the mobile number registered with our clinic to unlock your assessment form.
                  </p>
                </div>

                <div>
                  <label htmlFor="verify-phone-input" className={labelClass}>
                    Registered Mobile Number
                  </label>
                  <div className="flex gap-2">
                    <select
                      aria-label="Country code"
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      className="w-28 shrink-0 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2.5 text-sm font-medium text-slate-900 transition focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-teal-600/10"
                    >
                      <option value="+94">+94 (LK)</option>
                      <option value="+91">+91 (IN)</option>
                      <option value="+971">+971 (AE)</option>
                      <option value="+44">+44 (UK)</option>
                      <option value="+1">+1 (US)</option>
                      <option value="+61">+61 (AU)</option>
                      <option value="+65">+65 (SG)</option>
                      <option value="+60">+60 (MY)</option>
                      <option value="+966">+966 (SA)</option>
                      <option value="+974">+974 (QA)</option>
                      <option value="">Other</option>
                    </select>
                    <input
                      id="verify-phone-input"
                      type="tel"
                      required
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="77 123 4567 or 077 123 4567"
                      className={inputClass}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={verifying}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white font-semibold py-3 px-4 text-sm transition shadow-sm disabled:opacity-50"
                >
                  {verifying ? (
                    <>
                      <ButtonSpinner />
                      Verifying...
                    </>
                  ) : (
                    <>
                      Verify &amp; Continue
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {stage === 'form' && (
              <form onSubmit={handleSubmit} className="space-y-7">
                {/* 4-Step Progress Stepper */}
                <nav aria-label="Assessment progress" className="pb-2">
                  <ol className="grid grid-cols-4 gap-2 sm:gap-3">
                    {STEPS.map((label, idx) => {
                      const isCompleted = idx < step;
                      const isCurrent = idx === step;
                      return (
                        <li key={label} className="flex flex-col items-center text-center">
                          <div className="flex items-center w-full mb-2">
                            <div
                              className={`h-1 flex-1 rounded-full transition-colors ${
                                idx === 0
                                  ? 'bg-transparent'
                                  : idx <= step
                                  ? 'bg-teal-600'
                                  : 'bg-slate-200'
                              }`}
                            />
                            <div
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-all ${
                                isCompleted
                                  ? 'bg-teal-600 text-white'
                                  : isCurrent
                                  ? 'bg-teal-600 text-white ring-4 ring-teal-600/15'
                                  : 'bg-slate-100 text-slate-400 border border-slate-200'
                              }`}
                            >
                              {isCompleted ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                            </div>
                            <div
                              className={`h-1 flex-1 rounded-full transition-colors ${
                                idx === STEPS.length - 1
                                  ? 'bg-transparent'
                                  : idx < step
                                  ? 'bg-teal-600'
                                  : 'bg-slate-200'
                              }`}
                            />
                          </div>
                          <span
                            className={`text-[11px] sm:text-xs font-medium leading-tight ${
                              isCurrent
                                ? 'text-teal-700 font-semibold'
                                : isCompleted
                                ? 'text-slate-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {label}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </nav>

                {/* Step 1: Personal Info */}
                {step === 0 && (
                  <div className="space-y-4">
                    <div className="border-b border-slate-100 pb-2">
                      <h2 className="text-base font-bold text-slate-900">Personal Information</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Please confirm your contact and demographic details.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className={labelClass}>Full Name *</label>
                        <input
                          required
                          value={form.patientName}
                          onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                          placeholder="Your full name"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Registered Mobile</label>
                        <input
                          readOnly
                          value={form.registeredPhone}
                          className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-500 cursor-not-allowed"
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Email Address</label>
                        <input
                          type="email"
                          value={form.email}
                          onChange={(e) => setForm({ ...form, email: e.target.value })}
                          placeholder="name@example.com"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Sex</label>
                        <select
                          value={form.sex}
                          onChange={(e) => setForm({ ...form, sex: e.target.value })}
                          className={inputClass}
                        >
                          <option value="">Select</option>
                          <option value="Female">Female</option>
                          <option value="Male">Male</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Date of Birth</label>
                        <ShadcnDatePicker
                          value={form.dateOfBirth}
                          onChange={(isoDate) => {
                            const [y, m, d] = isoDate.split('-').map(Number);
                            let computedAge = form.age;
                            if (y && m && d) {
                              const today = new Date();
                              let years = today.getFullYear() - y;
                              const monthDiff = today.getMonth() + 1 - m;
                              if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
                                years -= 1;
                              }
                              if (years >= 0 && years <= 120) {
                                computedAge = String(years);
                              }
                            }
                            setForm({ ...form, dateOfBirth: isoDate, age: computedAge });
                          }}
                          placeholder="Select date"
                          className={inputClass}
                          disableFuture
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Age</label>
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={form.age}
                          onChange={(e) => setForm({ ...form, age: e.target.value })}
                          placeholder="e.g. 34"
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelClass}>Address</label>
                        <input
                          value={form.address}
                          onChange={(e) => setForm({ ...form, address: e.target.value })}
                          placeholder="Street address, city"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 2: Medical & Services */}
                {step === 1 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-2">
                      <h2 className="text-base font-bold text-slate-900">Medical History &amp; Services</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Select the services you are interested in and share relevant health details.
                      </p>
                    </div>

                    <div>
                      <label className={labelClass}>Requested Services</label>
                      <div className="flex flex-wrap gap-2 mt-1">
                        {services.map((svc) => {
                          const selected = form.requestedServices.includes(svc);
                          return (
                            <button
                              key={svc}
                              type="button"
                              onClick={() => toggleService(svc)}
                              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border transition ${
                                selected
                                  ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                                  : 'bg-white border-slate-200 text-slate-700 hover:border-teal-400 hover:bg-teal-50/50'
                              }`}
                            >
                              {selected && <Check className="h-3.5 w-3.5" />}
                              <span>{svc}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className={labelClass}>Main Health Concerns</label>
                      <textarea
                        rows={3}
                        value={form.concerns}
                        onChange={(e) => setForm({ ...form, concerns: e.target.value })}
                        placeholder="Briefly describe your symptoms, goals, or questions for the doctor..."
                        className={inputClass}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className={labelClass}>Existing Medical Conditions</label>
                        <EditableSelectInput
                          value={form.existingConditions}
                          onChange={(val) => setForm({ ...form, existingConditions: val })}
                          options={MEDICAL_CONDITION_OPTIONS}
                          placeholder="Select or type (e.g. Diabetes)"
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Previous Treatments</label>
                        <EditableSelectInput
                          value={form.previousTreatments}
                          onChange={(val) => setForm({ ...form, previousTreatments: val })}
                          options={PREVIOUS_TREATMENT_OPTIONS}
                          placeholder="Select or type prior therapies"
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Current Medications (comma-separated)</label>
                        <EditableSelectInput
                          value={form.currentMedications}
                          onChange={(val) => setForm({ ...form, currentMedications: val })}
                          options={MEDICATION_OPTIONS}
                          placeholder="Select or type (e.g. Metformin)"
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Known Allergies (comma-separated)</label>
                        <EditableSelectInput
                          value={form.allergies}
                          onChange={(val) => setForm({ ...form, allergies: val })}
                          options={ALLERGY_OPTIONS}
                          placeholder="Select or type (e.g. Penicillin)"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 3: Documents */}
                {step === 2 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-2">
                      <h2 className="text-base font-bold text-slate-900">Medical Documents</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Optionally upload lab reports, prescriptions, or relevant photos.
                      </p>
                    </div>

                    <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center cursor-pointer hover:border-teal-500 hover:bg-teal-50/30 transition">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 text-teal-600 mb-3">
                        {uploading ? (
                          <DotSpinner size={24} />
                        ) : (
                          <FileUp className="h-6 w-6" />
                        )}
                      </div>
                      <span className="text-sm font-semibold text-slate-800">
                        {uploading ? 'Uploading document...' : 'Click to upload medical reports or images'}
                      </span>
                      <span className="text-xs text-slate-500 mt-1">
                        Supports JPEG, PNG, or PDF up to 10MB
                      </span>
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.pdf"
                        className="hidden"
                        onChange={handleFileUpload}
                        disabled={uploading}
                      />
                    </label>

                    {files.length > 0 && (
                      <ul className="space-y-2.5">
                        {files.map((f) => (
                          <li
                            key={f.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs sm:text-sm"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileText className="h-4 w-4 shrink-0 text-teal-600" />
                              <span className="truncate font-medium text-slate-800">
                                {f.originalFilename}
                              </span>
                              <span className="shrink-0 text-xs text-slate-400">
                                ({(f.fileSize / 1024).toFixed(1)} KB)
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteFile(f.id)}
                              aria-label={`Remove ${f.originalFilename}`}
                              className="shrink-0 rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-600 transition"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Step 4: Consent & Submit */}
                {step === 3 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-2">
                      <h2 className="text-base font-bold text-slate-900">Informed Consent &amp; Review</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Please review our privacy notice and confirm your consent to submit.
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-xs sm:text-sm space-y-2.5 text-slate-600 leading-relaxed">
                      <p className="font-bold text-slate-900">Informed Consent &amp; Privacy Notice</p>
                      <p>
                        Your personal and medical information is collected solely for clinical assessment and treatment planning at Royal Wellness Center.
                      </p>
                      <p>
                        Only authorized coordinators, nurses, and doctors involved in your care can access your submission and uploaded documents. Files are stored in encrypted private storage.
                      </p>
                      <p>
                        To update or request deletion of your records, please contact our clinic coordinator directly.
                      </p>
                    </div>

                    <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 cursor-pointer hover:border-teal-400 transition">
                      <input
                        type="checkbox"
                        checked={form.consentAccepted}
                        onChange={(e) => setForm({ ...form, consentAccepted: e.target.checked })}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                      />
                      <span className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        I confirm that the information provided is accurate and I consent to its use for my clinical assessment.
                      </span>
                    </label>
                  </div>
                )}

                {/* Navigation Footer */}
                <div className="flex items-center justify-between gap-3 pt-5 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={step === 0}
                    onClick={() => setStep((s) => Math.max(0, s - 1))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 transition disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <ArrowLeft className="h-4 w-4" /> Previous
                  </button>

                  {step < STEPS.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white px-5 py-2.5 text-xs sm:text-sm font-semibold transition shadow-sm"
                    >
                      Next <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white px-6 py-2.5 text-xs sm:text-sm font-semibold transition shadow-sm disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <ButtonSpinner />
                          Submitting...
                        </>
                      ) : (
                        <>
                          Submit Assessment
                          <CheckCircle2 className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </form>
            )}

            {stage === 'submitted' && (
              <div className="py-12 text-center space-y-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-teal-50 text-teal-600 mx-auto">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                  Your assessment has been submitted and is Under Review.
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  Thank you for completing your assessment. An authorized coordinator will review your information and contact you shortly.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Subtle Footer */}
        <p className="mt-4 text-center text-[11px] text-slate-400">
          Royal Wellness Center · Protected by end-to-end encrypted intake
        </p>
      </div>
    </div>
  );
};
