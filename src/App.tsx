import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Cloud,
  Flower2,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  RotateCcw,
  Sparkles,
  Sprout,
  X,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from './firebase';
import { BOTANICAL_SPECIES, getGrowthStageInfo } from './data/botanicalSpecies';
import {
  createInitialTasks,
  DEFAULT_DATE_KEY,
  DEFAULT_ROADMAP_CONFIG,
  getTodayDateKey,
  WEEK_DAY_NAMES,
} from './data/defaultRoadmap';
import {
  ExtractedEmailTask,
  FeedbackEntry,
  RiskItem,
  RoadmapConfig,
  RoadmapTask,
  ScenarioKey,
  ScenarioPlan,
  TaskKind,
  UserProfile,
  ViewName,
} from './types';
import { DashboardView } from './components/DashboardView';
import { BuilderView } from './components/BuilderView';
import { SeraView } from './components/SeraView';
import { ExportModal } from './components/ExportModal';
import { ApiKeyModal } from './components/ApiKeyModal';
import { AuthOnboardingScreen } from './components/AuthOnboardingScreen';
import {
  buildLocalDailyTasksForDate,
  ClientApiError,
  generateDailyTasksWithGemini,
  hasUserApiKey,
  MISSING_API_KEY_MESSAGE,
  revisePlanWithGemini,
} from './services/clientServices';

const LOCAL_STORAGE_KEY = 'akilli_yol_haritasi_v3';
const BYOK_STORAGE_KEY = 'byok_gemini_api_key';
const SESSION_STORAGE_KEY = 'akilli_yol_haritasi_session_v1';
const ONBOARDING_DONE_PREFIX = 'akilli_yol_haritasi_onboarding_done_';

interface LocalSession {
  mode: 'guest' | 'unverified';
  displayName: string;
  email: string;
}

interface LocalSnapshot {
  config: RoadmapConfig;
  tasks: RoadmapTask[];
  feedbackHistory: FeedbackEntry[];
}

