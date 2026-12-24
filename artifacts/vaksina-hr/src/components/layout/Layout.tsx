import React, { useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Link, useLocation } from 'wouter';
import {
  Users,
  UserX,
  Briefcase,
  FileText,
  LayoutDashboard,
  Calendar,
  LogOut,
  Bell,
  Settings,
  Menu,
  X,
  GraduationCap,
  Store,
  ListTodo,
  ClipboardList,
  ClipboardCheck,
  UserPlus,
  AlarmClock,
  Network,
  ScanFace,
  ScanLine,
  Building2,
  MonitorSmartphone,
  MapPin,
  Navigation,
  Radio,
  ChevronDown,
  ChevronLeft,
  Pin,
  Video,
  Trophy,
  BarChart3,
  Banknote,
  Calculator,
  Cpu,
  Wrench,
  HelpCircle,
  Home,
  Package,
  Wallet,
  PhoneCall,
  Phone,
  ConciergeBell,
  Truck,
  Warehouse,
  Cake,
  Fuel,
  GripVertical,
  Eye,
  Send,
  ShieldOff,
  BookOpen,
  Library,
  BadgeCheck,
  FileSignature,
  FileBadge2,
  UtensilsCrossed,
  Receipt,
  Sparkles,
  Star,
  Scale,
  KeyRound,
  Activity,
  Gift,
  FolderOpen,
  Presentation,
} from 'lucide-react';
import {
  useLogout,
  useGetNotifications,
  useGetRequests,
  useGetVacancies,
  useGetDashboardStats,
  getGetNotificationsQueryKey,
  getGetDashboardStatsQueryKey,
} from '@workspace/api-client-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchSmenaAccess } from '@/lib/smena-api';
import { useStaffNeeds } from '@/lib/staff-needs-api';
import { useOpsDash } from '@/lib/ops-dept-api';
import { cn } from '@/lib/utils';
import { APP_UPDATED_DATE, APP_UPDATED_TIME, APP_VERSION } from '@/lib/app-version';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { prefetchRoute, prefetchRoutesWhenIdle } from '@/lib/route-prefetch';
import { fetchMyMobileAttendance } from '@/lib/mobile-attendance-api';
import { MobileGpsBackgroundTracker } from '@/components/davomat/MobileGpsBackgroundTracker';
import { DavomatAttendanceBanner } from '@/components/DavomatAttendanceBanner';
import { BoglanishMissingBanner } from '@/components/BoglanishMissingBanner';
import { TelegramLinkBanner } from '@/components/TelegramLinkBanner';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { SovgaGiftDock } from '@/components/sovga/SovgaGiftDock';
import { playQorboboVoice } from '@/lib/qorbobo-voice';
import { ThemeToggle } from '@/components/theme-toggle';
import { FaceIdEnroll } from '@/components/FaceIdEnroll';
import { LanguageSwitcher } from '@/components/language-switcher';
import { useCall } from '@/lib/calls/engine';
import { useI18n, navLabelForPath } from '@/i18n/I18nProvider';
import { updateMyProfile } from '@/lib/face-id';
import { MyBirthDateField } from '@/components/MyBirthDateField';
import { VerifiedBadge, VerifiedName } from "@/components/VerifiedBadge";
import { isHrManager, isHrRole, isHrOversight, isHrDirektor, isBlockedForHrDirektor, hasHrOversightNav, normalizeUserRole, isStajyor, canSeeHrRecruitment, isHrRecruitmentPath, canViewReviziya, canViewEmployees, canViewEmployeesFull, canViewDavomat, canViewUlanganlar, canManageSettings, canManageUsers, canViewDistribyutsiya, canViewSkladlar, canManageBirthdays, canViewOmborxona, canViewLogistika, canViewKochmaAdmin, canViewHolat, canViewChecklistStatus, isDeptHeadRole, isLimitedOfficeStaffRole, isReviziyaRole, userRoleLabel, isDirectorRole, hasFullPlatformAccess, usesDavomatDashboardHome, isSbRole, canManageSmenaFilial, canManageStudents, canSeeAbet, canUseDocumentScanner, isBoshAdmin, hasDefaultHujjatlarAccess, canLearnOnlineTaqdimot, canManageOnlineTaqdimot } from "@/lib/roles";
import { useHujjatAccess } from "@/lib/hujjatlar-api";
import { AI_CHAT_ENABLED } from "@/lib/chat-flag";
import { useTelegramMiniAppChrome } from '@/pages/tg-entry';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { fetchFaceIdStatus } from '@/lib/face-id';
import {
  type NavLayoutState,
  applyNavLayout,
  clearNavLayout,
  layoutFromSections,
  loadNavLayout,
  moveNavItem,
  moveNavSection,
  saveNavLayout,
} from '@/lib/nav-layout';

function splitFullName(full: string): { first: string; last: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: parts[0] || '', last: '' };
  return { first: parts[0]!, last: parts.slice(1).join(' ') };
}

function profileDisplayName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return full.trim() || '—';
  return `${parts[0]} ${parts[1]!.charAt(0).toUpperCase()}.`;
}

type NavIcon = React.ComponentType<{ className?: string }>;

type NavItem = {
  name: string;
  path: string;
  icon: NavIcon;
};

type NavSection = {
  id: string;
  label: string;
  items: NavItem[];
  icon: NavIcon;
};

/**
 * Menyu kategoriyalari — har biri o‘z kartasida.
 * O‘xshash bo‘limlar bir ichida: Xodimlar (qabul/ariza/ehtiyoj), Moliya, Tizim.
 */
const NAV_SECTIONS: {
  id: string;
  label: string;
  icon: NavIcon;
  paths: string[];
}[] = [
  {
    id: 'main',
    label: 'Asosiy',
    icon: Home,
    paths: [
      '/dashboard',
      '/resepsion',
      '/kirish',
      '/preboarding',
      '/darsliklar',
      '/online-taqdimot',
      '/hujjatlar',
      '/atestatsiya',
      '/javob-olish',
      '/javob-olish/holat',
      '/tashkiliy-tuzilma',
      '/reviziya',
      '/it',
      '/qongiroq',
      '/reyting',
    ],
  },
  {
    id: 'attendance',
    label: 'Davomat',
    icon: AlarmClock,
    paths: [
      '/davomat-face',
      '/davomat',
      '/davomat/analytics',
      '/davomat/ulanganlar',
      '/davomat/bloklash',
      '/davomat/ofisda',
      '/davomat-qr',
      '/smena-filial',
      '/checklist-holati',
      '/admin/tushuntirish-xatlari',
      '/admin/malumotnoma',
      '/admin/jarimalar',
    ],
  },
  {
    id: 'work',
    label: 'Mening ishim',
    icon: ListTodo,
    paths: ['/vazifalar', '/vazifalar/tahlil', '/eslatmalar', '/sovga'],
  },
  {
    id: 'staff',
    label: 'Xodimlar',
    icon: Users,
    paths: [
      '/employees',
      '/vacancies',
      '/candidates',
      '/internships',
      '/oquvchilar',
      '/requests',
      '/xodim-kerak',
    ],
  },
  {
    id: 'finance',
    label: 'Moliya',
    icon: Wallet,
    paths: ['/oylik', '/hisobkitob', '/abet', '/tushuntirish-xatim'],
  },
  {
    id: 'pharmacy',
    label: "Apteka tarmog'i",
    icon: Store,
    paths: ['/pharmacy-network', '/majburiyat', '/mijozlar-baholashi', '/boglanish', '/checklist', '/ehtiyoj'],
  },
  {
    id: 'logistika',
    label: 'Logistika',
    icon: Truck,
    paths: [
      '/logistika/dashboard',
      '/logistika/boshqaruv',
      '/logistika/live',
      '/logistika/davomat',
      '/logistika/panel',
    ],
  },
  {
    id: 'distribution',
    label: 'Distribyutsiya',
    icon: Truck,
    paths: ['/distribyutsiya', '/skladlar'],
  },
  {
    id: 'warehouse',
    label: 'Omborxona',
    icon: Package,
    paths: ['/omborxona-ish'],
  },
  {
    id: 'system',
    label: 'Tizim',
    icon: Settings,
    paths: [
      '/davomat/dorixona-ochilishi',
      '/admin/users',
      '/admin/boshatilganlar',
      '/admin/holat',
      '/admin/holat/xodim',
      '/admin/departments',
      '/admin/kirish-videolar',
      '/admin/preboarding',
      '/admin/darsliklar',
      '/admin/online-taqdimot',
      '/admin/tugilgan-kunlar',
      '/admin/atestatsiya',
      '/admin/atestatsiya/baza',
      '/admin/faces',
      '/admin/smena-sozlamalar',
      '/admin/davomat-qr',
      '/admin/test',
      '/admin/scanner',
      '/admin/yordamchi-ai',
      '/admin/ai-telefon',
      '/admin/api-tokens',
      '/admin/api-devor',
      '/admin/sovga',
      '/admin/qurilmalar',
      '/admin/kochma-davomat',
      '/admin/kochma-xarita',
      '/admin/kochma-live',
    ],
  },
];

function groupNavItems(
  items: NavItem[],
  role: string | undefined,
  t: (key: string, fallback?: string) => string,
): NavSection[] {
  const byPath = new Map(items.map((item) => [item.path, item]));
  const used = new Set<string>();
  const groups: NavSection[] = [];
  for (const sec of NAV_SECTIONS) {
    let paths =
      role === 'director' && sec.id === 'attendance'
        ? ['/davomat/bloklash', '/davomat-face', '/davomat', '/smena-filial', '/checklist-holati']
        : sec.paths;
    if (role === 'director' && sec.id === 'system') {
      paths = ['/davomat/dorixona-ochilishi', ...paths.filter((p) => p !== '/davomat/dorixona-ochilishi')];
    }
    if ((role === 'koordinator' || role === 'regional_menejer') && sec.id === 'main') {
      paths = ['/dashboard', '/admin/holat', '/admin/holat/xodim', ...paths.filter((p) => p !== '/dashboard')];
    }
    if ((role === 'koordinator' || role === 'regional_menejer') && sec.id === 'system') {
      paths = paths.filter((p) => p !== '/admin/holat' && p !== '/admin/holat/xodim');
    }
    const list = paths
      .map((path) => byPath.get(path))
      .filter((item): item is NavItem => !!item);
    if (!list.length) continue;
    groups.push({
      id: sec.id,
      label: t(`nav.section.${sec.id}`, sec.label),
      icon: sec.icon,
      items: list,
    });
    for (const item of list) used.add(item.path);
  }
  const rest = items.filter((item) => !used.has(item.path));
  if (rest.length) {
    groups.push({
      id: 'other',
      label: t('nav.section.other', 'Boshqa'),
      icon: HelpCircle,
      items: rest,
    });
  }
  return groups;
}

function placeAttendanceAfterMain(sections: NavSection[]): NavSection[] {
  const mainIdx = sections.findIndex((s) => s.id === "main");
  const attIdx = sections.findIndex((s) => s.id === "attendance");
  if (mainIdx < 0 || attIdx < 0 || attIdx === mainIdx + 1) return sections;
  const next = sections.slice();
  const [attendance] = next.splice(attIdx, 1);
  const insertAt = next.findIndex((s) => s.id === "main") + 1;
  next.splice(insertAt, 0, attendance);
  return next;
}

function pathIsActive(location: string, path: string) {
  if (location === path) return true;
  if (!location.startsWith(`${path}/`)) return false;
  // /vazifalar should not highlight when on /vazifalar/tahlil
  if (path === '/vazifalar' && location.startsWith('/vazifalar/tahlil')) return false;
  if (path === '/davomat' && location !== '/davomat') return false;
  if (path === '/logistika' && location.startsWith('/logistika/')) return false;
  return true;
}

