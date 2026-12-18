import {openTimerApp} from './services/timerLinkService';
import {useAppOpenAds} from './hooks/useAppOpenAds';
import {useTimerAccountLink} from './services/timerAccountLink';
import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, useMotionValue, useTransform } from "motion/react";
import { ScreenScope, handleScreenBack } from "./lib/screenBack";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Loader2, Timer } from "lucide-react";
import type { User } from "firebase/auth";
import {
  UserProfile,
  ScheduleItem,
  ScriptItem,
  PracticeLog,
  TodoItem
} from "./types";
import { initNotifications, syncAllNotifications } from "./services/notificationService";
import { getTodayDateString, robustFetch } from "./lib/api";
import { getKoreanMonthKey } from "./lib/usage";
import { auth, onAuthStateChanged } from "./lib/firebase";
import { authService } from "./services/authService";
import { dataSyncService } from "./services/dataSyncService";
import { purchaseService } from "./services/purchaseService";

// Screens imports
import HomeScreen from "./components/HomeScreen";
import KkorureukScreen from "./components/KkorureukScreen";
import AssessmentScreen from "./components/AssessmentScreen";
import PracticeScreen from "./components/PracticeScreen";
import StudyScreen from "./components/AiChatScreen";
import {clearChatAccountData} from './lib/chatPreferenceStorage';
import ProfileScreen from "./components/ProfileScreen";
import SettingsScreen from "./components/SettingsScreen";
import BottomNavigationBar from "./components/BottomNavigationBar";
import DefaultAvatar, { hasPhotoAvatar } from "./components/DefaultAvatar";
import LoginScreen from "./components/LoginScreen";
import EmailVerificationScreen from "./components/EmailVerificationScreen";
import TermsConsentScreen from "./components/TermsConsentScreen";
import { TERMS_VERSION } from "./components/TermsContent";

const INITIAL_USER: UserProfile = {
  name: "",
  school: "",
  schoolCode: "",
  officeCode: "",
  officeName: "",
  schoolKind: "",
  grade: "",
  classNum: "",
  goal: "",
  avatarUrl: ""
};

const INITIAL_SCHEDULES: ScheduleItem[] = [];

const INITIAL_TODOS: TodoItem[] = [];

const INITIAL_SCRIPTS: ScriptItem[] = [];

const INITIAL_PRACTICE_LOGS: PracticeLog[] = [];
const TOK_TAB_ORDER = ["home", "assessment", "practice", "study", "profile", "settings"];

function getStoredDataOwner(): string | null {
  const owner = localStorage.getItem("ttok_data_owner_uid");
  if (owner) return owner;
  try {
    // Older app versions stored the uid only in the cached profile.
    const profile = JSON.parse(localStorage.getItem("ttok_user_profile") || "null");
    return typeof profile?.uid === "string" ? profile.uid : null;
  } catch {
    return null;
  }
}

