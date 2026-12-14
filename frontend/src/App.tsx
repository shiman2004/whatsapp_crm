import React, { Suspense, useEffect, useRef } from 'react';
import { CrmProvider, useCrm } from './context/CrmContext';
import { AppShell } from './components/layout/AppShell';
import { LoginScreen } from './components/auth/LoginScreen';
import { ToastContainer } from './components/layout/ToastContainer';
import {
  dispatchIntent,
  isNavItemVisible,
  resolveRoute,
  routeForTab,
  navigateToPath,
  type NavTab,
} from './config/navigation';
import { useHashPath } from './hooks/useHashRoute';
import { EmptyState, InlineLoader } from './components/ui';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { lazyWithChunkRecovery } from './utils/chunkRecovery';
import { Compass } from 'lucide-react';

// Lazy-loaded secondary & admin modules with stale-chunk deployment auto-recovery
const DashboardOverview = lazyWithChunkRecovery(() => import('./components/dashboard/DashboardOverview').then((m) => ({ default: m.DashboardOverview })));
const LeadsView = lazyWithChunkRecovery(() => import('./components/leads/LeadsView').then((m) => ({ default: m.LeadsView })));
const LeadDetailWorkspace = lazyWithChunkRecovery(() => import('./components/chat/LeadDetailWorkspace').then((m) => ({ default: m.LeadDetailWorkspace })));
const AnalyticsView = lazyWithChunkRecovery(() => import('./components/analytics/AnalyticsView').then((m) => ({ default: m.AnalyticsView })));
const TreatmentsManager = lazyWithChunkRecovery(() => import('./components/admin/TreatmentsManager').then((m) => ({ default: m.TreatmentsManager })));
const TemplatesManager = lazyWithChunkRecovery(() => import('./components/admin/TemplatesManager').then((m) => ({ default: m.TemplatesManager })));
const AuditLogsViewer = lazyWithChunkRecovery(() => import('./components/admin/AuditLogsViewer').then((m) => ({ default: m.AuditLogsViewer })));
const ArchitectureBlueprint = lazyWithChunkRecovery(() => import('./components/admin/ArchitectureBlueprint').then((m) => ({ default: m.ArchitectureBlueprint })));
const WebhookSimulatorPlayground = lazyWithChunkRecovery(() => import('./components/admin/WebhookSimulatorPlayground').then((m) => ({ default: m.WebhookSimulatorPlayground })));
const SuperAdminSettingsView = lazyWithChunkRecovery(() => import('./components/admin/SuperAdminSettings/SuperAdminSettingsView').then((m) => ({ default: m.SuperAdminSettingsView })));
const EnterpriseSettingsHub = lazyWithChunkRecovery(() => import('./components/settings/EnterpriseSettingsHub').then((m) => ({ default: m.default || m.EnterpriseSettingsHub })));
const SecurityAccessView = lazyWithChunkRecovery(() => import('./components/admin/SecurityAccessView').then((m) => ({ default: m.SecurityAccessView })));
const UserManagementView = lazyWithChunkRecovery(() => import('./components/admin/user-management/UserManagementView').then((m) => ({ default: m.UserManagementView })));
const TeamBroadcastView = lazyWithChunkRecovery(() => import('./components/broadcast/TeamBroadcastView').then((m) => ({ default: m.TeamBroadcastView })));
const AppointmentBookingsView = lazyWithChunkRecovery(() => import('./components/appointments/AppointmentBookingsView').then((m) => ({ default: m.AppointmentBookingsView })));
const DoctorAvailabilityView = lazyWithChunkRecovery(() => import('./components/appointments/DoctorAvailabilityView').then((m) => ({ default: m.DoctorAvailabilityView })));
const DoctorScheduleView = lazyWithChunkRecovery(() => import('./components/appointments/DoctorScheduleView').then((m) => ({ default: m.DoctorScheduleView })));
const MarketingModule = lazyWithChunkRecovery(() => import('./components/marketing/MarketingModule').then((m) => ({ default: m.MarketingModule })));
const PatientAssessmentWorkspace = lazyWithChunkRecovery(() => import('./components/clinical/PatientAssessmentWorkspace').then((m) => ({ default: m.PatientAssessmentWorkspace })));
const PublicPatientAssessmentPortal = lazyWithChunkRecovery(() => import('./components/clinical/PublicPatientAssessmentPortal').then((m) => ({ default: m.PublicPatientAssessmentPortal })));
const OnlineConsultationWorkspace = lazyWithChunkRecovery(() => import('./components/online-consultation/OnlineConsultationWorkspace').then((m) => ({ default: m.OnlineConsultationWorkspace })));
const PublicOnlineConsultationPage = lazyWithChunkRecovery(() => import('./components/online-consultation/PublicOnlineConsultationPage').then((m) => ({ default: m.PublicOnlineConsultationPage })));

