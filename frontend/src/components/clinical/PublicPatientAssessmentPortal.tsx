import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, FileUp, Trash2, CheckCircle2, AlertTriangle, ArrowRight, ArrowLeft, Loader2 } from 'lucide-react';
import { API_BASE_URL } from '../../config/api';

interface UploadedFile {
  id: string;
  originalFilename: string;
  detectedMimeType: string;
  fileSize: number;
}

const STEPS = ['Personal Info', 'Medical & Services', 'Documents', 'Consent & Submit'];

export const PublicPatientAssessmentPortal: React.FC<{ token: string }> = ({ token }) => {
  const [stage, setStage] = useState<'validating' | 'invalid' | 'verify_phone' | 'form' | 'submitted'>('validating');
  const [errorMsg, setErrorMsg] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [csrfToken, setCsrfToken] = useState('');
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
    branch: 'Colombo',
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

  const loadPortal = async () => {
    const res = await fetch(`${API_BASE_URL}/api/patient-assessment/portal`, {
      credentials: 'include',
    });
    const data = await res.json();
    if (res.ok && data.success) {
      setForm((prev) => ({
        ...prev,
        patientName: data.data.patientName || prev.patientName,
        registeredPhone: data.data.registeredPhone || prev.registeredPhone,
        branch: data.data.branch || prev.branch,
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
      const res = await fetch(`${API_BASE_URL}/api/patient-assessment/verify-phone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ token, phone: phoneInput }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Verification failed.');
        return;
      }
      setCsrfToken(data.data.csrfToken);
      await loadPortal();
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
      headers: { 'X-CSRF-Token': csrfToken },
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
        },
        credentials: 'include',
        body: JSON.stringify({
          patientName: form.patientName,
          email: form.email,
          dateOfBirth: form.dateOfBirth,
          age: form.age ? Number(form.age) : null,
          sex: form.sex,
          address: form.address,
          branch: form.branch,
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
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B141A] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-[#222D34] bg-white dark:bg-[#111B21] shadow-xl p-6 sm:p-8">
        <div className="flex items-center gap-3 border-b border-slate-100 dark:border-[#222D34] pb-4 mb-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600/15 text-teal-600 dark:text-teal-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold">Secure Patient Assessment Portal</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Royal Wellness Center — Private &amp; Encrypted</p>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {stage === 'validating' && (
          <div className="flex flex-col items-center py-12 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-teal-600 mb-3" />
            <p className="text-sm text-slate-500">Validating your secure assessment link...</p>
          </div>
        )}

        {stage === 'invalid' && (
          <div className="py-10 text-center space-y-3">
            <AlertTriangle className="h-10 w-10 text-rose-500 mx-auto" />
            <h2 className="text-base font-bold">Link Unavailable</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">{errorMsg}</p>
          </div>
        )}

        {stage === 'verify_phone' && (
          <form onSubmit={handleVerifyPhone} className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Lock className="h-4 w-4 text-teal-600" />
              <span>Verify Your Registered Mobile Number</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              To protect your privacy, please enter the mobile number registered with our clinic to unlock your assessment form.
            </p>
            <input
              type="tel"
              required
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="e.g. +94 77 123 4567"
              className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={verifying}
              className="w-full rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold py-2.5 text-sm transition disabled:opacity-50"
            >
              {verifying ? 'Verifying...' : 'Verify & Continue'}
            </button>
          </form>
        )}

        {stage === 'form' && (
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Stepper */}
            <div className="flex items-center justify-between gap-2">
              {STEPS.map((label, idx) => (
                <div key={label} className="flex-1 text-center">
                  <div className={`h-1.5 rounded-full mb-1.5 ${idx <= step ? 'bg-teal-600' : 'bg-slate-200 dark:bg-[#222D34]'}`} />
                  <span className={`text-[11px] font-medium ${idx === step ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400'}`}>
                    {label}
                  </span>
                </div>
              ))}
            </div>

            {step === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Full Name *</label>
                  <input required value={form.patientName} onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Registered Mobile</label>
                  <input readOnly value={form.registeredPhone}
                    className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-100 dark:bg-[#1a242b] px-3 py-2 text-xs text-slate-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Email Address</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Date of Birth</label>
                    <input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Age</label>
                    <input type="number" min={1} max={120} value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sex</label>
                  <select value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs">
                    <option value="">Select</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Preferred Branch</label>
                  <select value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs">
                    <option value="Colombo">Colombo</option>
                    <option value="Kandy">Kandy</option>
                    <option value="Galle">Galle</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Address</label>
                  <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold mb-2">Requested Services</label>
                  <div className="flex flex-wrap gap-2">
                    {services.map((svc) => (
                      <button
                        key={svc}
                        type="button"
                        onClick={() => toggleService(svc)}
                        className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                          form.requestedServices.includes(svc)
                            ? 'bg-teal-600 text-white border-teal-600'
                            : 'border-slate-200 dark:border-[#222D34] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {svc}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Main Health Concerns</label>
                  <textarea rows={3} value={form.concerns} onChange={(e) => setForm({ ...form, concerns: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Existing Medical Conditions</label>
                    <input value={form.existingConditions} onChange={(e) => setForm({ ...form, existingConditions: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Previous Treatments</label>
                    <input value={form.previousTreatments} onChange={(e) => setForm({ ...form, previousTreatments: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Current Medications (comma-separated)</label>
                    <input value={form.currentMedications} onChange={(e) => setForm({ ...form, currentMedications: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Known Allergies (comma-separated)</label>
                    <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] px-3 py-2 text-xs" />
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-[#2A3942] p-6 cursor-pointer hover:border-teal-500 transition">
                  <FileUp className="h-7 w-7 text-teal-600 mb-2" />
                  <span className="text-xs font-semibold">{uploading ? 'Uploading...' : 'Upload Medical Reports or Images (JPEG, PNG, PDF up to 10MB)'}</span>
                  <input type="file" accept=".jpg,.jpeg,.png,.pdf" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                </label>
                {files.length > 0 && (
                  <ul className="space-y-2">
                    {files.map((f) => (
                      <li key={f.id} className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-[#222D34] px-3 py-2 text-xs">
                        <span className="truncate">{f.originalFilename} ({(f.fileSize / 1024).toFixed(1)} KB)</span>
                        <button type="button" onClick={() => handleDeleteFile(f.id)} className="text-rose-500 hover:text-rose-600">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-[#222D34] bg-slate-50 dark:bg-[#202C33] p-4 text-xs space-y-2 text-slate-600 dark:text-slate-300">
                  <p className="font-bold text-slate-900 dark:text-slate-100">Informed Consent &amp; Privacy Notice</p>
                  <p>Your personal and medical information is collected solely for clinical assessment and treatment planning at Royal Wellness Center.</p>
                  <p>Only authorized coordinators, nurses, and doctors involved in your care can access your submission and uploaded documents. Files are stored in encrypted private storage.</p>
                  <p>To update or request deletion of your records, please contact our clinic coordinator directly.</p>
                </div>
                <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={form.consentAccepted}
                    onChange={(e) => setForm({ ...form, consentAccepted: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-600"
                  />
                  <span>I confirm that the information provided is accurate and I consent to its use for my clinical assessment.</span>
                </label>
              </div>
            )}

            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-[#222D34]">
              <button
                type="button"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#222D34] px-4 py-2 text-xs font-semibold disabled:opacity-40"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Previous
              </button>
              {step < STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 text-xs font-semibold"
                >
                  Next <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-5 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Assessment'}
                </button>
              )}
            </div>
          </form>
        )}

        {stage === 'submitted' && (
          <div className="py-10 text-center space-y-3">
            <CheckCircle2 className="h-12 w-12 text-teal-600 mx-auto" />
            <h2 className="text-lg font-bold">Your assessment has been submitted and is Under Review.</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Thank you for completing your assessment. An authorized coordinator will review your information and contact you shortly.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