/** Map notification linkUrl → sidebar path */
function linkToNavPath(linkUrl?: string | null): string | null {
  if (!linkUrl) return null;
  const path = linkUrl.split('?')[0];

  if (path.startsWith('/requests') || path.startsWith('/nazorat')) return '/requests';
  if (path.startsWith('/vacancies')) return '/vacancies';
  if (path.startsWith('/employees')) return '/employees';
  if (path.startsWith('/smena-filial')) return '/smena-filial';
  if (path.startsWith('/davomat/analytics')) return '/davomat/analytics';
  if (path.startsWith('/davomat/ulanganlar')) return '/davomat/ulanganlar';
  if (path.startsWith('/davomat/bloklash')) return '/davomat/bloklash';
  if (path.startsWith('/davomat/dorixona-ochilishi')) return '/davomat/dorixona-ochilishi';
  if (path.startsWith('/davomat/ofisda')) return '/davomat/ofisda';
  if (path.startsWith('/davomat-face')) return '/davomat-face';
  if (path.startsWith('/davomat')) return '/davomat';
  if (path.startsWith('/checklist-holati')) return '/checklist-holati';
  if (path.startsWith('/internships')) return '/internships';
  if (path.startsWith('/oquvchilar')) return '/oquvchilar';
  if (path.startsWith('/pharmacy-network')) return '/pharmacy-network';
  if (path.startsWith('/majburiyat')) return '/majburiyat';
  if (path.startsWith('/xodim-kerak')) return '/xodim-kerak';
  if (path.startsWith('/it')) return '/it';
  if (path.startsWith('/texnik')) return '/texnik';
  if (path.startsWith('/logistika')) return path;
  if (path.startsWith('/boglanish')) return '/boglanish';
  if (path.startsWith('/qongiroq')) return '/qongiroq';
  if (path.startsWith('/tashkiliy-tuzilma')) return '/tashkiliy-tuzilma';
  if (path.startsWith('/ehtiyoj')) return '/ehtiyoj';
  if (path.startsWith('/javob-olish/holat')) return '/javob-olish/holat';
  if (path.startsWith('/javob-olish')) return '/javob-olish';
  if (path.startsWith('/vazifalar/tahlil')) return '/vazifalar/tahlil';
  if (path.startsWith('/vazifalar')) return '/vazifalar';
  if (path.startsWith('/eslatmalar')) return '/eslatmalar';
  if (path.startsWith('/sovga')) return '/sovga';
  if (path.startsWith('/hujjatlar')) return '/hujjatlar';
  if (path.startsWith('/chat')) return '/chat';
  if (path.startsWith('/kirish')) return '/kirish';
  if (path.startsWith('/preboarding')) return '/preboarding';
  if (path.startsWith('/darsliklar')) return '/darsliklar';
  if (path.startsWith('/online-taqdimot')) return '/online-taqdimot';
  if (path.startsWith('/atestatsiya')) return '/atestatsiya';
  if (path.startsWith('/interviews')) return '/candidates';
  if (path.startsWith('/admin/users')) return '/admin/users';
  if (path.startsWith('/admin/boshatilganlar')) return '/admin/boshatilganlar';
  if (path.startsWith('/admin/holat/xodim')) return '/admin/holat/xodim';
  if (path.startsWith('/admin/holat')) return '/admin/holat';
  if (path.startsWith('/admin/faces')) return '/admin/faces';
  if (path.startsWith('/admin/davomat-qr')) return '/admin/davomat-qr';
  if (path.startsWith('/admin/test')) return '/admin/test';
  if (path.startsWith('/admin/scanner')) return '/admin/scanner';
  if (path.startsWith('/admin/yordamchi-ai')) return '/admin/yordamchi-ai';
  if (path.startsWith('/admin/ai-telefon')) return '/admin/ai-telefon';
  if (path.startsWith('/admin/api-tokens')) return '/admin/api-tokens';
  if (path.startsWith('/admin/api-devor')) return '/admin/api-devor';
  if (path.startsWith('/admin/sovga')) return '/admin/sovga';
  if (path.startsWith('/admin/qurilmalar')) return '/admin/qurilmalar';
  if (path.startsWith('/admin/kochma-davomat')) return '/admin/kochma-davomat';
  if (path.startsWith('/admin/kochma-xarita')) return '/admin/kochma-xarita';
  if (path.startsWith('/admin/kochma-live')) return '/admin/kochma-live';
  if (path.startsWith('/davomat-kochma')) return '/davomat-kochma';
  if (path.startsWith('/admin/departments')) return '/admin/departments';
  if (path.startsWith('/admin/kirish-videolar')) return '/admin/kirish-videolar';
  if (path.startsWith('/admin/preboarding')) return '/admin/preboarding';
  if (path.startsWith('/admin/darsliklar')) return '/admin/darsliklar';
  if (path.startsWith('/admin/online-taqdimot')) return '/admin/online-taqdimot';
  if (path.startsWith('/admin/atestatsiya/baza')) return '/admin/atestatsiya/baza';
  if (path.startsWith('/admin/atestatsiya')) return '/admin/atestatsiya';
  if (path.startsWith('/dashboard')) return '/dashboard';

  if (
    path.includes('interview') ||
    path.includes('preboarding') ||
    path.includes('final-decision') ||
    path.includes('/offer')
  ) {
    return '/candidates';
  }
  if (path.startsWith('/candidates')) return '/candidates';

  return null;
}

function NavPrefetcher({ paths }: { paths: string[] }) {
  const key = paths.join('|');
  useEffect(() => prefetchRoutesWhenIdle(key.split('|')), [key]);
  return null;
}

function NavBadge({
  count,
  collapsed,
  pulse,
  tone = 'rose',
}: {
  count: number;
  collapsed?: boolean;
  pulse?: boolean;
  tone?: 'rose' | 'soft' | 'section';
}) {
  if (count <= 0) return null;
  const label = count > 99 ? '99+' : String(count);
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full font-semibold leading-none',
        pulse && 'animate-pulse ring-2 ring-teal-300/55',
        tone === 'soft' &&
          'bg-violet-500/90 text-white shadow-[0_0_10px_rgba(167,139,250,0.55)] font-bold ring-1 ring-violet-200/50',
        tone === 'section' &&
          'bg-violet-500 text-white font-extrabold shadow-[0_0_12px_rgba(167,139,250,0.55)] ring-1 ring-violet-200/55',
        tone === 'rose' &&
          'bg-fuchsia-500 text-white shadow-[0_0_10px_rgba(217,70,239,0.45)]',
        collapsed
          ? 'absolute -top-1 -right-1 min-w-[16px] h-4 px-1 text-[10px]'
          : 'ml-auto min-w-[20px] h-5 px-1.5 text-[11px]',
      )}
    >
      {label}
    </span>
  );
}

function HeaderCallButton({ active }: { active: boolean }) {
  const s = useCall();
  const live = s.phase !== 'idle' && s.phase !== 'ended';
  return (
    <Link
      href="/qongiroq"
      title="Konferensiya"
      aria-label="Konferensiya"
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-emerald-700/25 bg-gradient-to-b from-emerald-500 to-emerald-600 py-0 pl-1 pr-3 text-white shadow-[0_6px_14px_-8px_rgba(5,150,105,0.9)] transition-all duration-200 hover:from-emerald-400 hover:to-emerald-500 active:scale-95 dark:border-white/15',
        active && 'ring-2 ring-emerald-400/60 ring-offset-2 ring-offset-card',
      )}
    >
      <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30 transition group-hover:bg-white/25">
        <Video className="h-4 w-4" />
        {live ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/80" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white ring-2 ring-emerald-600" />
          </span>
        ) : null}
      </span>
      <span className="text-xs font-bold tracking-wide">Konferensiya</span>
    </Link>
  );
}

