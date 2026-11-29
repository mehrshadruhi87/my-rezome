import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { User as SupabaseAuthUser } from "@supabase/supabase-js";
import type { CategoryItem, PlatformSettings, PublicUser } from "../types";
import { apiRequest } from "../lib/api";
import { supabase } from "../lib/supabase";
import {
  isPasswordRecoveryUrl,
  mapSupabaseAuthUserToPublicUser,
  translateSupabaseAuthError,
  validateAuthEmail,
  validateAuthPassword,
} from "../lib/supabaseAuth";
import {
  fetchSupabaseInstructorByUserOrEmail,
  fetchSupabaseUserByEmail,
  fetchSupabaseUserById,
  insertSupabaseUser,
  normalizeEnrolledCourses,
  resolveInstructorApprovalState,
} from "../lib/supabaseStore";
import {
  extractSiteSettingsPayload,
  fetchSupabaseSiteSettings,
} from "../lib/supabaseAdminSync";
import {
  readCachedAppSessionUser,
  readCachedPlatformSettings,
  recordInstructorApplicationForSupabaseUser,
  setActiveAppSessionUser,
  syncSupabaseAuthSessionToLocalStore,
} from "../lib/localBackend";
import {
  applyPlatformSettingsToDocument,
  mergePlatformSettings,
} from "../utils/themeSettings";
import {
  applyUserPreferencesToDocument,
  loadUserPreferences,
} from "../utils/userPreferences";
import { subscribeCodeAcademyRealtime } from "../lib/supabaseRealtime";
import {
  CODEACADEMY_REALTIME_EVENT,
  type RealtimeSyncEventDetail,
} from "../lib/realtimeSync";
import {
  BANNED_ACCOUNT_MESSAGE,
  isUserBannedRecord,
  matchesUserIdentity,
} from "../lib/accessControl";
import { toast } from "sonner";

interface AuthContextValue {
  user: PublicUser | null;
  categories: CategoryItem[];
  enrolledCourseIds: string[];
  settings: PlatformSettings;
  isAuthLoading: boolean;
  loading: boolean;
  isPasswordRecoveryOpen: boolean;
  closePasswordRecovery: () => void;
  refreshBootstrap: () => Promise<void>;
  refreshAuthUser: () => Promise<PublicUser | null>;
  login: (email: string, password: string) => Promise<PublicUser>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<PublicUser>;
  registerInstructor: (payload: {
    name: string;
    email: string;
    phone?: string;
    specialty: string;
    bio?: string;
    password: string;
  }) => Promise<PublicUser>;
  sendPasswordResetEmail: (email: string) => Promise<void>;
  updateUserPassword: (newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: PublicUser | null) => void;
  previewSettings: (next: PlatformSettings, forcePreview?: boolean) => void;
  updateSettingsState: (next: PlatformSettings) => void;
}

function arePublicUsersEqual(
  a: PublicUser | null,
  b: PublicUser | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.email === b.email &&
    a.role === b.role &&
    (a.phone ?? null) === (b.phone ?? null) &&
    (a.bio ?? null) === (b.bio ?? null) &&
    (a.avatarUrl ?? null) === (b.avatarUrl ?? null) &&
    (a.instructorStatus ?? null) === (b.instructorStatus ?? null) &&
    Boolean(a.isActive ?? true) === Boolean(b.isActive ?? true) &&
    Boolean(a.isBanned ?? false) === Boolean(b.isBanned ?? false)
  );
}

