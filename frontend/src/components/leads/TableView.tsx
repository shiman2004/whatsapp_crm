import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Lead, LeadStage, Branch, Room, Appointment, AppointmentStatus } from '../../types';
import { StageBadge } from './StageBadge';
import { useCrm } from '../../context/CrmContext';
import { CompanyTagBadge } from '../common/CompanyTagBadge';
import { PatientContactDrawer } from './PatientContactDrawer';
import { appointmentService } from '../../services/appointmentService';
import { BookUpdateAppointmentModal } from '../appointments/BookUpdateAppointmentModal';
import { getAppointmentStatusConfig } from '../../utils/appointmentStatusUtils';
import { getLeadCompany } from '../../utils/companyUtils';
import { 
  ChevronDown,
  Check,
  ChevronRight, 
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Clock, 
  UserCheck, 
  AlertTriangle,
  Lock,
  Globe,
  ArrowDown,
  ArrowUp,
  SlidersHorizontal,
  StickyNote,
  MessageCircle,
  Plus,
  X,
  Pencil,
  Save,
  User,
  Clock as NoteClock,
  Calendar,
  RotateCcw,
  CheckSquare,
  ExternalLink
} from 'lucide-react';
import { 
  getWindowStatus, 
  formatWindowCountdown, 
  formatWindowTimestamp,
  getLatestCustomerMessageTime 
} from '../../utils/window24hUtils';

const compactContactName = (value?: string) => Array.from(value || 'Customer').slice(0, 10).join('');

interface TableViewProps {
  leads: Lead[];
  onSelectLead: (leadId: string) => void;
  company?: 'RWC' | 'CRAS' | 'AHC' | 'ALL';
}

