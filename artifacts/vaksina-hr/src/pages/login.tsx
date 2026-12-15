import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLocation } from 'wouter';
import { Eye, EyeOff, ShieldAlert, ShieldQuestion } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '../components/ui/card';
import { useToast } from '../hooks/use-toast';
import type { User } from '@workspace/api-client-react';
import { compactCredential } from '../lib/utils';
import { ThemeToggle } from '../components/theme-toggle';
import { LanguageSwitcher } from '../components/language-switcher';
import {
  ForeignDeviceWarning,
  LastApprovalBanner,
  SupportContacts,
  type LastDeviceApproval,
  type PrimaryDeviceInfo,
} from '../components/SupportContacts';
import { useI18n } from '../i18n/I18nProvider';
import {
  isStajyor,
  isLimitedOfficeStaffRole,
  isReviziyaRole,
  isStudentRole,
  isPharmacyDeviceStaff,
  requiresMandatoryFaceEnroll,
} from '../lib/roles';
import { loginWithDevice, requestDeviceChange } from '../lib/device-security-api';
import { takeAfterLogin } from '../lib/conference/api';
import { fetchFaceIdStatus } from '../lib/face-id';

type DeviceGate =
  | null
  | {
      code: 'DEVICE_PENDING' | 'DEVICE_NOT_AUTHORIZED';
      message: string;
      deviceName?: string;
      canRequestChange?: boolean;
      lastApproval?: LastDeviceApproval | null;
      foreignDevice?: boolean;
      primaryDevice?: PrimaryDeviceInfo | null;
    };

const DEVICE_GATE_KEY = 'vhr_device_gate';