export const Layout = ({ children }: { children: React.ReactNode }) => {
  useTelegramMiniAppChrome();
  const { t } = useI18n();
  const { user, isAuthenticated, isLoading, setUser } = useAuth();
  const [location, setLocation] = useLocation();
  const logout = useLogout();
  const queryClient = useQueryClient();
  const isKoordinator = normalizeUserRole(user?.role) === 'koordinator';
  const isRegionalMenejer = normalizeUserRole(user?.role) === 'regional_menejer';
  const smenaAccessQ = useQuery({
    queryKey: ['smena-access'],
    queryFn: fetchSmenaAccess,
    enabled: Boolean(user) && (isKoordinator || isRegionalMenejer),
    staleTime: 30_000,
    refetchInterval: 120_000,
  });
  const canSeeSmenaFilial =
    canManageSmenaFilial(user?.role) ||
    isRegionalMenejer ||
    (isKoordinator && Boolean(smenaAccessQ.data?.any));
  /** Mobil: drawer ochiq/yopiq. Desktop: kengaytirilgan/icon-only. */
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = React.useState(false);
  /** Qorbobo ustiga bosilsa kontent ortiga o‘tadi (halaqit bermasligi uchun) */
  const [qorboboChapBack, setQorboboChapBack] = React.useState(false);
  const [qorboboOngBack, setQorboboOngBack] = React.useState(false);
  const [openSectionId, setOpenSectionId] = React.useState<string | null>(null);
  const [pinnedIds, setPinnedIds] = React.useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('vaksina-nav-pins-v2');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const [navEditMode, setNavEditMode] = React.useState(false);
  const [navLayout, setNavLayout] = React.useState<NavLayoutState | null>(null);
  const [dragOverKey, setDragOverKey] = React.useState<string | null>(null);
  const navDragRef = useRef<
    | { kind: 'item'; path: string; fromSection: string }
    | { kind: 'section'; sectionId: string }
    | null
  >(null);
  const markedPathsRef = useRef<Set<string>>(new Set());
  const { toast } = useToast();
  const [facePhotoUrl, setFacePhotoUrl] = React.useState<string | null>(null);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [profileFirst, setProfileFirst] = React.useState('');
  const [profileLast, setProfileLast] = React.useState('');
  const [profilePassword, setProfilePassword] = React.useState('');
  const [profilePassword2, setProfilePassword2] = React.useState('');
  const [profileSaving, setProfileSaving] = React.useState(false);
  const [mobileAttAllowed, setMobileAttAllowed] = React.useState(false);

  const onFaceStatusChange = React.useCallback(
    (status: { registered: boolean; photoUrl?: string | null }) => {
      setFacePhotoUrl(status.photoUrl ?? null);
    },
    [],
  );

  const [avatarOpen, setAvatarOpen] = React.useState(false);
  const [avatarBroken, setAvatarBroken] = React.useState(false);
  /** Profil rasmi: avval Face ID rasmi; bo‘lmasa xodim rasmi (/staff/:id/avatar). */
  const avatarSrc =
    normalizeUserRole(user?.role) === 'admin'
      ? null // Admin akkauntida rasm ko‘rsatilmaydi — toza (harf) avatar
      : (facePhotoUrl ?? (user?.id ? `/api/staff/${user.id}/avatar` : null));

  /** Rasmni Layout o‘zi yuklaydi — FaceIdEnroll (bosh sahifada yashirin) ga bog‘liq emas. */
  React.useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    fetchFaceIdStatus()
      .then((s) => {
        if (!cancelled) {
          setFacePhotoUrl(s.photoUrl ?? null);
          setAvatarBroken(false);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const openProfileEditor = () => {
    const parts = splitFullName(user?.fullName || '');
    setProfileFirst(parts.first);
    setProfileLast(parts.last);
    setProfilePassword('');
    setProfilePassword2('');
    setProfileOpen(true);
  };

  const saveProfile = async () => {
    if (!profileFirst.trim() || !profileLast.trim()) {
      toast({ title: t('common.enterName'), variant: 'destructive' });
      return;
    }
    if (!profilePassword.trim()) {
      toast({ title: t('common.enterNewPassword'), variant: 'destructive' });
      return;
    }
    if (profilePassword !== profilePassword2) {
      toast({ title: t('common.passwordMismatch'), variant: 'destructive' });
      return;
    }
    setProfileSaving(true);
    try {
      const res = await updateMyProfile({
        firstName: profileFirst.trim(),
        lastName: profileLast.trim(),
        password: profilePassword.trim(),
      });
      if (res.user && user) {
        setUser({
          ...user,
          fullName: res.user.fullName,
          id: res.user.id,
          role: (res.user.role as typeof user.role) || user.role,
        });
      }
      setProfileOpen(false);
      toast({
        title: t('common.saved'),
        description: t('common.profileSavedDesc'),
      });
    } catch (err: unknown) {
      toast({
        title: t('common.notSaved'),
        description: err instanceof Error ? err.message : t('common.error'),
        variant: 'destructive',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  // Sahifa o‘zgaganda mobil menyuni yopish
  useEffect(() => {
    setMobileOpen(false);
  }, [location]);

  // Yangi sahifaga o‘tganda tegishli bo‘limni ochish (faqat o‘sha bo‘lim)
  useEffect(() => {
    const sec = NAV_SECTIONS.find((s) => s.paths.some((p) => pathIsActive(location, p)));
    if (sec) setOpenSectionId(sec.id);
  }, [location]);

  useEffect(() => {
    try {
      localStorage.setItem('vaksina-nav-pins-v2', JSON.stringify(pinnedIds));
    } catch {
      /* ignore */
    }
  }, [pinnedIds]);

  React.useEffect(() => {
    if (!user?.id) {
      setNavLayout(null);
      setMobileAttAllowed(false);
      return;
    }
    setNavLayout(loadNavLayout(user.id));
  }, [user?.id]);

  // Ko‘chma ruxsat — menyu yo‘q; GPS tracker + /davomat-face geofence bypass uchun
  useEffect(() => {
    if (!user?.id || !isAuthenticated) {
      setMobileAttAllowed(false);
      return;
    }
    let cancelled = false;
    void fetchMyMobileAttendance()
      .then((r) => {
        if (!cancelled) setMobileAttAllowed(Boolean(r.allowed));
      })
      .catch(() => {
        if (!cancelled) setMobileAttAllowed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, isAuthenticated]);

  // Mobil menyu ochiq bo‘lsa body scrollni bloklash
  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  const isHrLike = isHrRole(user?.role) || user?.role === 'admin' || isDirectorRole(user?.role);
  const isRecruiter = user?.role === 'recruiter';
  const isPharmacyStaff = user?.role === 'koordinator' || user?.role === 'mudir';
  const davomatDashHome = usesDavomatDashboardHome(user?.role);
  const hujjatAccessQ = useHujjatAccess(!!user);
  const canSeeHujjatlarNav =
    hujjatAccessQ.data?.visible === true ||
    (hujjatAccessQ.isLoading && hasDefaultHujjatlarAccess(user));
  const [badgesOn, setBadgesOn] = React.useState(false);

  React.useEffect(() => {
    if (!user?.id) {
      setBadgesOn(false);
      return;
    }
    let idleId = 0;
    const timer = window.setTimeout(() => setBadgesOn(true), 1400);
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(() => setBadgesOn(true), { timeout: 1600 });
    }
    return () => {
      window.clearTimeout(timer);
      if (idleId && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
    };
  }, [user?.id]);

  const { data: unreadNotifications } = useGetNotifications(
    { unreadOnly: true },
    {
      query: {
        enabled: !!user,
        staleTime: 60_000,
        refetchInterval: 180_000,
        refetchOnWindowFocus: false,
      },
    } as any,
  );

  /** Davomat eslatmalari (faqat start−15m / end−1h) — OS bildirishnomasi */
  const shownOsDavomatRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    if (!user || !unreadNotifications?.length) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;

    const urgent = unreadNotifications.filter((n) => {
      const t = String(n.type || "");
      return (
        t === "davomat_shift_start_15m" ||
        t.startsWith("davomat_checkout_1h_") ||
        t === "notif_test"
      );
    });
    if (!urgent.length) return;

    const fire = () => {
      for (const n of urgent) {
        if (shownOsDavomatRef.current.has(n.id)) continue;
        shownOsDavomatRef.current.add(n.id);
        try {
          new Notification("VAKSINA HR — Davomat", {
            body: String(n.text || "").replace(/(?:\s*[|·｜│]\s*)?gps:\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)?/gi, "").trim(),
            tag: `davomat-${n.id}`,
            requireInteraction: true,
          });
        } catch {
          /* ignore */
        }
      }
    };

    if (Notification.permission === "granted") {
      fire();
    } else if (Notification.permission === "default") {
      void Notification.requestPermission().then((p) => {
        if (p === "granted") fire();
      });
    }
  }, [user, unreadNotifications]);

  // Badge uchun — og‘ir so‘rovlarni kam poll qilamiz (RealtimeSync yetarli)
  const { data: dashboardStats } = useGetDashboardStats({
    query: {
      enabled: !!user && badgesOn && !davomatDashHome,
      staleTime: 90_000,
      refetchInterval: 180_000,
      refetchOnWindowFocus: false,
    },
  } as any);

  const staffNeedsEnabled =
    badgesOn &&
    !!user &&
    (user.role === 'koordinator' ||
      user.role === 'recruiter' ||
      isHrManager(user.role) ||
      isDeptHeadRole(user.role) ||
      hasFullPlatformAccess(user.role));
  const { data: staffNeedOpenList } = useStaffNeeds('open', { enabled: staffNeedsEnabled });
  const staffingOpenCount = staffNeedsEnabled
    ? (staffNeedOpenList?.filter((n) =>
        n.status === 'open' ||
        n.status === 'pending_hr' ||
        n.status === 'searching' ||
        n.status === 'approved',
      ).length ?? 0)
    : 0;

  const itRahbarBadge =
    user?.role === 'it_rahbar' ||
    user?.role === 'director' ||
    user?.role === 'asoschi' ||
    user?.role === 'admin';
  const { data: itOpsDash } = useOpsDash('it', { enabled: Boolean(itRahbarBadge) && badgesOn });
  const itOpenArizaCount = itRahbarBadge
    ? Number(itOpsDash?.byStatus?.new ?? 0) +
      Number(itOpsDash?.byStatus?.assigned ?? 0) +
      Number(itOpsDash?.byStatus?.in_progress ?? 0)
    : 0;
  // Prefer explicit open from API when available
  const itBadgeCount = itRahbarBadge
    ? Number(itOpsDash?.open ?? itOpenArizaCount) || 0
    : 0;

  const { data: requests } = useGetRequests(undefined, {
    query: {
      enabled: !!user && badgesOn && isHrLike && !davomatDashHome,
      staleTime: 90_000,
      refetchInterval: 180_000,
      refetchOnWindowFocus: false,
    },
  } as any);

  const { data: draftVacancies } = useGetVacancies(
    { status: 'draft' },
    {
      query: {
        enabled: !!user && badgesOn && (isRecruiter || isHrManager(user?.role)) && !davomatDashHome,
        staleTime: 60_000,
        refetchInterval: 120_000,
        refetchOnWindowFocus: false,
      },
    } as any,
  );

  // Bo'limga kirganda shu bo'limga bog'liq bildirishnomalarni o'qilgan qilish
  useEffect(() => {
    if (!user || !unreadNotifications?.length) return;

    // Bildirishnomalar sahifasida hammasini o'qilgan qilish
    if (location.startsWith('/notifications')) {
      const ids = unreadNotifications.map((n) => n.id);
      const markKey = `all:${ids.slice().sort((a, b) => a - b).join(',')}`;
      if (markedPathsRef.current.has(markKey)) return;
      markedPathsRef.current.add(markKey);
      void fetch('/api/notifications/read-all', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      })
        .then((res) => {
          if (!res.ok) {
            markedPathsRef.current.delete(markKey);
            return;
          }
          queryClient.invalidateQueries({ queryKey: getGetNotificationsQueryKey() });
          queryClient.invalidateQueries({
            queryKey: getGetNotificationsQueryKey({ unreadOnly: true }),
          });
          queryClient.invalidateQueries({ queryKey: getGetDashboardStatsQueryKey() });
        })
        .catch(() => {
          markedPathsRef.current.delete(markKey);
        });
      return;
    }

    const currentNav = linkToNavPath(location);
    if (!currentNav) return;

    const ids = unreadNotifications
      .filter((n) => linkToNavPath(n.linkUrl) === currentNav)
      .map((n) => n.id);
    if (ids.length === 0) return;

    const markKey = `${currentNav}:${ids.slice().sort((a, b) => a - b).join(',')}`;
    if (markedPathsRef.current.has(markKey)) return;
    markedPathsRef.current.add(markKey);

    void fetch('/api/notifications/read-many', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    })
      .then((res) => {
        if (!res.ok) {
          markedPathsRef.current.delete(markKey);
          return;
        }
        queryClient.invalidateQueries({ queryKey: getGetNotificationsQueryKey() });
        queryClient.invalidateQueries({
          queryKey: getGetNotificationsQueryKey({ unreadOnly: true }),
        });
        queryClient.invalidateQueries({ queryKey: getGetDashboardStatsQueryKey() });
      })
      .catch(() => {
        markedPathsRef.current.delete(markKey);
      });
  }, [location, unreadNotifications, user, queryClient]);

  const badgeByPath = useMemo(() => {
    const counts: Record<string, number> = {};

    // Bildirishnomalar — Arizalar/Ish o'rinlaridan tashqari
    for (const n of unreadNotifications ?? []) {
      const navPath = linkToNavPath(n.linkUrl);
      if (!navPath || navPath === '/requests' || navPath === '/vacancies') {
        continue;
      }
      // Aptekalar badge — ochiq ogohlantirish/ariza soni (koordinator/mudir)
      if (navPath === '/pharmacy-network' && isPharmacyStaff) continue;
      counts[navPath] = (counts[navPath] ?? 0) + 1;
    }

    // Koordinator/mudir: ochiq ogohlantirishlar + ariza jarayonidagilar yig‘ilib turadi
    if (isPharmacyStaff) {
      const openCount = staffingOpenCount;
      if (openCount > 0) counts['/xodim-kerak'] = openCount;
    }

    // Arizalar (eski Nazorat ham shu yerda): Yangi + Ko'rib chiqilmoqda
    if (isHrLike && requests) {
      const pendingHr = requests.filter(
        (r) => r.status === 'submitted' || r.status === 'reviewing',
      ).length;
      if (pendingHr > 0) counts['/requests'] = pendingHr;
    }

    // Ish o'rinlari: qabul qilinmagan (draft) — yangi ish o'rinlari
    const draftCount = draftVacancies?.length ?? 0;
    if (draftCount > 0) counts['/vacancies'] = draftCount;

    // AyTi rahbar: ochiq arizalar soni (yangi + jarayonda)
    if (itRahbarBadge && itBadgeCount > 0) {
      counts['/it'] = itBadgeCount;
    }

    return counts;
  }, [
    unreadNotifications,
    requests,
    isHrLike,
    draftVacancies,
    isPharmacyStaff,
    staffingOpenCount,
    itRahbarBadge,
    itBadgeCount,
  ]);

  const totalUnread =
    dashboardStats?.unreadNotifications ??
    unreadNotifications?.length ??
    0;

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated || !user) {
      setLocation('/login');
      return;
    }
    if (isStajyor(user.role)) {
      const stajyorAllowed =
        location.startsWith('/kirish') ||
        location.startsWith('/darsliklar') ||
        location.startsWith('/online-taqdimot') ||
        location.startsWith('/atestatsiya') ||
        location.startsWith('/javob-olish') ||
        location.startsWith('/reyting') ||
        location.startsWith('/davomat-face') ||
        location.startsWith('/davomat-kochma') ||
        location.startsWith('/tashkiliy-tuzilma') ||
        location.startsWith('/vazifalar') ||
        location.startsWith('/tushuntirish-xatim') ||
        location.startsWith('/qongiroq') ||
        location === '/notifications' ||
        location === '/profile' ||
        location.startsWith('/account');
      if (!stajyorAllowed) {
        setLocation('/kirish');
      }
    }
    if (isReviziyaRole(user.role) && (location === '/dashboard' || location === '/')) {
      setLocation('/reviziya');
      return;
    }
    if (isHrRecruitmentPath(location) && !canSeeHrRecruitment(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/reviziya') && !canViewReviziya(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/employees') && !canViewEmployees(user.role)) {
      setLocation('/dashboard');
    }
    if (
      (location.startsWith('/admin/users') || location.startsWith('/admin/boshatilganlar')) &&
      !canManageUsers(user.role)
    ) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/qurilmalar') && !canViewKochmaAdmin(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/kochma-davomat') && !canViewKochmaAdmin(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/kochma-xarita') && !canViewKochmaAdmin(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/kochma-live') && !canViewKochmaAdmin(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/omborxona-ish') && !canViewOmborxona(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/holat') && !canViewHolat(user.role)) {
      setLocation('/dashboard');
    }
    if (
      location.startsWith('/smena-filial') &&
      !canSeeSmenaFilial &&
      !(isKoordinator && smenaAccessQ.isLoading)
    ) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/logistika') && !canViewLogistika(user.role)) {
      setLocation('/dashboard');
    }
    if (isHrDirektor(user.role) && isBlockedForHrDirektor(location)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/smena-sozlamalar') && !canManageSettings(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/davomat-qr') && !canManageSettings(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/test') && !canManageSettings(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/online-taqdimot') && !canManageSettings(user.role)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/scanner') && !canUseDocumentScanner(user.role)) {
      setLocation('/dashboard');
    }
    if (
      location.startsWith('/hujjatlar') &&
      hujjatAccessQ.data &&
      !hujjatAccessQ.data.visible
    ) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/yordamchi-ai') && user.role !== 'admin') {
      setLocation('/dashboard');
    }
    if (location.startsWith('/admin/ai-telefon') && user.role !== 'admin') {
      setLocation('/dashboard');
    }
    if ((location.startsWith('/admin/api-tokens') || location.startsWith('/admin/api-devor')) && !isBoshAdmin(user)) {
      setLocation('/dashboard');
    }
    if (location.startsWith('/oquvchilar') && !canManageStudents(user.role)) {
      setLocation('/dashboard');
    }
    if (isLimitedOfficeStaffRole(user.role)) {
      const allowed =
        location.startsWith('/vazifalar') ||
        location.startsWith('/eslatmalar') ||
        location.startsWith('/javob-olish') ||
        location.startsWith('/resepsion') ||
        location.startsWith('/davomat-face') ||
        location.startsWith('/davomat-kochma') ||
        location.startsWith('/omborxona-ish') ||
        location.startsWith('/it') ||
        location.startsWith('/qongiroq') ||
        location.startsWith('/abet') ||
        location.startsWith('/admin/scanner') ||
        location.startsWith('/hujjatlar') ||
        location === '/notifications';
      if (!allowed) {
        setLocation(user.role === 'resepsion' ? '/resepsion' : '/vazifalar');
      }
    }
  }, [isLoading, isAuthenticated, user, setLocation, location, canSeeSmenaFilial, isKoordinator, smenaAccessQ.isLoading, hujjatAccessQ.data]);

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center">Yuklanmoqda...</div>;
  }

  if (!isAuthenticated || !user) {
    return <div className="min-h-screen flex items-center justify-center">Yuklanmoqda...</div>;
  }

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        setUser(null);
        window.location.href = '/login';
      },
      onError: () => {
        setUser(null);
        window.location.href = '/login';
      },
    });
  };
  const orgNav = { name: 'Tashkiliy tuzilma', path: '/tashkiliy-tuzilma', icon: Network };
  const davomatAnalyticsNav = { name: 'Davomat tahlili', path: '/davomat/analytics', icon: BarChart3 };
  const davomatUlanganlarNav = { name: 'Ulanganlar', path: '/davomat/ulanganlar', icon: Send };
  const davomatBloklashNav = { name: 'Bloklash oynasi', path: '/davomat/bloklash', icon: ShieldOff };
  const dorixonaOchilishNav = { name: 'Dorixona ochilishi', path: '/davomat/dorixona-ochilishi', icon: Store };
  const davomatFaceNav = { name: 'Davomat', path: '/davomat-face', icon: ScanFace };
  const davomatOfisdaNav = { name: 'Asosiy ofisda qolish', path: '/davomat/ofisda', icon: Building2 };
  const davomatKochmaNav = { name: "Ko‘chma davomat", path: '/davomat-kochma', icon: MapPin };
  const smenaNav = { name: 'Smena va filial', path: '/smena-filial', icon: AlarmClock };
  const javobNav = { name: 'Javob olish', path: '/javob-olish', icon: PhoneCall };
  const javobHolatNav = { name: 'Javob olish holati', path: '/javob-olish/holat', icon: Eye };
  const resepsionNav = { name: 'Qabulxona', path: '/resepsion', icon: ConciergeBell };
  const davomatQrNav = { name: 'Davomat QR', path: '/davomat-qr', icon: ScanFace };
  const oylikNav = { name: 'Oylik', path: '/oylik', icon: Banknote };
  const txNav = { name: 'Tushuntirish xatlari', path: '/admin/tushuntirish-xatlari', icon: FileSignature };
  const malumotnomaNav = { name: "Ma'lumotnoma", path: '/admin/malumotnoma', icon: FileBadge2 };
  const jarimaNav = { name: 'Jarimalar', path: '/admin/jarimalar', icon: Receipt };
  const sovgaAdminNav = { name: "Sovg'a hisobot", path: '/admin/sovga', icon: Gift };
  const txMyNav = { name: 'Tushuntirish xatim', path: '/tushuntirish-xatim', icon: FileSignature };
  const abetNav = { name: 'Abet', path: '/abet', icon: UtensilsCrossed };
  const hisobNav = { name: 'Oylik hisob', path: '/hisobkitob', icon: Calculator };
  const reytingNav = { name: 'Reyting', path: '/reyting', icon: Trophy };
  const darsliklarNav = { name: 'Darsliklar', path: '/darsliklar', icon: BookOpen };
  const onlineTaqdimotNav = { name: 'Online taqdimot', path: '/online-taqdimot', icon: Presentation };
  const onlineTaqdimotAdminNav = { name: 'Online taqdimot', path: '/admin/online-taqdimot', icon: Presentation };
  const hujjatlarNav = { name: 'Hujjatlar', path: '/hujjatlar', icon: FolderOpen };
  const darslikJoylashNav = { name: 'Darslik joylash', path: '/admin/darsliklar', icon: Library };
  const oquvchilarNav = { name: 'O‘quvchilar', path: '/oquvchilar', icon: GraduationCap };
  const atestatsiyaNav = { name: 'Atestatsiya', path: '/atestatsiya', icon: BadgeCheck };
  const atestatsiyaJoylashNav = { name: 'Atestatsiya joylash', path: '/admin/atestatsiya', icon: BadgeCheck };
  const atestatsiyaBazaNav = { name: 'Test bazasi', path: '/admin/atestatsiya/baza', icon: Library };
  const reviziyaNav = { name: 'Reviziya', path: '/reviziya', icon: ClipboardCheck };
  const itNav = { name: 'AyTi', path: '/it', icon: Cpu };
  const distribNav = { name: 'Distribyutsiya', path: '/distribyutsiya', icon: Truck };
  const omborIshNav = { name: 'Omborxona_ish', path: '/omborxona-ish', icon: Package };
  const logistikaNavItems: NavItem[] = [
    { name: 'Dashboard / VHK', path: '/logistika/dashboard', icon: LayoutDashboard },
    { name: 'Boshqaruv', path: '/logistika/boshqaruv', icon: Fuel },
    { name: 'Live', path: '/logistika/live', icon: Radio },
    { name: 'GPS Davomat', path: '/logistika/davomat', icon: ClipboardCheck },
    { name: 'Panel', path: '/logistika/panel', icon: Settings },
  ];

  const taskAnalyticsNav: NavItem = {
    name: 'Topshiriqlar tahlili',
    path: '/vazifalar/tahlil',
    icon: BarChart3,
  };

  function ensureTaskAnalyticsNav(items: NavItem[]): NavItem[] {
    if (items.some((i) => i.path === '/vazifalar/tahlil')) return items;
    const idx = items.findIndex((i) => i.path === '/vazifalar');
    if (idx < 0) return items;
    return [...items.slice(0, idx + 1), taskAnalyticsNav, ...items.slice(idx + 1)];
  }

  function injectCommonNav(items: NavItem[], role: string): NavItem[] {
    let next = [...items];
    // Sovg‘a — barcha xodimlar
    if (!next.some((i) => i.path === '/sovga')) {
      const eslatIdx = next.findIndex((i) => i.path === '/eslatmalar');
      const vazifaIdx = next.findIndex((i) => i.path === '/vazifalar');
      const at = eslatIdx >= 0 ? eslatIdx + 1 : vazifaIdx >= 0 ? vazifaIdx + 1 : next.length;
      next = [
        ...next.slice(0, at),
        { name: "Sovg'a", path: '/sovga', icon: Gift },
        ...next.slice(at),
      ];
    }
    if ((canLearnOnlineTaqdimot(role) || canManageOnlineTaqdimot(role)) && !next.some((i) => i.path === '/online-taqdimot')) {
      const darslikIdx = next.findIndex((i) => i.path === '/darsliklar');
      const dashIdx = next.findIndex((i) => i.path === '/dashboard');
      const at = darslikIdx >= 0 ? darslikIdx + 1 : dashIdx >= 0 ? dashIdx + 1 : next.length;
      next = [...next.slice(0, at), onlineTaqdimotNav, ...next.slice(at)];
    }
    if (canManageOnlineTaqdimot(role) && !next.some((i) => i.path === '/admin/online-taqdimot')) {
      const joylashIdx = next.findIndex((i) => i.path === '/admin/darsliklar');
      const at = joylashIdx >= 0 ? joylashIdx + 1 : next.length;
      next = [...next.slice(0, at), onlineTaqdimotAdminNav, ...next.slice(at)];
    }
    // Hujjatlar — bosh admin / direktor yoki grant berilganlar
    if (canSeeHujjatlarNav && !next.some((i) => i.path === '/hujjatlar')) {
      const darslikIdx = next.findIndex((i) => i.path === '/darsliklar');
      const dashIdx = next.findIndex((i) => i.path === '/dashboard');
      const at = darslikIdx >= 0 ? darslikIdx + 1 : dashIdx >= 0 ? dashIdx + 1 : next.length;
      next = [...next.slice(0, at), hujjatlarNav, ...next.slice(at)];
    }
    // AyTi zayavka — barcha rollar (farmasevt, mudir, ofis, ...)
    if (!next.some((i) => i.path === '/it')) {
      next = [...next, itNav];
    }
    // Tizim → Skaner — barcha xodimlar
    if (canUseDocumentScanner(role) && !next.some((i) => i.path === '/admin/scanner')) {
      next = [...next, { name: 'Skaner', path: '/admin/scanner', icon: ScanLine }];
    }
    if (isLimitedOfficeStaffRole(role)) {
      if (!next.some((i) => i.path === '/javob-olish')) {
        next = [javobNav, ...next];
      }
      if (canViewOmborxona(role) && !next.some((i) => i.path === '/omborxona-ish')) {
        next = [...next, omborIshNav];
      }
      return next;
    }
    // HR — Javob olish holatini kuzatish (Asosiy); HR direktor uchun yashiriladi
    if (
      hasHrOversightNav(role) &&
      !isHrDirektor(role) &&
      !next.some((i) => i.path === '/javob-olish/holat')
    ) {
      const dashIdx = next.findIndex((i) => i.path === '/dashboard');
      const at = dashIdx >= 0 ? dashIdx + 1 : 0;
      next = [...next.slice(0, at), javobHolatNav, ...next.slice(at)];
    }
    // Farmasevt / mudir / stajyor / ofis / distrib / tamojni — Javob olish Asosiyda doim ko‘rinsin
    if (
      (role === 'farmasevt' ||
        role === 'mudir' ||
        role === 'stajyor' ||
        role === 'koordinator' ||
        role === 'regional_menejer' ||
        role === 'admin' ||
        role === 'distrib' ||
        role === 'distrib_rahbar' ||
        role === 'distrib_hr' ||
        role === 'tamojni' ||
        role === 'tamojni_rahbar' ||
        isDirectorRole(role) ||
        isDeptHeadRole(role) ||
        isLimitedOfficeStaffRole(role)) &&
      !next.some((i) => i.path === '/javob-olish')
    ) {
      const dashIdx = next.findIndex((i) => i.path === '/dashboard');
      const at = dashIdx >= 0 ? dashIdx + 1 : 0;
      next = [...next.slice(0, at), javobNav, ...next.slice(at)];
    }
    if (!hasHrOversightNav(role)) {
      if (!next.some((i) => i.path === '/vazifalar')) {
        const dashIdx = next.findIndex((i) => i.path === '/dashboard');
        const kirishIdx = next.findIndex((i) => i.path === '/kirish');
        const anchor = dashIdx >= 0 ? dashIdx : kirishIdx;
        const at = anchor >= 0 ? anchor + 1 : 0;
        next = [
          ...next.slice(0, at),
          { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
          ...next.slice(at),
        ];
      }
      if (!next.some((i) => i.path === '/oylik')) {
        const javobIdx = next.findIndex((i) => i.path === '/javob-olish');
        const dashIdx = next.findIndex((i) => i.path === '/dashboard');
        const at = javobIdx >= 0 ? javobIdx + 1 : dashIdx >= 0 ? dashIdx + 1 : 0;
        next = [...next.slice(0, at), oylikNav, ...next.slice(at)];
      }
      if ((role === 'farmasevt' || role === 'mudir' || role === 'stajyor') && !next.some((i) => i.path === '/tushuntirish-xatim')) {
        const oylikIdx = next.findIndex((i) => i.path === '/oylik');
        const at = oylikIdx >= 0 ? oylikIdx + 1 : next.length;
        next = [...next.slice(0, at), txMyNav, ...next.slice(at)];
      }
      if (canViewReviziya(role) && !next.some((i) => i.path === '/reviziya')) {
        const orgIdx = next.findIndex((i) => i.path === '/tashkiliy-tuzilma');
        const at = orgIdx >= 0 ? orgIdx + 1 : next.length;
        next = [...next.slice(0, at), reviziyaNav, ...next.slice(at)];
      }
      if (canViewDavomat(role) && role !== 'koordinator' && role !== 'tamojni' && !next.some((i) => i.path === '/davomat/analytics')) {
        const davIdx = next.findIndex((i) => i.path === '/davomat');
        const at = davIdx >= 0 ? davIdx : next.length;
        next = [...next.slice(0, at), davomatAnalyticsNav, ...next.slice(at)];
      }
      if (hasFullPlatformAccess(role) && !next.some((i) => i.path === '/davomat/bloklash')) {
        const reportIdx = next.findIndex((i) => i.path === '/davomat');
        const at = reportIdx >= 0 ? reportIdx + 1 : next.length;
        next = [...next.slice(0, at), davomatBloklashNav, ...next.slice(at)];
      }
      if ((hasFullPlatformAccess(role) || isSbRole(role)) && !next.some((i) => i.path === '/davomat/dorixona-ochilishi')) {
        const reportIdx = next.findIndex((i) => i.path === '/davomat');
        const at = reportIdx >= 0 ? reportIdx + 1 : next.length;
        next = [...next.slice(0, at), dorixonaOchilishNav, ...next.slice(at)];
      }
      if (canViewUlanganlar(role) && !next.some((i) => i.path === '/davomat/ulanganlar')) {
        const baseIdx = next.findIndex(
          (i) => i.path === '/davomat/analytics' || i.path === '/davomat',
        );
        const insertAt = baseIdx >= 0 ? baseIdx + 1 : next.length;
        next = [...next.slice(0, insertAt), davomatUlanganlarNav, ...next.slice(insertAt)];
      }
      if (canViewDistribyutsiya(role) && !next.some((i) => i.path === '/distribyutsiya')) {
        next = [...next, distribNav];
      }
      if (canViewSkladlar(role) && !next.some((i) => i.path === '/skladlar')) {
        next = [...next, { name: 'Skladlar', path: '/skladlar', icon: Warehouse }];
      }
      if (canViewOmborxona(role) && !next.some((i) => i.path === '/omborxona-ish')) {
        next = [...next, omborIshNav];
      }
    }
    if (canManageBirthdays(role) && !next.some((i) => i.path === '/admin/tugilgan-kunlar')) {
      next = [...next, { name: 'Tug‘ilgan kunlar', path: '/admin/tugilgan-kunlar', icon: Cake }];
    }
    if (isDeptHeadRole(role) && !next.some((i) => i.path === '/davomat-qr') && !next.some((i) => i.path === '/admin/davomat-qr')) {
      const faceIdx = next.findIndex((i) => i.path === '/davomat-face');
      const at = faceIdx >= 0 ? faceIdx + 1 : next.length;
      next = [...next.slice(0, at), davomatQrNav, ...next.slice(at)];
    }
    // Omborxona — rahbariyat/HR ham (HR oversight navda yo‘q)
    if (canViewOmborxona(role) && !next.some((i) => i.path === '/omborxona-ish')) {
      next = [...next, omborIshNav];
    }
    if (
      (role === 'koordinator' ||
        role === 'regional_menejer' ||
        role === 'mudir' ||
        role === 'recruiter' ||
        isDeptHeadRole(role) ||
        isHrManager(role) ||
        hasFullPlatformAccess(role)) &&
      !next.some((i) => i.path === '/xodim-kerak')
    ) {
      const after = next.findIndex(
        (i) => i.path === '/pharmacy-network' || i.path === '/ehtiyoj' || i.path === '/requests',
      );
      const at = after >= 0 ? after + 1 : next.length;
      next = [
        ...next.slice(0, at),
        { name: 'Xodim kerak', path: '/xodim-kerak', icon: UserPlus },
        ...next.slice(at),
      ];
    }
    // Majburiyat — Apteka tarmog‘i bo‘limidagi barcha uchun (PDF ko‘rish/yuklash)
    if (!next.some((i) => i.path === '/majburiyat')) {
      const pharmacyRoles =
        role === 'mudir' ||
        role === 'farmasevt' ||
        role === 'stajyor' ||
        role === 'koordinator' ||
        role === 'regional_menejer' ||
        next.some((i) => i.path === '/pharmacy-network');
      if (pharmacyRoles || hasFullPlatformAccess(role) || isHrManager(role) || isDirectorRole(role)) {
        const phIdx = next.findIndex((i) => i.path === '/pharmacy-network');
        const at = phIdx >= 0 ? phIdx + 1 : next.length;
        next = [
          ...next.slice(0, at),
          { name: 'Majburiyat', path: '/majburiyat', icon: Scale },
          ...next.slice(at),
        ];
      }
    }
    // Oddiy xodim / mudir / farmasevt — Xodimlar menyusi yo‘q
    if (!canViewEmployees(role)) {
      next = next.filter((i) => i.path !== '/employees');
    }
    // Cheklist holati — auditor/HR/direktor
    if (canViewChecklistStatus(role)) {
      if (!next.some((i) => i.path === '/checklist-holati')) {
        const davIdx = next.findIndex((i) => i.path === '/davomat' || i.path === '/davomat/analytics');
        const at = davIdx >= 0 ? davIdx + 1 : next.length;
        next = [
          ...next.slice(0, at),
          { name: 'Cheklist holati', path: '/checklist-holati', icon: ClipboardList },
          ...next.slice(at),
        ];
      }
    } else {
      next = next.filter((i) => i.path !== '/checklist-holati');
    }
    // Foydalanuvchilar — faqat admin
    if (canManageUsers(role)) {
      if (!next.some((i) => i.path === '/admin/users')) {
        const holatIdx = next.findIndex((i) => i.path === '/admin/holat');
        const at = holatIdx >= 0 ? holatIdx : next.length;
        next = [
          ...next.slice(0, at),
          { name: 'Foydalanuvchilar', path: '/admin/users', icon: Users },
          ...next.slice(at),
        ];
      }
      if (!next.some((i) => i.path === '/admin/boshatilganlar')) {
        const usersIdx = next.findIndex((i) => i.path === '/admin/users');
        const at = usersIdx >= 0 ? usersIdx + 1 : next.length;
        next = [
          ...next.slice(0, at),
          { name: 'Bo‘shatilganlar', path: '/admin/boshatilganlar', icon: UserX },
          ...next.slice(at),
        ];
      }
    } else {
      next = next.filter((i) => i.path !== '/admin/users' && i.path !== '/admin/boshatilganlar');
    }
    // Qurilmalar + Ko‘chma — rahbariyat / HR
    if (canViewKochmaAdmin(role)) {
      if (!next.some((i) => i.path === '/admin/qurilmalar')) {
        const usersIdx = next.findIndex((i) => i.path === '/admin/users');
        const holatIdx = next.findIndex((i) => i.path === '/admin/holat');
        const at = usersIdx >= 0 ? usersIdx + 1 : holatIdx >= 0 ? holatIdx + 1 : next.length;
        next = [
          ...next.slice(0, at),
          { name: 'Qurilmalar', path: '/admin/qurilmalar', icon: MonitorSmartphone },
          ...next.slice(at),
        ];
      }
      if (!next.some((i) => i.path === '/admin/kochma-davomat')) {
        const qIdx = next.findIndex((i) => i.path === '/admin/qurilmalar');
        const at = qIdx >= 0 ? qIdx + 1 : next.length;
        next = [
          ...next.slice(0, at),
          { name: "Ko‘chma davomat", path: '/admin/kochma-davomat', icon: MapPin },
          { name: "Ko‘chma xarita", path: '/admin/kochma-xarita', icon: Navigation },
          { name: "Jonli kuzatuv", path: '/admin/kochma-live', icon: Radio },
          ...next.slice(at),
        ];
      } else {
        if (!next.some((i) => i.path === '/admin/kochma-xarita')) {
          const kIdx = next.findIndex((i) => i.path === '/admin/kochma-davomat');
          const at = kIdx >= 0 ? kIdx + 1 : next.length;
          next = [
            ...next.slice(0, at),
            { name: "Ko‘chma xarita", path: '/admin/kochma-xarita', icon: Navigation },
            ...next.slice(at),
          ];
        }
        if (!next.some((i) => i.path === '/admin/kochma-live')) {
          const xIdx = next.findIndex((i) => i.path === '/admin/kochma-xarita');
          const at = xIdx >= 0 ? xIdx + 1 : next.length;
          next = [
            ...next.slice(0, at),
            { name: "Jonli kuzatuv", path: '/admin/kochma-live', icon: Radio },
            ...next.slice(at),
          ];
        }
      }
    } else {
      next = next.filter(
        (i) =>
          i.path !== '/admin/qurilmalar' &&
          i.path !== '/admin/kochma-davomat' &&
          i.path !== '/admin/kochma-xarita' &&
          i.path !== '/admin/kochma-live',
      );
    }
    // Hisobot — rahbariyat / HR (+ koordinator/mudir canViewHolat)
    if (canViewHolat(role)) {
      if (!next.some((i) => i.path === '/admin/holat')) {
        next = [...next, { name: 'Hisobot', path: '/admin/holat', icon: BarChart3 }];
      }
      if (!next.some((i) => i.path === '/admin/holat/xodim')) {
        const at = next.findIndex((i) => i.path === '/admin/holat');
        const item = { name: 'Xodimlar hisoboti', path: '/admin/holat/xodim', icon: ClipboardList };
        next = at >= 0 ? [...next.slice(0, at + 1), item, ...next.slice(at + 1)] : [...next, item];
      }
    } else {
      next = next.filter((i) => i.path !== '/admin/holat' && i.path !== '/admin/holat/xodim');
    }
    // Alohida /davomat-kochma menyu yo‘q — ruxsat asosiy Davomatda yashirin
    next = next.filter((i) => i.path !== '/davomat-kochma');
    return ensureTaskAnalyticsNav(next);
  }

  const hrMenejerNav: NavItem[] = [
    { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    javobHolatNav,
    resepsionNav,
    { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
    { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
    orgNav,
    { name: 'Arizalar', path: '/requests', icon: FileText },
    { name: "Ish o'rinlari", path: '/vacancies', icon: Briefcase },
    { name: 'Nomzodlar', path: '/candidates', icon: Users },
    { name: 'Xodimlar', path: '/employees', icon: Users },
      { name: 'Skaner', path: '/admin/scanner', icon: ScanLine },
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      txNav,
      malumotnomaNav,
      jarimaNav,
      davomatFaceNav,
      smenaNav,
      { name: 'Cheklist holati', path: '/checklist-holati', icon: ClipboardList },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
      { name: 'Hisobot', path: '/admin/holat', icon: BarChart3 },
      { name: 'Xodim kerak', path: '/xodim-kerak', icon: UserPlus },
      { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
      { name: 'Stajirovkalar', path: '/internships', icon: GraduationCap },
      { name: 'Mijozlar baholashi', path: '/mijozlar-baholashi', icon: Star },
    ];

  const hrOversightNav: NavItem[] = [
    { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    javobHolatNav,
    resepsionNav,
    orgNav,
    oylikNav,
    txNav,
    malumotnomaNav,
    jarimaNav,
    hisobNav,
    reviziyaNav,
    { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
    { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
    { name: 'Arizalar', path: '/requests', icon: FileText },
    { name: 'Xodimlar', path: '/employees', icon: Users },
    { name: 'Skaner', path: '/admin/scanner', icon: ScanLine },
    { name: "Ish o'rinlari", path: '/vacancies', icon: Briefcase },
    { name: 'Nomzodlar', path: '/candidates', icon: Users },
    { name: 'Stajirovkalar', path: '/internships', icon: GraduationCap },
    davomatAnalyticsNav,
    davomatUlanganlarNav,
    davomatFaceNav,
    { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
    smenaNav,
    { name: 'Cheklist holati', path: '/checklist-holati', icon: ClipboardList },
    { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
    { name: 'Xodim kerak', path: '/xodim-kerak', icon: UserPlus },
    { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
    { name: 'Hisobot', path: '/admin/holat', icon: BarChart3 },
    { name: "Bo'limlar", path: '/admin/departments', icon: Settings },
    { name: 'Kirish materiallari', path: '/admin/kirish-videolar', icon: Video },
    { name: 'Preboarding', path: '/admin/preboarding', icon: GraduationCap },
    { name: 'Face ID', path: '/admin/faces', icon: ScanFace },
    { name: 'Mijozlar baholashi', path: '/mijozlar-baholashi', icon: Star },
  ];

  const roleNavigation: Record<string, NavItem[]> = {
    admin: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      javobNav,
      javobHolatNav,
      resepsionNav,
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      { name: 'Arizalar', path: '/requests', icon: FileText },
      { name: "Ish o'rinlari", path: '/vacancies', icon: Briefcase },
      { name: 'Nomzodlar', path: '/candidates', icon: Users },
      { name: 'Xodimlar', path: '/employees', icon: Users },
      oylikNav,
      txNav,
      malumotnomaNav,
      jarimaNav,
      hisobNav,
      itNav,
      reviziyaNav,
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatAnalyticsNav,
    davomatUlanganlarNav,
      davomatFaceNav,
      smenaNav,
      { name: 'Cheklist', path: '/checklist', icon: ClipboardCheck },
      { name: 'Cheklist holati', path: '/checklist-holati', icon: ClipboardList },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
      { name: 'Majburiyat', path: '/majburiyat', icon: Scale },
      { name: "Bog'lanish", path: '/boglanish', icon: Phone },
      { name: 'Xodim kerak', path: '/xodim-kerak', icon: UserPlus },
      { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
      { name: 'Stajirovkalar', path: '/internships', icon: GraduationCap },
      distribNav,
      omborIshNav,
      { name: 'Foydalanuvchilar', path: '/admin/users', icon: Users },
      { name: 'Bo‘shatilganlar', path: '/admin/boshatilganlar', icon: UserX },
      { name: 'Qurilmalar', path: '/admin/qurilmalar', icon: MonitorSmartphone },
      { name: "Ko‘chma davomat", path: '/admin/kochma-davomat', icon: MapPin },
      { name: "Ko‘chma xarita", path: '/admin/kochma-xarita', icon: Navigation },
      { name: "Jonli kuzatuv", path: '/admin/kochma-live', icon: Radio },
      { name: 'Face ID', path: '/admin/faces', icon: ScanFace },
      { name: 'Smena sozlamalari', path: '/admin/smena-sozlamalar', icon: AlarmClock },
      { name: 'Davomat QR', path: '/admin/davomat-qr', icon: ScanFace },
      { name: 'Test', path: '/admin/test', icon: Bell },
      { name: 'Skaner', path: '/admin/scanner', icon: ScanLine },
      { name: 'Yordamchi AI', path: '/admin/yordamchi-ai', icon: Sparkles },
      { name: 'AI Telefon', path: '/admin/ai-telefon', icon: PhoneCall },
      { name: 'API Tokenlar', path: '/admin/api-tokens', icon: KeyRound },
      { name: 'API Devor', path: '/admin/api-devor', icon: Activity },
      sovgaAdminNav,
      { name: 'Mijozlar baholashi', path: '/mijozlar-baholashi', icon: Star },
      { name: 'Hisobot', path: '/admin/holat', icon: BarChart3 },
      { name: "Bo'limlar", path: '/admin/departments', icon: Settings },
      { name: 'Kirish materiallari', path: '/admin/kirish-videolar', icon: Video },
      oquvchilarNav,
  { name: 'Preboarding', path: '/admin/preboarding', icon: GraduationCap },
      darslikJoylashNav,
      atestatsiyaBazaNav,
      atestatsiyaJoylashNav,
    ],
    asoschi: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      resepsionNav,
      javobNav,
      javobHolatNav,
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      { name: 'Arizalar', path: '/requests', icon: FileText },
      { name: "Ish o'rinlari", path: '/vacancies', icon: Briefcase },
      { name: 'Nomzodlar', path: '/candidates', icon: Users },
      { name: 'Xodimlar', path: '/employees', icon: Users },
      oylikNav,
      txNav,
      malumotnomaNav,
      jarimaNav,
      hisobNav,
      itNav,
      reviziyaNav,
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatAnalyticsNav,
    davomatUlanganlarNav,
      davomatFaceNav,
      smenaNav,
      { name: 'Cheklist holati', path: '/checklist-holati', icon: ClipboardList },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
      { name: "Bog'lanish", path: '/boglanish', icon: Phone },
      { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
      { name: 'Stajirovkalar', path: '/internships', icon: GraduationCap },
      distribNav,
      omborIshNav,
      { name: 'Face ID', path: '/admin/faces', icon: ScanFace },
      { name: 'Smena sozlamalari', path: '/admin/smena-sozlamalar', icon: AlarmClock },
      { name: 'Davomat QR', path: '/admin/davomat-qr', icon: ScanFace },
      { name: 'Test', path: '/admin/test', icon: Bell },
      { name: 'Skaner', path: '/admin/scanner', icon: ScanLine },
      { name: 'Yordamchi AI', path: '/admin/yordamchi-ai', icon: Sparkles },
      { name: 'Mijozlar baholashi', path: '/mijozlar-baholashi', icon: Star },
      { name: 'Hisobot', path: '/admin/holat', icon: BarChart3 },
      { name: "Bo'limlar", path: '/admin/departments', icon: Settings },
      { name: 'Kirish materiallari', path: '/admin/kirish-videolar', icon: Video },
      oquvchilarNav,
    { name: 'Preboarding', path: '/admin/preboarding', icon: GraduationCap },
      darslikJoylashNav,
      atestatsiyaBazaNav,
      atestatsiyaJoylashNav,
    ],
    recruiter: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      resepsionNav,
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatAnalyticsNav,
    davomatUlanganlarNav,
      davomatFaceNav,
      { name: 'Cheklist holati', path: '/checklist-holati', icon: ClipboardList },
      { name: 'Arizalar', path: '/requests', icon: FileText },
      { name: "Ish o'rinlari", path: '/vacancies', icon: Briefcase },
      { name: 'Nomzodlar', path: '/candidates', icon: Users },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
      { name: 'Xodim kerak', path: '/xodim-kerak', icon: UserPlus },
      { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
    ],
    director: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      resepsionNav,
      javobHolatNav,
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      itNav,
      { name: 'Arizalar', path: '/requests', icon: FileText },
      { name: 'Xodimlar', path: '/employees', icon: Users },
      hisobNav,
      txNav,
      malumotnomaNav,
      jarimaNav,
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatAnalyticsNav,
    davomatUlanganlarNav,
      smenaNav,
      { name: 'Cheklist holati', path: '/checklist-holati', icon: ClipboardList },
      davomatFaceNav,
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
      { name: 'Hisobot', path: '/admin/holat', icon: BarChart3 },
      { name: "Bo'limlar", path: '/admin/departments', icon: Settings },
      { name: 'Kirish materiallari', path: '/admin/kirish-videolar', icon: Video },
      oquvchilarNav,
    { name: 'Preboarding', path: '/admin/preboarding', icon: GraduationCap },
      darslikJoylashNav,
      atestatsiyaBazaNav,
      atestatsiyaJoylashNav,
      { name: 'Face ID', path: '/admin/faces', icon: ScanFace },
      { name: 'Smena sozlamalari', path: '/admin/smena-sozlamalar', icon: AlarmClock },
      { name: 'Davomat QR', path: '/admin/davomat-qr', icon: ScanFace },
      { name: 'Test', path: '/admin/test', icon: Bell },
      { name: 'Skaner', path: '/admin/scanner', icon: ScanLine },
      { name: 'Yordamchi AI', path: '/admin/yordamchi-ai', icon: Sparkles },
      { name: 'Mijozlar baholashi', path: '/mijozlar-baholashi', icon: Star },
      { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
    ],
    hr: hrMenejerNav,
    hr_menejer: hrMenejerNav,
    hr_direktor: hrOversightNav.filter((i) => !isBlockedForHrDirektor(i.path)),
    hr_kadr_rahbar: hrOversightNav,
    hr_auditor: hrOversightNav,
    trainer: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
      { name: "Ish o'rinlari", path: '/vacancies', icon: Briefcase },
      { name: 'Nomzodlar', path: '/candidates', icon: Users },
      { name: 'Stajirovkalar', path: '/internships', icon: GraduationCap },
      oquvchilarNav,
      { name: 'Kirish materiallari', path: '/admin/kirish-videolar', icon: Video },
      darslikJoylashNav,
      atestatsiyaBazaNav,
      atestatsiyaJoylashNav,
    ],
    mudir: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Preboarding', path: '/preboarding', icon: GraduationCap },
      darsliklarNav,
      atestatsiyaNav,
      javobNav,
      { name: 'Reviziya', path: '/reviziya', icon: ClipboardCheck },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      davomatQrNav,
      { name: 'Arizalar', path: '/requests', icon: FileText },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
      { name: "Bog'lanish", path: '/boglanish', icon: Phone },
      { name: 'Xodim kerak', path: '/xodim-kerak', icon: UserPlus },
      { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
      reytingNav,
      { name: 'Mijozlar baholashi', path: '/mijozlar-baholashi', icon: Star },
    ],
    koordinator: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Hisobot', path: '/admin/holat', icon: BarChart3 },
      { name: 'Xodimlar hisoboti', path: '/admin/holat/xodim', icon: ClipboardList },
      javobNav,
      { name: 'Reviziya', path: '/reviziya', icon: ClipboardCheck },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatFaceNav,
      // Maydon koordinatorlari — faqat o‘z filiallari (Asosiy ofis emas)
      davomatQrNav,
      { name: 'Arizalar', path: '/requests', icon: FileText },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
      { name: "Bog'lanish", path: '/boglanish', icon: Phone },
      { name: 'Xodim kerak', path: '/xodim-kerak', icon: UserPlus },
      { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
      { name: 'Cheklist', path: '/checklist', icon: ClipboardCheck },
      { name: 'Reyting', path: '/checklist-holati', icon: Trophy },
      smenaNav,
      { name: 'Mijozlar baholashi', path: '/mijozlar-baholashi', icon: Star },
    ],
    regional_menejer: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Hisobot', path: '/admin/holat', icon: BarChart3 },
      { name: 'Xodimlar hisoboti', path: '/admin/holat/xodim', icon: ClipboardList },
      javobNav,
      { name: 'Reviziya', path: '/reviziya', icon: ClipboardCheck },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      { name: 'Davomat tahlil', path: '/davomat/analytics', icon: BarChart3 },
      davomatFaceNav,
      davomatOfisdaNav,
      davomatQrNav,
      { name: 'Arizalar', path: '/requests', icon: FileText },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
      { name: "Bog'lanish", path: '/boglanish', icon: Phone },
      { name: 'Xodim kerak', path: '/xodim-kerak', icon: UserPlus },
      { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
      { name: 'Cheklist', path: '/checklist', icon: ClipboardCheck },
      { name: 'Cheklist holati', path: '/checklist-holati', icon: ClipboardList },
      smenaNav,
      { name: 'Mijozlar baholashi', path: '/mijozlar-baholashi', icon: Star },
    ],
    it: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      itNav,
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
    ],
    it_dasturchi: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      itNav,
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
    ],
    it_tarmoq: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      itNav,
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
    ],
    it_rahbar: [
      { name: 'AyTi', path: '/it', icon: Cpu },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
    ],
    ombor: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      omborIshNav,
      davomatFaceNav,
    ],
    moliya_xodim: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    taminot: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    rivojlantirish: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    mamuriy: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    resepsion: [
      resepsionNav,
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
      javobNav,
    ],
    kassir: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    yurist: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    komunalniy: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    farrosh: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    mexanik: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    direktor_yordamchisi: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
    ],
    broker: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
    ],
    gpp: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    oshpaz: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    marketing: [
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    ombor_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      omborIshNav,
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
    ],
    moliya_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Oylik', path: '/oylik', icon: Banknote },
      { name: 'Oylik hisob', path: '/hisobkitob', icon: Calculator },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
    ],
    taminot_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
    ],
    rivojlantirish_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
    ],
    mamuriy_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
    ],
    gpp_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
    ],
    oshpaz_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
    ],
    marketing_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
    ],
    sb: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Xodimlar', path: '/employees', icon: Users },
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Arizalar', path: '/requests', icon: FileText },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
    ],
    sb_boshliq: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Xodimlar', path: '/employees', icon: Users },
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Arizalar', path: '/requests', icon: FileText },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
    ],
    farmasevt: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Preboarding', path: '/preboarding', icon: GraduationCap },
      darsliklarNav,
      atestatsiyaNav,
      javobNav,
      { name: 'Oylik', path: '/oylik', icon: Banknote },
      reytingNav,
      { name: 'Ehtiyoj', path: '/ehtiyoj', icon: ClipboardList },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    moliya: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Oylik', path: '/oylik', icon: Banknote },
      { name: 'Oylik hisob', path: '/hisobkitob', icon: Calculator },
      { name: 'Reviziya', path: '/reviziya', icon: ClipboardCheck },
      orgNav,
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatFaceNav,
      { name: 'Cheklist holati', path: '/checklist-holati', icon: ClipboardList },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
    ],
    stajyor: [
      { name: 'Kirish', path: '/kirish', icon: GraduationCap },
      darsliklarNav,
      atestatsiyaNav,
      javobNav,
      reytingNav,
      davomatFaceNav,
    ],
    revizor: [
      { name: 'Reviziya', path: '/reviziya', icon: ClipboardCheck },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
    ],
    reviziya_rahbar: [
      { name: 'Reviziya', path: '/reviziya', icon: ClipboardCheck },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      orgNav,
      davomatFaceNav,
      { name: 'Xodimlar', path: '/employees', icon: Users },
      { name: "Aptekalar tarmog'i", path: '/pharmacy-network', icon: Store },
    ],
    distrib_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Distribyutsiya', path: '/distribyutsiya', icon: Truck },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      { name: 'Xodimlar', path: '/employees', icon: Users },
      davomatAnalyticsNav,
    davomatUlanganlarNav,
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatFaceNav,
    ],
    distrib_hr: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Distribyutsiya', path: '/distribyutsiya', icon: Truck },
      { name: 'Skladlar', path: '/skladlar', icon: Warehouse },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      { name: 'Xodimlar', path: '/employees', icon: Users },
      davomatAnalyticsNav,
    davomatUlanganlarNav,
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatFaceNav,
    ],
    distrib: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      davomatFaceNav,
    ],
    tamojni_rahbar: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Skladlar', path: '/skladlar', icon: Warehouse },
      { name: 'Tamojni sklad', path: '/distribyutsiya', icon: Truck },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      { name: 'Xodimlar', path: '/employees', icon: Users },
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatFaceNav,
    ],
    tamojni: [
      { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { name: 'Topshiriqlar', path: '/vazifalar', icon: ListTodo },
      { name: 'Eslatmalarim', path: '/eslatmalar', icon: AlarmClock },
      { name: 'Xodimlar', path: '/employees', icon: Users },
      { name: 'Davomat hisobot', path: '/davomat', icon: ClipboardCheck },
      davomatFaceNav,
    ],
  };

  const userRole = normalizeUserRole(user.role);
  const oversightNav = hasHrOversightNav(userRole);
  // Korxona direktori admin menyusini oladi. Foydalanuvchilar keyinroq filtrlanadi.
  // HR direktor — roleNavigation da filtrlangan ro‘yxat (Logistika/Apteka/Tizim yashirin).
  const resolvedBase = isHrDirektor(userRole) && roleNavigation.hr_direktor
    ? roleNavigation.hr_direktor
    : oversightNav
      ? hrOversightNav
      : userRole === 'director'
        ? roleNavigation.admin
        : roleNavigation[userRole] ??
        (hasFullPlatformAccess(userRole) ? roleNavigation.admin : null) ?? [
          { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
        ];
  const roleNav = injectCommonNav(resolvedBase, userRole);
  const withFace = isLimitedOfficeStaffRole(userRole)
    ? roleNav
    : roleNav.some((item) => item.path === '/davomat-face')
      ? roleNav
      : [...roleNav, davomatFaceNav];
  const navItems = (canSeeHrRecruitment(userRole)
    ? withFace
    : withFace.filter((item) => !isHrRecruitmentPath(item.path))
  )
    .filter((item) => item.path !== '/admin/users' || canManageUsers(userRole))
    .filter((item) => item.path !== '/admin/boshatilganlar' || canManageUsers(userRole))
    .filter((item) => item.path !== '/admin/qurilmalar' || canViewKochmaAdmin(userRole))
    .filter((item) => item.path !== '/admin/kochma-davomat' || canViewKochmaAdmin(userRole))
    .filter((item) => item.path !== '/admin/kochma-xarita' || canViewKochmaAdmin(userRole))
    .filter((item) => item.path !== '/admin/kochma-live' || canViewKochmaAdmin(userRole))
    .filter((item) => item.path !== '/smena-filial' || canSeeSmenaFilial)
    .filter((item) => item.path !== '/admin/holat' || canViewHolat(userRole))
    .filter((item) => item.path !== '/admin/holat/xodim' || canViewHolat(userRole))
    .filter((item) => item.path !== '/admin/yordamchi-ai' || userRole === 'admin')
    .filter((item) => item.path !== '/admin/ai-telefon' || userRole === 'admin')
    .filter((item) => item.path !== '/admin/api-tokens' || isBoshAdmin(user))
    .filter((item) => item.path !== '/admin/api-devor' || isBoshAdmin(user))
    .filter((item) => item.path !== '/hujjatlar' || canSeeHujjatlarNav)
    .filter((item) => item.path !== '/distribyutsiya' || canViewDistribyutsiya(userRole))
    .filter((item) => item.path !== '/omborxona-ish' || canViewOmborxona(userRole))
    .filter((item) => item.path !== '/davomat/analytics')
    .filter((item) => item.path !== '/davomat/ulanganlar' || canViewUlanganlar(userRole))
    .filter((item) => item.path !== '/davomat-kochma')
    // Arizalar — faqat HR rollari; qolganlarga Xodim kerak alohida bo‘lim
    .filter((item) => item.path !== '/requests' || isHrRole(userRole))
    .filter((item) => !isReviziyaRole(userRole) || item.path !== '/dashboard')
    .concat(canViewLogistika(userRole) ? logistikaNavItems : [])
    .concat(canSeeAbet(userRole) && !withFace.some((i) => i.path === '/abet') ? [abetNav] : [])
    // HR direktor: Logistika / Apteka / Tizim + rasmdagi bandlar ko‘rinmasin
    .filter((item) => !isHrDirektor(userRole) || !isBlockedForHrDirektor(item.path));

  const toggleNav = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) {
      setDesktopCollapsed((v) => !v);
    } else {
      setMobileOpen((v) => !v);
    }
  };

  const defaultNavSections = groupNavItems(navItems, userRole, t);
  const navSections = placeAttendanceAfterMain(
    applyNavLayout(defaultNavSections, navLayout, { keepEmpty: navEditMode }),
  );
  const pinnedSet = new Set(pinnedIds);

  const ensureNavLayout = (): NavLayoutState => {
    if (navLayout) return navLayout;
    return layoutFromSections(defaultNavSections);
  };

  const commitNavLayout = (next: NavLayoutState) => {
    setNavLayout(next);
    if (user?.id != null) saveNavLayout(next, user.id);
  };

  const togglePin = (id: string) => {
    setPinnedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      return next;
    });
    setOpenSectionId(id);
  };

  const toggleSection = (id: string, pinned: boolean) => {
    if (pinned) return;
    setOpenSectionId((prev) => (prev === id ? null : id));
  };

  const renderNavItem = (
    item: NavItem,
    opts: {
      collapsed: boolean;
      onNavigate?: () => void;
      nested?: boolean;
      sectionId?: string;
      itemIndex?: number;
    },
  ) => {
    const count = badgeByPath[item.path] ?? 0;
    const active = pathIsActive(location, item.path);
    const pulse =
      (item.path === '/xodim-kerak' || item.path === '/it') && count > 0;
    const dropKey = `item:${opts.sectionId}:${opts.itemIndex}`;
    const isDropTarget = navEditMode && dragOverKey === dropKey;

    const body = (
      <>
        {navEditMode && !opts.collapsed ? (
          <span
            className="flex h-7 w-5 shrink-0 cursor-grab items-center justify-center text-slate-400 active:cursor-grabbing dark:text-white/40"
            aria-hidden
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        ) : null}
        <span
          className={cn(
            'relative flex shrink-0 items-center justify-center',
            opts.nested
              ? cn('app-sidebar-item-icon', active && 'app-sidebar-item-icon--active')
              : 'text-slate-500 group-hover:text-[var(--sec,#0d9488)] dark:text-white/55 dark:group-hover:text-teal-200',
          )}
        >
          {item.icon ? (
            <item.icon
              strokeWidth={opts.nested ? (active ? 2.4 : 2.25) : 2}
              className={cn(
                'transition-[transform,color] duration-200',
                opts.nested ? 'h-4 w-4' : 'h-4 w-4 min-w-[16px]',
                opts.nested && active && 'text-white',
                !opts.nested && active && 'text-[var(--sec,#0d9488)] dark:text-teal-300',
              )}
            />
          ) : (
            <ListTodo
              strokeWidth={opts.nested ? (active ? 2.4 : 2.25) : 2}
              className={cn(
                opts.nested ? 'h-4 w-4' : 'h-4 w-4 min-w-[16px]',
                opts.nested && active && 'text-white',
              )}
            />
          )}
          {opts.collapsed && <NavBadge count={count} collapsed pulse={pulse} tone="soft" />}
        </span>
        {!opts.collapsed && (
          <>
            <span
              className={cn(
                'min-w-0 flex-1 text-[12.5px] leading-snug tracking-tight break-words',
                item.path === '/hujjatlar' && 'font-bold text-white',
                opts.nested && active && 'font-bold text-white',
                opts.nested && !active && 'font-semibold text-white group-hover:text-white',
                !opts.nested && item.path !== '/hujjatlar' && 'font-semibold text-white/90',
              )}
            >
              {navLabelForPath(item.path, t, item.name)}
            </span>
            {item.path === '/hujjatlar' && !navEditMode ? (
              <span className="shrink-0 rounded-full bg-orange-500 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-white shadow-sm">
                YANGI
              </span>
            ) : opts.nested && active && !navEditMode ? (
              <span className="app-sidebar-active-dot shrink-0" aria-hidden />
            ) : (
              <NavBadge count={count} pulse={pulse} tone={opts.nested ? 'soft' : 'rose'} />
            )}
          </>
        )}
      </>
    );

    const isHujjatlar = item.path === '/hujjatlar';
    const className = cn(
      'group relative flex items-center gap-2.5 transition-all duration-200',
      opts.collapsed && 'justify-center px-0 py-2',
      isHujjatlar && !opts.collapsed
        ? cn(
            'rounded-full border border-white/90 bg-teal-700/90 px-3 py-2 shadow-sm ring-1 ring-teal-400/40',
            active && 'bg-teal-600',
          )
        : opts.nested
          ? cn(
              'rounded-xl px-2.5 py-2',
              active
                ? 'app-sidebar-nested-item-active'
                : 'app-sidebar-nested-item',
            )
          : cn(
              !opts.collapsed && 'rounded-lg px-2.5 py-2',
              opts.collapsed && 'rounded-xl',
              active ? 'app-sidebar-nav-item-active' : 'app-sidebar-nav-item active:scale-[0.99]',
            ),
      navEditMode && 'cursor-grab active:cursor-grabbing ring-1 ring-transparent',
      isDropTarget && 'ring-violet-400/60 bg-violet-500/15',
    );

    if (navEditMode && opts.sectionId != null && opts.itemIndex != null) {
      return (
        <div
          key={item.path}
          draggable
          onDragStart={(e) => {
            navDragRef.current = {
              kind: 'item',
              path: item.path,
              fromSection: opts.sectionId!,
            };
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', item.path);
            setDragOverKey(null);
          }}
          onDragEnd={() => {
            navDragRef.current = null;
            setDragOverKey(null);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDragOverKey(dropKey);
          }}
          onDragLeave={() => {
            setDragOverKey((prev) => (prev === dropKey ? null : prev));
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const drag = navDragRef.current;
            setDragOverKey(null);
            if (!drag || drag.kind !== 'item') return;
            const base = ensureNavLayout();
            commitNavLayout(
              moveNavItem(base, drag.path, opts.sectionId!, opts.itemIndex!),
            );
            navDragRef.current = null;
          }}
          className={className}
          role="listitem"
          title={t('nav.layout.dragHint')}
        >
          {body}
        </div>
      );
    }

    return (
      <Link key={item.path} href={item.path}>
        <div
          role="link"
          onClick={opts.onNavigate}
          onMouseEnter={() => prefetchRoute(item.path)}
          onTouchStart={() => prefetchRoute(item.path)}
          onFocus={() => prefetchRoute(item.path)}
          className={cn(className, 'cursor-pointer')}
        >
          {body}
        </div>
      </Link>
    );
  };

  const renderNavLinks = (opts: { collapsed: boolean; onNavigate?: () => void; mobile?: boolean }) =>
    navSections.map((section, sectionIndex) => {
      const badgeSum = section.items.reduce((sum, item) => sum + (badgeByPath[item.path] ?? 0), 0);
      const hasActive = section.items.some((item) => pathIsActive(location, item.path));
      const pinned = pinnedSet.has(section.id);
      const open = opts.collapsed || pinned || navEditMode || openSectionId === section.id;
      const SectionIcon = section.icon;
      const sectionDropKey = `section:${section.id}`;
      const isSectionDrop = navEditMode && dragOverKey === sectionDropKey;

      if (opts.collapsed) {
        return (
          <div key={section.id} className="flex flex-col gap-0.5">
            {section.id !== navSections[0]?.id ? (
              <div className="mx-2.5 my-1.5 h-px rounded-full bg-slate-900/10 dark:bg-white/10" />
            ) : null}
            {section.items.map((item) => renderNavItem(item, opts))}
          </div>
        );
      }

      return (
        <div
          key={section.id}
          data-tone={section.id}
          className={cn(
            'app-sidebar-section-card mb-0.5',
            open && 'app-sidebar-section-card-open',
            hasActive && 'app-sidebar-section-card-active',
            isSectionDrop && 'ring-1 ring-sky-400/40 rounded-lg',
          )}
          onDragOver={(e) => {
            if (!navEditMode) return;
            e.preventDefault();
            setDragOverKey(sectionDropKey);
          }}
          onDrop={(e) => {
            if (!navEditMode) return;
            e.preventDefault();
            const drag = navDragRef.current;
            setDragOverKey(null);
            if (!drag) return;
            const base = ensureNavLayout();
            if (drag.kind === 'item') {
              commitNavLayout(
                moveNavItem(base, drag.path, section.id, section.items.length),
              );
            } else if (drag.kind === 'section') {
              commitNavLayout(moveNavSection(base, drag.sectionId, sectionIndex));
            }
            navDragRef.current = null;
          }}
        >
          <div className="flex items-center gap-0.5">
            {navEditMode ? (
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  navDragRef.current = { kind: 'section', sectionId: section.id };
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', section.id);
                }}
                onDragEnd={() => {
                  navDragRef.current = null;
                  setDragOverKey(null);
                }}
                className="shrink-0 cursor-grab rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-900/5 hover:text-slate-700 active:cursor-grabbing dark:text-white/40 dark:hover:bg-white/10 dark:hover:text-white/80"
                title={t('nav.layout.moveSection')}
                aria-label={t('nav.layout.moveSection')}
              >
                <GripVertical className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => toggleSection(section.id, pinned)}
              aria-expanded={open}
              className={cn(
                'app-sidebar-section-trigger flex min-w-0 flex-1 items-center gap-2 px-2 text-left transition-all duration-200',
                open && 'app-sidebar-section-trigger-open',
              )}
            >
              <span className="app-sidebar-section-icon flex h-7 w-7 shrink-0 items-center justify-center">
                <SectionIcon className="h-3.5 w-3.5" strokeWidth={2.35} />
              </span>
              <span className="min-w-0 flex-1 truncate text-[11px] font-extrabold uppercase tracking-[0.06em]">
                {section.label}
              </span>
              {badgeSum > 0 ? <NavBadge count={badgeSum} tone="section" /> : null}
              <ChevronDown
                className={cn(
                  'h-4 w-4 shrink-0 text-white/70 transition-transform duration-300 ease-out',
                  open && 'rotate-180 text-white',
                )}
                strokeWidth={2.25}
              />
            </button>
            {!navEditMode ? (
              <button
                type="button"
                onClick={() => togglePin(section.id)}
                title={pinned ? t('common.unpinPin') : t('common.pinKeep')}
                aria-label={pinned ? t('common.unpinPin') : t('common.pinKeep')}
                className={cn(
                  'shrink-0 rounded-lg p-1.5 transition-colors',
                  pinned
                    ? 'bg-white/20 text-white'
                    : 'text-white/65 hover:bg-white/15 hover:text-white',
                )}
              >
                <Pin className={cn('h-3.5 w-3.5', pinned && 'fill-current')} />
              </button>
            ) : null}
          </div>
          <div
            className={cn(
              'grid transition-[grid-template-rows,opacity] duration-200 ease-out',
              open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
            )}
          >
            <div className="overflow-hidden">
              <div className="app-sidebar-nested-panel mt-1.5">
                {section.items.map((item, itemIndex) =>
                  renderNavItem(item, {
                    ...opts,
                    nested: true,
                    sectionId: section.id,
                    itemIndex,
                  }),
                )}
                {navEditMode && section.items.length === 0 ? (
                  <p className="px-2 py-3 text-center text-[11px] text-slate-400 dark:text-white/40">
                    {t('nav.layout.dropHere')}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      );
    });

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-[hsl(214_28%_93%)] dark:bg-background">
      <NavPrefetcher paths={navItems.map((i) => i.path)} />
      {/* Mobil: fon (overlay) */}
      {mobileOpen ? (
        <button
          type="button"
          aria-label={t('common.closeMenu')}
          className="fixed inset-0 z-[70] bg-[#06101c]/55 backdrop-blur-[2px] md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      {/* Sidebar: mobilda drawer, desktopda doimiy */}
      <aside
        className={cn(
          'app-sidebar flex flex-col transition-[transform,width] duration-300 ease-out',
          'fixed inset-y-0 left-0 z-[80] w-[min(19.5rem,92vw)]',
          mobileOpen ? 'translate-x-0' : '-translate-x-[105%] pointer-events-none',
          'md:static md:z-auto md:translate-x-0 md:pointer-events-auto',
          desktopCollapsed ? 'md:w-[4.75rem]' : 'md:w-[17rem]',
        )}
      >
        <div className="app-sidebar-brand relative shrink-0 pt-[env(safe-area-inset-top)]">
          <div className="relative flex w-full items-center gap-1 px-1.5 py-0 md:px-2 md:py-0">
            <div className={cn('min-w-0 flex-1 overflow-hidden', desktopCollapsed && 'md:hidden')}>
              <div className="app-sidebar-logo-glass">
                <img
                  src={`${import.meta.env.BASE_URL}vaksina_med_oq_sariq_shaffof.png`}
                  alt="VAKSINA MED"
                  width={900}
                  height={260}
                  decoding="async"
                  className="app-sidebar-logo"
                />
              </div>
            </div>
            {desktopCollapsed ? (
              <div className="mx-auto hidden h-12 w-12 items-center justify-center md:flex">
                <img
                  src={`${import.meta.env.BASE_URL}vaksina_med_oq_sariq_shaffof.png`}
                  alt="VM"
                  width={72}
                  height={72}
                  decoding="async"
                  className="h-11 w-11 object-contain object-left"
                  style={{ mixBlendMode: 'screen' }}
                />
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="shrink-0 rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white md:hidden"
              aria-label="Yopish"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto overscroll-contain px-2.5 pt-0.5 pb-2 md:px-2.5">
          <div className="flex flex-col gap-0.5 md:hidden">
            {renderNavLinks({
              collapsed: false,
              mobile: true,
              onNavigate: () => {
                if (navEditMode) return;
                setMobileOpen(false);
              },
            })}
          </div>
          <div className="hidden md:flex md:flex-col md:gap-0.5">
            {renderNavLinks({ collapsed: desktopCollapsed && !navEditMode })}
          </div>
        </nav>

        <div
          className={cn(
            'shrink-0 space-y-1.5 px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]',
            desktopCollapsed && 'md:space-y-2 md:px-1.5',
          )}
        >
          {/* Collapsed rail: vertical stack — no overflow */}
          {desktopCollapsed ? (
            <div className="hidden md:flex md:flex-col md:items-center md:gap-1">
              <button
                type="button"
                onClick={openProfileEditor}
                className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full ring-2 ring-white/20 transition hover:ring-white/40"
                title={t('common.profileEdit')}
              >
                {avatarSrc && !avatarBroken ? (
                  <img src={avatarSrc} onError={() => setAvatarBroken(true)} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-500 to-sky-400 text-sm font-bold text-white">
                    {(user.fullName || 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
              </button>
              <ThemeToggle
                variant="sidebar"
                className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white [&_svg]:h-3.5 [&_svg]:w-3.5"
              />
              <button
                type="button"
                onClick={handleLogout}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-900/5 hover:text-slate-900 dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
                title={t('common.logout')}
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleNav}
                className="mt-0.5 flex h-8 w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white/65 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label={t('common.expandMenu')}
              >
                <ChevronLeft className="h-3.5 w-3.5 rotate-180" />
              </button>
            </div>
          ) : null}

          {/* Expanded / mobile profile card */}
          <div
            className={cn(
              'app-sidebar-profile-card flex items-center gap-1.5',
              desktopCollapsed && 'md:hidden',
            )}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (avatarSrc && !avatarBroken) setAvatarOpen(true);
                }}
                className={cn(
                  'app-sidebar-profile-avatar ring-1 ring-white/15',
                  avatarSrc && !avatarBroken ? 'cursor-zoom-in' : 'cursor-default',
                )}
                title="Rasmni kattalashtirish"
                aria-label="Rasmni kattalashtirish"
              >
                {avatarSrc && !avatarBroken ? (
                  <img src={avatarSrc} onError={() => setAvatarBroken(true)} alt="" className="h-full w-full object-cover" />
                ) : (
                  (user.fullName || 'U').slice(0, 1).toUpperCase()
                )}
              </button>
              <button
                type="button"
                onClick={openProfileEditor}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left transition-colors hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06]"
                title={t('common.profileEdit')}
              >
              <div className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1">
                  <span className="app-sidebar-profile-name">{profileDisplayName(user.fullName)}</span>
                  <VerifiedBadge role={user.role} userId={user.id} name={user.fullName} size="sm" />
                </span>
                <span className="mt-px flex min-w-0 items-center gap-1.5">
                  {userRoleLabel(user.role) ? (
                    <span className="truncate text-[10px] font-medium text-violet-100/75">{userRoleLabel(user.role)}</span>
                  ) : null}
                  <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                    {t('common.online')}
                  </span>
                </span>
              </div>
              </button>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <ThemeToggle
                variant="sidebar"
                className="app-sidebar-profile-action h-7 w-7 rounded-md [&_svg]:h-3.5 [&_svg]:w-3.5"
              />
              <button
                type="button"
                onClick={handleLogout}
                className="app-sidebar-profile-action h-7 w-7"
                title={t('common.logout')}
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!davomatDashHome ? (
            <div className={cn(desktopCollapsed && 'md:hidden')}>
              <FaceIdEnroll compact onStatusChange={onFaceStatusChange} />
            </div>
          ) : null}

          <div className={cn('flex items-center gap-1.5', desktopCollapsed && 'md:hidden')}>
            <button
              type="button"
              onClick={toggleNav}
              className="app-sidebar-collapse-btn flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors"
              aria-label={t('common.collapseMenu')}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="truncate">{t('common.collapseMenu')}</span>
            </button>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="shrink-0 rounded-lg bg-sky-100 px-2 py-1 text-[11px] font-extrabold tabular-nums tracking-tight text-sky-800 ring-1 ring-sky-200 transition-colors hover:bg-sky-200 dark:bg-violet-500/25 dark:text-violet-100 dark:ring-violet-300/35 dark:hover:bg-violet-500/35 dark:hover:text-white"
                  aria-label={`Versiya ${APP_VERSION}`}
                >
                  {APP_VERSION}
                </button>
              </PopoverTrigger>
              <PopoverContent side="top" align="end" className="z-[90] w-auto rounded-xl px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-white/50">
                  Oxirgi yangilanish
                </p>
                <p className="mt-0.5 whitespace-nowrap text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                  {APP_UPDATED_DATE || '—'} · {APP_UPDATED_TIME || '—'}
                </p>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </aside>

      {/* Profil rasmi — bosilganda katta ko‘rinish */}
      <Dialog open={avatarOpen} onOpenChange={setAvatarOpen}>
        <DialogContent className="w-[min(92vw,420px)] max-w-none border-0 bg-transparent p-0 shadow-none">
          <DialogTitle className="sr-only">{user?.fullName || 'Profil rasmi'}</DialogTitle>
          {avatarSrc && !avatarBroken ? (
            <img
              src={avatarSrc}
              onError={() => setAvatarBroken(true)}
              alt={user?.fullName || ''}
              className="aspect-square w-full rounded-3xl object-cover shadow-2xl"
            />
          ) : (
            <div className="flex aspect-square w-full items-center justify-center rounded-3xl bg-slate-800 text-7xl font-bold text-white">
              {(user?.fullName || 'U').slice(0, 1).toUpperCase()}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className="w-[calc(100%-1.25rem)] max-w-md">
          <DialogHeader>
            <DialogTitle>{t('common.profile')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="flex items-center gap-3 rounded-xl border bg-muted p-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted text-lg font-bold text-muted-foreground">
                {avatarSrc && !avatarBroken ? (
                  <img src={avatarSrc} onError={() => setAvatarBroken(true)} alt="" className="h-full w-full object-cover" />
                ) : (
                  (user.fullName || 'U').slice(0, 1).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <VerifiedName
                  name={user.fullName}
                  role={user.role}
                  userId={user.id}
                  size="md"
                  className="flex text-sm font-semibold"
                />
                <p className="truncate text-xs text-muted-foreground">{user.login}</p>
              </div>
            </div>
            <MyBirthDateField enabled={profileOpen} />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="profile-first">{t('common.firstName')}</Label>
                <Input
                  id="profile-first"
                  value={profileFirst}
                  onChange={(e) => setProfileFirst(e.target.value)}
                  placeholder={t('common.firstName')}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="profile-last">{t('common.lastName')}</Label>
                <Input
                  id="profile-last"
                  value={profileLast}
                  onChange={(e) => setProfileLast(e.target.value)}
                  placeholder={t('common.lastName')}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-pass">{t('common.newPassword')}</Label>
              <Input
                id="profile-pass"
                type="text"
                autoComplete="new-password"
                value={profilePassword}
                onChange={(e) => setProfilePassword(e.target.value)}
                placeholder={t('common.newPassword')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-pass2">{t('common.confirmPassword')}</Label>
              <Input
                id="profile-pass2"
                type="text"
                autoComplete="new-password"
                value={profilePassword2}
                onChange={(e) => setProfilePassword2(e.target.value)}
                placeholder={t('common.retype')}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {t('common.profileHint')}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setProfileOpen(false)}>
              {t('common.cancelShort')}
            </Button>
            <Button type="button" disabled={profileSaving} onClick={() => void saveProfile()}>
              {profileSaving ? t('common.saving') : t('common.changePassword')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="app-autumn-stage app-corporate-stage relative flex min-w-0 w-full flex-1 flex-col overflow-hidden bg-background">
        <header className="app-autumn-chrome safe-top relative z-[4] flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 sm:h-14 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={toggleNav}
              className="shrink-0 -ml-1 rounded-xl p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={t('common.menu')}
              aria-expanded={mobileOpen || !desktopCollapsed}
            >
              <Menu className="h-6 w-6" />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <HeaderCallButton active={location.startsWith('/qongiroq')} />
            <LanguageSwitcher />
            <ThemeToggle />
            <Link href="/notifications">
              <div className="relative cursor-pointer rounded-full p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                <Bell className="h-5 w-5" />
                {totalUnread > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </div>
            </Link>
          </div>
        </header>

        <SovgaGiftDock />

        <div className="relative z-[2]">
          <DavomatAttendanceBanner />
          <TelegramLinkBanner />
          <BoglanishMissingBanner />
        </div>

        <main
          className={cn(
            'app-autumn-main relative z-[2] min-h-0 min-w-0 flex-1',
            'pb-[calc(4.85rem+env(safe-area-inset-bottom))] md:pb-0',
            location === '/vazifalar' ||
              location.startsWith('/vazifalar/tahlil') ||
              location.startsWith('/chat') ||
              location.startsWith('/kirish') ||
              location.startsWith('/tashkiliy-tuzilma') ||
              location.startsWith('/logistika')
              ? 'overflow-hidden p-0'
              : location === '/hisobkitob' || location === '/oylik'
                ? 'overflow-x-hidden overflow-y-auto p-1 sm:p-2'
                : location.startsWith('/mijozlar-baholashi')
                  ? 'overflow-x-hidden overflow-y-auto p-2 sm:p-3 lg:p-4'
                  : 'overflow-x-hidden overflow-y-auto p-3 sm:p-6',
          )}
        >
          <div
            className={cn(
              'mx-auto w-full min-w-0',
              location === '/vazifalar' ||
                location.startsWith('/vazifalar/tahlil') ||
                location === '/davomat' ||
                location.startsWith('/davomat/dorixona-ochilishi') ||
                location.startsWith('/davomat/analytics') ||
                location.startsWith('/davomat/ulanganlar') ||
                (location === '/dashboard' && davomatDashHome) ||
                location === '/oylik' ||
                location === '/hisobkitob' ||
                location.startsWith('/employees') ||
                location.startsWith('/eslatmalar') ||
                location.startsWith('/chat') ||
                location.startsWith('/kirish') ||
                location.startsWith('/tashkiliy-tuzilma') ||
                location.startsWith('/reviziya') ||
                location.startsWith('/logistika') ||
                location.startsWith('/admin/kochma-live') ||
                location.startsWith('/admin/kochma-xarita') ||
                location.startsWith('/checklist-holati') ||
                location.startsWith('/distribyutsiya') ||
                location.startsWith('/resepsion') ||
                location.startsWith('/mijozlar-baholashi')
                ? 'h-full max-w-none'
                : location === '/pharmacy-network' ||
                    location.startsWith('/davomat/bloklash') ||
                    location.startsWith('/hujjatlar')
                  ? 'max-w-none'
                  : 'max-w-7xl',
            )}
          >
            {children}
            <MobileGpsBackgroundTracker />
          </div>
        </main>

        <div className="relative z-[2]">
          <MobileBottomNav
            role={user.role}
            location={location}
            navItems={navItems}
            hidden={mobileOpen}
          />
        </div>
      </div>
    </div>
  );
};