export const TableView: React.FC<TableViewProps> = ({ leads, onSelectLead, company = 'RWC' }) => {
  const { 
    categories, 
    treatments, 
    users, 
    messages, 
    selectedLeadId, 
    isSuperAdmin,
    isLeadsOfficer, 
    canModifyAssignment, 
    assignLead,
    recallLeadToAdmin,
    recallLeadsBulk,
    updateLeadSource,
    updateLeadStage,
    stages,
    notes,
    addLeadNote,
    updateLeadNote,
    setActiveNavTab
  } = useCrm();

  // Scroll container ref for direct "Scroll to Bottom" and "Scroll to Top"
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [openStageMenuLeadId, setOpenStageMenuLeadId] = useState<string | null>(null);
  const [openSourceMenuLeadId, setOpenSourceMenuLeadId] = useState<string | null>(null);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [isRecalling, setIsRecalling] = useState(false);

  const toggleSelectRow = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedRowIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedRowIds.size === paginatedLeads.length && paginatedLeads.length > 0) {
      setSelectedRowIds(new Set());
    } else {
      setSelectedRowIds(new Set(paginatedLeads.map(l => l.id)));
    }
  };

  const assignedSelectedCount = useMemo(() => {
    return leads.filter(l => selectedRowIds.has(l.id) && Boolean(l.assignedTo)).length;
  }, [leads, selectedRowIds]);

  const handleRecallSingle = async (lead: Lead) => {
    const contactName = lead.customer?.displayName || lead.serialNumber || 'this inquiry';
    if (window.confirm(`Recall ${contactName} back to Admin queue?\n\nThis will unassign the staff member and revert the status to 'New Inquiry'.`)) {
      await recallLeadToAdmin(lead.id);
    }
  };

  const handleBulkRecall = async () => {
    const assignedIds = leads.filter(l => selectedRowIds.has(l.id) && Boolean(l.assignedTo)).map(l => l.id);
    if (assignedIds.length === 0) return;
    if (window.confirm(`Recall ${assignedIds.length} assigned inquiry/inquiries back to Admin queue?\n\nAll assigned staff will be unassigned and inquiries returned to 'New Inquiry' pool.`)) {
      setIsRecalling(true);
      await recallLeadsBulk(assignedIds);
      setSelectedRowIds(new Set());
      setIsRecalling(false);
    }
  };
  const [noteLeadId, setNoteLeadId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [patientDrawerLeadId, setPatientDrawerLeadId] = useState<string | null>(null);
  const patientClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [treatmentSort, setTreatmentSort] = useState<'asc' | 'desc' | null>(null);
  const [contactSort, setContactSort] = useState<'asc' | 'desc' | null>(null);

  // Real-time ticking clock (ticks every 1s for accurate 24h countdown)
  const [now, setNow] = useState<number>(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Appointment Data State & Modals
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [selectedApptId, setSelectedApptId] = useState<string | null>(null);
  const [detailModalMode, setDetailModalMode] = useState<'view' | 'reschedule'>('view');

  const fetchAppointmentsData = useCallback(async () => {
    try {
      const [apptList, branchList, roomList, doctorList] = await Promise.all([
        appointmentService.getAppointments({}).catch(() => []),
        appointmentService.getBranches().catch(() => []),
        appointmentService.getRooms().catch(() => []),
        appointmentService.getDoctors().catch(() => [])
      ]);
      setAppointments(apptList || []);
      setBranches(branchList || []);
      setRooms(roomList || []);
      setDoctors(doctorList || []);
    } catch (err: any) {
      console.warn('Failed to load appointments for Lead Table:', err.message);
    }
  }, []);

  useEffect(() => {
    fetchAppointmentsData();
  }, [fetchAppointmentsData]);

  // Fast O(1) patientId / customerId / phone lookup map for appointments
  const appointmentsByPatient = useMemo(() => {
    const map = new Map<string, Appointment>();
    // Sort appointments descending by startTime so latest / active appointment takes precedence
    const sorted = [...appointments].sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
    for (const appt of sorted) {
      if (appt.patientId && !map.has(appt.patientId)) {
        map.set(appt.patientId, appt);
      }
      if (appt.patientPhone) {
        const clean = appt.patientPhone.replace(/[^0-9]/g, '');
        if (clean && !map.has(clean)) {
          map.set(clean, appt);
        }
      }
    }
    return map;
  }, [appointments]);

  const getLeadAppointment = useCallback((lead: Lead): Appointment | undefined => {
    if (lead.customerId && appointmentsByPatient.has(lead.customerId)) {
      return appointmentsByPatient.get(lead.customerId);
    }
    if (lead.customer?.id && appointmentsByPatient.has(lead.customer.id)) {
      return appointmentsByPatient.get(lead.customer.id);
    }
    if (lead.customer?.whatsappNumber) {
      const clean = lead.customer.whatsappNumber.replace(/[^0-9]/g, '');
      if (clean && appointmentsByPatient.has(clean)) {
        return appointmentsByPatient.get(clean);
      }
    }
    return undefined;
  }, [appointmentsByPatient]);

  // Monitor scroll position to show back to top helper
  const handleScroll = () => {
    if (tableContainerRef.current) {
      const { scrollTop } = tableContainerRef.current;
      setShowScrollTop(scrollTop > 200);
    }
  };

  const scrollToBottom = () => {
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollTo({
        top: tableContainerRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  };

  const scrollToTop = () => {
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }
  };

  const isCras = company === 'CRAS';
  const coordinators = users.filter(
    u => u.active !== false && (u.role === 'coordinator' || u.role === 'sales_coordinator')
  );
  const displayedLeads = contactSort || treatmentSort
    ? [...leads].sort((a, b) => {
        if (contactSort) {
          const comparison = (a.customer?.displayName || '').localeCompare(b.customer?.displayName || '', undefined, { sensitivity: 'base' });
          return contactSort === 'asc' ? comparison : -comparison;
        }
        const getTreatmentName = (lead: Lead) => {
          const treatment = treatments.find(t => t.id === lead.treatmentId)?.name;
          const category = categories.find(c => c.id === lead.categoryId)?.name;
          return (treatment || category || '').toLocaleLowerCase();
        };
        const comparison = getTreatmentName(a).localeCompare(getTreatmentName(b));
        return treatmentSort === 'asc' ? comparison : -comparison;
      })
    : leads;

  const activeStages = [...stages]
    .filter((stage) => stage.isActive)
    .sort((a, b) => a.orderIndex - b.orderIndex);

  // Show all loaded leads by default; the API still loads them in safe pages.
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(500);

  // Reset to first page when filtering, sorting or leads change
  useEffect(() => {
    setCurrentPage(1);
    }, [leads.length, treatmentSort, contactSort, company]);

  const totalPages = Math.max(1, Math.ceil(displayedLeads.length / pageSize));

  // Keep currentPage in valid range
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  const paginatedLeads = displayedLeads.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const getPageNumbers = () => {
    const pages: number[] = [];
    const maxVisible = 5;
    let start = Math.max(1, currentPage - Math.floor(maxVisible / 2));
    let end = start + maxVisible - 1;
    if (end > totalPages) {
      end = totalPages;
      start = Math.max(1, end - maxVisible + 1);
    }
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  };

  const noteLead = noteLeadId ? leads.find(lead => lead.id === noteLeadId) : null;
  const leadNotes = noteLeadId ? notes.filter(note => note.leadId === noteLeadId) : [];
  const patientDrawerLead = patientDrawerLeadId ? leads.find(lead => lead.id === patientDrawerLeadId) : null;

  const handlePatientClick = (leadId: string) => {
    if (patientClickTimerRef.current) clearTimeout(patientClickTimerRef.current);
    patientClickTimerRef.current = setTimeout(() => {
      setPatientDrawerLeadId(leadId);
      patientClickTimerRef.current = null;
    }, 220);
  };

  const handlePatientDoubleClick = (leadId: string) => {
    if (patientClickTimerRef.current) clearTimeout(patientClickTimerRef.current);
    patientClickTimerRef.current = null;
    setPatientDrawerLeadId(null);
    onSelectLead(leadId);
  };

  const openNotes = (lead: Lead) => {
    setNoteLeadId(lead.id);
    setNoteText('');
    setEditingNoteId(null);
  };

  const closeNotes = () => {
    setNoteLeadId(null);
    setNoteText('');
    setEditingNoteId(null);
  };

  const saveNote = (event: React.FormEvent) => {
    event.preventDefault();
    if (!noteText.trim() || !noteLeadId) return;
    if (editingNoteId) updateLeadNote(editingNoteId, noteText);
    else addLeadNote(noteLeadId, noteText);
    setNoteText('');
    setEditingNoteId(null);
  };

  /**
   * Resolves visual badge & icon for lead acquisition source (Facebook, Instagram, WhatsApp, Website)
   */
  const resolveSourceInfo = (src?: string) => {
    const s = String(src || '').toLowerCase().trim();
    if (s === 'facebook' || s === 'fb' || s.includes('fb') || s.includes('facebook')) {
      return {
        key: 'facebook',
        label: 'Facebook',
        badgeClass: 'bg-blue-500/15 text-blue-400 border-blue-500/30 hover:bg-blue-500/25',
        icon: (
          <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24">
            <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
          </svg>
        )
      };
    }
    if (s === 'instagram' || s === 'insta' || s === 'ig' || s.includes('insta')) {
      return {
        key: 'instagram',
        label: 'Instagram',
        badgeClass: 'bg-gradient-to-r from-pink-500/15 via-rose-500/15 to-purple-500/15 text-pink-400 border-pink-500/30 hover:opacity-90',
        icon: (
          <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24">
            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
          </svg>
        )
      };
    }
    if (s === 'website' || s === 'web') {
      return {
        key: 'website',
        label: 'Website',
        badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30 hover:bg-sky-500/25',
        icon: <Globe className="w-3.5 h-3.5 shrink-0" />
      };
    }
    // Default WhatsApp
    return {
      key: 'whatsapp',
      label: 'WhatsApp',
      badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25',
      icon: (
        <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24">
          <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
        </svg>
      )
    };
  };

  /**
   * Renders Real 24-Hour WhatsApp Service Window countdown & status badge
   */
  const render24hWindowCell = (lead: Lead) => {
    const lastCustomerMsgTime = getLatestCustomerMessageTime(lead, messages);
    const hasCustomerMessage = lastCustomerMsgTime > 0 && !isNaN(lastCustomerMsgTime);
    const expiresAt = hasCustomerMessage ? lastCustomerMsgTime + (24 * 60 * 60 * 1000) : 0;
    const remainingMs = expiresAt > 0 ? Math.max(0, expiresAt - now) : 0;
    const isExpired = hasCustomerMessage && remainingMs <= 0;

    if (!hasCustomerMessage) {
      return (
        <div
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 whitespace-nowrap shadow-xs"
          title="No inbound customer message timestamp is available"
        >
          <span className="w-2 h-2 rounded-full bg-slate-500 shrink-0" />
          <span>Not Started</span>
        </div>
      );
    }

    if (isExpired) {
      return (
        <div
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 whitespace-nowrap shadow-xs"
          title={`24H Window Expired.\nCustomer last replied: ${formatWindowTimestamp(lastCustomerMsgTime)}`}
        >
          <span className="w-2 h-2 rounded-full bg-slate-500 shrink-0" />
          <span>Expired</span>
        </div>
      );
    }

    const countdownText = formatWindowCountdown(remainingMs);
    const remainingHours = remainingMs / (1000 * 60 * 60);

    let statusStyle = 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400';
    let dotStyle = 'bg-emerald-400';

    if (remainingHours <= 1) {
      statusStyle = 'bg-rose-500/15 border-rose-500/30 text-rose-400';
      dotStyle = 'bg-rose-500 animate-ping';
    } else if (remainingHours <= 6) {
      statusStyle = 'bg-amber-500/15 border-amber-500/30 text-amber-400';
      dotStyle = 'bg-amber-400';
    }

    return (
      <div 
        className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border whitespace-nowrap shadow-xs transition-colors ${statusStyle}`}
        title={`24H Service Window Active (${countdownText} remaining)\nCustomer Last Replied: ${formatWindowTimestamp(lastCustomerMsgTime)}\nExpires: ${formatWindowTimestamp(expiresAt)}`}
      >
        <span className={`w-2 h-2 rounded-full ${dotStyle} shrink-0`} />
        <span className="font-mono font-bold tracking-tight text-xs">{countdownText}</span>
      </div>
    );
  };

  /**
   * Renders Coordinator's First Message Time and response latency after lead assignment
   */
  const renderFirstResponseCell = (lead: Lead) => {
    if (!lead.assignedTo) {
      return <span className="text-slate-500 font-mono text-xs">—</span>;
    }

    const assignedTime = lead.assignedAt ? new Date(lead.assignedAt).getTime() : 0;

    // Outbound messages for this lead
    const leadMsgs = (messages || []).filter(m => m.leadId === lead.id);
    const outbound = leadMsgs.filter(m => m.direction === 'outbound');

    // Find first outbound message sent at or after assignment
    const coordReplies = outbound.filter(m => {
      const t = new Date(m.timestamp || m.createdAt).getTime();
      if (assignedTime > 0 && t < assignedTime - 60000) return false;
      return true;
    }).sort((a, b) => new Date(a.timestamp || a.createdAt).getTime() - new Date(b.timestamp || b.createdAt).getTime());

    const firstReply = coordReplies[0];

    if (firstReply) {
      const replyTime = new Date(firstReply.timestamp || firstReply.createdAt).getTime();
      const delayMs = assignedTime > 0 ? Math.max(0, replyTime - assignedTime) : 0;

      let delayText = '< 1m';
      let delayColor = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';

      if (assignedTime > 0) {
        const delayMinutes = Math.floor(delayMs / 60000);
        const delayHours = Math.floor(delayMinutes / 60);
        const delayDays = Math.floor(delayHours / 24);

        if (delayDays > 0) {
          delayText = `+${delayDays}d ${delayHours % 24}h`;
          delayColor = 'bg-rose-500/15 text-rose-400 border-rose-500/30';
        } else if (delayHours > 0) {
          delayText = `+${delayHours}h ${delayMinutes % 60}m`;
          delayColor = delayHours >= 2 
            ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
            : 'bg-sky-500/15 text-sky-400 border-sky-500/30';
        } else if (delayMinutes > 0) {
          delayText = `+${delayMinutes}m`;
          delayColor = delayMinutes > 15
            ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
            : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
        }
      }

      const d = new Date(replyTime);
      const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });

      return (
        <div 
          className="flex flex-col gap-1 whitespace-nowrap"
          title={`First reply sent on ${d.toLocaleString()}${assignedTime > 0 ? ` (${delayText} after assignment)` : ''}`}
        >
          <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-semibold font-mono text-xs whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{dateStr}, {timeStr}</span>
          </div>
          {assignedTime > 0 && (
            <span className={`inline-flex items-center w-fit px-2 py-0.5 rounded text-[10px] font-mono font-bold border whitespace-nowrap ${delayColor}`}>
              {delayText}
            </span>
          )}
        </div>
      );
    }

    // No coordinator message sent yet
    if (assignedTime > 0) {
      const elapsedMs = Math.max(0, now - assignedTime);
      const elapsedMinutes = Math.floor(elapsedMs / 60000);
      const elapsedHours = Math.floor(elapsedMinutes / 60);
      const elapsedDays = Math.floor(elapsedHours / 24);

      let elapsedText = `${elapsedMinutes}m`;
      if (elapsedDays > 0) elapsedText = `${elapsedDays}d ${elapsedHours % 24}h`;
      else if (elapsedHours > 0) elapsedText = `${elapsedHours}h ${elapsedMinutes % 60}m`;

      const isLongWait = elapsedMinutes >= 30;

      return (
        <div 
          className="flex flex-col gap-1 whitespace-nowrap"
          title={`Assigned at ${new Date(assignedTime).toLocaleString()}.\nNo coordinator reply sent yet (${elapsedText} waiting).`}
        >
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap ${
            isLongWait 
              ? 'bg-rose-500/15 text-rose-400 border-rose-500/30' 
              : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
          }`}>
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span>No Reply Yet</span>
          </span>
          <span className="text-[10px] text-slate-400 font-mono whitespace-nowrap">
            Waiting {elapsedText}
          </span>
        </div>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
        No Reply Yet
      </span>
    );
  };

  /**
   * Renders Column 18 (Task): Direct brand portal / appointment actions
   * 1- Book Your Appointment -> RWC (opens CRM appointment / appointments page directly)
   * 2- Get your Quotation -> AHC (https://360.alphahc.ae/login)
   * 3- Enrolled -> CRAS (https://cras.lk/login)
   */
  const renderTaskPortalCell = (lead: Lead) => {
    const compConfig = getLeadCompany(lead);
    const compCode = compConfig.code;

    if (compCode === 'RWC') {
      const appt = getLeadAppointment(lead);
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (appt) {
              setSelectedApptId(appt.id);
              setDetailModalMode('view');
            } else {
              setActiveNavTab('appointment-rooms');
              window.history.pushState({}, '', '/appointments');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }
          }}
          className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95 whitespace-nowrap bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:border-emerald-500/50"
          title={appt ? 'Open lead appointment' : 'Go to CRM Appointments'}
        >
          <span>Book Your Appointment</span>
        </button>
      );
    }

    let label = 'Get your Quotation';
    let url = 'https://360.alphahc.ae/login';
    let badgeClasses = 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-700 dark:text-cyan-300 border-cyan-500/30 hover:border-cyan-500/50';
    let iconClass = 'text-cyan-600 dark:text-cyan-400';

    if (compCode === 'CRAS') {
      label = 'Enrolled';
      url = 'https://cras.lk/login';
      badgeClasses = 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border-rose-500/30 hover:border-rose-500/50';
      iconClass = 'text-rose-600 dark:text-rose-400';
    }

    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95 whitespace-nowrap ${badgeClasses}`}
        title={`Open ${compConfig.shortName || compConfig.name} portal: ${label} (${url})`}
      >
        <span>{label}</span>
        <ExternalLink className={`w-3.5 h-3.5 ${iconClass} shrink-0`} />
      </a>
    );
  };

  /**
   * Renders Column 2: Appointment Status Badge (Booked, Confirmed, Arrived, Paid, Rescheduled, Cancelled, No Answer)
   */
  const renderAppointmentStatusCell = (lead: Lead, appt?: Appointment) => {
    if (!appt) {
      return <span className="text-slate-500 font-mono text-xs select-none">—</span>;
    }

    const config = getAppointmentStatusConfig(appt.status);

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setSelectedApptId(appt.id);
          setDetailModalMode('view');
        }}
        className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 transition-all shadow-xs cursor-pointer hover:brightness-110 active:scale-95 whitespace-nowrap ${config.badgeClass}`}
        title={`${config.label}: ${config.description} (Click to open appointment workspace)`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${config.dotClass}`} />
        <span>{config.label}</span>
      </button>
    );
  };

  /**
   * Renders Column 3: Appointment Assign By in Re-assign
   */
  const renderAppointmentAssignByCell = (lead: Lead, appt?: Appointment) => {
    if (!appt) {
      return <span className="text-slate-500 font-mono text-xs select-none">—</span>;
    }

    const creatorName = appt.createdByName || 'Staff';

    return (
      <div className="flex items-center justify-between gap-2.5 whitespace-nowrap">
        {/* Assigner Profile info */}
        <div 
          className="flex items-center gap-2 min-w-0" 
          title={`Appointment assigned by ${creatorName} • Attending: ${appt.doctorName || 'Doctor'}`}
        >
          <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-teal-600 dark:text-teal-400 shrink-0 shadow-xs">
            {creatorName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex flex-col">
            <span className="font-semibold text-slate-800 dark:text-slate-200 text-xs truncate leading-tight">
              {creatorName}
            </span>
            <span className="text-[10px] text-slate-400 truncate">
              👨‍⚕️ {appt.doctorName || 'Doctor'}
            </span>
          </div>
        </div>

        {/* Direct Re-assign / Reschedule Action Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedApptId(appt.id);
            setDetailModalMode('reschedule');
          }}
          className="px-2 py-1 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/30 text-[10px] font-bold inline-flex items-center gap-1 transition-all shadow-xs cursor-pointer active:scale-95 shrink-0"
          title="Re-assign doctor, room, or time window"
        >
          <RotateCcw className="w-3 h-3 text-orange-400" />
          <span>Re-assign</span>
        </button>
      </div>
    );
  };

  /**
   * Renders Assigner info (Assigned By)
   */
  const renderAssignedByCell = (lead: Lead) => {
    if (!lead.assignedTo) {
      return <span className="text-slate-500 font-mono text-xs">—</span>;
    }

    const assignerName = lead.assignedByName ||
      lead.assignmentHistories?.[0]?.assignedByName ||
      (lead.assignedById ? users.find(u => u.id === lead.assignedById)?.fullName : null) ||
      'System';

    return (
      <div 
        className="flex items-center gap-2 whitespace-nowrap"
        title={`Assigned by ${assignerName}`}
      >
        <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-teal-600 dark:text-teal-400 shrink-0 shadow-xs">
          {assignerName.charAt(0).toUpperCase()}
        </div>
        <span className="font-semibold text-slate-800 dark:text-slate-200 text-xs whitespace-nowrap leading-tight">{assignerName}</span>
      </div>
    );
  };

  /**
   * Renders Assigned Time and Date between Assigned By and 1st Response
   */
  const renderAssignedTimeAndDateCell = (lead: Lead) => {
    if (!lead.assignedTo) {
      return <span className="text-slate-500 font-mono text-xs">—</span>;
    }

    const rawDate = lead.assignedAt || lead.assignmentHistories?.[0]?.assignedAt;
    if (!rawDate) {
      return <span className="text-slate-500 font-mono text-xs">—</span>;
    }

    const d = new Date(rawDate);
    if (isNaN(d.getTime())) {
      return <span className="text-slate-500 font-mono text-xs">—</span>;
    }

    const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    return (
      <div 
        className="flex items-center gap-1.5 text-slate-300 font-mono text-xs whitespace-nowrap"
        title={`Assigned at ${d.toLocaleString()}`}
      >
        <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        <span>{dateStr}, <span className="text-slate-400">{timeStr}</span></span>
      </div>
    );
  };

  return (
    <div className="bg-white dark:bg-[#202C33] rounded-2xl border border-slate-200 dark:border-[#222D34] overflow-hidden shadow-sm dark:shadow-xl mt-3 flex flex-col text-slate-900 dark:text-slate-100">
      {/* Sub-header Controls Bar with Direct Scroll Navigation */}
      <div className="px-5 py-3 bg-slate-50 dark:bg-[#111B21] border-b border-slate-200 dark:border-[#222D34] flex items-center justify-between text-xs">
        <div className="flex items-center gap-2.5">
          <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
            {leads.length} {leads.length === 1 ? 'Lead' : 'Leads'}
          </span>
          <span className="text-slate-600">•</span>
          <span className="text-xs text-slate-400">
            Pipeline Management Table
          </span>
          <span className="text-slate-600">•</span>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Companies: <span className="text-emerald-600 dark:text-emerald-300">RWC</span> · <span className="text-teal-600 dark:text-teal-300">AHC</span> · <span className="text-rose-600 dark:text-rose-300">CRAS</span>
          </span>
        </div>

        {/* Scroll Quick Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={scrollToBottom}
            className="px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 dark:text-teal-300 dark:border-teal-500/30 text-xs font-semibold inline-flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
            title="Scroll directly to the bottom of the table"
          >
            <ArrowDown className="w-3.5 h-3.5" />
            <span>Scroll to Bottom</span>
          </button>
          {showScrollTop && (
            <button
              type="button"
              onClick={scrollToTop}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
              title="Scroll back to top of the table"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>Back to Top</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Table View with Sticky Header and Guaranteed Column Widths */}
      <div 
        ref={tableContainerRef}
        onScroll={handleScroll}
        className="pipeline-table-scroll overflow-x-auto overflow-y-auto max-h-[calc(100vh-270px)] scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-slate-900"
      >
        <style>{`
          /* Make the wide pipeline's horizontal grab bar easy to see and drag. */
          .pipeline-table-scroll { scrollbar-width: auto; scrollbar-color: rgba(45, 212, 190, 0.95) rgba(15, 23, 42, 0.95); scrollbar-gutter: stable both-edges; }
          /* Larger hit targets make both scroll directions easier to drag on touchpads and laptops. */
          .pipeline-table-scroll::-webkit-scrollbar { width: 28px; height: 28px; }
          .pipeline-table-scroll::-webkit-scrollbar-track { background: rgba(15, 23, 42, 0.98); border: 2px solid rgba(45, 212, 190, 0.32); border-radius: 9999px; }
          .pipeline-table-scroll::-webkit-scrollbar-thumb { background: rgba(45, 212, 190, 0.98); border: 4px solid rgba(15, 23, 42, 0.98); border-radius: 9999px; min-width: 90px; min-height: 64px; }
          .pipeline-table-scroll::-webkit-scrollbar-thumb:hover { background: rgba(94, 234, 212, 1); }
          .pipeline-table-scroll::-webkit-scrollbar-corner { background: rgba(15, 23, 42, 0.98); }
          /* One grid definition keeps header and every row aligned while scrolling. */
          .pipeline-table { display: block; width: max-content; min-width: 2845px; }
          .pipeline-table thead, .pipeline-table tbody { display: block; }
          .pipeline-table thead tr, .pipeline-table tbody tr {
            display: grid;
            grid-template-columns: 75px 120px 180px 110px 220px 150px 150px 220px 160px 180px 180px 180px 160px 170px 220px 90px 65px 90px 90px;
            min-width: 2860px;
          }
          .pipeline-table {
            --pt-row-bg: #ffffff;
            --pt-row-hover: #f8fafc;
            --pt-head-bg: #f1f5f9;
          }
          :is(.dark, html.dark, [data-theme="dark"]) .pipeline-table {
            --pt-row-bg: rgb(2, 6, 23);
            --pt-row-hover: rgb(2, 6, 23);
            --pt-head-bg: rgb(2, 6, 23);
          }
          .pipeline-table tbody tr { background-color: var(--pt-row-bg); }
          .pipeline-table tbody tr:hover { background-color: var(--pt-row-hover); }
          .pipeline-table th, .pipeline-table td { grid-row: 1; order: initial; }
          .pipeline-table th:nth-child(1), .pipeline-table td:nth-child(1) { grid-column: 1; }
          .pipeline-table th:nth-child(2), .pipeline-table td:nth-child(2) { grid-column: 2; }
          .pipeline-table th:nth-child(3), .pipeline-table td:nth-child(3) { grid-column: 3; }
          .pipeline-table th:nth-child(4), .pipeline-table td:nth-child(4) { grid-column: 4; }
          .pipeline-table th:nth-child(5), .pipeline-table td:nth-child(5) { grid-column: 16; }
          .pipeline-table th:nth-child(6), .pipeline-table td:nth-child(6) { grid-column: 17; }
          .pipeline-table th:nth-child(7), .pipeline-table td:nth-child(7) { grid-column: 18; }
          .pipeline-table th:nth-child(8), .pipeline-table td:nth-child(8) { grid-column: 5; }
          .pipeline-table th:nth-child(9), .pipeline-table td:nth-child(9) { grid-column: 6; }
          .pipeline-table th:nth-child(10), .pipeline-table td:nth-child(10) { grid-column: 7; }
          .pipeline-table th:nth-child(11), .pipeline-table td:nth-child(11) { grid-column: 8; }
          .pipeline-table th:nth-child(12), .pipeline-table td:nth-child(12) { grid-column: 9; }
          .pipeline-table th:nth-child(13), .pipeline-table td:nth-child(13) { grid-column: 10; }
          .pipeline-table th:nth-child(14), .pipeline-table td:nth-child(14) { grid-column: 11; }
          .pipeline-table th:nth-child(15), .pipeline-table td:nth-child(15) { grid-column: 12; }
          .pipeline-table th:nth-child(16), .pipeline-table td:nth-child(16) { grid-column: 13; }
          .pipeline-table th:nth-child(17), .pipeline-table td:nth-child(17) { grid-column: 19; }
          .pipeline-table th:nth-child(18), .pipeline-table td:nth-child(18) { grid-column: 14; }
          .pipeline-table th:nth-child(19), .pipeline-table td:nth-child(19) { grid-column: 15; }

          /* Sticky cells are deliberately limited to No., Serial No., Contact, and Actions. */
          .pipeline-table th:nth-child(1), .pipeline-table td:nth-child(1),
          .pipeline-table th:nth-child(2), .pipeline-table td:nth-child(2),
          .pipeline-table th:nth-child(3), .pipeline-table td:nth-child(3) {
            position: sticky;
            z-index: 4;
            background-color: var(--pt-row-bg);
          }
          .pipeline-table th:nth-child(1), .pipeline-table td:nth-child(1) { left: 0; }
          .pipeline-table th:nth-child(2), .pipeline-table td:nth-child(2) { left: 75px; }
          .pipeline-table th:nth-child(3), .pipeline-table td:nth-child(3) { left: 195px; }
          .pipeline-table th:nth-child(17), .pipeline-table td:nth-child(17) {
            position: sticky;
            right: 0;
            z-index: 5;
            background-color: var(--pt-row-bg);
          }
          /* Header cells own the vertical sticky position. This keeps the left
             identity headers visible at the top while their columns are fixed horizontally. */
          .pipeline-table thead th {
            position: sticky;
            top: 0;
            z-index: 20;
            background-color: var(--pt-head-bg);
          }
          .pipeline-table thead th:nth-child(1),
          .pipeline-table thead th:nth-child(2),
          .pipeline-table thead th:nth-child(3),
          .pipeline-table thead th:nth-child(17) { z-index: 30; }
        `}</style>
        {selectedRowIds.size > 0 && (
          <div className="flex items-center justify-between gap-3 bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 px-4 py-2.5 rounded-xl mb-3 text-xs font-semibold animate-in fade-in duration-100">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>{selectedRowIds.size} {selectedRowIds.size === 1 ? 'inquiry' : 'inquiries'} selected</span>
              {assignedSelectedCount > 0 && (
                <span className="text-[11px] opacity-80">({assignedSelectedCount} assigned)</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isSuperAdmin && assignedSelectedCount > 0 && (
                <button
                  type="button"
                  onClick={handleBulkRecall}
                  disabled={isRecalling}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold transition-all shadow-sm cursor-pointer active:scale-95 disabled:opacity-50"
                  title="Recall selected assigned inquiries back to Admin"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isRecalling ? 'animate-spin' : ''}`} />
                  <span>Recall Selected to Admin ({assignedSelectedCount})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedRowIds(new Set())}
                className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium transition-colors cursor-pointer"
              >
                Deselect
              </button>
            </div>
          </div>
        )}
        <table className="pipeline-table text-left text-xs">
          <thead className="sticky top-0 z-20 backdrop-blur-md bg-slate-100/95 dark:bg-[#202C33]/95 shadow-sm border-b border-slate-200 dark:border-slate-800">
            <tr className="text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider font-semibold text-[11px] whitespace-nowrap">
              <th className="py-3.5 px-2 text-center">
                <div className="flex items-center justify-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={selectedRowIds.size === paginatedLeads.length && paginatedLeads.length > 0}
                    onChange={toggleSelectAll}
                    className="rounded border-slate-400 dark:border-slate-600 bg-white dark:bg-slate-900 text-teal-600 focus:ring-teal-500 cursor-pointer h-3.5 w-3.5"
                    aria-label="Select all"
                  />
                  <span>No.</span>
                </div>
              </th>
              <th className="py-3.5 px-3">Serial No.</th>
              <th className="py-3.5 px-4">
                <button
                  type="button"
                  onClick={() => {
                    setContactSort(current => current === null ? 'asc' : current === 'asc' ? 'desc' : null);
                    setTreatmentSort(null);
                  }}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors"
                  title="Sort contacts by name"
                >
                  Contact
                  <span className="text-[9px]">{contactSort === 'asc' ? '↑' : contactSort === 'desc' ? '↓' : '↕'}</span>
                </button>
              </th>
              <th className="py-3.5 px-3">Company</th>
              <th className="py-3.5 px-2">Source</th>
              <th className="py-3.5 px-2 text-center">Lang</th>
              <th className="py-3.5 px-2 text-center">Note</th>
              <th className="py-3.5 px-4 min-w-[220px]">
                <button
                  type="button"
                  onClick={() => {
                    setTreatmentSort(current => current === null ? 'asc' : current === 'asc' ? 'desc' : null);
                    setContactSort(null);
                  }}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors"
                  title="Sort by treatment or service"
                >
                  Description (Treatment / Service)
                  <span className="text-[9px]">{treatmentSort === 'asc' ? '↑' : treatmentSort === 'desc' ? '↓' : '↕'}</span>
                </button>
              </th>
              <th className="py-3.5 px-3">Assign Status</th>
              <th className="py-3.5 px-3">Current Status</th>
              <th className="py-3.5 px-4">Assign Coordinator</th>
              <th className="py-3.5 px-3">Assign Who</th>
              <th className="py-3.5 px-3">Date for Entry</th>
              <th className="py-3.5 px-3">INQ Assigned</th>
              <th className="py-3.5 px-3">INQ Accept Time</th>
              <th className="py-3.5 px-3">24H Window</th>
              <th className="py-3.5 px-4 text-center">Action</th>
              <th className="py-3.5 px-3">Task</th>
              <th className="py-3.5 px-3">Output</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
            {leads.length === 0 ? (
              <tr>
                <td colSpan={19} className="py-16 text-center text-slate-500">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <SlidersHorizontal className="w-8 h-8 text-slate-600" />
                    <p className="text-sm font-medium">No leads found matching your filters.</p>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedLeads.map((lead, index) => {
                const category = categories.find(c => c.id === lead.categoryId);
                const treatment = treatments.find(t => t.id === lead.treatmentId);
                const coordinator = users.find(u => u.id === lead.assignedTo);
                const isSelected = selectedLeadId === lead.id;
                const isCrasLead = lead.company === 'CRAS';
                const sourceInfo = resolveSourceInfo(lead.source);
                const globalRowNumber = (currentPage - 1) * pageSize + index + 1;
                const appt = getLeadAppointment(lead);

                return (
                  <tr
                    key={lead.id}
                    onClick={() => onSelectLead(lead.id)}
                    className={`[&>td]:py-2 hover:bg-slate-100/80 dark:hover:bg-slate-800/50 cursor-pointer transition-colors ${
                      isSelected ? 'bg-teal-50 dark:bg-teal-950/40' : ''
                    } ${selectedRowIds.has(lead.id) ? 'bg-amber-500/5 dark:bg-amber-500/10' : ''}`}
                  >
                    {/* 1. Sequential row number with row checkbox */}
                    <td className="py-3.5 px-2 text-center min-w-[75px] whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedRowIds.has(lead.id)}
                          onChange={(e) => toggleSelectRow(lead.id, e as any)}
                          className="rounded border-slate-400 dark:border-slate-600 bg-white dark:bg-slate-900 text-teal-600 focus:ring-teal-500 cursor-pointer h-3.5 w-3.5"
                          aria-label={`Select ${lead.customer?.displayName || 'lead'}`}
                        />
                        <span className="font-mono font-bold text-slate-500 dark:text-slate-400">{String(globalRowNumber).padStart(3, '0')}</span>
                      </div>
                    </td>

                    {/* 2. Company-scoped unique lead serial */}
                    <td className="py-3.5 px-3 min-w-[120px] whitespace-nowrap">
                      <span className={`inline-flex items-center px-2 py-1 rounded-md border text-[10px] font-mono font-bold ${isCrasLead ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-500/40' : 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-500/40'}`} title="Unique company lead serial">
                        {lead.serialNumber || 'Pending'}
                      </span>
                    </td>

                    {/* 3. Name */}
                    <td className="py-3.5 px-4" onClick={(event) => { event.stopPropagation(); handlePatientClick(lead.id); }} onDoubleClick={(event) => { event.stopPropagation(); handlePatientDoubleClick(lead.id); }}>
                      <div className="flex items-center">
                        <div className="min-w-0 flex flex-col">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p
                              className="font-bold text-slate-900 dark:text-slate-100 text-xs truncate"
                              title={compactContactName(lead.customer?.displayName)}
                            >
                              {compactContactName(lead.customer?.displayName)}
                            </p>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">{lead.customer?.whatsappNumber || 'No contact'}</p>
                        </div>
                      </div>
                    </td>

                    {/* 4. Company — kept separate from contact identity */}
                    <td className="py-3.5 px-3 min-w-[90px] whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                      <CompanyTagBadge lead={lead} size="sm" />
                    </td>

                    {/* 5. Source Channel (icon-only) */}
                    <td className="py-3.5 px-2 min-w-[90px]" onClick={(e) => e.stopPropagation()}>
                      <div className="relative inline-block">
                        <button
                          type="button"
                          disabled={!canModifyAssignment(lead)}
                          onClick={() => {
                            if (canModifyAssignment(lead)) {
                              setOpenSourceMenuLeadId(openSourceMenuLeadId === lead.id ? null : lead.id);
                              setOpenStageMenuLeadId(null);
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border transition-all shadow-xs whitespace-nowrap ${sourceInfo.badgeClass} ${
                            canModifyAssignment(lead) ? 'cursor-pointer hover:brightness-110 active:scale-95' : 'cursor-default'
                          }`}
                          title={`Source: ${sourceInfo.label}. ${canModifyAssignment(lead) ? 'Click to switch acquisition channel.' : ''}`}
                        >
                          {sourceInfo.icon}
                          {canModifyAssignment(lead) && <ChevronDown className="w-3 h-3 opacity-60" />}
                        </button>

                        {canModifyAssignment(lead) && openSourceMenuLeadId === lead.id && (
                          <>
                            {/* Backdrop to close on outside click */}
                            <div 
                              className="fixed inset-0 z-40 cursor-default" 
                              onClick={() => setOpenSourceMenuLeadId(null)} 
                            />

                            {/* Dropdown Menu */}
                            <div 
                              className="absolute left-0 top-full mt-1.5 w-48 bg-white dark:bg-[#202C33] border border-slate-200 dark:border-[#2A3942] rounded-xl shadow-2xl z-50 py-1.5 animate-in fade-in zoom-in-95 duration-100"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="px-3 py-1.5 text-[10px] font-bold tracking-wider text-slate-500 dark:text-[#8696a0] uppercase border-b border-slate-200 dark:border-[#2A3942]">
                                Source Channel
                              </div>
                              <div className="py-1">
                                {[
                                  { key: 'whatsapp', label: 'WhatsApp', icon: '💬' },
                                  { key: 'facebook', label: 'Facebook', icon: '📘' },
                                  { key: 'instagram', label: 'Instagram', icon: '📸' },
                                  { key: 'website', label: 'Website', icon: '🌐' }
                                ].map((src) => {
                                  const isSelected = sourceInfo.key === src.key;
                                  return (
                                    <button
                                      key={src.key}
                                      type="button"
                                      onClick={() => {
                                        updateLeadSource(lead.id, src.key);
                                        setOpenSourceMenuLeadId(null);
                                      }}
                                      className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-left transition-colors cursor-pointer ${
                                        isSelected 
                                          ? 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300' 
                                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#111B21] hover:text-slate-900 dark:hover:text-white'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2">
                                        <span>{src.icon}</span>
                                        <span>{src.label}</span>
                                      </div>
                                      {isSelected && <Check className="w-3.5 h-3.5 text-teal-400 stroke-[2.5]" />}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    </td>

                    {/* 7. Language */}
                    <td className="py-3.5 px-2 text-center min-w-[65px] max-w-[120px]">
                      <span className="inline-block max-w-full px-2 py-0.5 rounded font-mono font-bold uppercase text-[10px] leading-relaxed bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 break-words">
                        {lead.language}
                      </span>
                    </td>

                    {/* 6. Internal Notes */}
                    <td className="py-3.5 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => openNotes(lead)} className={`relative inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors ${lead.notesCount ? 'bg-teal-500/15 text-teal-300 border-teal-500/30 hover:bg-teal-500/25' : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-teal-600 dark:hover:text-teal-300 hover:border-teal-400'}`} title={`Open notes${lead.notesCount ? ` (${lead.notesCount})` : ''}`} aria-label={`Open notes for ${lead.customer?.displayName || 'lead'}`}>
                        <StickyNote className="w-4 h-4" />
                        {lead.notesCount ? <span className="absolute -top-1 -right-1 min-w-3.5 h-3.5 px-0.5 rounded-full bg-teal-500 text-[9px] leading-3.5 text-slate-950 font-bold">{lead.notesCount}</span> : null}
                      </button>
                    </td>

                    {/* 7. Treatment / Course */}
                    <td className="py-3.5 px-4 min-w-[220px]">
                      <div className="flex flex-col gap-0.5">
                        <p className={`font-semibold text-xs leading-tight ${isCrasLead ? 'text-rose-400' : 'text-teal-400'}`}>
                          {treatment?.name || category?.name || (isCrasLead ? 'Course Not Selected' : 'Treatment Not Selected')}
                        </p>
                        <p className="text-[11px] text-slate-400 leading-tight">{category?.name}</p>
                      </div>
                    </td>

                    {/* 5. Assigned Status */}
                    <td className="py-3.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {lead.assignedTo ? (
                        <div className="flex items-center gap-1">
                          <span className="rounded-lg border px-2 py-1 text-[10px] font-semibold bg-amber-500/15 border-amber-500/50 text-amber-700 dark:text-amber-300">
                            Assigned
                          </span>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => handleRecallSingle(lead)}
                              title="Recall to Admin"
                              className="p-1 rounded-md text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="rounded-lg border px-2 py-1 text-[10px] font-semibold bg-teal-500/15 border-teal-500/50 text-teal-700 dark:text-teal-300">
                          Unassigned
                        </span>
                      )}
                    </td>

                    {/* 6. Current Status (operational triage kept separate from progressed clinical stages) */}
                    <td className="py-3.5 px-4 min-w-[150px] whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {(() => {
                        const isProgressedStage = lead.stage !== 'new' && lead.stage !== 'assigned' && lead.stage !== 'lost';
                        const currentStatusValue =
                          lead.stage === 'lost'
                            ? 'rejected'
                            : lead.acceptedAt || lead.stage !== 'new'
                              ? 'accepted'
                              : 'new';
                        return (
                          <select
                            value={currentStatusValue}
                            onChange={(e) => {
                              const nextStatus = e.target.value;
                              if (nextStatus === 'accepted') {
                                const targetStage = isProgressedStage ? lead.stage : 'assigned';
                                updateLeadStage(
                                  lead.id,
                                  targetStage,
                                  'Current status accepted via Pipeline table',
                                  undefined,
                                  lead.acceptedAt || new Date().toISOString()
                                );
                              } else if (nextStatus === 'rejected') {
                                updateLeadStage(lead.id, 'lost', 'Current status rejected via Pipeline table');
                              } else if (!isProgressedStage) {
                                updateLeadStage(lead.id, 'new', 'Current status reset via Pipeline table');
                              }
                            }}
                            aria-label={`Change current status for ${lead.customer?.displayName || 'lead'}`}
                            className={`marketing-status-select rounded-lg border px-2 py-1.5 text-[10px] font-semibold outline-none cursor-pointer bg-white dark:bg-slate-900 ${
                              currentStatusValue === 'accepted'
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/50 text-emerald-700 dark:text-emerald-300 focus:border-emerald-400'
                                : currentStatusValue === 'rejected'
                                  ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/50 text-rose-700 dark:text-rose-300 focus:border-rose-400'
                                  : 'bg-sky-50 dark:bg-sky-500/15 border-sky-300 dark:border-sky-500/50 text-sky-700 dark:text-sky-300 focus:border-sky-400'
                            }`}
                          >
                            <option value="new" disabled={isProgressedStage}>New</option>
                            <option value="accepted">Accepted</option>
                            <option value="rejected">Rejected</option>
                          </select>
                        );
                      })()}
                    </td>

                    {/* 8. Coordinator (Wide, Clear, Never Truncated) */}
                    <td className="py-3.5 px-4 min-w-[220px]" onClick={(e) => e.stopPropagation()}>
                      {canModifyAssignment(lead) ? (
                        <select
                          value={lead.assignedTo || ''}
                          onChange={(e) => assignLead(lead.id, e.target.value)}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-teal-500 cursor-pointer w-full min-w-0 shadow-sm"
                        >
                          <option value="">{lead.assignedTo ? '↩ Recall to Admin (Unassign)' : (isCrasLead ? '-- Assign Counsellor --' : '-- Assign Coordinator --')}</option>
                          {[...coordinators]
                            .filter(c =>
                              lead.company === 'CRAS'
                                ? c.company === 'CRAS'
                                : lead.company === 'AHC'
                                  ? c.company === 'AHC'
                                  : (c.company === 'RWC' || !c.company)
                            )
                            .sort((a, b) => a.fullName.localeCompare(b.fullName))
                            .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.fullName}
                            </option>
                          ))}
                        </select>
                      ) : isLeadsOfficer && lead.assignedTo ? (
                        <div 
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-medium whitespace-nowrap"
                          title="Assignment locked. Once assigned, only Super Admin can reassign this lead."
                        >
                          <UserCheck className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                          <span className="truncate">{coordinator?.fullName || 'Assigned Coordinator'}</span>
                          <span className="ml-1 text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-0.5 shrink-0 font-bold">
                            <Lock className="w-2.5 h-2.5" /> Locked
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-slate-300 whitespace-nowrap">
                          {coordinator ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                              <span className="font-medium text-slate-800 dark:text-slate-200">{coordinator.fullName}</span>
                            </>
                          ) : (
                            <span className="text-amber-400 flex items-center gap-1 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Unassigned
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* 9. Assigned By (Clear Avatar + Name) */}
                    <td className="py-3.5 px-3 min-w-[160px] whitespace-nowrap">
                      {renderAssignedByCell(lead)}
                    </td>

                    {/* 10. Receive */}
                    <td className="py-3.5 px-3 text-slate-700 dark:text-slate-300 font-mono text-xs whitespace-nowrap min-w-[160px]">
                      {new Date(lead.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}{', '}
                      <span className="text-slate-400">{new Date(lead.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </td>

                    {/* 11. Assigned Time and Date */}
                    <td className="py-3.5 px-3 min-w-[180px] whitespace-nowrap">
                      {renderAssignedTimeAndDateCell(lead)}
                    </td>

                    {/* 11. INQ Accept Time */}
                    <td className="py-3.5 px-3 min-w-[170px] whitespace-nowrap">
                      {lead.acceptedAt ? (() => {
                        const acceptedDate = new Date(lead.acceptedAt);
                        return Number.isNaN(acceptedDate.getTime()) ? (
                          <span className="text-slate-500">—</span>
                        ) : (
                          <span className="font-mono text-xs text-slate-300">
                            {acceptedDate.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}{', '}
                            <span className="text-slate-400">{acceptedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </span>
                        );
                      })() : <span className="text-slate-500">—</span>}
                    </td>

                    {/* 11. Real 24h Window Remaining Time */}
                    <td className="py-3.5 px-3 min-w-[160px] whitespace-nowrap">
                      {render24hWindowCell(lead)}
                    </td>

                    {/* 12. Action */}
                    <td className="py-3.5 px-4 text-center min-w-[120px] whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectLead(lead.id)}
                          className="px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 dark:text-teal-400 dark:border-teal-500/30 text-xs font-semibold inline-flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                        >
                          <span>Chat</span>
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                        {isSuperAdmin && lead.assignedTo && (
                          <button
                            type="button"
                            onClick={() => handleRecallSingle(lead)}
                            title="Recall inquiry back to Admin (Unassign coordinator)"
                            className="px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-300 dark:border-amber-500/30 text-xs font-semibold inline-flex items-center gap-1 shadow-sm transition-colors cursor-pointer active:scale-95"
                          >
                            <RotateCcw className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                            <span>Recall</span>
                          </button>
                        )}
                      </div>
                    </td>

                    {/* 13. Task / External Portal */}
                    <td className="py-3.5 px-3 min-w-[170px] whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {renderTaskPortalCell(lead)}
                    </td>

                    {/* 14. Output */}
                    <td className="py-3.5 px-3 min-w-[220px] whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="relative inline-block">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenStageMenuLeadId(openStageMenuLeadId === lead.id ? null : lead.id);
                            setOpenSourceMenuLeadId(null);
                          }}
                          className="group inline-flex items-center gap-1.5 cursor-pointer focus:outline-none transition-transform active:scale-95"
                          title="Click to change lead output stage"
                        >
                          <StageBadge stage={lead.stage} />
                          <ChevronDown className="w-3 h-3 text-slate-400 group-hover:text-slate-200 transition-colors" />
                        </button>

                        {openStageMenuLeadId === lead.id && (
                          <>
                            {/* Backdrop to close on outside click */}
                            <div 
                              className="fixed inset-0 z-40 cursor-default" 
                              onClick={() => setOpenStageMenuLeadId(null)} 
                            />

                            {/* Custom Stage Dropdown Menu */}
                            {(() => {
                              const rowCompany = (lead.company || (company !== 'ALL' ? company : 'RWC')).toUpperCase();
                              const rowStages = activeStages.filter(
                                (s) => !s.company || s.company === 'ALL' || s.company === rowCompany
                              );
                              return (
                                <div 
                                  className="absolute left-0 top-full mt-1.5 w-64 bg-white dark:bg-[#202C33] border border-slate-200 dark:border-[#2A3942] rounded-xl shadow-2xl z-50 py-1.5 max-h-72 overflow-y-auto animate-in fade-in zoom-in-95 duration-100"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="px-3 py-1.5 text-[10px] font-bold tracking-wider text-slate-500 dark:text-[#8696a0] uppercase border-b border-slate-200 dark:border-[#2A3942] flex items-center justify-between">
                                    <span>Change Output Stage</span>
                                    <span className="text-[9px] text-slate-500 dark:text-[#8696a0] font-mono">{rowStages.length} stages</span>
                                  </div>

                                  <div className="py-1">
                                    {rowStages.map((stage) => {
                                      const isSelected = lead.stage === stage.key;
                                      return (
                                        <button
                                          key={stage.id}
                                          type="button"
                                          onClick={() => {
                                            updateLeadStage(lead.id, stage.key as LeadStage, 'Output changed via Pipeline table');
                                            setOpenStageMenuLeadId(null);
                                          }}
                                          className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-left transition-colors cursor-pointer ${
                                            isSelected 
                                              ? 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 font-bold' 
                                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#111B21] hover:text-slate-900 dark:hover:text-white'
                                          }`}
                                        >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span 
                                          className="w-2 h-2 rounded-full shrink-0"
                                          style={{ backgroundColor: stage.color || '#fbbf24' }}
                                        />
                                        <span className="truncate">{stage.label}</span>
                                      </div>
                                      {isSelected && <Check className="w-3.5 h-3.5 text-teal-500 dark:text-teal-400 shrink-0 stroke-[2.5]" />}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                              );
                            })()}
                          </>
                        )}
                      </div>
                    </td>

                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Table Pagination Bar (Matching Dark Theme CRM Design) */}
      <div className="px-5 py-3 bg-slate-50 dark:bg-[#111B21] border-t border-slate-200 dark:border-[#222D34] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs select-none text-slate-600 dark:text-slate-400">
        {/* Left: Range and Total indicator */}
        <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400">
          <span>
            Showing{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
              {displayedLeads.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
            </span>
            {' '}-{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
              {Math.min(currentPage * pageSize, displayedLeads.length)}
            </span>
            {' '}of{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
              {displayedLeads.length}
            </span>
            {' '}leads
          </span>

          <span className="text-slate-700 hidden sm:inline">•</span>

          {/* Page size dropdown */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500">Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs rounded-lg px-2 py-1 outline-none focus:border-teal-500 cursor-pointer transition-colors"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={500}>All</option>
            </select>
          </div>
        </div>

        {/* Center: Pagination Button Group */}
        <div className="flex items-center gap-1.5">
          {/* First Page button (<<) */}
          <button
            type="button"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage(1)}
            className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer shadow-xs active:scale-95"
            title="First Page"
          >
            <ChevronsLeft className="w-4 h-4" />
          </button>

          {/* Previous Page button (<) */}
          <button
            type="button"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
            className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer shadow-xs active:scale-95"
            title="Previous Page"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {/* Numbered Page buttons */}
          {getPageNumbers().map(pageNum => {
            const isActive = currentPage === pageNum;
            return (
              <button
                key={pageNum}
                type="button"
                onClick={() => setCurrentPage(pageNum)}
                className={`w-8 h-8 rounded-lg text-xs font-bold flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95 ${
                  isActive
                    ? 'bg-teal-500 text-white border border-teal-400 shadow-md shadow-teal-500/30'
                    : 'bg-white dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {pageNum}
              </button>
            );
          })}

          {/* Next Page button (>) */}
          <button
            type="button"
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
            className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer shadow-xs active:scale-95"
            title="Next Page"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {/* Last Page button (>>) */}
          <button
            type="button"
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage(totalPages)}
            className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer shadow-xs active:scale-95"
            title="Last Page"
          >
            <ChevronsRight className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Page indicator */}
        <div className="text-xs text-slate-600 dark:text-slate-400 font-mono hidden sm:block">
          Page <span className="font-semibold text-slate-900 dark:text-slate-200">{currentPage}</span> of{' '}
          <span className="font-semibold text-slate-900 dark:text-slate-200">{totalPages}</span>
        </div>
      </div>

      {patientDrawerLead && <PatientContactDrawer lead={patientDrawerLead} onClose={() => setPatientDrawerLeadId(null)} onOpenWhatsApp={() => { setPatientDrawerLeadId(null); onSelectLead(patientDrawerLead.id); }} />}

      {noteLead && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4" onMouseDown={closeNotes}>
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100" onMouseDown={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">Notes · {noteLead.customer?.displayName || 'Lead'}</p>
                <p className="text-[10px] text-slate-500 font-mono">{noteLead.serialNumber || 'Lead record'} · Internal only</p>
              </div>
              <button type="button" onClick={closeNotes} className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close notes"><X className="w-4 h-4" /></button>
            </div>
            <div className="max-h-[45vh] overflow-y-auto p-4 space-y-2.5">
              {leadNotes.length === 0 ? <p className="py-5 text-center text-xs text-slate-500">No internal notes added yet.</p> : leadNotes.map((note) => (
                <div key={note.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span className="text-teal-700 dark:text-teal-300 font-semibold flex items-center gap-1"><User className="w-3 h-3" />{note.authorName}</span>
                    <span className="font-mono flex items-center gap-1"><NoteClock className="w-2.5 h-2.5" />{new Date(note.updatedAt || note.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">{note.note}</p>
                  <button type="button" onClick={() => { setEditingNoteId(note.id); setNoteText(note.note); }} className="text-[10px] text-slate-500 dark:text-slate-400 hover:text-teal-600 dark:hover:text-teal-300 inline-flex items-center gap-1"><Pencil className="w-3 h-3" /> Edit note</button>
                </div>
              ))}
            </div>
            <form onSubmit={saveNote} className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"><StickyNote className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />{editingNoteId ? 'Edit internal note' : 'Add internal note'}</label>
              <textarea rows={3} value={noteText} onChange={(event) => setNoteText(event.target.value)} placeholder={isCras ? 'Add academic background, course requirements, or tuition fee quotes...' : 'Add clinical observations, consultant availability, or price quotes...'} className="w-full resize-none rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 outline-none focus:border-teal-500" autoFocus />
              <div className="flex justify-end gap-2">
                {editingNoteId && <button type="button" onClick={() => { setEditingNoteId(null); setNoteText(''); }} className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white">Cancel</button>}
                <button type="submit" disabled={!noteText.trim()} className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold inline-flex items-center gap-1.5">{editingNoteId ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}{editingNoteId ? 'Update Note' : 'Save Note'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Book / Update Clinical Appointment Modal */}
      {selectedApptId && (
        <BookUpdateAppointmentModal
          isOpen={Boolean(selectedApptId)}
          onClose={() => {
            setSelectedApptId(null);
            setDetailModalMode('view');
          }}
          onSuccess={() => {
            setSelectedApptId(null);
            setDetailModalMode('view');
            fetchAppointmentsData();
          }}
          lead={leads.find(l => {
            const appt = appointments.find(a => a.id === selectedApptId);
            return appt && (l.customerId === appt.patientId || l.customer?.id === appt.patientId);
          }) || null}
          appointmentId={selectedApptId}
          initialMode={detailModalMode}
          branches={branches}
          rooms={rooms}
          treatments={treatments}
          doctors={doctors}
          users={users}
        />
      )}

    </div>
  );
};
