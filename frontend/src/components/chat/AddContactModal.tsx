import { ButtonSpinner, DotSpinner } from '../ui/loading';
import React, { useState } from 'react';
import { 
  X, 
  UserPlus, 
  Phone, 
  User, 
  Sparkles, 
  Globe, 
  MessageSquare, 
  Send, 
  Check,
  Users,
  Building2
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { CompanyCode } from '../../types';
import { getCleanWhatsAppDigits } from '../../utils/phoneUtils';

interface AddContactModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AddContactModal: React.FC<AddContactModalProps> = ({ isOpen, onClose }) => {
  const { 
    addNewContact, 
    categories, 
    treatments, 
    users, 
    customers,
    leads,
    isSuperAdmin, 
    isLeadsOfficer,
    currentUser
  } = useCrm();

  const isCrasUser = currentUser?.company === 'CRAS';
  const isAhcUser = currentUser?.company === 'AHC';
  const crasDefaultCat = categories.find(c => c.id === 'cat-cras-courses' || c.name.toLowerCase().includes('cras') || c.name.toLowerCase().includes('course'));
  const rwcDefaultCat = categories.find(c => c.id !== 'cat-cras-courses' && !c.name.toLowerCase().includes('cras')) || categories[0];

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState<CompanyCode>(isCrasUser ? 'CRAS' : isAhcUser ? 'AHC' : 'RWC');
  const [categoryId, setCategoryId] = useState(isCrasUser ? (crasDefaultCat?.id || 'cat-cras-courses') : (rwcDefaultCat?.id || 'cat-hair-care'));
  const [treatmentId, setTreatmentId] = useState(isCrasUser ? 'crs-adi' : (treatments[0]?.id || 'trt-hair-prp'));
  const [language, setLanguage] = useState<'en' | 'si' | 'ta'>('en');
  const [assignedTo, setAssignedTo] = useState<string>(isSuperAdmin || isLeadsOfficer ? '' : currentUser.id);
  const [initialMessage, setInitialMessage] = useState('');
  const [sendInitial, setSendInitial] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCompanyChange = (newComp: CompanyCode) => {
    setCompany(newComp);
    if (newComp === 'CRAS') {
      const crasCat = categories.find(c => c.id === 'cat-cras-courses' || c.name.toLowerCase().includes('cras') || c.name.toLowerCase().includes('course'));
      const catId = crasCat?.id || 'cat-cras-courses';
      setCategoryId(catId);
      const firstTrt = treatments.find(t => t.categoryId === catId || (t as any).company === 'CRAS' || t.id.startsWith('crs-'));
      setTreatmentId(firstTrt?.id || 'crs-adi');

      // Clear coordinator if assigned user is not CRAS
      if (assignedTo) {
        const currentCoord = users.find(u => u.id === assignedTo);
        if (currentCoord && currentCoord.company && currentCoord.company !== 'CRAS') {
          setAssignedTo('');
        }
      }
      if (sendInitial || !initialMessage || initialMessage.includes('Royal Wellness') || initialMessage.includes('Alpha Health Consultancy')) {
        setInitialMessage('Hi, thank you for reaching out to College of Royal Aesthetic of Sri Lanka CRAS! How can we assist you today?');
      }
    } else if (newComp === 'AHC') {
      const ahcCat = categories.find(c => c.name.toLowerCase().includes('consult') || c.name.toLowerCase().includes('alpha')) || categories[0];
      const catId = ahcCat?.id || categories[0]?.id || 'cat-general';
      setCategoryId(catId);
      const firstTrt = treatments.find(t => t.categoryId === catId);
      setTreatmentId(firstTrt?.id || treatments[0]?.id || 'trt-general');

      // Clear coordinator if assigned user is not AHC
      if (assignedTo) {
        const currentCoord = users.find(u => u.id === assignedTo);
        if (currentCoord && currentCoord.company && currentCoord.company !== 'AHC') {
          setAssignedTo('');
        }
      }
      if (sendInitial || !initialMessage || initialMessage.includes('Royal Wellness') || initialMessage.includes('College of Royal Aesthetic')) {
        setInitialMessage('Hi, thank you for reaching out to Alpha Health Consultancy! How can we assist you today?');
      }
    } else {
      const rwcCat = categories.find(c => c.id !== 'cat-cras-courses' && !c.name.toLowerCase().includes('cras')) || categories[0];
      const catId = rwcCat?.id || 'cat-hair-care';
      setCategoryId(catId);
      const firstTrt = treatments.find(t => t.categoryId === catId && (t as any).company !== 'CRAS');
      setTreatmentId(firstTrt?.id || treatments[0]?.id || 'trt-hair-prp');

      // Clear coordinator if assigned user is CRAS or AHC
      if (assignedTo) {
        const currentCoord = users.find(u => u.id === assignedTo);
        if (currentCoord && (currentCoord.company === 'CRAS' || currentCoord.company === 'AHC')) {
          setAssignedTo('');
        }
      }
      if (sendInitial || !initialMessage || initialMessage.includes('College of Royal Aesthetic') || initialMessage.includes('Alpha Health Consultancy')) {
        setInitialMessage('Hi, thank you for reaching out to Royal Wellness Center! How can we assist you today?');
      }
    }
  };

  const filteredCategories = categories.filter(c => {
    if (company === 'CRAS') {
      return c.id === 'cat-cras-courses' || c.name.toLowerCase().includes('cras') || c.name.toLowerCase().includes('course');
    }
    return c.id !== 'cat-cras-courses' && !c.name.toLowerCase().includes('cras');
  });

  const availableCategories: Array<{ id: string; name: string }> = filteredCategories.length > 0 
    ? filteredCategories 
    : (company === 'CRAS' 
        ? [{ id: 'cat-cras-courses', name: 'CRAS Academic Programs' }] 
        : categories);

  const filteredTreatments = treatments.filter(t => {
    if (categoryId) return t.categoryId === categoryId;
    if (company === 'CRAS') return (t as any).company === 'CRAS' || t.categoryId === 'cat-cras-courses' || t.id.startsWith('crs-');
    return (t as any).company !== 'CRAS' && t.categoryId !== 'cat-cras-courses' && !t.id.startsWith('crs-');
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanDigits = phone.replace(/[^0-9]/g, '');
    if (!cleanDigits || cleanDigits.length < 8) {
      setError('Please enter a valid WhatsApp phone number (e.g. +94 77 123 4567 or 0771234567).');
      return;
    }

    // Give an immediate warning when the number is already present in the
    // loaded CRM data. The backend performs the authoritative check as well,
    // so contacts not currently loaded in the browser are also protected.
    const normalizedDigits = getCleanWhatsAppDigits(phone);
    const numberMatches = (value?: string) => {
      const digits = getCleanWhatsAppDigits(value);
      return Boolean(normalizedDigits && digits && digits === normalizedDigits);
    };
    const matchingCustomer = customers.find(customer =>
      numberMatches(customer.whatsappNumber) || numberMatches(customer.whatsappId)
    );
    const matchingLead = leads.find(lead =>
      numberMatches(lead.customer?.whatsappNumber) || numberMatches(lead.customer?.whatsappId)
    );
    const duplicateExists = Boolean(matchingCustomer || matchingLead);
    if (duplicateExists) {
      const existingName = matchingCustomer?.displayName || matchingLead?.customer?.displayName || 'existing CRM record';
      const addedBy = matchingLead?.assignedByName || matchingLead?.assignedCoordinator?.fullName;
      setError(`Duplicate contact: this WhatsApp number is already registered. Existing contact: ${existingName}.${addedBy ? ` Added by ${addedBy}.` : ' The original staff member is not recorded.'} The contact was not added.`);
      return;
    }

    setLoading(true);
    try {
      const finalCatId = categoryId || (company === 'CRAS' ? 'cat-cras-courses' : undefined);
      const finalTrtId = treatmentId || (company === 'CRAS' ? 'crs-adi' : undefined);

      const res = await addNewContact({
        name: name.trim(),
        phone: phone.trim(),
        company,
        categoryId: finalCatId,
        treatmentId: finalTrtId,
        language,
        assignedTo: assignedTo || undefined,
        initialMessage: sendInitial && initialMessage.trim() ? initialMessage.trim() : undefined
      });

      if (res.success) {
        onClose();
        setName('');
        setPhone('');
        setCompany('RWC');
        setInitialMessage('');
        setSendInitial(false);
      } else {
        setError(res.error || 'Failed to save contact.');
      }
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div 
        className="w-full max-w-lg bg-[#1f2c34] border border-[#31424d] rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 bg-[#2a3942] flex items-center justify-between border-b border-[#31424d] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#00a884]/20 text-[#00a884] flex items-center justify-center border border-[#00a884]/30">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#e9edef] leading-tight">Add New WhatsApp Contact</h2>
              <p className="text-xs text-[#8696a0]">Create lead in CRM and sync to Supabase</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8696a0] hover:text-[#e9edef] hover:bg-[#374248] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800/60 text-rose-300 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Contact Name & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#aebac1] mb-1.5 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Contact Name <span className="text-[10px] font-normal text-[#8696a0]">(10 characters max)</span></span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(Array.from(e.target.value).slice(0, 10).join(''))}
                maxLength={10}
                placeholder="e.g. Kasun Bandara"
                className="w-full bg-[#111b21] border border-[#31424d] rounded-xl px-3.5 py-2.5 text-xs text-[#d1d7db] placeholder-[#667781] outline-none focus:border-[#00a884] focus:ring-1 focus:ring-[#00a884] transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#aebac1] mb-1.5 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#00a884]" />
                <span>WhatsApp Number <span className="text-rose-400">*</span></span>
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="077 123 4567 or +9477..."
                className="w-full bg-[#111b21] border border-[#31424d] rounded-xl px-3.5 py-2.5 text-xs text-[#d1d7db] placeholder-[#667781] outline-none focus:border-[#00a884] focus:ring-1 focus:ring-[#00a884] transition-all font-mono"
              />
            </div>
          </div>

          {/* Company Selection: RWC, CRAS, and AHC */}
          <div>
            <label className="block text-xs font-semibold text-[#aebac1] mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Company</span>
                <span className="text-rose-400">*</span>
              </span>
              <span className="text-[11px] font-normal text-[#8696a0]">
                {company === 'CRAS' 
                  ? 'College of Royal Aesthetic of Sri Lanka (+94 70 637 3353)' 
                  : company === 'AHC'
                  ? 'Alpha Health Consultancy (+971 54 372 3912)'
                  : 'Royal Wellness Center (+94 70 639 3353)'}
              </span>
            </label>
            <div className="grid grid-cols-3 gap-2 bg-[#111b21] p-1.5 rounded-xl border border-[#31424d]">
              <button
                type="button"
                onClick={() => handleCompanyChange('RWC')}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  company === 'RWC'
                    ? 'bg-[#008000] text-white shadow-md shadow-[#008000]/30 ring-1 ring-emerald-300'
                    : 'text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942]'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${company === 'RWC' ? 'bg-white' : 'bg-[#008000]'}`} />
                <span>RWC</span>
              </button>
              <button
                type="button"
                onClick={() => handleCompanyChange('CRAS')}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  company === 'CRAS'
                    ? 'bg-[#800000] text-white shadow-md shadow-[#800000]/40 ring-1 ring-rose-400'
                    : 'text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942]'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${company === 'CRAS' ? 'bg-white' : 'bg-[#800000]'}`} />
                <span>CRAS</span>
              </button>
              <button
                type="button"
                onClick={() => handleCompanyChange('AHC')}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  company === 'AHC'
                    ? 'bg-[#066e77] text-white shadow-md shadow-[#066e77]/40 ring-1 ring-teal-300'
                    : 'text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942]'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${company === 'AHC' ? 'bg-white' : 'bg-[#066e77]'}`} />
                <span>AHC</span>
              </button>
            </div>
          </div>

          {/* Category & Treatment Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#aebac1] mb-1.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#00a884]" />
                <span>{company === 'CRAS' ? 'Academic Program' : company === 'AHC' ? 'Consultancy Service' : 'Treatment Category'}</span>
              </label>
              <select
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  const firstMatch = filteredTreatments.find(t => t.categoryId === e.target.value) || treatments.find(t => t.categoryId === e.target.value);
                  if (firstMatch) setTreatmentId(firstMatch.id);
                }}
                className="w-full bg-[#111b21] border border-[#31424d] rounded-xl px-3 py-2 text-xs text-[#d1d7db] outline-none focus:border-[#00a884] transition-all cursor-pointer"
              >
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#111b21] text-[#d1d7db]">
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#aebac1] mb-1.5">
                <span>{company === 'CRAS' ? 'Specific Course' : company === 'AHC' ? 'Specific Package' : 'Specific Treatment'}</span>
              </label>
              <select
                value={treatmentId}
                onChange={(e) => setTreatmentId(e.target.value)}
                className="w-full bg-[#111b21] border border-[#31424d] rounded-xl px-3 py-2 text-xs text-[#d1d7db] outline-none focus:border-[#00a884] transition-all cursor-pointer"
              >
                {filteredTreatments.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#111b21] text-[#d1d7db]">
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Language & Coordinator Assignment */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#aebac1] mb-1.5 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Preferred Language</span>
              </label>
              <div className="grid grid-cols-3 gap-1.5 bg-[#111b21] p-1 rounded-xl border border-[#31424d]">
                {[
                  { code: 'en' as const, label: 'English' },
                  { code: 'si' as const, label: 'සිංහල' },
                  { code: 'ta' as const, label: 'தமிழ்' }
                ].map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => setLanguage(l.code)}
                    className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                      language === l.code
                        ? 'bg-[#00a884] text-black shadow'
                        : 'text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942]'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            {(isSuperAdmin || isLeadsOfficer) && (
              <div>
                <label className="block text-xs font-semibold text-[#aebac1] mb-1.5 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#00a884]" />
                  <span>Assign {company === 'CRAS' ? 'Education Counsellor' : company === 'AHC' ? 'Consultancy Advisor' : 'Patient Coordinator'}</span>
                </label>
                <select
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  className="w-full bg-[#111b21] border border-[#31424d] rounded-xl px-3 py-2 text-xs text-[#d1d7db] outline-none focus:border-[#00a884] transition-all cursor-pointer"
                >
                  <option value="" className="bg-[#111b21] text-[#8696a0]">
                    -- Unassigned (Pool) --
                  </option>
                  {users
                    .filter(u => u.role === 'coordinator' && (company === 'CRAS' ? u.company === 'CRAS' : company === 'AHC' ? u.company === 'AHC' : (u.company === 'RWC' || !u.company)))
                    .map((u) => (
                      <option key={u.id} value={u.id} className="bg-[#111b21] text-[#d1d7db]">
                        {u.fullName} {u.company ? `(${u.company})` : ''} {u.branch ? `(${u.branch})` : ''}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          {/* Optional Initial Message & 24h Window Compliance */}
          {/* Optional Initial Message */}
          <div className="pt-1 border-t border-[#31424d]/60">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-[#aebac1] flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sendInitial}
                  onChange={(e) => {
                    setSendInitial(e.target.checked);
                    if (e.target.checked && !initialMessage) {
                      setInitialMessage(company === 'CRAS' 
                        ? 'Hi, thank you for reaching out to College of Royal Aesthetic of Sri Lanka CRAS! How can we assist you today?'
                        : 'Hi, thank you for reaching out to Royal Wellness Center! How can we assist you today?');
                    }
                  }}
                  className="rounded border-[#31424d] text-[#00a884] focus:ring-[#00a884] w-3.5 h-3.5 accent-[#00a884]"
                />
                <MessageSquare className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Send Welcome Message on WhatsApp</span>
              </label>
            </div>

            {sendInitial && (
              <textarea
                rows={2}
                value={initialMessage}
                onChange={(e) => setInitialMessage(e.target.value)}
                placeholder="Type your message to send immediately..."
                className="w-full bg-[#111b21] border border-[#31424d] rounded-xl p-3 text-xs text-[#d1d7db] placeholder-[#667781] outline-none focus:border-[#00a884] transition-all resize-none"
              />
            )}
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#31424d]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942] rounded-xl transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 bg-[#00a884] hover:bg-[#00c298] text-black font-bold text-xs rounded-xl flex items-center gap-2 shadow-lg hover:shadow-[#00a884]/20 transition-all disabled:opacity-50 active:scale-95 cursor-pointer"
            >
              {loading ? (
                <>
                  <ButtonSpinner />
                  <span>Saving to Supabase...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>Save Contact & Start Chat</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