function areStringArraysEqual(a: string[], b: string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const initialCached = useMemo(() => readCachedAppSessionUser(), []);
  const [user, setUserRaw] = useState<PublicUser | null>(
    () => initialCached?.user ?? null
  );
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [enrolledCourseIds, setEnrolledCourseIdsRaw] = useState<string[]>(
    () => initialCached?.enrolledCourseIds ?? []
  );
  const [settings, setSettings] = useState<PlatformSettings>(() =>
    readCachedPlatformSettings()
  );
  const [isAuthLoading, setIsAuthLoading] = useState(!initialCached?.user);
  const [isPasswordRecoveryOpen, setIsPasswordRecoveryOpen] = useState(false);

  const userRef = useRef<PublicUser | null>(user);
  userRef.current = user;
  const recoveryDismissedRef = useRef(false);
  const lastLiveSettingsAtRef = useRef(0);
  const forcePreviewRef = useRef(false);
  const lastBanToastAtRef = useRef(0);

  // Keep localBackend's active app session synced with React state
  useEffect(() => {
    setActiveAppSessionUser(user);
  }, [user]);

  const setUser = useCallback((next: PublicUser | null) => {
    setActiveAppSessionUser(next);
    setUserRaw((prev) => (arePublicUsersEqual(prev, next) ? prev : next));
  }, []);

  const setEnrolledCourseIds = useCallback((next: string[]) => {
    setEnrolledCourseIdsRaw((prev) =>
      areStringArraysEqual(prev, next) ? prev : next
    );
  }, []);

  useEffect(() => {
    const forcePreview = forcePreviewRef.current;
    forcePreviewRef.current = false;
    applyPlatformSettingsToDocument(settings, { forcePreview });
    if (!forcePreview) {
      applyUserPreferencesToDocument(loadUserPreferences(), {
        respectAdminPalette: true,
      });
    }
  }, [settings]);

  const forceSignOutBannedUser = useCallback(
    async (options?: { silent?: boolean }) => {
      try {
        await supabase.auth.signOut();
      } catch {
        // Always clear local session even if Supabase signOut fails offline
      } finally {
        syncSupabaseAuthSessionToLocalStore(null);
        setUser(null);
        setEnrolledCourseIds([]);
        setIsPasswordRecoveryOpen(false);
        if (!options?.silent) {
          const now = Date.now();
          if (now - lastBanToastAtRef.current > 2500) {
            lastBanToastAtRef.current = now;
            toast.error(BANNED_ACCOUNT_MESSAGE);
          }
        }
      }
    },
    [setUser, setEnrolledCourseIds]
  );

  const hydrateFromSupabaseUser = useCallback(
    async (
      authUser: SupabaseAuthUser | null,
      options?: { throwOnBanned?: boolean }
    ): Promise<PublicUser | null> => {
      if (!authUser) {
        syncSupabaseAuthSessionToLocalStore(null);
        setUser(null);
        setEnrolledCourseIds([]);
        return null;
      }

      const basePublicUser = mapSupabaseAuthUserToPublicUser(authUser);
      let publicUser: PublicUser = basePublicUser;
      let externalEnrolled: string[] = [];

      // Always fetch live authoritative status from BOTH `users` and `instructors` tables
      try {
        const [userByEmailRes, userByIdRes, instRes] = await Promise.all([
          basePublicUser.email
            ? fetchSupabaseUserByEmail(basePublicUser.email)
            : Promise.resolve({ ok: false as const, message: "no email" }),
          basePublicUser.id
            ? fetchSupabaseUserById(basePublicUser.id)
            : Promise.resolve({ ok: false as const, message: "no id" }),
          fetchSupabaseInstructorByUserOrEmail(
            basePublicUser.id,
            basePublicUser.email
          ),
        ]);

        const userRow =
          (userByEmailRes.ok && userByEmailRes.data) ||
          (userByIdRes.ok && userByIdRes.data) ||
          null;
        const instructorRow = instRes.ok ? instRes.data : null;

        if (userRow && isUserBannedRecord(userRow)) {
          await forceSignOutBannedUser({
            silent: Boolean(options?.throwOnBanned),
          });
          if (options?.throwOnBanned) {
            throw new Error(BANNED_ACCOUNT_MESSAGE);
          }
          return null;
        }

        if (userRow) {
          externalEnrolled = normalizeEnrolledCourses(userRow.enrolled_courses);
        }

        const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
        const resolved = resolveInstructorApprovalState({
          email: basePublicUser.email,
          authMetaRole: meta.role,
          authMetaStatus: meta.instructor_status,
          userRow,
          instructorRow,
        });

        publicUser = {
          ...basePublicUser,
          name:
            (userRow?.name && String(userRow.name).trim()) ||
            basePublicUser.name,
          role: resolved.role,
          instructorStatus: resolved.instructorStatus,
          isActive: true,
          isBanned: false,
        };
      } catch (err) {
        if (err instanceof Error && err.message === BANNED_ACCOUNT_MESSAGE) {
          throw err;
        }
        // Non-blocking: fall back to base Supabase Auth user if offline
      }

      const mergedEnrolled = syncSupabaseAuthSessionToLocalStore(
        publicUser,
        externalEnrolled
      );
      setUser(publicUser);
      setEnrolledCourseIds(mergedEnrolled);
      return publicUser;
    },
    [forceSignOutBannedUser, setUser, setEnrolledCourseIds]
  );

  const refreshAuthUser = useCallback(async (): Promise<PublicUser | null> => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const sessionUser = sessionData?.session?.user ?? null;
      if (sessionUser) {
        return await hydrateFromSupabaseUser(sessionUser);
      }
      const current = userRef.current;
      if (!current) return null;

      if (isUserBannedRecord(current)) {
        await forceSignOutBannedUser();
        return null;
      }

      const [userByEmailRes, userByIdRes, instRes] = await Promise.all([
        current.email
          ? fetchSupabaseUserByEmail(current.email)
          : Promise.resolve({ ok: false as const, message: "no email" }),
        current.id
          ? fetchSupabaseUserById(current.id)
          : Promise.resolve({ ok: false as const, message: "no id" }),
        fetchSupabaseInstructorByUserOrEmail(current.id, current.email),
      ]);

      const userRow =
        (userByEmailRes.ok && userByEmailRes.data) ||
        (userByIdRes.ok && userByIdRes.data) ||
        null;
      const instructorRow = instRes.ok ? instRes.data : null;

      if (userRow && isUserBannedRecord(userRow)) {
        await forceSignOutBannedUser();
        return null;
      }

      const resolved = resolveInstructorApprovalState({
        email: current.email,
        authMetaRole: current.role,
        authMetaStatus: current.instructorStatus,
        userRow,
        instructorRow,
      });

      const nextUser: PublicUser = {
        ...current,
        name: (userRow?.name && String(userRow.name).trim()) || current.name,
        role: resolved.role,
        instructorStatus: resolved.instructorStatus,
        isActive: true,
        isBanned: false,
      };
      const externalEnrolled = userRow
        ? normalizeEnrolledCourses(userRow.enrolled_courses)
        : [];
      const mergedEnrolled = syncSupabaseAuthSessionToLocalStore(
        nextUser,
        externalEnrolled
      );
      setUser(nextUser);
      setEnrolledCourseIds(mergedEnrolled);
      return nextUser;
    } catch {
      return userRef.current;
    }
  }, [forceSignOutBannedUser, hydrateFromSupabaseUser, setUser, setEnrolledCourseIds]);

  const refreshBootstrap = useCallback(async () => {
    const startedAt = Date.now();
    try {
      const [data, remoteSettingsRes] = await Promise.all([
        apiRequest<{
          categories: CategoryItem[];
          enrolledCourseIds: string[];
          settings?: PlatformSettings;
        }>("/api/bootstrap"),
        fetchSupabaseSiteSettings().catch(() => ({ ok: false, data: null })),
      ]);
      setCategories(data.categories);
      if (userRef.current && Array.isArray(data.enrolledCourseIds)) {
        setEnrolledCourseIds(data.enrolledCourseIds);
      }
      if (lastLiveSettingsAtRef.current <= startedAt) {
        const mergedSettings = mergePlatformSettings({
          ...(data.settings ?? {}),
          ...(remoteSettingsRes.ok && remoteSettingsRes.data
            ? remoteSettingsRes.data
            : {}),
        });
        setSettings(mergedSettings);
      }
    } catch {
      // Keep current catalog/settings state on transient failure
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const recoveryInInitialUrl =
      typeof window !== "undefined" &&
      isPasswordRecoveryUrl(window.location.hash, window.location.search);

    const initAuthAndBootstrap = async () => {
      try {
        const [{ data: sessionData }] = await Promise.all([
          supabase.auth.getSession(),
          refreshBootstrap(),
        ]);

        if (!mounted) return;
        const sessionUser = sessionData?.session?.user ?? null;

        if (sessionUser) {
          await hydrateFromSupabaseUser(sessionUser);
          if (recoveryInInitialUrl && !recoveryDismissedRef.current) {
            setIsPasswordRecoveryOpen(true);
          }
        } else if (userRef.current) {
          // Keep existing cached/app session alive and refresh live role/enrollments from Supabase public tables
          await refreshAuthUser();
        } else {
          const cachedSession = readCachedAppSessionUser();
          if (cachedSession?.user) {
            syncSupabaseAuthSessionToLocalStore(
              cachedSession.user,
              cachedSession.enrolledCourseIds
            );
            setUser(cachedSession.user);
            setEnrolledCourseIds(cachedSession.enrolledCourseIds);
          }
        }
      } catch {
        // Never force-logout an already-hydrated session on transient network failure
        if (mounted && !userRef.current) {
          const cachedSession = readCachedAppSessionUser();
          if (!cachedSession?.user) {
            syncSupabaseAuthSessionToLocalStore(null);
            setUser(null);
            setEnrolledCourseIds([]);
          }
        }
      } finally {
        if (mounted) {
          setIsAuthLoading(false);
        }
      }
    };

    void initAuthAndBootstrap();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (event === "PASSWORD_RECOVERY") {
        recoveryDismissedRef.current = false;
        setIsPasswordRecoveryOpen(true);
        if (
          typeof window !== "undefined" &&
          isPasswordRecoveryUrl(window.location.hash, window.location.search)
        ) {
          window.history.replaceState({}, "", window.location.pathname || "/");
        }
      }

      if (event === "SIGNED_OUT") {
        recoveryDismissedRef.current = false;
        syncSupabaseAuthSessionToLocalStore(null);
        setUser(null);
        setEnrolledCourseIds([]);
        setIsPasswordRecoveryOpen(false);
        setIsAuthLoading(false);
        return;
      }

      if (session?.user) {
        if (
          !recoveryDismissedRef.current &&
          event !== "USER_UPDATED" &&
          event !== "TOKEN_REFRESHED" &&
          typeof window !== "undefined" &&
          isPasswordRecoveryUrl(window.location.hash, window.location.search)
        ) {
          setIsPasswordRecoveryOpen(true);
          window.history.replaceState({}, "", window.location.pathname || "/");
        }
        void hydrateFromSupabaseUser(session.user).finally(() => {
          if (mounted) {
            setIsAuthLoading(false);
          }
        });
      }
      // Do NOT clear active session on INITIAL_SESSION/TOKEN_REFRESHED with null
      // to avoid racing getSession() or wiping sessions during navigation/iframe transitions.
    });

    const handleLiveTableSync = (
      table: string,
      newRecord?: Record<string, unknown> | null
    ) => {
      if (!mounted) return;
      if (table === "site_settings") {
        const directPayload = extractSiteSettingsPayload(newRecord);
        if (directPayload) {
          lastLiveSettingsAtRef.current = Date.now();
          setSettings((prev) =>
            mergePlatformSettings({ ...prev, ...directPayload })
          );
          return;
        }
        void fetchSupabaseSiteSettings()
          .then((res) => {
            if (mounted && res.ok && res.data) {
              lastLiveSettingsAtRef.current = Date.now();
              setSettings((prev) =>
                mergePlatformSettings({ ...prev, ...res.data! })
              );
            }
          })
          .catch(() => {});
        return;
      }

      if (table === "users" || table === "instructors" || table === "orders") {
        if (
          table === "users" &&
          userRef.current &&
          newRecord &&
          matchesUserIdentity(newRecord, userRef.current) &&
          isUserBannedRecord(newRecord as Record<string, unknown>)
        ) {
          void forceSignOutBannedUser();
          return;
        }
        if (userRef.current) {
          void refreshAuthUser();
        }
        if (table === "orders") {
          void refreshBootstrap();
        }
        return;
      }

      if (
        table === "courses" ||
        table === "course_reviews" ||
        table === "categories" ||
        table === "discount_codes" ||
        table === "promo_codes"
      ) {
        void refreshBootstrap();
      }
    };

    const unsubscribeRealtime = subscribeCodeAcademyRealtime(
      (table, payload) => {
        handleLiveTableSync(table, payload?.newRecord ?? null);
      }
    );

    const onWindowRealtime = (ev: Event) => {
      const detail = (ev as CustomEvent<RealtimeSyncEventDetail>).detail;
      if (!detail?.table) return;
      // Only handle local/broadcast events here (supabase events already handled above)
      if (detail.source !== "supabase") {
        handleLiveTableSync(detail.table, detail.newRecord ?? null);
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener(CODEACADEMY_REALTIME_EVENT, onWindowRealtime);
    }

    return () => {
      mounted = false;
      subscription.unsubscribe();
      unsubscribeRealtime();
      if (typeof window !== "undefined") {
        window.removeEventListener(
          CODEACADEMY_REALTIME_EVENT,
          onWindowRealtime
        );
      }
    };
  }, [hydrateFromSupabaseUser, refreshAuthUser, refreshBootstrap]);

  const login = useCallback(
    async (email: string, password: string): Promise<PublicUser> => {
      const emailCheck = validateAuthEmail(email);
      if (!emailCheck.valid) {
        throw new Error(emailCheck.error || "فرمت آدرس ایمیل معتبر نیست.");
      }
      if (!password) {
        throw new Error("لطفاً رمز عبور خود را وارد کنید.");
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailCheck.normalized,
        password,
      });

      if (error || !data.user) {
        throw new Error(translateSupabaseAuthError(error, "login"));
      }

      const hydrated = await hydrateFromSupabaseUser(data.user, {
        throwOnBanned: true,
      });
      if (!hydrated) {
        throw new Error("خطا در بارگذاری اطلاعات حساب کاربری.");
      }
      return hydrated;
    },
    [hydrateFromSupabaseUser]
  );

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      phone?: string;
    }): Promise<PublicUser> => {
      const fullName = payload.name.trim();
      if (!fullName) {
        throw new Error("لطفاً نام و نام خانوادگی خود را وارد کنید.");
      }
      const emailCheck = validateAuthEmail(payload.email);
      if (!emailCheck.valid) {
        throw new Error(emailCheck.error || "فرمت آدرس ایمیل معتبر نیست.");
      }
      const passCheck = validateAuthPassword(payload.password);
      if (!passCheck.valid) {
        throw new Error(passCheck.error || "رمز عبور باید حداقل ۶ کاراکتر باشد.");
      }

      const { data, error } = await supabase.auth.signUp({
        email: emailCheck.normalized,
        password: payload.password,
        options: {
          data: {
            full_name: fullName,
            ...(payload.phone?.trim() ? { phone: payload.phone.trim() } : {}),
          },
        },
      });

      if (error) {
        throw new Error(translateSupabaseAuthError(error, "signup"));
      }

      // Supabase returns empty identities array when email is already registered (anti-enumeration)
      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        throw new Error(
          "این ایمیل قبلاً ثبت‌نام شده است. لطفاً وارد حساب کاربری خود شوید."
        );
      }

      let activeUser = data.user;

      // Fallback sign-in if session wasn't immediately attached while email confirmation is disabled
      if (activeUser && !data.session) {
        const signInAttempt = await supabase.auth.signInWithPassword({
          email: emailCheck.normalized,
          password: payload.password,
        });
        if (!signInAttempt.error && signInAttempt.data.user) {
          activeUser = signInAttempt.data.user;
        }
      }

      if (!activeUser) {
        throw new Error("ثبت‌نام انجام نشد. لطفاً دوباره تلاش کنید.");
      }

      // Best-effort profile record sync to public.users (never stores plaintext password)
      try {
        await insertSupabaseUser({
          id: activeUser.id,
          name: fullName,
          email: emailCheck.normalized,
          password: "supabase_auth_managed",
          role: "STUDENT",
          enrolled_courses: [],
          created_at: activeUser.created_at || new Date().toISOString(),
        });
      } catch {
        // Non-blocking if public.users table or RLS differs
      }

      const hydrated = await hydrateFromSupabaseUser(activeUser);
      if (!hydrated) {
        throw new Error("حساب ساخته شد اما بارگذاری پروفایل با خطا مواجه شد.");
      }
      return hydrated;
    },
    [hydrateFromSupabaseUser]
  );

  const registerInstructor = useCallback(
    async (payload: {
      name: string;
      email: string;
      phone?: string;
      specialty: string;
      bio?: string;
      password: string;
    }): Promise<PublicUser> => {
      const fullName = payload.name.trim();
      const specialty = payload.specialty.trim();
      if (!fullName || !specialty) {
        throw new Error("نام و حوزه تخصص برای ثبت‌نام مدرس الزامی است.");
      }
      const emailCheck = validateAuthEmail(payload.email);
      if (!emailCheck.valid) {
        throw new Error(emailCheck.error || "لطفاً ایمیل معتبر وارد کنید.");
      }
      const passCheck = validateAuthPassword(payload.password);
      if (!passCheck.valid) {
        throw new Error(passCheck.error || "رمز عبور باید حداقل ۶ کاراکتر باشد.");
      }

      const { data, error } = await supabase.auth.signUp({
        email: emailCheck.normalized,
        password: payload.password,
        options: {
          data: {
            full_name: fullName,
            phone: payload.phone?.trim() || "",
            specialty,
            bio: payload.bio?.trim() || "",
            instructor_status: "pending",
          },
        },
      });

      if (error) {
        throw new Error(translateSupabaseAuthError(error, "signup"));
      }

      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        throw new Error(
          "این ایمیل قبلاً ثبت‌نام شده است. لطفاً وارد حساب کاربری خود شوید."
        );
      }

      let activeUser = data.user;
      if (activeUser && !data.session) {
        const signInAttempt = await supabase.auth.signInWithPassword({
          email: emailCheck.normalized,
          password: payload.password,
        });
        if (!signInAttempt.error && signInAttempt.data.user) {
          activeUser = signInAttempt.data.user;
        }
      }

      if (!activeUser) {
        throw new Error("ثبت درخواست مدرسی انجام نشد. لطفاً دوباره تلاش کنید.");
      }

      try {
        await insertSupabaseUser({
          id: activeUser.id,
          name: fullName,
          email: emailCheck.normalized,
          password: "supabase_auth_managed",
          role: "STUDENT",
          enrolled_courses: [],
          created_at: activeUser.created_at || new Date().toISOString(),
        });
      } catch {
        // Non-blocking
      }

      await recordInstructorApplicationForSupabaseUser({
        userId: activeUser.id,
        name: fullName,
        email: emailCheck.normalized,
        phone: payload.phone,
        specialty,
        bio: payload.bio,
      });

      const hydrated = await hydrateFromSupabaseUser(activeUser);
      if (!hydrated) {
        throw new Error("خطا در بارگذاری اطلاعات حساب مدرس.");
      }
      return hydrated;
    },
    [hydrateFromSupabaseUser]
  );

  const sendPasswordResetEmail = useCallback(async (email: string) => {
    const emailCheck = validateAuthEmail(email);
    if (!emailCheck.valid) {
      throw new Error(emailCheck.error || "لطفاً یک آدرس جیمیل یا ایمیل معتبر وارد کنید.");
    }

    const redirectTo =
      typeof window !== "undefined" ? window.location.origin : undefined;

    const { error } = await supabase.auth.resetPasswordForEmail(
      emailCheck.normalized,
      {
        redirectTo,
      }
    );

    if (error) {
      throw new Error(translateSupabaseAuthError(error, "recovery"));
    }
  }, []);

  const updateUserPassword = useCallback(
    async (newPassword: string) => {
      const passCheck = validateAuthPassword(newPassword);
      if (!passCheck.valid) {
        throw new Error(passCheck.error || "رمز عبور جدید باید حداقل ۶ کاراکتر باشد.");
      }

      recoveryDismissedRef.current = true;
      if (
        typeof window !== "undefined" &&
        isPasswordRecoveryUrl(window.location.hash, window.location.search)
      ) {
        window.history.replaceState({}, "", window.location.pathname || "/");
      }

      const { data, error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        throw new Error(translateSupabaseAuthError(error, "updatePassword"));
      }

      setIsPasswordRecoveryOpen(false);

      if (data.user) {
        await hydrateFromSupabaseUser(data.user);
      }
    },
    [hydrateFromSupabaseUser]
  );

  const closePasswordRecovery = useCallback(() => {
    recoveryDismissedRef.current = true;
    setIsPasswordRecoveryOpen(false);
    if (
      typeof window !== "undefined" &&
      isPasswordRecoveryUrl(window.location.hash, window.location.search)
    ) {
      window.history.replaceState({}, "", window.location.pathname || "/");
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Always clear local state even if network fails
    } finally {
      syncSupabaseAuthSessionToLocalStore(null);
      setUser(null);
      setEnrolledCourseIds([]);
      setIsPasswordRecoveryOpen(false);
    }
  }, []);

  const previewSettings = useCallback(
    (next: PlatformSettings, forcePreview = true) => {
      const merged = mergePlatformSettings(next);
      forcePreviewRef.current = forcePreview;
      applyPlatformSettingsToDocument(merged, { forcePreview });
      setSettings(merged);
    },
    []
  );

  const updateSettingsState = useCallback((next: PlatformSettings) => {
    const merged = mergePlatformSettings(next);
    lastLiveSettingsAtRef.current = Date.now();
    setSettings(merged);
  }, []);

  const value = useMemo(
    () => ({
      user,
      categories,
      enrolledCourseIds,
      settings,
      isAuthLoading,
      loading: isAuthLoading,
      isPasswordRecoveryOpen,
      closePasswordRecovery,
      refreshBootstrap,
      refreshAuthUser,
      login,
      register,
      registerInstructor,
      sendPasswordResetEmail,
      updateUserPassword,
      logout,
      setUser,
      previewSettings,
      updateSettingsState,
    }),
    [
      user,
      categories,
      enrolledCourseIds,
      settings,
      isAuthLoading,
      isPasswordRecoveryOpen,
      closePasswordRecovery,
      refreshBootstrap,
      refreshAuthUser,
      login,
      register,
      registerInstructor,
      sendPasswordResetEmail,
      updateUserPassword,
      logout,
      previewSettings,
      updateSettingsState,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