export default function App() {
  useTimerAccountLink();
  // The local UI editor may display both plans without changing Firebase or
  // RevenueCat state. Vite removes this branch from production builds.
  const planPreview = import.meta.env.DEV && new URLSearchParams(window.location.search).get("ui") === "1"
    ? (() => {
        const plan = new URLSearchParams(window.location.search).get("planPreview");
        return plan === "free" || plan === "pro" ? plan : undefined;
      })()
    : undefined;
  // undefined = still checking auth state, null = signed out, User = signed in
  const [authUser, setAuthUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setAuthUser(fbUser);
    });
    // Safety net: if Firebase Auth's initial state callback never fires (seen on some
    // WKWebView setups), don't leave the user stuck on the loading screen forever.
    const timeoutId = setTimeout(() => {
      setAuthUser(prev => (prev === undefined ? null : prev));
    }, 8000);
    return () => {
      unsubscribe();
      clearTimeout(timeoutId);
    };
  }, []);

  // Google sign-in already comes back with emailVerified: true, so this
  // only ever gates password-provider accounts. Tracked separately from
  // authUser because reloading the Firebase User object to pick up a fresh
  // emailVerified value doesn't change its reference, so React wouldn't
  // otherwise notice the update.
  const [emailVerified, setEmailVerified] = useState(true);
  useEffect(() => {
    setEmailVerified(authUser?.emailVerified ?? true);
  }, [authUser]);
  const isPasswordAccount = authUser?.providerData.some(p => p.providerId === "password") ?? false;
  const [termsGate, setTermsGate] = useState<{ uid: string; status: "checking" | "pending" | "accepted" | "error" } | null>(null);
  const [termsRetry, setTermsRetry] = useState(0);
  const consentAccepted = !!authUser && termsGate?.uid === authUser.uid && termsGate.status === "accepted";

  useEffect(() => {
    if (!authUser || (authUser.providerData.some(p => p.providerId === "password") && !emailVerified)) return;
    const uid = authUser.uid;
    let cancelled = false;
    setTermsGate({ uid, status: "checking" });
    dataSyncService.getAcceptedTermsVersion(uid).then(version => {
      if (!cancelled) setTermsGate({ uid, status: version === TERMS_VERSION ? "accepted" : "pending" });
    }).catch(error => {
      console.error("Could not load terms agreement:", error);
      if (!cancelled) setTermsGate({ uid, status: "error" });
    });
    return () => { cancelled = true; };
  }, [authUser?.uid, emailVerified, termsRetry]);

  const [tokTab, setTokTab] = useState<string>(() => new URLSearchParams(window.location.search).get("screen") === "study" ? "study" : "home");
  const [tabTransition, setTabTransition] = useState<{ from: string; to: string; direction: 1 | -1 } | null>(null);
  const tabTransitionTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (tabTransitionTimer.current !== null) window.clearTimeout(tabTransitionTimer.current);
  }, []);
  const [kkorureukTab, setKkorureukTab] = useState<string>("meal-today");
  const [serviceMode, setServiceMode] = useState<"tok" | "kkorureuk">("tok");
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const navigationHistory = useRef<Array<{ mode: "tok" | "kkorureuk"; tab: string }>>([]);
  const previousRoute = useRef({ mode: serviceMode, tab: tokTab });
  const restoringRoute = useRef(false);
  const visibleTab = serviceMode === "tok" ? tokTab : kkorureukTab;
  useEffect(() => {
    const previous = previousRoute.current;
    if (previous.mode === serviceMode && previous.tab === visibleTab) return;
    if (!restoringRoute.current) navigationHistory.current.push(previous);
    restoringRoute.current = false;
    previousRoute.current = { mode: serviceMode, tab: visibleTab };
  }, [serviceMode, visibleTab]);

  const handleBack = () => {
    if (handleScreenBack()) return;
    const previous = navigationHistory.current.pop();
    if (previous) {
      restoringRoute.current = true;
      setServiceMode(previous.mode);
      if (previous.mode === "tok") setTokTab(previous.tab);
      else setKkorureukTab(previous.tab);
    } else {
      setServiceMode("tok");
      setTokTab("home");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Keep Android's system Back navigation even though the header has no Back button.
  // The ref keeps the native listener current across renders.
  const nativeBack = useRef<() => void>(() => {});
  nativeBack.current = () => {
    if (authUser === undefined) return;
    if (authUser === null || (isPasswordAccount && !emailVerified)) {
      handleScreenBack();
      return;
    }
    if (!consentAccepted) return;
    handleBack();
  };
  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    let disposed = false;
    let removeListener: (() => Promise<void>) | undefined;
    void CapacitorApp.addListener("backButton", () => nativeBack.current())
      .then(handle => {
        if (disposed) void handle.remove();
        else removeListener = () => handle.remove();
      })
      .catch(error => console.error("Android Back listener failed:", error));
    return () => {
      disposed = true;
      if (removeListener) void removeListener();
    };
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    let removeListener: (() => Promise<void>) | undefined;
    const openHome = (url: string) => {
      if (url !== "ttok://home") return;
      setServiceMode("tok");
      setTokTab("home");
      setTabTransition(null);
    };
    void CapacitorApp.getLaunchUrl().then(result => {
      if (!disposed && result?.url) openHome(result.url);
    }).catch(error => console.warn("Launch URL check failed:", error));
    void CapacitorApp.addListener("appUrlOpen", ({ url }) => openHome(url))
      .then(handle => {
        if (disposed) void handle.remove();
        else removeListener = () => handle.remove();
      })
      .catch(error => console.warn("App link listener failed:", error));
    return () => { disposed = true; if (removeListener) void removeListener(); };
  }, []);


  // Deep navigation sub-states
  const [assessmentMode, setAssessmentMode] = useState<"list" | "direct" | "photo" | "planner">("list");
  const [practiceSubTab, setPracticeSubTab] = useState<"script" | "practice">("script");
  const [studyHelperMode, setStudyHelperMode] = useState<"summary" | "quiz" | "note" | "question" | "photo">("summary");

  // Core state modules initialized from localStorage with robust fallback
  const [user, setUser] = useState<UserProfile>(() => {
    const saved = localStorage.getItem("ttok_user_profile");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Local storage user parse failed:", e);
      }
    }
    return INITIAL_USER;
  });

  const [schedules, setSchedules] = useState<ScheduleItem[]>(() => {
    const saved = localStorage.getItem("ttok_schedules");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Local storage schedules parse failed:", e);
      }
    }
    return INITIAL_SCHEDULES;
  });

  const [todos, setTodos] = useState<TodoItem[]>(() => {
    const saved = localStorage.getItem("ttok_todos");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Local storage todos parse failed:", e);
      }
    }
    return INITIAL_TODOS;
  });

  const [scripts, setScripts] = useState<ScriptItem[]>(() => {
    const saved = localStorage.getItem("ttok_scripts");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Local storage scripts parse failed:", e);
      }
    }
    return INITIAL_SCRIPTS;
  });

  const [practiceLogs, setPracticeLogs] = useState<PracticeLog[]>(() => {
    const saved = localStorage.getItem("ttok_practice_logs");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Local storage practice logs parse failed:", e);
      }
    }
    return INITIAL_PRACTICE_LOGS;
  });

  // Sync state modifications to localStorage
  useEffect(() => {
    localStorage.setItem("ttok_user_profile", JSON.stringify(user));
  }, [user]);

  useEffect(() => {
    localStorage.setItem("ttok_schedules", JSON.stringify(schedules));
  }, [schedules]);

  useEffect(() => {
    localStorage.setItem("ttok_todos", JSON.stringify(todos));
  }, [todos]);

  useEffect(() => {
    localStorage.setItem("ttok_scripts", JSON.stringify(scripts));
  }, [scripts]);

  useEffect(() => {
    localStorage.setItem("ttok_practice_logs", JSON.stringify(practiceLogs));
  }, [practiceLogs]);

  // Refs so the cloud-sync effect below can read "current" local state without
  // depending on it directly (which would tear down and rebuild the Firestore
  // listeners on every single edit).
  const schedulesRef = useRef(schedules);
  const todosRef = useRef(todos);
  const scriptsRef = useRef(scripts);
  const practiceLogsRef = useRef(practiceLogs);
  const [activeDataOwner, setActiveDataOwner] = useState<string | null>(getStoredDataOwner);
  const [profileLoadedUid, setProfileLoadedUid] = useState<string | null>(null);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [profileRetry, setProfileRetry] = useState(0);
  useAppOpenAds(!!authUser&&consentAccepted&&profileLoadedUid!==authUser.uid,authUser?.uid);
  const schedulesOwnerRef = useRef<string | null>(null);
  const todosOwnerRef = useRef<string | null>(null);
  const failedWrites = useRef(new Map<string, { uid: string; write: () => Promise<void> }>());
  const writeChains = useRef(new Map<string, Promise<void>>());
  const [syncError, setSyncError] = useState(false);
  const persistWrite = (uid: string, key: string, write: () => Promise<void>): Promise<boolean> => {
    const pending = { uid, write };
    failedWrites.current.set(key, pending);
    const chainKey = `${uid}/${key}`;
    const previous = writeChains.current.get(chainKey) ?? Promise.resolve();
    const attempt = previous.catch(() => {}).then(write);
    writeChains.current.set(chainKey, attempt);
    void attempt.finally(() => {
      if (writeChains.current.get(chainKey) === attempt) writeChains.current.delete(chainKey);
    }).catch(() => {});
    return attempt.then(() => {
      if (failedWrites.current.get(key) === pending) {
        failedWrites.current.delete(key);
        if (failedWrites.current.size === 0) setSyncError(false);
      }
      return true;
    }).catch(error => {
      console.error(`[Sync] ${key} could not be saved:`, error);
      if (failedWrites.current.get(key) === pending) setSyncError(true);
      return false;
    });
  };
  const retrySync = async () => {
    if (failedWrites.current.size === 0) {
      setSyncError(false);
      setProfileRetry(value => value + 1);
      return;
    }
    await Promise.all([...failedWrites.current.entries()]
      .filter(([, pending]) => pending.uid === authUser?.uid)
      .map(([key, pending]) => persistWrite(pending.uid, key, pending.write)));
  };
  useEffect(() => { schedulesRef.current = schedules; }, [schedules]);
  useEffect(() => { todosRef.current = todos; }, [todos]);
  useEffect(() => { scriptsRef.current = scripts; }, [scripts]);
  useEffect(() => { practiceLogsRef.current = practiceLogs; }, [practiceLogs]);

  // Identifies this user to RevenueCat as app_user_id, so a purchase maps
  // back to the right users/{uid} doc when the subscription webhook fires.
  useEffect(() => {
    if (authUser?.uid && consentAccepted) purchaseService.configure(authUser.uid);
  }, [authUser?.uid, consentAccepted]);

  // Fetch authoritative usage and subscription status when signing in or
  // returning to the app. Check the Korean calendar month while the app stays
  // open too, so the counter visibly resets at midnight without an AI call.
  useEffect(() => {
    if (!authUser?.uid || !consentAccepted) return;
    const uid = authUser.uid;
    let active = true;
    let shownMonth = getKoreanMonthKey();
    const refreshUsage = async () => {
      try {
        const response = await robustFetch("/api/usage/status");
        if (!response.ok) throw new Error(`Usage status ${response.status}`);
        const status = await response.json() as {
          month: string; used: number; isPremium: boolean; migrationRequired?:boolean; quota?: UserProfile["aiQuota"]; credits?: UserProfile["aiCredits"];
        };
        if (active) {
          shownMonth = status.month;
          setUser(prev => ({ ...prev, uid, aiUsageMonth: status.month,
            aiUsageCount: status.used, isPremium: status.isPremium, aiQuota: status.quota, aiCredits: status.credits,creditMigrationRequired:status.migrationRequired }));
        }
      } catch (error) {
        console.warn("[Usage] Could not refresh account status:", error);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshUsage();
    };
    const onFocus = () => { void refreshUsage(); };
    void refreshUsage();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("ttok:usage-updated", refreshUsage);
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(() => {
      if (getKoreanMonthKey() !== shownMonth) void refreshUsage();
    }, 60_000);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("ttok:usage-updated", refreshUsage);
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [authUser?.uid, consentAccepted]);

  // Cloud sync: once signed in, upload any local-only data (first login on this
  // device only - skipped if the cloud side already has data), then keep local
  // state live-mirrored to Firestore for cross-device sync.
  useEffect(() => {
    if (!authUser || !consentAccepted) return;
    const uid = authUser.uid;
    let cancelled = false;
    const unsubscribers: Array<() => void> = [];
    for (const [key, pending] of failedWrites.current) {
      if (pending.uid !== uid) failedWrites.current.delete(key);
    }
    setSyncError(failedWrites.current.size > 0);
    setProfileLoadedUid(null);
    setProfileLoadError(null);
    schedulesOwnerRef.current = null;
    todosOwnerRef.current = null;

    // The old localStorage keys were shared by every account on this device.
    // Only migrate them if they belong to this user; otherwise a new account
    // could receive the previous account's private data.
    const cachedOwner = getStoredDataOwner();
    if (cachedOwner !== uid) {
      // Clear persistent data before assigning the new owner. An app restart
      // between these writes must not make old data appear to belong to uid.
      localStorage.setItem("ttok_user_profile", JSON.stringify({ ...INITIAL_USER, uid }));
      for (const key of ["ttok_schedules", "ttok_todos", "ttok_scripts", "ttok_practice_logs"]) {
        localStorage.setItem(key, "[]");
      }
      schedulesRef.current = [];
      todosRef.current = [];
      scriptsRef.current = [];
      practiceLogsRef.current = [];
      setUser({ ...INITIAL_USER, uid });
      setSchedules([]);
      setTodos([]);
      setScripts([]);
      setPracticeLogs([]);
    }
    localStorage.setItem("ttok_data_owner_uid", uid);
    setActiveDataOwner(uid);

    // A failed migration of one collection must not block every other
    // listener. In particular, exam schedules must still sync when a script
    // or practice-log migration encounters a transient Firestore error.
    unsubscribers.push(dataSyncService.subscribeToProfile(uid, (data) => {
      if (cancelled) return;
      if (data) setUser(prev => ({ ...prev, ...data, uid }));
      setProfileLoadedUid(uid);
    }, () => { if (!cancelled) setProfileLoadError(uid); }));

    const startCollectionSync = (name: string, migrate: () => Promise<void>, subscribe: () => () => void) => {
      void migrate().then(() => {
        if (!cancelled) unsubscribers.push(subscribe());
      }).catch(error => {
        console.error(`[Sync] ${name} migration failed:`, error);
        if (!cancelled) setSyncError(true);
      });
    };
    startCollectionSync("schedules", () => dataSyncService.migrateSchedulesIfEmpty(uid, schedulesRef.current),
      () => dataSyncService.subscribeToSchedules(uid, items => {
        if (cancelled) return;
        schedulesOwnerRef.current = uid;
        setSchedules(items);
      }, () => { if (!cancelled) setSyncError(true); }));
    startCollectionSync("todos", () => dataSyncService.migrateTodosIfEmpty(uid, todosRef.current),
      () => dataSyncService.subscribeToTodos(uid, items => {
        if (cancelled) return;
        todosOwnerRef.current = uid;
        setTodos(items);
      }, () => { if (!cancelled) setSyncError(true); }));
    startCollectionSync("scripts", () => dataSyncService.migrateScriptsIfEmpty(uid, scriptsRef.current),
      () => dataSyncService.subscribeToScripts(uid, items => { if (!cancelled) setScripts(items); },
        () => { if (!cancelled) setSyncError(true); }));
    startCollectionSync("practiceLogs", () => dataSyncService.migratePracticeLogsIfEmpty(uid, practiceLogsRef.current),
      () => dataSyncService.subscribeToPracticeLogs(uid, items => { if (!cancelled) setPracticeLogs(items); },
        () => { if (!cancelled) setSyncError(true); }));

    return () => {
      cancelled = true;
      schedulesOwnerRef.current = null;
      todosOwnerRef.current = null;
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [authUser?.uid, consentAccepted, profileRetry]);

  // Initialize device-specific native local notification listeners on mount
  useEffect(() => {
    initNotifications((extra) => {
      if (extra) {
        if (extra.serviceMode) {
          setServiceMode(extra.serviceMode);
          if (extra.serviceMode === "kkorureuk" && extra.tab) {
            setKkorureukTab(extra.tab);
          }
        } else if (extra.tab) {
          setServiceMode("tok");
          setTokTab(extra.tab);
        }
      }
    });
  }, []);

  // Synchronize scheduled notifications whenever schedules list or user profile changes
  useEffect(() => {
    syncAllNotifications(schedules);
  }, [schedules, user]);

  // Sync dark mode styles on DOM root element
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [darkMode]);

  const handleToggleDarkMode = () => setDarkMode(!darkMode);

  const [autoDeleteExpired, setAutoDeleteExpired] = useState<boolean>(() => {
    return localStorage.getItem("ttok_auto_delete_expired") === "true";
  });
  const [today, setToday] = useState(getTodayDateString);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(getTodayDateString()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const handleToggleAutoDeleteExpired = () => {
    const newVal = !autoDeleteExpired;
    setAutoDeleteExpired(newVal);
    localStorage.setItem("ttok_auto_delete_expired", String(newVal));
  };

  // Automatically purge expired schedules and todos if the feature is enabled
  useEffect(() => {
    if (autoDeleteExpired && authUser && consentAccepted) {
      const expiredSchedules = schedulesOwnerRef.current === authUser.uid
        ? schedules.filter(s => s.date && s.date < today) : [];
      const expiredTodos = todosOwnerRef.current === authUser.uid
        ? todos.filter(t => t.dueDate && t.dueDate < today) : [];
      if (expiredSchedules.length) {
        setSchedules(prev => prev.filter(s => !s.date || s.date >= today));
        expiredSchedules.forEach(s => { void persistWrite(authUser.uid, `schedules/${s.id}`, () => dataSyncService.deleteSchedule(authUser.uid, s.id)); });
      }
      if (expiredTodos.length) {
        setTodos(prev => prev.filter(t => !t.dueDate || t.dueDate >= today));
        expiredTodos.forEach(t => { void persistWrite(authUser.uid, `todos/${t.id}`, () => dataSyncService.deleteTodo(authUser.uid, t.id)); });
      }
    }
  }, [autoDeleteExpired, schedules, todos, authUser?.uid, consentAccepted, today]);

  const handleLogout = async () => {
    try {
      await authService.logout();
    } catch (e) {
      console.error("Sign out failed:", e);
      return;
    }
    navigationHistory.current = [];
    previousRoute.current = { mode: "tok", tab: "home" };
    restoringRoute.current = false;
    setServiceMode("tok");
    setTokTab("home");
    // Clear local state/refs so that if a different account signs in on this
    // same device, the cloud-sync effect's migrate-if-empty step doesn't read
    // stale refs still holding the previous user's data and upload it into
    // the new account.
    setUser(INITIAL_USER);
    setSchedules(INITIAL_SCHEDULES);
    setTodos(INITIAL_TODOS);
    setScripts(INITIAL_SCRIPTS);
    setPracticeLogs(INITIAL_PRACTICE_LOGS);
    schedulesRef.current = [];
    todosRef.current = [];
    scriptsRef.current = [];
    practiceLogsRef.current = [];
    schedulesOwnerRef.current = null;
    todosOwnerRef.current = null;
    failedWrites.current.clear();
    writeChains.current.clear();
    setSyncError(false);
    // onAuthStateChanged will flip authUser to null and return to LoginScreen
  };

  const handleDeleteAccount = async () => {
    const deletingUid=auth.currentUser?.uid;
    const response = await robustFetch("/api/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation: "DELETE" }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(typeof data.error === "string" ? data.error : "계정을 삭제하지 못했어요.");
    }
    await handleLogout();
    if(deletingUid) {
      clearChatAccountData(localStorage,deletingUid);
    }
    for (const key of ["ttok_user_profile", "ttok_schedules", "ttok_todos", "ttok_scripts",
      "ttok_practice_logs", "ttok_data_owner_uid", "ttok_onboarding_complete"]) {
      localStorage.removeItem(key);
    }
  };

  const handleLoginSuccess = (profile: UserProfile) => {
    setUser(prev => ({ ...prev, ...profile }));
  };

  const handleUpdateUser = (updated: UserProfile) => {
    setUser(updated);
    return authUser
      ? persistWrite(authUser.uid, "profile", () => dataSyncService.saveProfile(authUser.uid, updated))
      : Promise.resolve(false);
  };

  const handleResetData = () => {
    localStorage.removeItem("ttok_user_profile");
    localStorage.removeItem("ttok_schedules");
    localStorage.removeItem("ttok_todos");
    localStorage.removeItem("ttok_scripts");
    localStorage.removeItem("ttok_practice_logs");

    setUser(INITIAL_USER);
    setSchedules(INITIAL_SCHEDULES);
    setTodos(INITIAL_TODOS);
    setScripts(INITIAL_SCRIPTS);
    setPracticeLogs(INITIAL_PRACTICE_LOGS);
    setTokTab("home");
    setKkorureukTab("meal-today");
    setServiceMode("tok");

    if (authUser) {
      failedWrites.current.clear();
      void persistWrite(authUser.uid, "profile", () => dataSyncService.saveProfile(authUser.uid, INITIAL_USER));
      void persistWrite(authUser.uid, "reset", () => dataSyncService.clearAllUserData(authUser.uid));
    }
  };

  const handleAddSchedule = (newSchedule: Omit<ScheduleItem, "id">) => {
    const id = "sc_" + Date.now();
    const item = { ...newSchedule, id };
    setSchedules(prev => [...prev, item]);
    if (authUser) void persistWrite(authUser.uid, `schedules/${id}`, () => dataSyncService.saveSchedule(authUser.uid, item));
  };

  const handleDeleteSchedule = (id: string) => {
    setSchedules(prev => prev.filter(s => s.id !== id));
    if (authUser) void persistWrite(authUser.uid, `schedules/${id}`, () => dataSyncService.deleteSchedule(authUser.uid, id));
  };

  const handleUpdateSchedule = (updated: ScheduleItem) => {
    setSchedules(prev => prev.map(s => s.id === updated.id ? updated : s));
    if (authUser) void persistWrite(authUser.uid, `schedules/${updated.id}`, () => dataSyncService.saveSchedule(authUser.uid, updated));
  };

  const handleToggleTodo = (id: string) => {
    const target = todos.find(t => t.id === id);
    if (!target) return;
    const updated = { ...target, completed: !target.completed };
    setTodos(prev => prev.map(t => t.id === id ? updated : t));
    if (authUser) void persistWrite(authUser.uid, `todos/${updated.id}`, () => dataSyncService.saveTodo(authUser.uid, updated));
  };

  const handleAddTodo = (text: string, category: "homework" | "general" | "exam" | "assessment", dueDate?: string) => {
    const safeCategory = category === "assessment" ? "assessment" : category === "exam" ? "exam" : "homework";
    const id = "td_" + Date.now();
    const item: TodoItem = {
      id,
      text,
      completed: false,
      dueDate: dueDate || getTodayDateString(),
      category: safeCategory
    };
    setTodos(prev => [...prev, item]);
    if (authUser) void persistWrite(authUser.uid, `todos/${id}`, () => dataSyncService.saveTodo(authUser.uid, item));
  };

  const handleDeleteTodo = (id: string) => {
    setTodos(prev => prev.filter(t => t.id !== id));
    if (authUser) void persistWrite(authUser.uid, `todos/${id}`, () => dataSyncService.deleteTodo(authUser.uid, id));
  };

  const handleAddScript = (script: ScriptItem) => {
    setScripts(prev => [...prev, script]);
    if (authUser) void persistWrite(authUser.uid, `scripts/${script.id}`, () => dataSyncService.saveScript(authUser.uid, script));
  };

  const handleDeleteScript = (id: string) => {
    setScripts(prev => prev.filter(s => s.id !== id));
    if (authUser) void persistWrite(authUser.uid, `scripts/${id}`, () => dataSyncService.deleteScript(authUser.uid, id));
  };

  const handleUpdateScript = (updated: ScriptItem) => {
    setScripts(prev => prev.map(s => s.id === updated.id ? updated : s));
    if (authUser) void persistWrite(authUser.uid, `scripts/${updated.id}`, () => dataSyncService.saveScript(authUser.uid, updated));
  };

  const handleAddPracticeLog = (newLog: Omit<PracticeLog, "id" | "date">) => {
    const id = "pr_" + Date.now();
    const item = { ...newLog, id, date: getTodayDateString() };
    setPracticeLogs(prev => [...prev, item]);
    if (authUser) void persistWrite(authUser.uid, `practiceLogs/${id}`, () => dataSyncService.savePracticeLog(authUser.uid, item));
  };

  const currentActiveTab = serviceMode === "tok" ? tokTab : kkorureukTab;
  const selectTokTab = (nextTab: string) => {
    if (nextTab === tokTab) return;
    if (tabTransitionTimer.current !== null) window.clearTimeout(tabTransitionTimer.current);
    const fromIndex = TOK_TAB_ORDER.indexOf(tokTab);
    const toIndex = TOK_TAB_ORDER.indexOf(nextTab);
    setTabTransition(fromIndex < 0 || toIndex < 0 ? null : {
      from: tokTab,
      to: nextTab,
      direction: toIndex > fromIndex ? 1 : -1,
    });
    setTokTab(nextTab);
    tabTransitionTimer.current = window.setTimeout(() => {
      setTabTransition(null);
      tabTransitionTimer.current = null;
    }, 340);
  };
  const setCurrentActiveTab = (tab: string, params?: {
    assessmentMode?: "list" | "direct" | "photo" | "planner";
    practiceSubTab?: "script" | "practice";
    studySubTab?: "helper" | "planner";
    studyHelperMode?: "summary" | "quiz" | "note" | "question" | "photo";
  }) => {
    if (serviceMode === "tok") {
      // Saved shortcuts from older versions still point to the Study planner.
      if (tab === "study" && params?.studySubTab === "planner") {
        setAssessmentMode("planner");
        selectTokTab("assessment");
        return;
      }
      if (params) {
        if (params.assessmentMode) setAssessmentMode(params.assessmentMode);
        if (params.practiceSubTab) setPracticeSubTab(params.practiceSubTab);
      }
      if (tab === "study") setStudyHelperMode(params?.studyHelperMode === "question" ? "summary" : params?.studyHelperMode ?? "summary");
      selectTokTab(tab);
    } else {
      setKkorureukTab(tab);
    }
  };
  const tabPanelProps = (tab: string) => {
    const active = tokTab === tab;
    const entering = tabTransition?.to === tab;
    const direction = tabTransition?.direction === 1 ? "right" : "left";
    return {
      active,
      // Hidden tabs stay mounted, but only the destination is painted. Keeping
      // the outgoing panel visible made its text overlap the incoming screen.
      visible: active,
      className: entering ? `tab-panel-enter-${direction}` : "",
    };
  };


  // Still resolving the initial auth state on app startup
  if (authUser === undefined) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${
        darkMode ? "bg-slate-950" : "bg-slate-50"
      }`}>
        <Loader2 className={`w-8 h-8 animate-spin ${darkMode ? "text-blue-400" : "text-brand"}`} />
      </div>
    );
  }

  // Not signed in - show the login screen
  if (authUser === null) {
    return <LoginScreen onLogin={handleLoginSuccess} darkMode={darkMode} />;
  }

  // Signed in with email/password but hasn't clicked the verification link yet
  if (isPasswordAccount && !emailVerified) {
    return (
      <EmailVerificationScreen
        email={authUser?.email}
        darkMode={darkMode}
        onVerified={() => setEmailVerified(true)}
        onLogout={handleLogout}
      />
    );
  }

  if (!consentAccepted) {
    if (termsGate?.uid === authUser.uid && termsGate.status === "pending") {
      return <TermsConsentScreen key={authUser.uid} darkMode={darkMode} onLogout={handleLogout} onAgree={async () => {
        await dataSyncService.acceptTerms(authUser.uid, TERMS_VERSION);
        setTermsGate({ uid: authUser.uid, status: "accepted" });
      }} />;
    }
    if (termsGate?.uid === authUser.uid && termsGate.status === "error") {
      return <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p>이용약관을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.</p>
        <button data-ui="gate-terms-retry" type="button" onClick={() => setTermsRetry(value => value + 1)} className="px-5 py-2 rounded-xl bg-brand text-white">다시 시도</button>
        <button data-ui="gate-logout" type="button" onClick={handleLogout} className="text-sm text-slate-500 underline">로그아웃</button>
      </div>;
    }
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-brand" /></div>;
  }

  if (profileLoadError === authUser.uid) {
    return <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
      <p>프로필을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>
      <button type="button" onClick={() => setProfileRetry(value => value + 1)} className="px-5 py-2 rounded-xl bg-brand text-white">다시 시도</button>
      <button type="button" onClick={handleLogout} className="text-sm text-slate-500 underline">로그아웃</button>
    </div>;
  }
  if (activeDataOwner !== authUser.uid || profileLoadedUid !== authUser.uid) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-brand" /></div>;
  }

  if (!user.name?.trim() || !user.school?.trim() || !user.grade || !user.classNum) {
    return <div className={`min-h-screen px-4 pt-6 safe-top ${darkMode ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-800"}`}>
      <ProfileScreen key={authUser.uid} user={user} onUpdateUser={handleUpdateUser} darkMode={darkMode} isActive isOnboarding />
    </div>;
  }

  return (
    <div className={`min-h-screen transition-colors duration-300 ${
      darkMode ? "bg-slate-950 text-slate-100" : "bg-slate-50/50 text-slate-800"
    }`}>

      {syncError && (
        <div role="alert" className="fixed left-3 right-3 top-20 z-[100] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800 shadow-lg">
          <span>일부 변경사항을 클라우드에 저장하지 못했어요. 연결을 확인해 주세요.</span>
          <button type="button" onClick={() => { void retrySync(); }} className="shrink-0 rounded-xl bg-rose-700 px-3 py-2 text-white">다시 시도</button>
        </div>
      )}

      {/* Header Bar with Service Switcher enclosed in a beautiful Blue Box */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md safe-top ${
        darkMode ? "bg-slate-950/80 border-slate-900" : "bg-white/80 border-slate-100"
      }`}>
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-3 flex justify-between items-center">
          <div className="flex min-w-0 items-center gap-2">
            {/* 파란색 네모로 둘러싸인 '똑 | 꼬르륵' 큰 글씨 서비스 전환 메뉴 */}
            <div className="border-2 border-brand/80 dark:border-blue-500/80 rounded-2xl p-0.5 bg-brand/5 dark:bg-blue-500/5 flex items-center gap-0.5 select-none shadow-sm">
              <button data-ui="header-mode-tok"
                onClick={() => { setTokTab("home"); setServiceMode("tok"); setTabTransition(null); }}
                className={`px-2 sm:px-5 py-1 sm:py-1.5 text-base sm:text-lg md:text-xl font-black rounded-xl transition-all duration-150 cursor-pointer ${
                  serviceMode === "tok"
                    ? "bg-brand text-white shadow-md shadow-brand/15"
                    : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-400"
                }`}
              >
                똑
              </button>
              <button data-ui="header-mode-kkorureuk"
                onClick={() => { setKkorureukTab("meal-today"); setServiceMode("kkorureuk"); setTabTransition(null); }}
                className={`px-2 sm:px-5 py-1 sm:py-1.5 text-base sm:text-lg md:text-xl font-black rounded-xl transition-all duration-150 cursor-pointer ${
                  serviceMode === "kkorureuk"
                    ? "bg-brand text-white shadow-md shadow-brand/15"
                    : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-400"
                }`}
              >
                꼬르륵
              </button>
            </div>
            <button
              type="button"
              data-ui="header-timer"
              aria-label="똑타임 열기"
              title="똑타임"
              onClick={() => { void openTimerApp().then(opened => { if (!opened) window.alert("똑타임을 열지 못했어요."); }); }}
              className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 flex items-center justify-center rounded-2xl border border-brand/20 bg-white/65 text-brand shadow-sm backdrop-blur-xl transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-slate-800/65 dark:border-blue-400/25 dark:text-blue-400"
            >
              <Timer size={21} aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-[11px] sm:text-xs font-bold text-slate-400 dark:text-slate-500 hidden min-[400px]:block max-w-[90px] sm:max-w-none truncate">
              {user.school ? `${user.school} ${user.grade || "1"}학년` : "프로필 미설정"}
            </span>
            <button
              data-ui="header-profile"
              type="button"
              onClick={() => {
                if (serviceMode === "tok") selectTokTab("profile");
                else {
                  setTabTransition(null);
                  setTokTab("profile");
                  setServiceMode("tok");
                }
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              aria-label="프로필 열기"
              aria-current={serviceMode === "tok" && tokTab === "profile" ? "page" : undefined}
              title="프로필"
              className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <span className={`w-8 h-8 sm:w-9 sm:h-9 bg-brand-light dark:bg-brand/10 border rounded-full overflow-hidden flex items-center justify-center ${serviceMode === "tok" && tokTab === "profile" ? "border-brand ring-2 ring-brand/25" : "border-brand/5"}`}>
                {hasPhotoAvatar(user.avatarUrl) ? (
                  <img
                    src={user.avatarUrl}
                    alt=""
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <DefaultAvatar />
                )}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Primary tab views - Immediately rendered for snappy transitions */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:pt-6 relative">
        
        {serviceMode === "tok" ? (
          <div className={`w-full relative ${tabTransition ? "tab-stage-animating" : ""}`}>
            {/* All tabs stay mounted (hidden via CSS, not unmounted) so an
                in-flight AI request and its result survive the user
                switching tabs or backgrounding the app mid-request - see
                usageService "increments but never shows a result" bug. */}
            <ScreenScope {...tabPanelProps("home")}>
              <HomeScreen
                user={user}
                planPreview={planPreview}
                todos={todos}
                schedules={schedules}
                onToggleTodo={handleToggleTodo}
                onAddTodo={handleAddTodo}
                onDeleteTodo={handleDeleteTodo}
                darkMode={darkMode}
                onChangeTab={setCurrentActiveTab}
                onAddSchedule={handleAddSchedule}
                onDeleteSchedule={handleDeleteSchedule}
                onUpdateSchedule={handleUpdateSchedule}
              />
            </ScreenScope>

            <ScreenScope {...tabPanelProps("assessment")}>
              <AssessmentScreen
                schedules={schedules}
                onAddSchedule={handleAddSchedule}
                onAddTodo={handleAddTodo}
                onDeleteSchedule={handleDeleteSchedule}
                onUpdateSchedule={handleUpdateSchedule}
                darkMode={darkMode}
                initialMode={assessmentMode}
              />
            </ScreenScope>

            <ScreenScope {...tabPanelProps("practice")}>
              <PracticeScreen
                user={user}
                scripts={scripts}
                onAddScript={handleAddScript}
                onDeleteScript={handleDeleteScript}
                onUpdateScript={handleUpdateScript}
                practiceLogs={practiceLogs}
                onAddPracticeLog={handleAddPracticeLog}
                darkMode={darkMode}
                initialSubTab={practiceSubTab}
                isActive={tokTab === "practice"}
              />
            </ScreenScope>

            <ScreenScope {...tabPanelProps("study")}>
              <StudyScreen
                darkMode={darkMode}
                isActive={tokTab === "study"}
                initialHelperMode={studyHelperMode}
                schedules={schedules}
                todos={todos}
              />
            </ScreenScope>

            <ScreenScope {...tabPanelProps("profile")}>
              <ProfileScreen
                user={user}
                onUpdateUser={handleUpdateUser}
                darkMode={darkMode}
                isActive={tokTab === "profile"}
              />
            </ScreenScope>

            <ScreenScope {...tabPanelProps("settings")}>
              <SettingsScreen
                darkMode={darkMode}
                planPreview={planPreview}
                onToggleDarkMode={handleToggleDarkMode}
                onLogout={handleLogout}
                onDeleteAccount={handleDeleteAccount}
                onResetData={handleResetData}
                user={user}
                onUpdateUser={handleUpdateUser}
                autoDeleteExpired={autoDeleteExpired}
                onToggleAutoDeleteExpired={handleToggleAutoDeleteExpired}
                onSyncNotifications={() => syncAllNotifications(schedules)}
              />
            </ScreenScope>
          </div>
        ) : (
          <div className="w-full animate-fade-in">
            <KkorureukScreen 
              user={user}
              onUpdateUser={handleUpdateUser}
              darkMode={darkMode}
              activeTab={kkorureukTab}
            />
          </div>
        )}

      </main>

      {/* Global Bottom Navigation */}
      <BottomNavigationBar 
        currentTab={currentActiveTab} 
        onChangeTab={setCurrentActiveTab} 
        darkMode={darkMode} 
        serviceMode={serviceMode}
      />

    </div>
  );
}