const NotFound: React.FC = () => (
  <div className="mx-auto mt-10 w-full max-w-xl">
    <EmptyState
      icon={Compass}
      title="This page is not available"
      description="The link is unknown or you do not have access to this module. Choose a destination from the navigation."
      action={
        <button
          type="button"
          onClick={() => navigateToPath('/dashboard')}
          className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-2 dark:ring-offset-[#0b141a]"
        >
          Go to dashboard
        </button>
      }
    />
  </div>
);

const MainLayout: React.FC = () => {
  const { currentUser, setSelectedLeadId, setActiveNavTab, activeNavTab } = useCrm();
  const path = useHashPath();
  const route = resolveRoute(path);
  const previousTab = useRef<NavTab>(activeNavTab);

  // 1. URL → active module. The URL is the source of truth.
  useEffect(() => {
    if (!route) return;
    if (!isNavItemVisible(route.item, currentUser)) {
      navigateToPath('/dashboard');
      return;
    }
    if (activeNavTab !== route.item.id) setActiveNavTab(route.item.id);
    dispatchIntent(route);
    // activeNavTab intentionally omitted: it is updated here, not read to avoid loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, currentUser?.role, currentUser?.marketingAccess]);

  // 2. Programmatic module change (mobile nav, cross-module actions) → URL.
  useEffect(() => {
    if (previousTab.current === activeNavTab) return;
    previousTab.current = activeNavTab;
    const current = resolveRoute(window.location.hash.replace(/^#/, '') || '/dashboard');
    if (current?.item.id === activeNavTab) return;
    window.history.replaceState(null, '', `#${routeForTab(activeNavTab)}`);
    window.dispatchEvent(new Event('hashchange'));
  }, [activeNavTab]);

  const handleSelectLead = (leadId: string) => {
    setSelectedLeadId(leadId);
    setActiveNavTab('chat');
    navigateToPath('/inbox');
  };

  const isAllowed = !route || isNavItemVisible(route.item, currentUser);
  // Render from the URL so deep links paint the right module on first frame.
  const activeModule: NavTab = route?.item.id ?? activeNavTab;

  const renderModule = () => {
    if (!route) return <NotFound />;
    if (!isAllowed) return <NotFound />;

    switch (activeModule) {
      case 'dashboard':
        return <DashboardOverview />;
      case 'leads-kanban':
        return <LeadsView onSelectLead={handleSelectLead} />;
      case 'chat':
        return <LeadDetailWorkspace onBackToKanban={() => navigateToPath('/leads/all')} />;
      case 'appointment-rooms':
        if (route.child?.id === 'availability') return <DoctorAvailabilityView />;
        if (route.child?.id === 'doctors') return <DoctorScheduleView />;
        return <AppointmentBookingsView />;
      case 'online-consultation':
        return <OnlineConsultationWorkspace />;
      case 'marketing':
        return <MarketingModule />;
      case 'settings':
        return currentUser?.role === 'super_admin' ? <EnterpriseSettingsHub /> : <NotFound />;
      case 'security-access':
        return currentUser?.role === 'super_admin' ? <SecurityAccessView /> : <NotFound />;
      case 'user-management':
      case 'coordinators':
        return currentUser?.role === 'super_admin' ? <UserManagementView /> : <NotFound />;
      case 'treatments':
        return currentUser?.role === 'super_admin' ? <TreatmentsManager /> : <NotFound />;
      case 'templates':
        return <TemplatesManager />;
      case 'broadcast':
        return <TeamBroadcastView />;
      case 'reports':
        return currentUser?.role === 'super_admin' ? <AnalyticsView /> : <NotFound />;
      case 'audit':
        return currentUser?.role === 'super_admin' ? <AuditLogsViewer /> : <NotFound />;
      case 'webhook-sandbox':
        return currentUser?.role === 'super_admin' ? <WebhookSimulatorPlayground /> : <NotFound />;
      case 'patient-assessment':
        return ['super_admin', 'clinical_nurse', 'clinical_doctor', 'report_analyst'].includes(currentUser?.role || '') ? (
          <PatientAssessmentWorkspace />
        ) : (
          <NotFound />
        );
      case 'architecture':
        return currentUser?.role === 'super_admin' ? <ArchitectureBlueprint /> : <NotFound />;
      default:
        return <NotFound />;
    }
  };

  return (
    <AppShell activeTab={activeNavTab} onSelectLead={handleSelectLead}>
      <ErrorBoundary fallbackTitle="Module Render Error">
        <Suspense fallback={<InlineLoader label="Loading workspace module…" />}>{renderModule()}</Suspense>
      </ErrorBoundary>
    </AppShell>
  );
};

const RootApp: React.FC = () => {
  const { isAuthenticated } = useCrm();

  if (!isAuthenticated) {
    return (
      <ErrorBoundary fallbackTitle="Authentication Error">
        <LoginScreen />
        <ToastContainer />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary fallbackTitle="Application Workspace Error">
      <MainLayout />
    </ErrorBoundary>
  );
};

export default function App() {
  const isPublicOnlineConsultation =
    window.location.pathname === '/online-consultation' ||
    window.location.pathname.startsWith('/online-consultation/') ||
    window.location.hash.startsWith('#/online-consultation');
  if (isPublicOnlineConsultation) {
    return (
      <ErrorBoundary fallbackTitle="Online Consultation Error">
        <Suspense fallback={<InlineLoader />}>
          <PublicOnlineConsultationPage />
        </Suspense>
      </ErrorBoundary>
    );
  }
  const pathMatch = window.location.pathname.match(/^\/patient-assessment\/([^/]+)/) || window.location.hash.match(/^#\/patient-assessment\/([^/]+)/);
  if (pathMatch && pathMatch[1]) {
    return (
      <ErrorBoundary fallbackTitle="Patient Assessment Portal Error">
        <Suspense fallback={<InlineLoader />}>
          <PublicPatientAssessmentPortal token={decodeURIComponent(pathMatch[1])} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <CrmProvider>
      <RootApp />
    </CrmProvider>
  );
}