export default function Login() {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [gate, setGate] = useState<DeviceGate>(null);
  const [requesting, setRequesting] = useState(false);
  const [qorboboChapBack, setQorboboChapBack] = useState(false);
  const [qorboboOngBack, setQorboboOngBack] = useState(false);
  const { switchToUser } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { t } = useI18n();

  const winterDecor = (
    <>
      <div className="app-autumn-bg login-winter-bg" aria-hidden="true" />
      <div className="app-autumn-leaves login-winter-leaves" aria-hidden="true">
        <span className="app-autumn-flake app-autumn-flake--a" />
        <span className="app-autumn-flake app-autumn-flake--b" />
        <span className="app-autumn-flake app-autumn-flake--c" />
        <span className="app-autumn-flake app-autumn-flake--d" />
        <span className="app-autumn-flake app-autumn-flake--e" />
        <span className="app-autumn-flake app-autumn-flake--f" />
        <span className="app-autumn-flake app-autumn-flake--g" />
        <span className="app-autumn-flake app-autumn-flake--h" />
        <span className="app-autumn-flake app-autumn-flake--i" />
        <span className="app-autumn-flake app-autumn-flake--j" />
        <span className="app-autumn-flake app-autumn-flake--k" />
        <span className="app-autumn-flake app-autumn-flake--l" />
        <span className="app-autumn-flake app-autumn-flake--m" />
        <span className="app-autumn-flake app-autumn-flake--n" />
        <span className="app-autumn-flake app-autumn-flake--o" />
        <span className="app-autumn-flake app-autumn-flake--p" />
        <span className="app-autumn-flake app-autumn-flake--q" />
        <span className="app-autumn-flake app-autumn-flake--r" />
      </div>
      <div className="app-qorbobo app-qorbobo--behind" aria-hidden="true">
        {qorboboChapBack ? (
          <img
            className="app-qorbobo__chap"
            src={`${import.meta.env.BASE_URL}qorboina_chap.png`}
            alt=""
            draggable={false}
          />
        ) : null}
        {qorboboOngBack ? (
          <img
            className="app-qorbobo__ong"
            src={`${import.meta.env.BASE_URL}qorbobo_ong.png`}
            alt=""
            draggable={false}
          />
        ) : null}
      </div>
      <div className="app-qorbobo app-qorbobo--front">
        {!qorboboChapBack ? (
          <button
            type="button"
            className="app-qorbobo__hit app-qorbobo__chap"
            onClick={() => setQorboboChapBack(true)}
            aria-label="Qorboboni orqaga yuborish"
            title="Orqaga"
          >
            <img src={`${import.meta.env.BASE_URL}qorboina_chap.png`} alt="" draggable={false} />
          </button>
        ) : null}
        {!qorboboOngBack ? (
          <button
            type="button"
            className="app-qorbobo__hit app-qorbobo__ong"
            onClick={() => setQorboboOngBack(true)}
            aria-label="Qorboboni orqaga yuborish"
            title="Orqaga"
          >
            <img src={`${import.meta.env.BASE_URL}qorbobo_ong.png`} alt="" draggable={false} />
          </button>
        ) : null}
      </div>
    </>
  );

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DEVICE_GATE_KEY);
      if (!raw) return;
      sessionStorage.removeItem(DEVICE_GATE_KEY);
      const parsed = JSON.parse(raw) as DeviceGate;
      if (parsed?.code === 'DEVICE_PENDING' || parsed?.code === 'DEVICE_NOT_AUTHORIZED') {
        setGate(parsed);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const goAfterLogin = async (user: User) => {
    switchToUser(user);
    if (isStudentRole(user.role)) {
      setLocation('/kirish');
      return;
    }
    const back = takeAfterLogin();
    if (back) {
      setLocation(back);
      return;
    }

    // Dorixona + ofis: Face ID bir martalik majburiy
    if (requiresMandatoryFaceEnroll(user.role)) {
      try {
        const face = await fetchFaceIdStatus();
        if (!face.registered) {
          setLocation('/davomat-face?enroll=1');
          return;
        }
        if (isPharmacyDeviceStaff(user.role)) {
          setLocation('/davomat-face');
          return;
        }
      } catch {
        setLocation('/davomat-face?enroll=1');
        return;
      }
    }

    if (isStajyor(user.role)) {
      setLocation('/kirish');
      return;
    }
    if (user.role === 'koordinator') {
      setLocation('/checklist');
      return;
    }
    if (user.role === 'resepsion') {
      setLocation('/resepsion');
      return;
    }
    if (isLimitedOfficeStaffRole(user.role)) {
      setLocation('/vazifalar');
      return;
    }
    if (user.role === 'it_rahbar') {
      setLocation('/it');
      return;
    }
    if (isReviziyaRole(user.role)) {
      setLocation('/reviziya');
      return;
    }
    setLocation('/dashboard');
  };

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const loginTrim = compactCredential(login);
    const passwordTrim = compactCredential(password);
    if (loginTrim !== login) setLogin(loginTrim);
    if (passwordTrim !== password) setPassword(passwordTrim);
    if (!loginTrim || !passwordTrim) return;

    setPending(true);
    setGate(null);
    try {
      const data = await loginWithDevice(loginTrim, passwordTrim);
      await goAfterLogin(data.user);
    } catch (err) {
      const data = (err as { data?: Record<string, unknown>; code?: string })?.data || {};
      const code = String((err as { code?: string }).code || data.code || '');
      const message = String(
        data.message || data.error || (err as Error).message || t('login.errorDefault'),
      );
      if (code === 'DEVICE_PENDING' || code === 'DEVICE_NOT_AUTHORIZED') {
        setGate({
          code: code as 'DEVICE_PENDING' | 'DEVICE_NOT_AUTHORIZED',
          message,
          deviceName: (data.device as { name?: string } | undefined)?.name,
          canRequestChange: Boolean(data.canRequestChange) || code === 'DEVICE_NOT_AUTHORIZED',
          lastApproval: (data.lastApproval as LastDeviceApproval | null | undefined) ?? null,
          foreignDevice: Boolean(data.foreignDevice) || code === 'DEVICE_NOT_AUTHORIZED',
          primaryDevice: (data.primaryDevice as PrimaryDeviceInfo | null | undefined) ?? null,
        });
      } else {
        toast({
          title: t('login.errorTitle'),
          description: message,
          variant: 'destructive',
        });
      }
    } finally {
      setPending(false);
    }
  };

  const handleRequestChange = async () => {
    setRequesting(true);
    try {
      await requestDeviceChange('Login sahifasidan so‘rov', {
        login: compactCredential(login),
        password: compactCredential(password),
      });
      toast({
        title: 'So‘rov yuborildi',
        description: 'Administrator tasdig‘ini kuting. Tasdiqlansa shu telefon asosiy bo‘ladi.',
      });
    } catch (err) {
      toast({
        title: 'Yuborilmadi',
        description: (err as Error).message,
        variant: 'destructive',
      });
    } finally {
      setRequesting(false);
    }
  };

  if (gate) {
    const pendingGate = gate.code === 'DEVICE_PENDING';
    return (
      <div className="login-winter relative flex min-h-screen items-center justify-center overflow-hidden p-4">
        {winterDecor}
        <div className="absolute right-4 top-4 z-10 flex gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
        <Card className="login-winter-card relative z-[4] w-full max-w-md border-2 shadow-lg">
          <CardHeader className="space-y-3 text-center">
            <div
              className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                pendingGate ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
              }`}
            >
              {pendingGate ? <ShieldQuestion className="h-7 w-7" /> : <ShieldAlert className="h-7 w-7" />}
            </div>
            <CardTitle className="text-xl">
              {pendingGate ? 'Yangi qurilma' : 'Qurilma tasdiqlanmagan'}
            </CardTitle>
            <CardDescription className="text-sm leading-relaxed">{gate.message}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {gate.deviceName ? (
              <div className="rounded-lg border bg-muted/40 px-3 py-2">
                <div className="text-xs text-muted-foreground">Qurilma</div>
                <div className="font-medium">{gate.deviceName}</div>
              </div>
            ) : null}
            {pendingGate ? (
              <p className="text-center text-xs text-muted-foreground">
                Status: Tasdiqlash kutilmoqda — admin panelga bildirishnoma yuborildi.
              </p>
            ) : (
              <p className="text-center text-xs text-muted-foreground">
                Faqat asosiy telefongizdan kiring. Boshqa joydan kirish uchun admin ruxsati kerak.
              </p>
            )}
            <ForeignDeviceWarning
              show={gate.foreignDevice || gate.code === 'DEVICE_NOT_AUTHORIZED'}
              primaryName={gate.primaryDevice?.name || gate.lastApproval?.deviceName}
              currentName={gate.deviceName}
            />
            <LastApprovalBanner lastApproval={gate.lastApproval} />
            <SupportContacts />
          </CardContent>
          <CardFooter className="flex flex-col gap-2">
            {gate.canRequestChange ? (
              <Button
                className="w-full"
                variant="secondary"
                disabled={requesting}
                onClick={() => void handleRequestChange()}
              >
                Qurilmani almashtirish so‘rash
              </Button>
            ) : null}
            <Button className="w-full" variant="outline" onClick={() => setGate(null)}>
              Orqaga
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  return (
    <div className="login-winter relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      {winterDecor}
      <div className="absolute right-4 top-4 z-10 flex gap-2">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
      <div className="relative z-[4] flex w-full max-w-md flex-col items-center gap-5">
        <img
          src={`${import.meta.env.BASE_URL}logo_vaksina_light.png`}
          alt="VAKSINA MED"
          width={800}
          height={220}
          decoding="async"
          className="login-winter-logo h-28 w-auto max-w-[min(100%,420px)] object-contain sm:h-32"
        />
        <Card className="login-winter-card w-full border-t-[3px] border-t-[#7c3aed] shadow-lg dark:border-t-violet-400">
          <CardHeader className="space-y-1 text-center">
            <CardTitle className="text-2xl font-bold tracking-tight text-[#5b21b6] dark:text-violet-200">
              {t('login.title')}
            </CardTitle>
            <CardDescription>{t('login.subtitle')}</CardDescription>
          </CardHeader>
          <form onSubmit={(e) => void handleLogin(e)}>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="login">{t('login.login')}</Label>
                <Input
                  id="login"
                  autoComplete="username"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  placeholder={t('login.loginPlaceholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">{t('login.password')}</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('login.passwordPlaceholder')}
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Yashirish' : 'Ko‘rsatish'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </CardContent>
            <CardFooter className="flex flex-col gap-3">
              <Button
                type="submit"
                className="w-full bg-[#6d28d9] hover:bg-[#5b21b6]"
                disabled={pending}
              >
                {pending ? t('login.submitting') : t('login.submit')}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
}