interface ToastItem {
  id: string;
  message: string;
  isError?: boolean;
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

export default function App() {
  const [view, setView] = useState<ViewName>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [localSession, setLocalSession] = useState<LocalSession | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as LocalSession) : null;
    } catch {
      return null;
    }
  });
  const [onboardingDone, setOnboardingDone] = useState<boolean>(false);
  const [config, setConfig] = useState<RoadmapConfig>(DEFAULT_ROADMAP_CONFIG);
  const [tasks, setTasks] = useState<RoadmapTask[]>(() =>
    createInitialTasks(DEFAULT_DATE_KEY)
  );
  const [feedbackHistory, setFeedbackHistory] = useState<FeedbackEntry[]>([]);
  const [todayDateKey, setTodayDateKey] = useState<string>(() => getTodayDateKey());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => getTodayDateKey());
  const [cloudTasksLoaded, setCloudTasksLoaded] = useState<boolean>(false);
  const [generatingDailyTasks, setGeneratingDailyTasks] = useState<boolean>(false);
  const autoFilledDatesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const syncToday = () => {
      const latestToday = getTodayDateKey();
      setTodayDateKey((prevToday) => {
        if (prevToday !== latestToday) {
          setSelectedDateKey((prevSelected) =>
            prevSelected === prevToday ? latestToday : prevSelected
          );
          return latestToday;
        }
        return prevToday;
      });
    };

    const intervalId = setInterval(syncToday, 60_000);
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [userApiKey, setUserApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem(BYOK_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, isError = false) => {
    const id = makeSafeId('toast');
    setToasts((prev) => [...prev, { id, message, isError }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const handleSaveApiKey = useCallback(
    (key: string) => {
      const cleaned = key.trim();
      setUserApiKey(cleaned);
      try {
        localStorage.setItem(BYOK_STORAGE_KEY, cleaned);
      } catch {
        // ignore storage quota error
      }
      notify('Kendi Gemini API anahtarınız tarayıcınıza kaydedildi.');
    },
    [notify]
  );

  const handleClearApiKey = useCallback(() => {
    setUserApiKey('');
    try {
      localStorage.removeItem(BYOK_STORAGE_KEY);
    } catch {
      // ignore storage error
    }
    notify('Gemini API anahtarınız tarayıcıdan temizlendi.');
  }, [notify]);

  // Yerel depolamayı yükle (giriş yapılmadığında)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed: LocalSnapshot = JSON.parse(raw);
        if (parsed.config) setConfig(parsed.config);
        if (Array.isArray(parsed.tasks) && parsed.tasks.length > 0) {
          const hasLegacyDefaultWeekly = parsed.tasks.some(
            (t) =>
              t.kind === 'weekly' &&
              (t.id === 'w-init-1' || t.id === 'w-init-2') &&
              /^\d+.*\.?\s*Hafta$/i.test(t.timeLabel)
          );
          if (hasLegacyDefaultWeekly) {
            const nonInitWeekly = parsed.tasks.filter(
              (t) => !(t.kind === 'weekly' && (t.id === 'w-init-1' || t.id === 'w-init-2'))
            );
            const sevenDayWeekly = createInitialTasks(getTodayDateKey()).filter(
              (t) => t.kind === 'weekly'
            );
            setTasks([...nonInitWeekly, ...sevenDayWeekly]);
          } else {
            setTasks(
              parsed.tasks.map((t, idx) =>
                t.kind === 'weekly' && /^\d+(\s*-\s*\d+)?\.?\s*hafta/i.test(t.timeLabel)
                  ? { ...t, timeLabel: WEEK_DAY_NAMES[idx % WEEK_DAY_NAMES.length] }
                  : t
              )
            );
          }
        }
        if (Array.isArray(parsed.feedbackHistory)) {
          setFeedbackHistory(parsed.feedbackHistory);
        }
      }
    } catch {
      // ignore corrupted local snapshot
    }
  }, []);

  // Yerel depolamayı senkronize et
  useEffect(() => {
    if (!firebaseUser) {
      try {
        const snapshot: LocalSnapshot = { config, tasks, feedbackHistory };
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(snapshot));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [config, tasks, feedbackHistory, firebaseUser]);

  const syncVerifiedUserDocs = useCallback(async (fbUser: FirebaseUser) => {
    const profile: UserProfile = {
      uid: fbUser.uid,
      email: fbUser.email || '',
      displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Öğrenci',
      role: 'Kişisel Gelişim & Planlama',
      emailVerified: fbUser.emailVerified,
    };
    setUserProfile(profile);

    if (!fbUser.emailVerified) return;

    const userDocRef = doc(db, 'users', fbUser.uid);
    try {
      const snap = await getDoc(userDocRef);
      if (!snap.exists()) {
        await setDoc(userDocRef, {
          uid: fbUser.uid,
          email: profile.email.slice(0, 254),
          displayName: profile.displayName.slice(0, 120),
          role: 'Kişisel Gelişim & Planlama',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const storedRole = snap.data()?.role;
        if (typeof storedRole === 'string' && storedRole) {
          setUserProfile((prev) => (prev ? { ...prev, role: storedRole } : prev));
        }
        await updateDoc(userDocRef, {
          email: profile.email.slice(0, 254),
          displayName: profile.displayName.slice(0, 120),
          updatedAt: serverTimestamp(),
        });
      }

      const roadmapDocRef = doc(db, 'users', fbUser.uid, 'roadmaps', 'main');
      const roadmapSnap = await getDoc(roadmapDocRef);
      const localFlag = localStorage.getItem(`${ONBOARDING_DONE_PREFIX}${fbUser.uid}`) === '1';

      if (roadmapSnap.exists()) {
        const existingGoal = String(roadmapSnap.data()?.goal || '');
        if (existingGoal && existingGoal !== DEFAULT_ROADMAP_CONFIG.goal) {
          localStorage.setItem(`${ONBOARDING_DONE_PREFIX}${fbUser.uid}`, '1');
          setOnboardingDone(true);
        } else {
          setOnboardingDone(localFlag);
        }
      } else {
        // Yeni kullanıcı önce 2. adımda hedef seçer; roadmap o zaman oluşturulur.
        setOnboardingDone(localFlag);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
    }
  }, []);

  // Firestore bağlantı testi & Auth listener
  useEffect(() => {
    void testFirestoreConnection();

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        try {
          const rawSession = localStorage.getItem(SESSION_STORAGE_KEY);
          if (rawSession) {
            const parsed = JSON.parse(rawSession) as LocalSession;
            setLocalSession(parsed);
            setUserProfile({
              uid: 'guest',
              email: parsed.email,
              displayName: parsed.displayName,
              role: 'Yerel Çalışma Alanı',
              emailVerified: false,
            });
            setOnboardingDone(
              localStorage.getItem(`${ONBOARDING_DONE_PREFIX}guest`) === '1'
            );
          } else {
            setUserProfile(null);
            setOnboardingDone(false);
          }
        } catch {
          setUserProfile(null);
          setOnboardingDone(false);
        }
        setAuthReady(true);
        return;
      }

      if (!fbUser.emailVerified) {
        setUserProfile({
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Öğrenci',
          role: 'Doğrulama Bekleniyor',
          emailVerified: false,
        });
        setOnboardingDone(
          localStorage.getItem(`${ONBOARDING_DONE_PREFIX}${fbUser.uid}`) === '1'
        );
        setAuthReady(true);
        return;
      }

      try {
        await syncVerifiedUserDocs(fbUser);
      } catch (err) {
        console.error('Auth sync error:', err);
        notify('Bulut profili senkronize edilirken sorun oluştu, tekrar deneyin.', true);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubAuth();
  }, [syncVerifiedUserDocs, notify]);

  // Firestore canlı abonelikleri (giriş yapıldığında)
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setCloudTasksLoaded(true);
      return;
    }
    setCloudTasksLoaded(false);

    const uid = firebaseUser.uid;
    const roadmapRef = doc(db, 'users', uid, 'roadmaps', 'main');
    const tasksQuery = query(
      collection(db, 'users', uid, 'tasks'),
      where('ownerId', '==', uid)
    );
    const logsQuery = query(
      collection(db, 'users', uid, 'feedbackLogs'),
      where('ownerId', '==', uid)
    );

    const unsubRoadmap = onSnapshot(
      roadmapRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setConfig({
            goal: String(data.goal || DEFAULT_ROADMAP_CONFIG.goal),
            hours: Number(data.hours || 6),
            style: String(data.style || DEFAULT_ROADMAP_CONFIG.style),
            constraints: String(data.constraints || ''),
            activeScenarioKey: (data.activeScenarioKey as ScenarioKey) || 'B',
            activePlantIndex: Number(data.activePlantIndex || 0),
            activePlantGrowth: Number(data.activePlantGrowth || 0),
            unlockedCount: Number(data.unlockedCount || 1),
            awardedTaskIds: Array.isArray(data.awardedTaskIds) ? data.awardedTaskIds : [],
            latestBotanicalNote: String(
              data.latestBotanicalNote || DEFAULT_ROADMAP_CONFIG.latestBotanicalNote
            ),
            weeklyChartMinutes: Array.isArray(data.weeklyChartMinutes)
              ? data.weeklyChartMinutes
              : DEFAULT_ROADMAP_CONFIG.weeklyChartMinutes,
            scenarios: data.scenarios || DEFAULT_ROADMAP_CONFIG.scenarios,
            risks: Array.isArray(data.risks) ? data.risks : DEFAULT_ROADMAP_CONFIG.risks,
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/roadmaps/main`)
    );

    const unsubTasks = onSnapshot(
      tasksQuery,
      (snap) => {
        const loaded: RoadmapTask[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            kind: data.kind,
            dateKey: data.dateKey,
            timeLabel: data.timeLabel,
            title: data.title,
            duration: data.duration,
            durationMins: Number(data.durationMins || 30),
            tag: data.tag || '',
            resourceType: data.resourceType || '',
            done: Boolean(data.done),
            source: data.source || 'ai',
            feedbackNote: data.feedbackNote || '',
          };
        });
        setTasks(loaded);
        setCloudTasksLoaded(true);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/tasks`)
    );

    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        const logsWithTime = snap.docs.map((d) => {
          const data = d.data();
          const ts = data.createdAt as { toMillis?: () => number } | undefined;
          const ms = ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
          return {
            ms,
            entry: {
              id: d.id,
              userPrompt: String(data.userPrompt || ''),
              aiReply: String(data.aiReply || ''),
              feedbackSummary: String(data.aiReply || ''),
              affectedCount: Number(data.affectedCount || 0),
              dateKey: String(data.dateKey || DEFAULT_DATE_KEY),
              durationMs: 0,
              createdAtIso: ms ? new Date(ms).toISOString() : new Date().toISOString(),
            } as FeedbackEntry,
          };
        });
        logsWithTime.sort((a, b) => b.ms - a.ms);
        const logs = logsWithTime.map((item) => item.entry);
        setFeedbackHistory((prev) => {
          if (logs.length === 0) return prev;
          return logs.map((l) => {
            const match = prev.find((p) => p.id === l.id);
            return match ? { ...l, feedbackSummary: match.feedbackSummary, durationMs: match.durationMs } : l;
          });
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/feedbackLogs`)
    );

    return () => {
      unsubRoadmap();
      unsubTasks();
      unsubLogs();
    };
  }, [firebaseUser]);

  // Yardımcı: Config'i Firestore + State üzerinde güncelle
  const persistConfig = useCallback(
    async (nextConfig: RoadmapConfig) => {
      setConfig(nextConfig);
      if (firebaseUser && firebaseUser.emailVerified) {
        const ref = doc(db, 'users', firebaseUser.uid, 'roadmaps', 'main');
        try {
          const existingSnap = await getDoc(ref);
          const payload = {
            goal: nextConfig.goal.slice(0, 200),
            hours: Math.min(80, Math.max(1, nextConfig.hours)),
            style: nextConfig.style.slice(0, 80),
            constraints: nextConfig.constraints.slice(0, 500),
            activeScenarioKey: nextConfig.activeScenarioKey,
            activePlantIndex: nextConfig.activePlantIndex,
            activePlantGrowth: nextConfig.activePlantGrowth,
            unlockedCount: nextConfig.unlockedCount,
            latestBotanicalNote: nextConfig.latestBotanicalNote.slice(0, 1000),
            awardedTaskIds: nextConfig.awardedTaskIds.slice(0, 500),
            weeklyChartMinutes: nextConfig.weeklyChartMinutes,
            scenarios: nextConfig.scenarios,
            risks: nextConfig.risks.slice(0, 10),
            updatedAt: serverTimestamp(),
          };
          if (existingSnap.exists()) {
            await updateDoc(ref, payload);
          } else {
            await setDoc(ref, {
              ownerId: firebaseUser.uid,
              ...payload,
              createdAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.WRITE,
            `users/${firebaseUser.uid}/roadmaps/main`
          );
        }
      }
    },
    [firebaseUser]
  );

  // Google ile Giriş & E-posta Doğrulama
  const handleGoogleSignIn = async (): Promise<{
    ok: boolean;
    error?: string;
    needsDomainGuide?: boolean;
  }> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      localStorage.removeItem(SESSION_STORAGE_KEY);
      setLocalSession(null);
      await syncVerifiedUserDocs(cred.user);
      notify(`Hoş geldin ${cred.user.displayName || cred.user.email}!`);
      return { ok: true };
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      let msg = err instanceof Error ? err.message : 'Google girişi tamamlanamadı.';
      let needsDomainGuide = false;

      if (code === 'auth/popup-blocked') {
        msg = 'Tarayıcınız Google açılır penceresini (popup) engelledi. Adres çubuğundan açılır pencerelere izin verip tekrar deneyin.';
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        msg = 'Google giriş penceresi tamamlanmadan kapatıldı. Tekrar deneyebilirsiniz.';
      } else if (code === 'auth/unauthorized-domain') {
        needsDomainGuide = true;
        msg = `Bu alan adı (${window.location.hostname}) Firebase Google Giriş yetkili alan adları listesinde bulunmuyor.`;
      } else if (code === 'auth/operation-not-allowed') {
        msg = 'Firebase Console Authentication bölümünde Google ile giriş sağlayıcısı etkin değil.';
      } else if (code === 'auth/network-request-failed') {
        msg = 'Ağ bağlantısı hatası oluştu. İnternet bağlantınızı kontrol edin.';
      }

      notify(msg, true);
      return { ok: false, error: msg, needsDomainGuide };
    }
  };

  // E-posta & Şifre ile Giriş
  const handleEmailSignIn = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; needsConsoleEnable?: boolean; error?: string }> => {
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      localStorage.removeItem(SESSION_STORAGE_KEY);
      setLocalSession(null);
      if (cred.user.emailVerified) {
        notify(`Tekrar hoş geldin ${cred.user.displayName || cred.user.email}!`);
      }
      return { ok: true };
    } catch (err: unknown) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/operation-not-allowed') {
        return {
          ok: false,
          needsConsoleEnable: true,
          error: 'Bu projede E-posta/Şifre ile giriş henüz etkinleştirilmemiş.',
        };
      }
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        return { ok: false, error: 'E-posta adresi veya şifre hatalı.' };
      }
      if (code === 'auth/too-many-requests') {
        return { ok: false, error: 'Çok fazla deneme yapıldı. Lütfen biraz bekleyin.' };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Giriş yapılamadı.',
      };
    }
  };

  // E-posta & Şifre ile Hesap Açma
  const handleEmailSignUp = async (
    displayName: string,
    email: string,
    password: string
  ): Promise<{ ok: boolean; needsVerification?: boolean; needsConsoleEnable?: boolean; error?: string }> => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName });
      await sendEmailVerification(cred.user);
      localStorage.removeItem(SESSION_STORAGE_KEY);
      setLocalSession(null);
      setUserProfile({
        uid: cred.user.uid,
        email: cred.user.email || email,
        displayName,
        role: 'Doğrulama Bekleniyor',
        emailVerified: cred.user.emailVerified,
      });
      notify('Hesabınız açıldı! Doğrulama bağlantısı e-postanıza gönderildi.');
      return { ok: true, needsVerification: !cred.user.emailVerified };
    } catch (err: unknown) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/operation-not-allowed') {
        return {
          ok: false,
          needsConsoleEnable: true,
          error: 'Bu projede E-posta/Şifre ile kayıt henüz etkinleştirilmemiş.',
        };
      }
      if (code === 'auth/email-already-in-use') {
        return { ok: false, error: 'Bu e-posta adresi zaten kayıtlı. Giriş Yap sekmesini deneyin.' };
      }
      if (code === 'auth/weak-password') {
        return { ok: false, error: 'Şifreniz en az 6 karakter olmalıdır.' };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Hesap oluşturulamadı.',
      };
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      notify('Doğrulama bağlantısı tekrar gönderildi.');
    } catch {
      notify('Doğrulama e-postası gönderilemedi, lütfen biraz bekleyin.', true);
    }
  };

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    if (refreshed.emailVerified) {
      setFirebaseUser(refreshed);
      await syncVerifiedUserDocs(refreshed);
      notify('E-posta doğrulandı! Şimdi hedef seçimine geçebilirsiniz.');
    } else {
      notify('Henüz doğrulama tamamlanmamış. E-postanızdaki bağlantıya tıklayın.', true);
    }
  };

  const handleContinueUnverifiedLocal = () => {
    if (!firebaseUser) return;
    const session: LocalSession = {
      mode: 'unverified',
      displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Öğrenci',
      email: firebaseUser.email || '',
    };
    setLocalSession(session);
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // ignore storage error
    }
    notify('Yerel modda hedef seçimine geçildi.');
  };

  const handleContinueGuest = (displayName: string) => {
    const session: LocalSession = {
      mode: 'guest',
      displayName: displayName || 'Öğrenci',
      email: '',
    };
    setLocalSession(session);
    setUserProfile({
      uid: 'guest',
      email: '',
      displayName: session.displayName,
      role: 'Yerel Çalışma Alanı',
      emailVerified: false,
    });
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // ignore storage error
    }
    const alreadyDone = localStorage.getItem(`${ONBOARDING_DONE_PREFIX}guest`) === '1';
    setOnboardingDone(alreadyDone);
    notify(`Hoş geldin ${session.displayName}! Şimdi hedefini seçebilirsin.`);
  };

  const handleSignOut = async () => {
    if (auth.currentUser) {
      await signOut(auth);
    }
    setLocalSession(null);
    setUserProfile(null);
    setOnboardingDone(false);
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore storage error
    }
    notify('Hesabınızdan çıkış yapıldı.');
  };

  // Görev Tamamlama & Botanik Büyüme
  const handleToggleTask = async (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextDone = !target.done;

    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, done: nextDone } : t))
    );

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid, 'tasks', taskId), {
          done: nextDone,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `users/${firebaseUser.uid}/tasks/${taskId}`
        );
      }
    }

    // Grafik süresini güncelle
    const updatedChart = config.weeklyChartMinutes.map((d) =>
      d.active
        ? { ...d, mins: Math.max(15, d.mins + (nextDone ? target.durationMins : -target.durationMins)) }
        : d
    );

    // Botanik büyüme (görev başına 1 kez +%25)
    let nextPlantIdx = config.activePlantIndex;
    let nextGrowth = config.activePlantGrowth;
    let nextUnlocked = config.unlockedCount;
    let nextNote = config.latestBotanicalNote;
    let nextAwarded = config.awardedTaskIds;

    if (nextDone && !config.awardedTaskIds.includes(taskId)) {
      nextAwarded = [...config.awardedTaskIds, taskId];
      nextGrowth = config.activePlantGrowth + 25;

      if (nextGrowth >= 100) {
        const completedPlant = BOTANICAL_SPECIES[config.activePlantIndex];
        const candidateIdx = Math.min(
          BOTANICAL_SPECIES.length - 1,
          config.activePlantIndex + 1
        );
        const unlockedNew = candidateIdx > config.activePlantIndex;
        nextPlantIdx = candidateIdx;
        nextUnlocked = Math.max(config.unlockedCount, candidateIdx + 1);
        nextGrowth = unlockedNew ? 0 : 100;
        nextNote = completedPlant.aiUnlockNote;

        const nextPlant = BOTANICAL_SPECIES[nextPlantIdx];
        notify(`${completedPlant.name} olgunlaştı! Yeni kilit açıldı: ${nextPlant.name}`);
      }
    }

    await persistConfig({
      ...config,
      activePlantIndex: nextPlantIdx,
      activePlantGrowth: nextGrowth,
      unlockedCount: nextUnlocked,
      latestBotanicalNote: nextNote,
      awardedTaskIds: nextAwarded,
      weeklyChartMinutes: updatedChart,
    });
  };

  // Manuel Görev / Kaynak / Zaman Bloğu Ekleme
  const handleAddManualTask = async (input: {
    kind: TaskKind;
    dateKey: string;
    timeLabel: string;
    title: string;
    durationMins: number;
    tag: string;
    resourceType: string;
  }) => {
    const newTask: RoadmapTask = {
      id: makeSafeId('man'),
      kind: input.kind,
      dateKey: input.dateKey,
      timeLabel: input.timeLabel.slice(0, 40),
      title: input.title.slice(0, 240),
      duration: `${input.durationMins} dk`,
      durationMins: Math.min(600, Math.max(1, input.durationMins)),
      tag: input.tag.slice(0, 40),
      resourceType: input.resourceType.slice(0, 40),
      done: false,
      source: 'manual',
      feedbackNote: '',
    };

    setTasks((prev) => [newTask, ...prev]);

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        await setDoc(doc(db, 'users', firebaseUser.uid, 'tasks', newTask.id), {
          ownerId: firebaseUser.uid,
          kind: newTask.kind,
          dateKey: newTask.dateKey,
          timeLabel: newTask.timeLabel,
          title: newTask.title,
          duration: newTask.duration,
          durationMins: newTask.durationMins,
          tag: newTask.tag,
          resourceType: newTask.resourceType,
          done: newTask.done,
          source: newTask.source,
          feedbackNote: newTask.feedbackNote,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `users/${firebaseUser.uid}/tasks/${newTask.id}`
        );
      }
    }

    notify('Manuel öğe programa eklendi.');
  };

  // Manuel Güncelleme
  const handleUpdateManualTask = async (
    taskId: string,
    updates: { title: string; timeLabel: string; durationMins: number }
  ) => {
    const cleanMins = Math.min(600, Math.max(1, updates.durationMins));
    const cleanTitle = updates.title.slice(0, 240);
    const cleanTime = updates.timeLabel.slice(0, 40);
    const cleanDuration = `${cleanMins} dk`;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              title: cleanTitle,
              timeLabel: cleanTime,
              durationMins: cleanMins,
              duration: cleanDuration,
            }
          : t
      )
    );

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid, 'tasks', taskId), {
          title: cleanTitle,
          timeLabel: cleanTime,
          durationMins: cleanMins,
          duration: cleanDuration,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `users/${firebaseUser.uid}/tasks/${taskId}`
        );
      }
    }

    notify('Görev güncellendi.');
  };

  // Silme
  const handleDeleteTask = async (taskId: string) => {
    const deleting = tasks.find((t) => t.id === taskId);
    if (deleting && deleting.kind === 'daily') {
      autoFilledDatesRef.current.add(deleting.dateKey);
    }
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'tasks', taskId));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `users/${firebaseUser.uid}/tasks/${taskId}`
        );
      }
    }
    notify('Öğe programdan kaldırıldı.');
  };

  // Günlük Kısım İçin AI Otomatik Görev Üretimi
  const handleGenerateDailyTasks = useCallback(
    async (targetDateKey: string, isAuto = false) => {
      const cleanDateKey = (targetDateKey || todayDateKey).trim() || todayDateKey;
      if (!isAuto && !hasUserApiKey(userApiKey)) {
        notify(MISSING_API_KEY_MESSAGE, true);
        setApiKeyModalOpen(true);
        return;
      }

      const [y, m, d] = cleanDateKey.split('-').map(Number);
      const dateObj = y && m && d ? new Date(y, m - 1, d) : new Date();
      const weekdayLabel = WEEK_DAY_NAMES[(dateObj.getDay() + 6) % 7];
      const matchingWeekly = tasks.find(
        (t) => t.kind === 'weekly' && t.timeLabel.toLowerCase() === weekdayLabel.toLowerCase()
      );
      const existingDailyTitles = tasks
        .filter((t) => t.kind === 'daily' && t.dateKey === cleanDateKey)
        .map((t) => t.title);

      setGeneratingDailyTasks(true);
      try {
        let generatedItems;
        let durationMs = 0;
        let usedLocalFallback = false;

        if (isAuto && !hasUserApiKey(userApiKey)) {
          generatedItems = buildLocalDailyTasksForDate({
            goal: config.goal,
            hours: config.hours,
            style: config.style,
            constraints: config.constraints,
            weekdayLabel,
            weeklyFocusTitle: matchingWeekly?.title,
          });
          usedLocalFallback = true;
        } else {
          const res = await generateDailyTasksWithGemini(
            {
              goal: config.goal,
              hours: config.hours,
              style: config.style,
              constraints: config.constraints,
              dateKey: cleanDateKey,
              weekdayLabel,
              weeklyFocusTitle: matchingWeekly?.title,
              existingDailyTitles,
            },
            userApiKey
          );
          generatedItems = res.tasks;
          durationMs = res.durationMs;
          usedLocalFallback = res.usedLocalFallback;
        }

        const createdDaily: RoadmapTask[] = generatedItems.map((item) => ({
          id: makeSafeId('dayai'),
          kind: 'daily',
          dateKey: cleanDateKey,
          timeLabel: (item.timeLabel || '18:00').slice(0, 40),
          title: item.title.slice(0, 240),
          duration: (item.duration || `${item.durationMins || 30} dk`).slice(0, 40),
          durationMins: Math.min(600, Math.max(10, Number(item.durationMins) || 30)),
          tag: (item.tag || 'Odak').slice(0, 40),
          resourceType: 'Görev',
          done: false,
          source: 'ai',
          feedbackNote: '',
        }));

        setTasks((prev) => [...createdDaily, ...prev]);

        if (firebaseUser && firebaseUser.emailVerified) {
          try {
            const batch = writeBatch(db);
            for (const t of createdDaily) {
              batch.set(doc(db, 'users', firebaseUser.uid, 'tasks', t.id), {
                ownerId: firebaseUser.uid,
                kind: t.kind,
                dateKey: t.dateKey,
                timeLabel: t.timeLabel,
                title: t.title,
                duration: t.duration,
                durationMins: t.durationMins,
                tag: t.tag,
                resourceType: t.resourceType,
                done: t.done,
                source: t.source,
                feedbackNote: t.feedbackNote,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
          } catch (err) {
            console.error('Daily AI tasks Firestore sync failed:', err);
          }
        }

        if (!isAuto) {
          if (usedLocalFallback) {
            notify(`${weekdayLabel} için günlük görevler planınıza eklendi!`);
          } else {
            notify(`${weekdayLabel} için ${createdDaily.length} AI görevi ${durationMs} ms içinde eklendi!`);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Günlük AI görevleri üretilemedi.';
        if (!isAuto) {
          notify(msg, true);
          if (
            err instanceof ClientApiError &&
            (err.code === 'API_KEY_REQUIRED' || err.code === 'API_KEY_INVALID')
          ) {
            setApiKeyModalOpen(true);
          }
        }
      } finally {
        setGeneratingDailyTasks(false);
      }
    },
    [config.constraints, config.goal, config.hours, config.style, firebaseUser, notify, tasks, todayDateKey, userApiKey]
  );

  // Seçili günde günlük görev yoksa sadece Günlük kısım için otomatik AI görev oluştur
  useEffect(() => {
    if (!authReady || !onboardingDone || !cloudTasksLoaded || view !== 'dashboard') return;
    if (generatingDailyTasks) return;

    const hasDailyForSelected = tasks.some(
      (t) => t.kind === 'daily' && t.dateKey === selectedDateKey
    );
    if (!hasDailyForSelected && !autoFilledDatesRef.current.has(selectedDateKey)) {
      autoFilledDatesRef.current.add(selectedDateKey);
      void handleGenerateDailyTasks(selectedDateKey, true);
    }
  }, [
    authReady,
    cloudTasksLoaded,
    generatingDailyTasks,
    handleGenerateDailyTasks,
    onboardingDone,
    selectedDateKey,
    tasks,
    view,
  ]);

  // E-posta Taramasından Çıkan Görevleri Programa Ekleme
  const handleAddScannedTasks = async (
    extracted: ExtractedEmailTask[],
    summary: string
  ) => {
    const shortNote = summary.slice(0, 120);
    const created: RoadmapTask[] = extracted.map((item) => ({
      id: makeSafeId('eml'),
      kind: item.kind,
      dateKey: item.kind === 'daily' || item.kind === 'timeline' ? selectedDateKey : 'general',
      timeLabel: item.timeLabel.slice(0, 40),
      title: item.title.slice(0, 240),
      duration: item.duration.slice(0, 40),
      durationMins: Math.min(600, Math.max(5, item.durationMins || 30)),
      tag: item.tag.slice(0, 40),
      resourceType: item.resourceType.slice(0, 40),
      done: false,
      source: 'email-scan',
      feedbackNote: shortNote,
    }));

    setTasks((prev) => [...created, ...prev]);

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        const batch = writeBatch(db);
        for (const t of created) {
          batch.set(doc(db, 'users', firebaseUser.uid, 'tasks', t.id), {
            ownerId: firebaseUser.uid,
            kind: t.kind,
            dateKey: t.dateKey,
            timeLabel: t.timeLabel,
            title: t.title,
            duration: t.duration,
            durationMins: t.durationMins,
            tag: t.tag,
            resourceType: t.resourceType,
            done: t.done,
            source: t.source,
            feedbackNote: t.feedbackNote,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/tasks`);
      }
    }

    notify(`E-postadan çıkarılan ${created.length} öğe programa eklendi!`);
  };

  // AI Geri Bildirim & Görünür Revizyon Uygulama
  const handleApplyAiFeedback = async (
    feedbackText: string
  ): Promise<{ reply: string; durationMs: number; usedLocalFallback?: boolean } | null> => {
    if (!hasUserApiKey(userApiKey)) {
      notify(MISSING_API_KEY_MESSAGE, true);
      setApiKeyModalOpen(true);
      return null;
    }

    const currentDaily = tasks.filter(
      (t) => t.kind === 'daily' && t.dateKey === selectedDateKey
    );
    const weekly = tasks.filter((t) => t.kind === 'weekly');
    const resources = tasks.filter((t) => t.kind === 'resource');

    try {
      const data = await revisePlanWithGemini(
        {
          feedback: feedbackText,
          goal: config.goal,
          style: config.style,
          dateKey: selectedDateKey,
          currentTasks: currentDaily,
          weeklyTasks: weekly,
          resources,
        },
        userApiKey
      );

      const safeDateKey = (selectedDateKey || DEFAULT_DATE_KEY).trim().slice(0, 32) || DEFAULT_DATE_KEY;
      const safeReply = String(data.reply || '').trim().slice(0, 1000) || 'Planınız güncellendi.';
      const safeSummary =
        String(data.feedbackSummary || safeReply).trim().slice(0, 500) || safeReply.slice(0, 500);

      const newDaily: RoadmapTask[] = (data.updatedDailyTasks || [])
        .map((t): RoadmapTask | null => {
          const mins = Math.min(600, Math.max(5, Number(t?.durationMins) || 30));
          const title = String(t?.title ?? '').trim().slice(0, 240);
          if (!title) return null;
          return {
            id: makeSafeId('rev'),
            kind: 'daily',
            dateKey: safeDateKey,
            timeLabel: String(t?.timeLabel ?? '').trim().slice(0, 40) || 'Odak',
            title,
            duration: String(t?.duration ?? '').trim().slice(0, 40) || `${mins} dk`,
            durationMins: mins,
            tag: 'Revize',
            resourceType: 'Görev',
            done: Boolean(t?.done),
            source: 'ai-feedback',
            feedbackNote: String(t?.changeReason || safeSummary).trim().slice(0, 300),
          };
        })
        .filter((item): item is RoadmapTask => item !== null);

      const newTimeline: RoadmapTask[] = (data.updatedTimelineBlocks || [])
        .map((b): RoadmapTask | null => {
          const mins = Math.min(600, Math.max(5, Number(b?.durationMins) || 30));
          const title = String(b?.title ?? '').trim().slice(0, 240);
          if (!title) return null;
          return {
            id: makeSafeId('revtl'),
            kind: 'timeline',
            dateKey: safeDateKey,
            timeLabel: String(b?.timeLabel ?? '').trim().slice(0, 40) || '18:00',
            title,
            duration: String(b?.duration ?? '').trim().slice(0, 40) || `${mins} dk`,
            durationMins: mins,
            tag: String(b?.tag ?? '').trim().slice(0, 40) || 'Revize',
            resourceType: 'Blok',
            done: false,
            source: 'ai-feedback',
            feedbackNote: String(b?.changeReason || safeSummary).trim().slice(0, 300),
          };
        })
        .filter((item): item is RoadmapTask => item !== null);

      const addedRes: RoadmapTask[] = (data.addedResources || [])
        .map((r): RoadmapTask | null => {
          const mins = Math.min(600, Math.max(5, Number(r?.durationMins) || 30));
          const title = String(r?.title ?? '').trim().slice(0, 240);
          if (!title) return null;
          const tag = String(r?.tag ?? '').trim().slice(0, 40) || 'Okuma';
          return {
            id: makeSafeId('revres'),
            kind: 'resource',
            dateKey: 'general',
            timeLabel: tag,
            title,
            duration: String(r?.duration ?? '').trim().slice(0, 40) || `${mins} dk`,
            durationMins: mins,
            tag,
            resourceType: String(r?.resourceType ?? '').trim().slice(0, 40) || 'Doküman',
            done: false,
            source: 'ai-feedback',
            feedbackNote: String(r?.changeReason || safeSummary).trim().slice(0, 300),
          };
        })
        .filter((item): item is RoadmapTask => item !== null);

      // Seçili güne ait eski AI-görevlerini ve AI-zaman bloklarını yenileriyle değiştir, manuel eklenenleri koru!
      const toRemoveIds = new Set(
        tasks
          .filter(
            (t) =>
              t.dateKey === safeDateKey &&
              (t.kind === 'daily' || t.kind === 'timeline') &&
              t.source !== 'manual'
          )
          .map((t) => t.id)
      );

      const keptTasks = tasks.filter((t) => !toRemoveIds.has(t.id));
      const nextAllTasks = [...newDaily, ...newTimeline, ...addedRes, ...keptTasks];
      setTasks(nextAllTasks);

      const affectedCount = newDaily.length + newTimeline.length + addedRes.length;
      const safePrompt = feedbackText.trim().slice(0, 500) || 'Geri bildirim';
      const fbEntry: FeedbackEntry = {
        id: makeSafeId('fb'),
        userPrompt: safePrompt,
        aiReply: safeReply,
        feedbackSummary: safeSummary,
        affectedCount,
        dateKey: safeDateKey,
        durationMs: Number(data.durationMs || 0),
        createdAtIso: new Date().toISOString(),
      };
      setFeedbackHistory((prev) => [fbEntry, ...prev]);

      if (firebaseUser && firebaseUser.emailVerified) {
        try {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userSnap = await getDoc(userDocRef);
          if (!userSnap.exists()) {
            const safeEmail = (firebaseUser.email || 'user@example.com').slice(0, 254);
            const safeDisplay =
              (firebaseUser.displayName || safeEmail.split('@')[0] || 'Öğrenci').slice(0, 120);
            await setDoc(userDocRef, {
              uid: firebaseUser.uid,
              email: safeEmail,
              displayName: safeDisplay,
              role: 'Kişisel Gelişim & Planlama',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          const batch = writeBatch(db);
          let opCount = 0;
          for (const id of toRemoveIds) {
            if (/^[a-zA-Z0-9_-]{1,128}$/.test(id) && opCount < 440) {
              batch.delete(doc(db, 'users', firebaseUser.uid, 'tasks', id));
              opCount += 1;
            }
          }
          for (const t of [...newDaily, ...newTimeline, ...addedRes]) {
            if (opCount >= 490) break;
            batch.set(doc(db, 'users', firebaseUser.uid, 'tasks', t.id), {
              ownerId: firebaseUser.uid,
              kind: t.kind,
              dateKey: t.dateKey,
              timeLabel: t.timeLabel,
              title: t.title,
              duration: t.duration,
              durationMins: t.durationMins,
              tag: t.tag,
              resourceType: t.resourceType,
              done: t.done,
              source: t.source,
              feedbackNote: t.feedbackNote,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            opCount += 1;
          }
          batch.set(doc(db, 'users', firebaseUser.uid, 'feedbackLogs', fbEntry.id), {
            ownerId: firebaseUser.uid,
            userPrompt: fbEntry.userPrompt,
            aiReply: fbEntry.feedbackSummary,
            affectedCount: Math.min(50, Math.max(0, fbEntry.affectedCount)),
            dateKey: fbEntry.dateKey,
            createdAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (err) {
          console.error('Live revision Firestore sync failed:', err);
        }
      }

      if (data.usedLocalFallback) {
        notify('Geri bildiriminiz hedefinizle uyumlu şekilde programa uygulandı!');
      } else {
        notify(`Geri bildiriminiz ${fbEntry.durationMs} ms içinde programa uygulandı!`);
      }
      return {
        reply: safeReply,
        durationMs: fbEntry.durationMs,
        usedLocalFallback: data.usedLocalFallback,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI geri bildirimi işlenemedi.';
      notify(msg, true);
      if (
        err instanceof ClientApiError &&
        (err.code === 'API_KEY_REQUIRED' || err.code === 'API_KEY_INVALID')
      ) {
        setApiKeyModalOpen(true);
      }
      return null;
    }
  };

  // Strateji Oluşturucu Senaryo Aktarımı
  const handleApplyScenario = async (
    key: ScenarioKey,
    goal: string,
    hours: number,
    style: string,
    constraints: string
  ) => {
    const sc = config.scenarios[key];
    const generatedTasks: RoadmapTask[] = [
      ...sc.dailyTasks.map((t) => ({
        id: makeSafeId(`d${key}`),
        kind: 'daily' as const,
        dateKey: selectedDateKey,
        timeLabel: t.time.slice(0, 40),
        title: t.title.slice(0, 240),
        duration: t.duration.slice(0, 40),
        durationMins: Math.min(600, Math.max(5, t.durationMins || 45)),
        tag: 'Odak',
        resourceType: 'Görev',
        done: false,
        source: 'ai' as const,
        feedbackNote: '',
      })),
      ...WEEK_DAY_NAMES.map((dayName, idx) => {
        const w = sc.weeklyTasks[idx] || sc.weeklyTasks[sc.weeklyTasks.length - 1];
        const rawWeek = String(w?.week || '').trim();
        const label =
          !rawWeek || /^\d+(\s*-\s*\d+)?\.?\s*hafta/i.test(rawWeek)
            ? dayName
            : rawWeek;
        return {
          id: makeSafeId(`w${key}`),
          kind: 'weekly' as const,
          dateKey: 'general',
          timeLabel: label.slice(0, 40),
          title: (w?.title || `${goal}: ${dayName} çalışma bloğu`).slice(0, 240),
          duration: (w?.duration || '45 dk').slice(0, 40),
          durationMins: Math.min(600, Math.max(15, w?.durationMins || 45)),
          tag: 'Haftalık',
          resourceType: 'Haftalık',
          done: false,
          source: 'ai' as const,
          feedbackNote: '',
        };
      }),
      ...sc.resources.map((r) => ({
        id: makeSafeId(`r${key}`),
        kind: 'resource' as const,
        dateKey: 'general',
        timeLabel: r.tag.slice(0, 40),
        title: r.title.slice(0, 240),
        duration: r.duration.slice(0, 40),
        durationMins: Math.min(600, Math.max(5, r.durationMins || 30)),
        tag: r.tag.slice(0, 40),
        resourceType: r.type.slice(0, 40),
        done: false,
        source: 'ai' as const,
        feedbackNote: '',
      })),
      ...sc.dailyTasks.map((t) => ({
        id: makeSafeId(`tl${key}`),
        kind: 'timeline' as const,
        dateKey: selectedDateKey,
        timeLabel: t.time.slice(0, 40),
        title: t.title.slice(0, 240),
        duration: t.duration.slice(0, 40),
        durationMins: Math.min(600, Math.max(5, t.durationMins || 45)),
        tag: style
          .split(' + ')
          .map((s) => s.trim().split(' ')[0])
          .filter(Boolean)
          .join(' · ')
          .slice(0, 40),
        resourceType: 'Blok',
        done: false,
        source: 'ai' as const,
        feedbackNote: '',
      })),
    ];

    // Kullanıcının manuel eklediklerini koru!
    const manualKept = tasks.filter((t) => t.source === 'manual');
    const oldAiIds = tasks.filter((t) => t.source !== 'manual').map((t) => t.id);

    autoFilledDatesRef.current.add(selectedDateKey);
    setTasks([...generatedTasks, ...manualKept]);
    await persistConfig({
      ...config,
      goal,
      hours,
      style,
      constraints,
      activeScenarioKey: key,
    });

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        const batch = writeBatch(db);
        for (const id of oldAiIds) {
          batch.delete(doc(db, 'users', firebaseUser.uid, 'tasks', id));
        }
        for (const t of generatedTasks) {
          batch.set(doc(db, 'users', firebaseUser.uid, 'tasks', t.id), {
            ownerId: firebaseUser.uid,
            kind: t.kind,
            dateKey: t.dateKey,
            timeLabel: t.timeLabel,
            title: t.title,
            duration: t.duration,
            durationMins: t.durationMins,
            tag: t.tag,
            resourceType: t.resourceType,
            done: t.done,
            source: t.source,
            feedbackNote: t.feedbackNote,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/tasks`);
      }
    }

    const identityKey = firebaseUser?.uid || 'guest';
    try {
      localStorage.setItem(`${ONBOARDING_DONE_PREFIX}${identityKey}`, '1');
    } catch {
      // ignore storage error
    }
    setOnboardingDone(true);
    setView('dashboard');
    notify(`Seçenek ${key} (${sc.title}) panoya aktarıldı!`);
  };

  const handleUpdateGeneratedPlan = async (
    goal: string,
    hours: number,
    style: string,
    constraints: string,
    scenarios: Record<ScenarioKey, ScenarioPlan>,
    risks: RiskItem[]
  ) => {
    await persistConfig({
      ...config,
      goal,
      hours,
      style,
      constraints,
      scenarios,
      risks,
    });
  };

  // Ajanda Metni
  const buildAgendaText = () => {
    const activePlant = BOTANICAL_SPECIES[config.activePlantIndex] || BOTANICAL_SPECIES[0];
    const daily = tasks.filter((t) => t.kind === 'daily' && t.dateKey === selectedDateKey);
    const weekly = tasks.filter((t) => t.kind === 'weekly');
    const resources = tasks.filter((t) => t.kind === 'resource');

    return [
      `HEDEF: ${config.goal} (Seçenek ${config.activeScenarioKey})`,
      `Aktif Sera Bitkisi: ${activePlant.name} (%${config.activePlantGrowth})`,
      `Tarz: ${config.style} | Haftalık: ${config.hours} Saat | Tarih: ${selectedDateKey}`,
      '========================================',
      'GÜNLÜK GÖREVLER:',
      ...daily.map((t) => `${t.done ? '[x]' : '[ ]'} ${t.timeLabel} - ${t.title} (${t.duration})`),
      '',
      'HAFTALIK PLAN:',
      ...weekly.map((t) => `${t.done ? '[x]' : '[ ]'} ${t.timeLabel}: ${t.title} (${t.duration})`),
      '',
      'OKUNACAK / İZLENECEKLER:',
      ...resources.map((r) => `${r.done ? '[x]' : '[ ]'} [${r.resourceType}] ${r.title} (${r.duration})`),
    ].join('\n');
  };

  const handleCopyAgenda = async () => {
    try {
      await navigator.clipboard.writeText(buildAgendaText());
      notify('Ajanda formatındaki liste panoya kopyalandı.');
    } catch {
      setExportModalOpen(true);
    }
  };

  const handleResetLocal = async () => {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    const identityKey = firebaseUser?.uid || 'guest';
    localStorage.removeItem(`${ONBOARDING_DONE_PREFIX}${identityKey}`);
    const freshToday = getTodayDateKey();
    const initialTasks = createInitialTasks(freshToday);
    autoFilledDatesRef.current.clear();
    setConfig(DEFAULT_ROADMAP_CONFIG);
    setTasks(initialTasks);
    setFeedbackHistory([]);
    setTodayDateKey(freshToday);
    setSelectedDateKey(freshToday);
    setOnboardingDone(false);
    if (firebaseUser && firebaseUser.emailVerified) {
      await persistConfig(DEFAULT_ROADMAP_CONFIG);
    }
    notify('Plan sıfırlandı. Şimdi yeni bir hedef seçebilirsiniz.');
  };

  const activePlant = BOTANICAL_SPECIES[config.activePlantIndex] || BOTANICAL_SPECIES[0];
  const stageInfo = getGrowthStageInfo(config.activePlantGrowth);
  const apiKeyReady = hasUserApiKey(userApiKey);

  const hasEnteredAuth = Boolean(
    (firebaseUser && (firebaseUser.emailVerified || localSession?.mode === 'unverified')) ||
      localSession?.mode === 'guest'
  );
  const unverifiedEmail =
    firebaseUser && !firebaseUser.emailVerified && localSession?.mode !== 'unverified'
      ? firebaseUser.email || 'E-posta adresiniz'
      : null;

  return (
    <div className="min-h-screen bg-vanilla text-lagoon">
      {/* Toast Bildirimleri */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto px-4 py-3 rounded-2xl shadow-lg text-xs font-medium flex items-center gap-2 ${
              t.isError
                ? 'bg-rosewood text-white'
                : 'bg-lagoon text-vanilla border border-white/10'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 text-blush shrink-0" />
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {/* Kendi Gemini API Anahtarı (BYOK) Modalı */}
      <ApiKeyModal
        open={apiKeyModalOpen}
        currentKey={userApiKey}
        onClose={() => setApiKeyModalOpen(false)}
        onSaveKey={handleSaveApiKey}
        onClearKey={handleClearApiKey}
      />

      {/* Ajanda Dışa Aktarma Modalı */}
      <ExportModal
        open={exportModalOpen}
        exportText={buildAgendaText()}
        onClose={() => setExportModalOpen(false)}
        onCopy={async () => {
          await handleCopyAgenda();
          setExportModalOpen(false);
        }}
      />

      {/* EKRAN AKIŞI: 1) GİRİŞ / HESAP AÇMA -> 2) HEDEF SEÇİMİ -> 3) ANA PANO */}
      {!authReady ? (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="flex items-center gap-3 text-sm font-display font-bold text-lagoon">
            <Loader2 className="w-5 h-5 animate-spin text-rosewood" />
            <span>Oturum kontrol ediliyor...</span>
          </div>
        </div>
      ) : !hasEnteredAuth ? (
        <AuthOnboardingScreen
          stage="auth"
          user={userProfile}
          unverifiedEmail={unverifiedEmail}
          config={config}
          userApiKey={userApiKey}
          onGoogleSignIn={handleGoogleSignIn}
          onEmailSignIn={handleEmailSignIn}
          onEmailSignUp={handleEmailSignUp}
          onResendVerification={handleResendVerification}
          onCheckVerification={handleCheckVerification}
          onContinueUnverifiedLocal={handleContinueUnverifiedLocal}
          onContinueGuest={handleContinueGuest}
          onSignOutToAuth={handleSignOut}
          onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
          onUpdateGeneratedPlan={handleUpdateGeneratedPlan}
          onCompleteGoalSetup={handleApplyScenario}
          onNotify={notify}
        />
      ) : !onboardingDone ? (
        <AuthOnboardingScreen
          stage="goal"
          user={userProfile}
          unverifiedEmail={null}
          config={config}
          userApiKey={userApiKey}
          onGoogleSignIn={handleGoogleSignIn}
          onEmailSignIn={handleEmailSignIn}
          onEmailSignUp={handleEmailSignUp}
          onResendVerification={handleResendVerification}
          onCheckVerification={handleCheckVerification}
          onContinueUnverifiedLocal={handleContinueUnverifiedLocal}
          onContinueGuest={handleContinueGuest}
          onSignOutToAuth={handleSignOut}
          onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
          onUpdateGeneratedPlan={handleUpdateGeneratedPlan}
          onCompleteGoalSetup={handleApplyScenario}
          onNotify={notify}
        />
      ) : (
        <>
          {/* Mobil Üst Çubuk */}
          <header className="lg:hidden bg-lagoon text-vanilla px-4 py-3 flex items-center justify-between sticky top-0 z-40">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blush text-lagoon flex items-center justify-center">
                <Sprout className="w-5 h-5" />
              </div>
              <span className="font-display font-bold text-sm tracking-tight whitespace-nowrap">
                Yol Haritam
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition cursor-pointer"
              aria-label="Menüyü aç"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </header>

          {/* ANA 3 SÜTUNLU BENTO KAPSAYICISI */}
          <div className="max-w-[1540px] mx-auto p-3 sm:p-5 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-screen">
        {/* SOL KENAR ÇUBUĞU */}
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-0 left-0 z-50 w-72 flex' : 'hidden lg:flex'
          } lg:col-span-3 xl:col-span-2 bg-lagoon text-vanilla rounded-r-[22px] lg:rounded-[22px] p-5 flex-col justify-between lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)]`}
        >
          <div className="space-y-5">
            {/* Profil Kartı */}
            <div className="flex flex-col items-center text-center pt-1 pb-4 border-b border-white/10">
              <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-blush via-vanilla to-sage p-0.5 mb-2.5">
                <div className="w-full h-full rounded-full bg-lagoon flex items-center justify-center text-blush font-display font-extrabold text-lg">
                  {(userProfile?.displayName || 'YH')
                    .split(' ')
                    .filter(Boolean)
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
              </div>
              <h2 className="font-display font-bold text-base text-vanilla tracking-tight">
                {userProfile?.displayName || 'Hoş Geldin'}
              </h2>
              <p className="text-[11px] text-misty mt-0.5 truncate max-w-full">
                {userProfile?.email || 'Yerel Çalışma Alanı'}
              </p>
              <p className="text-[11px] text-sage font-medium mt-1.5 flex items-center gap-1">
                {firebaseUser && firebaseUser.emailVerified ? (
                  <>
                    <Cloud className="w-3 h-3" />
                    <span>Doğrulanmış Bulut</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="w-3 h-3" />
                    <span>Yerel Hafıza</span>
                  </>
                )}
              </p>
            </div>

            {/* Navigasyon */}
            <nav className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setView('dashboard');
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl border text-xs font-display font-semibold transition cursor-pointer whitespace-nowrap ${
                  view === 'dashboard'
                    ? 'bg-blush/15 text-vanilla border-blush/30'
                    : 'border-transparent text-vanilla/75 hover:bg-white/10 hover:text-vanilla'
                }`}
              >
                <span className="flex items-center gap-3">
                  <LayoutDashboard className="w-4 h-4 text-blush" />
                  <span>Ana Pano</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 opacity-60" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setView('builder');
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl border text-xs font-display font-semibold transition cursor-pointer whitespace-nowrap ${
                  view === 'builder'
                    ? 'bg-blush/15 text-vanilla border-blush/30'
                    : 'border-transparent text-vanilla/75 hover:bg-white/10 hover:text-vanilla'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Sparkles className="w-4 h-4 text-blush" />
                  <span>Yol Haritası Oluştur</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 opacity-60" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setView('sera');
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl border text-xs font-display font-semibold transition cursor-pointer whitespace-nowrap ${
                  view === 'sera'
                    ? 'bg-blush/15 text-vanilla border-blush/30'
                    : 'border-transparent text-vanilla/75 hover:bg-white/10 hover:text-vanilla'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Flower2 className="w-4 h-4 text-sage" />
                  <span>Sera (Herbaryum)</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums text-sage">
                  {config.unlockedCount}/12
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setExportModalOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl border border-transparent text-xs font-display font-semibold text-vanilla/75 hover:bg-white/10 hover:text-vanilla transition cursor-pointer whitespace-nowrap"
              >
                <span className="flex items-center gap-3">
                  <ClipboardList className="w-4 h-4 text-misty" />
                  <span>Ajanda Dışa Aktar</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 opacity-60" />
              </button>
            </nav>
          </div>

          {/* Sol Alt: Bitki Büyüme + API Anahtarı + Sıfırla */}
          <div className="space-y-2.5 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setView('sera')}
              className="w-full text-left bg-white/5 hover:bg-white/10 rounded-2xl p-3.5 border border-white/10 transition cursor-pointer"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-display font-bold text-sage flex items-center gap-1.5">
                  <Sprout className="w-3.5 h-3.5" />
                  <span>{activePlant.name}</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums font-bold text-blush">
                  %{config.activePlantGrowth}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden mb-1.5">
                <div
                  style={{ width: `${config.activePlantGrowth}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-sage to-blush transition-all duration-300"
                />
              </div>
              <p className="text-[10px] text-misty">{stageInfo.label}</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setApiKeyModalOpen(true);
                setMobileMenuOpen(false);
              }}
              className={`w-full py-2 px-3 rounded-xl text-[11px] font-display font-semibold flex items-center justify-between gap-2 transition cursor-pointer border whitespace-nowrap ${
                apiKeyReady
                  ? 'bg-white/5 hover:bg-white/10 text-vanilla border-white/15'
                  : 'bg-blush/20 hover:bg-blush/30 text-blush border-blush/40'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>API Anahtarım</span>
              </span>
              <span className={apiKeyReady ? 'text-sage' : 'text-blush'}>
                {apiKeyReady ? 'Girildi' : 'Gerekli'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleResetLocal}
                className="py-2 px-2.5 rounded-xl bg-white/5 hover:bg-rosewood/25 text-misty hover:text-vanilla text-[11px] font-display font-semibold flex items-center justify-center gap-1 transition cursor-pointer border border-white/10 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Sıfırla</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="py-2 px-2.5 rounded-xl bg-white/5 hover:bg-white/15 text-misty hover:text-vanilla text-[11px] font-display font-semibold flex items-center justify-center gap-1 transition cursor-pointer border border-white/10 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Çıkış Yap</span>
              </button>
            </div>
          </div>
        </aside>

        {/* AKTİF GÖRÜNÜM */}
        {view === 'dashboard' && (
          <DashboardView
            user={userProfile}
            config={config}
            tasks={tasks}
            feedbackHistory={feedbackHistory}
            selectedDateKey={selectedDateKey}
            todayDateKey={todayDateKey}
            hasApiKey={apiKeyReady}
            generatingDailyTasks={generatingDailyTasks}
            onGenerateDailyTasks={() => void handleGenerateDailyTasks(selectedDateKey, false)}
            onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
            onSelectDateKey={setSelectedDateKey}
            onToggleTask={handleToggleTask}
            onAddManualTask={handleAddManualTask}
            onUpdateManualTask={handleUpdateManualTask}
            onDeleteTask={handleDeleteTask}
            onApplyAiFeedback={handleApplyAiFeedback}
            onCopyAgenda={handleCopyAgenda}
            onOpenBuilder={() => setView('builder')}
            onOpenSera={() => setView('sera')}
          />
        )}

        {view === 'builder' && (
          <BuilderView
            config={config}
            userApiKey={userApiKey}
            onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
            onApplyScenario={handleApplyScenario}
            onUpdateGeneratedPlan={handleUpdateGeneratedPlan}
            onBackToDashboard={() => setView('dashboard')}
            onNotify={notify}
          />
        )}

        {view === 'sera' && (
          <SeraView config={config} onBackToDashboard={() => setView('dashboard')} />
        )}
          </div>
        </>
      )}
    </div>
  );
}
