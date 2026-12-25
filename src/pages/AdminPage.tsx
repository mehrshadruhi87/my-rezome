import React, { useEffect, useState } from "react";
import { Link } from "../router";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../lib/api";
import { uploadCourseAssetToSupabase } from "../lib/supabase";
import { syncSupabaseAuthSessionToLocalStore } from "../lib/localBackend";
import { AuthLoadingGate } from "../components/auth/AuthLoadingGate";
import {
  formatPersianDate,
  formatToman,
  getLevelInfo,
  toPersianDigits,
} from "../utils/formatters";
import {
  COURSE_THUMBNAIL_PRESETS,
  DEFAULT_COURSE_THUMBNAIL,
  resolveCourseThumbnail,
} from "../data/courseAssets";
import type {
  ChapterItem,
  ContentSubmissionItem,
  CourseLevel,
  CourseSummary,
  DiscountCodeItem,
  OrderRecord,
  OrderStatus,
  PublicUser,
  ReviewItem,
} from "../types";
import { toast } from "sonner";
import {
  AlertTriangle,
  Ban,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Edit3,
  Film,
  FolderTree,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  MessageSquare,
  Newspaper,
  Percent,
  Plus,
  Receipt,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { AdminSettingsTab } from "../components/admin/AdminSettingsTab";
import { AdminMediaUploadManager } from "../components/admin/AdminMediaUploadManager";
import { AdminDepartmentsTab } from "../components/admin/AdminDepartmentsTab";
import { AdminInstructorsTab } from "../components/admin/AdminInstructorsTab";
import { AdminNewsTab } from "../components/admin/AdminNewsTab";
import { AdminLiveNotificationTab } from "../components/admin/AdminLiveNotificationTab";
import { AdminChallengesTab } from "../components/admin/AdminChallengesTab";
import { AdminLearningPathsTab } from "../components/admin/AdminLearningPathsTab";
import { AdminGraduatesTab } from "../components/admin/AdminGraduatesTab";
import {
  AdminSidebar,
  type AdminNavItem,
  type AdminTab,
} from "../components/admin/AdminSidebar";
import { AdminTopbar } from "../components/admin/AdminTopbar";
import { AdminSqlModal } from "../components/admin/AdminSqlModal";
import { AdminOverviewBento } from "../components/admin/AdminOverviewBento";
import {
  buildCsvContent,
  type OnlineSnapshotPoint,
} from "../lib/adminAnalytics";
import {
  fetchOnlineSnapshots,
  getCurrentOnlineEntries,
  recordOnlineSnapshot,
  subscribeOnlinePresence,
  type OnlinePresenceEntry,
} from "../lib/presenceTracker";
import {
  SUPABASE_ADMIN_SYNC_EVENT,
  getSupabaseAdminSyncStatus,
  type SupabaseSyncStatus,
} from "../lib/supabaseAdminSync";
import {
  fetchAllSupabaseOrders,
  mapSupabaseOrderToOrderRecord,
} from "../lib/supabaseStore";
import {
  deleteSupabaseCourseReview,
  updateSupabaseCourseReviewStatus,
} from "../lib/courseReviews";
import {
  CODEACADEMY_REALTIME_EVENT,
  dispatchRealtimeUpdate,
  type RealtimeSyncEventDetail,
} from "../lib/realtimeSync";
import {
  filterInstructorCourses,
  isAdminIdentity,
  isUserBannedRecord,
} from "../lib/accessControl";
import { useUserPreferences } from "../context/UserPreferencesContext";
import { getAdminDictionary } from "../lib/adminI18n";
import { SettingsDrawer } from "../components/layout/SettingsDrawer";

interface AdminUserRow extends PublicUser {
  enrolledCourseIds: string[];
  ordersCount: number;
}

interface CourseFormState {
  id?: string;
  title: string;
  slug: string;
  shortDesc: string;
  description: string;
  thumbnail: string;
  price: number;
  discountPrice: string;
  level: CourseLevel;
  duration: string;
  prerequisites: string;
  instructorName: string;
  instructorTitle: string;
  categoryId: string;
  isPublished: boolean;
  isFeatured: boolean;
  fullAccess: boolean;
  instructorSharePercent: number;
  instructorDiscountPercent: number;
  chapters: ChapterItem[];
}

export function AdminPage() {
  const { user, categories, refreshBootstrap, refreshAuthUser, isAuthLoading } =
    useAuth();
  const { language, isRtl } = useUserPreferences();
  const t = getAdminDictionary(language);
  const isAdmin = user?.role === "ADMIN";
  const isApprovedInstructor =
    user?.role === "INSTRUCTOR" &&
    user?.instructorStatus !== "pending" &&
    user?.instructorStatus !== "rejected";
  const isPendingInstructor = user?.instructorStatus === "pending";

  const [activeTab, setActiveTab] = useState<AdminTab>(
    isAdmin ? "overview" : "courses"
  );
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState({
    totalUsers: 0,
    totalStudents: 0,
    totalInstructors: 0,
    publishedCourses: 0,
    totalCourses: 0,
    totalOrdersCount: 0,
    completedOrdersCount: 0,
    totalRevenue: 0,
    monthlyRevenue: 0,
    totalEnrollments: 0,
    pendingReviewsCount: 0,
  });
  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>([]);
  const [recentRegistrations, setRecentRegistrations] = useState<PublicUser[]>(
    []
  );
  const [allOrders, setAllOrders] = useState<OrderRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [coupons, setCoupons] = useState<DiscountCodeItem[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [pendingModerationCount, setPendingModerationCount] = useState(0);
  const [pendingSubmissions, setPendingSubmissions] = useState<
    ContentSubmissionItem[]
  >([]);

  // Course Editor Modal
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [savingCourse, setSavingCourse] = useState(false);
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false);
  const [courseForm, setCourseForm] = useState<CourseFormState | null>(null);

  // Course Delete Confirmation Modal
  const [courseToDelete, setCourseToDelete] = useState<CourseSummary | null>(
    null
  );
  const [deletingCourse, setDeletingCourse] = useState(false);
  const [approvingCourseId, setApprovingCourseId] = useState<string | null>(
    null
  );
  const [togglingBanUserId, setTogglingBanUserId] = useState<string | null>(
    null
  );

  // Coupon Form
  const [couponCode, setCouponCode] = useState("");
  const [couponType, setCouponType] = useState<"PERCENTAGE" | "FIXED">(
    "PERCENTAGE"
  );
  const [couponValue, setCouponValue] = useState(20);
  const [couponMaxUses, setCouponMaxUses] = useState(100);

  // Manual Enrollment
  const [grantCourseMap, setGrantCourseMap] = useState<Record<string, string>>(
    {}
  );

  // App-Shell UI State
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [settingsDrawerOpen, setSettingsDrawerOpen] = useState(false);
  const [globalDrawerSearch, setGlobalDrawerSearch] = useState("");
  const [sqlModalOpen, setSqlModalOpen] = useState(false);

  // Live Supabase Sync Status & Real-Time Presence
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseSyncStatus>(() =>
    getSupabaseAdminSyncStatus()
  );
  const [onlineEntries, setOnlineEntries] = useState<OnlinePresenceEntry[]>(() =>
    getCurrentOnlineEntries()
  );
  const [onlineSnapshots, setOnlineSnapshots] = useState<OnlineSnapshotPoint[]>(
    []
  );
  const [liveOverviewOrders, setLiveOverviewOrders] = useState<OrderRecord[]>(
    []
  );

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<SupabaseSyncStatus>).detail;
      setSupabaseStatus(detail || getSupabaseAdminSyncStatus());
    };
    window.addEventListener(SUPABASE_ADMIN_SYNC_EVENT, handler);
    setSupabaseStatus(getSupabaseAdminSyncStatus());
    return () => {
      window.removeEventListener(SUPABASE_ADMIN_SYNC_EVENT, handler);
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let mounted = true;
    const unsub = subscribeOnlinePresence((entries) => {
      if (mounted) setOnlineEntries(entries);
    });

    const loadAndRecord = async () => {
      const existing = await fetchOnlineSnapshots(16);
      const currentCount = Math.max(1, getCurrentOnlineEntries().length);
      if (!mounted) return;
      if (existing.length === 0) {
        const firstPoint = await recordOnlineSnapshot(currentCount);
        if (mounted) setOnlineSnapshots([firstPoint]);
      } else {
        setOnlineSnapshots(existing);
        const last = existing[existing.length - 1];
        const ageMs = Date.now() - new Date(last.recordedAt).getTime();
        if (ageMs > 60_000 || last.onlineCount !== currentCount) {
          const point = await recordOnlineSnapshot(currentCount);
          if (mounted) setOnlineSnapshots((prev) => [...prev, point].slice(-16));
        }
      }
    };

    void loadAndRecord();
    const timer = window.setInterval(async () => {
      const count = Math.max(1, getCurrentOnlineEntries().length);
      const point = await recordOnlineSnapshot(count);
      if (mounted) {
        setOnlineSnapshots((prev) => [...prev, point].slice(-16));
      }
    }, 60_000);

    return () => {
      mounted = false;
      unsub();
      window.clearInterval(timer);
    };
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const syncOrders = async () => {
      try {
        const res = await fetchAllSupabaseOrders();
        if (active && res.ok && res.data.length > 0) {
          setLiveOverviewOrders(
            res.data.map((row) => mapSupabaseOrderToOrderRecord(row, []))
          );
        }
      } catch {
        // Fallback to allOrders loaded via API
      }
    };
    void syncOrders();
    const onRealtime = (ev: Event) => {
      const detail = (ev as CustomEvent<RealtimeSyncEventDetail>).detail;
      if (!detail || detail.table === "orders") {
        void syncOrders();
      }
    };
    window.addEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    return () => {
      active = false;
      window.removeEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    };
  }, [isAdmin]);

  const hasLoadedOnceRef = React.useRef(false);

  const loadAdminData = async () => {
    if (!user) return;
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    // Ensure local fallback store stays synced with the active user across iframe navigations
    syncSupabaseAuthSessionToLocalStore(user);
    try {
      if (isAdmin) {
        const results = await Promise.allSettled([
          apiRequest<{
            stats: typeof stats;
            recentOrders: OrderRecord[];
            recentRegistrations?: PublicUser[];
          }>("/api/admin/overview"),
          apiRequest<{ courses: CourseSummary[] }>(
            "/api/courses?includeUnpublished=true&limit=100"
          ),
          apiRequest<{ orders: OrderRecord[] }>("/api/admin/orders?limit=50"),
          apiRequest<{ reviews: ReviewItem[] }>("/api/admin/reviews?limit=50"),
          apiRequest<{ coupons: DiscountCodeItem[] }>("/api/admin/coupons"),
          apiRequest<{ users: AdminUserRow[] }>("/api/admin/users?limit=100"),
          apiRequest<{
            submissions?: ContentSubmissionItem[];
            counts: { totalPending: number };
          }>("/api/admin/moderation"),
        ]);

        const [
          overviewRes,
          coursesRes,
          ordersRes,
          reviewsRes,
          couponsRes,
          usersRes,
          moderationRes,
        ] = results;

        if (overviewRes.status === "fulfilled") {
          setStats(overviewRes.value.stats);
          setRecentOrders(overviewRes.value.recentOrders);
          setRecentRegistrations(overviewRes.value.recentRegistrations || []);
        }
        if (coursesRes.status === "fulfilled") {
          setCourses(coursesRes.value.courses);
        }
        if (ordersRes.status === "fulfilled") {
          setAllOrders(ordersRes.value.orders);
        }
        if (reviewsRes.status === "fulfilled") {
          setReviews(reviewsRes.value.reviews);
        }
        if (couponsRes.status === "fulfilled") {
          setCoupons(couponsRes.value.coupons);
        }
        if (usersRes.status === "fulfilled") {
          setUsers(usersRes.value.users);
        }
        if (moderationRes.status === "fulfilled") {
          setPendingModerationCount(
            moderationRes.value.counts?.totalPending || 0
          );
          setPendingSubmissions(
            (moderationRes.value.submissions || []).filter(
              (s) => s.status === "pending"
            )
          );
        }
      } else if (isApprovedInstructor) {
        const coursesRes = await apiRequest<{ courses: CourseSummary[] }>(
          "/api/courses?includeUnpublished=true&scope=instructor&limit=100"
        );
        setCourses(filterInstructorCourses(coursesRes.courses, user));
      }
    } catch (err) {
      // Never clear the active Supabase Auth session on secondary API 401/404 errors
      toast.error(err instanceof Error ? err.message : "خطا در بارگذاری پنل");
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  };

  // Always fetch latest user/instructor approval status from Supabase on mount
  useEffect(() => {
    if (isAuthLoading || !user) return;
    void refreshAuthUser();
  }, [isAuthLoading, user?.id, refreshAuthUser]);

  useEffect(() => {
    if (isAuthLoading) return;
    if (isAdmin) {
      loadAdminData();
    } else if (isApprovedInstructor) {
      setActiveTab("courses");
      loadAdminData();
    } else {
      setLoading(false);
    }
  }, [isAuthLoading, user?.id, user?.role, user?.instructorStatus]);

  // Real-time sync for BOTH pending/approved instructors (auto-unlock panel!) and Super Admin tables
  useEffect(() => {
    if (!user) return;
    const onRealtime = (ev: Event) => {
      const detail = (ev as CustomEvent<RealtimeSyncEventDetail>).detail;
      if (!detail) return;
      if (detail.table === "users" || detail.table === "instructors") {
        void refreshAuthUser();
      }
      if (
        isAdmin &&
        (detail.table === "course_reviews" ||
          detail.table === "orders" ||
          detail.table === "courses" ||
          detail.table === "discount_codes" ||
          detail.table === "promo_codes" ||
          detail.table === "users" ||
          detail.table === "instructors" ||
          detail.table === "content_submissions" ||
          detail.table === "categories")
      ) {
        void loadAdminData();
      } else if (
        isApprovedInstructor &&
        (detail.table === "courses" || detail.table === "content_submissions")
      ) {
        void loadAdminData();
      }
    };
    window.addEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    return () => {
      window.removeEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    };
  }, [user, isAdmin, isApprovedInstructor, refreshAuthUser]);

  if (isAuthLoading) {
    return (
      <div
        dir={isRtl ? "rtl" : "ltr"}
        className="admin-console min-h-screen flex items-center justify-center p-6"
      >
        <AuthLoadingGate message={t.gate.loading} />
      </div>
    );
  }

  if (!user || (!isAdmin && !isApprovedInstructor)) {
    return (
      <div
        dir={isRtl ? "rtl" : "ltr"}
        className="admin-console min-h-screen flex items-center justify-center px-4 py-16"
      >
        <div className="adm-card w-full max-w-md p-8 text-center space-y-4">
          {isPendingInstructor ? (
            <>
              <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl"
                style={{
                  backgroundColor: "var(--adm-warning-soft)",
                  color: "var(--adm-warning-text)",
                }}
              >
                <Clock className="h-6 w-6" />
              </div>
              <h1
                className="text-lg font-black"
                style={{ color: "var(--adm-text-primary)" }}
              >
                {t.gate.pendingTitle}
              </h1>
              <p
                className="text-xs leading-relaxed"
                style={{ color: "var(--adm-text-secondary)" }}
              >
                {t.gate.pendingDesc}
              </p>
              <Link
                href="/dashboard"
                className="adm-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-6 py-2.5 text-xs font-bold"
              >
                {t.gate.backDashboard}
              </Link>
            </>
          ) : (
            <>
              <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl"
                style={{
                  backgroundColor: "var(--adm-danger-soft)",
                  color: "var(--adm-danger-text)",
                }}
              >
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h1
                className="text-lg font-black"
                style={{ color: "var(--adm-text-primary)" }}
              >
                {t.gate.restrictedTitle}
              </h1>
              <p
                className="text-xs leading-relaxed"
                style={{ color: "var(--adm-text-secondary)" }}
              >
                {t.gate.restrictedDesc}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Link
                  href="/auth/login?redirect=/admin"
                  className="adm-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-6 py-2.5 text-xs font-bold"
                >
                  {t.gate.loginCta}
                </Link>
                <Link
                  href="/"
                  className="adm-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-xs font-bold"
                >
                  {t.gate.backSite}
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const openNewCourseModal = () => {
    setCourseForm({
      title: "",
      slug: "",
      shortDesc: "",
      description: "",
      thumbnail: COURSE_THUMBNAIL_PRESETS[0].legacyPath,
      price: 2500000,
      discountPrice: "",
      level: "ALL_LEVELS",
      duration: "۳۰ ساعت",
      prerequisites: "آشنایی مقدماتی با کامپیوتر",
      instructorName: user.name,
      instructorTitle: isAdmin ? "مدرس ارشد کدآکادمی" : "مدرس تاییدشده کدآکادمی",
      categoryId: categories[0]?.id || "",
      isPublished: true,
      isFeatured: false,
      fullAccess: false,
      instructorSharePercent: 70,
      instructorDiscountPercent: 0,
      chapters: [
        {
          id: "temp_ch_1",
          title: "فصل اول: مبانی و معماری",
          position: 1,
          lessons: [
            {
              id: "temp_ls_1",
              title: "معرفی دوره و مسیر یادگیری",
              duration: "۱۵:۰۰",
              videoUrl: "",
              isFree: true,
              position: 1,
              attachments: [],
            },
          ],
        },
      ],
    });
    setCourseModalOpen(true);
  };

  const openEditCourseModal = async (courseId: string) => {
    try {
      const res = await apiRequest<{ course: any }>(
        `/api/admin/courses/${courseId}`
      );
      const c = res.course;
      setCourseForm({
        id: c.id,
        title: c.title,
        slug: c.slug,
        shortDesc: c.shortDesc,
        description: c.description,
        thumbnail: c.thumbnail,
        price: c.price,
        discountPrice: c.discountPrice !== null ? String(c.discountPrice) : "",
        level: c.level,
        duration: c.duration,
        prerequisites: c.prerequisites,
        instructorName: c.instructorName,
        instructorTitle: c.instructorTitle,
        categoryId: c.categoryId || c.category?.id || categories[0]?.id || "",
        isPublished: c.isPublished,
        isFeatured: c.isFeatured,
        fullAccess: Boolean(c.fullAccess),
        instructorSharePercent:
          typeof c.instructorSharePercent === "number"
            ? c.instructorSharePercent
            : 70,
        instructorDiscountPercent:
          typeof c.instructorDiscountPercent === "number"
            ? c.instructorDiscountPercent
            : 0,
        chapters: c.chapters || [],
      });
      setCourseModalOpen(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در بارگذاری دوره");
    }
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseForm) return;
    setSavingCourse(true);
    try {
      const payload = {
        ...courseForm,
        discountPrice:
          courseForm.discountPrice.trim() !== ""
            ? Number(courseForm.discountPrice)
            : null,
      };
      if (courseForm.id) {
        const res = await apiRequest<{ pendingApproval?: boolean }>(
          `/api/admin/courses/${courseForm.id}`,
          {
            method: "PUT",
            body: JSON.stringify(payload),
          }
        );
        toast.success(
          res.pendingApproval || !isAdmin
            ? "ویرایش دوره با وضعیت «در انتظار تأیید مدیر» ثبت شد و پس از بررسی منتشر می‌شود."
            : "دوره با موفقیت ویرایش و در Supabase ذخیره شد."
        );
      } else {
        const res = await apiRequest<{ pendingApproval?: boolean }>(
          "/api/admin/courses",
          {
            method: "POST",
            body: JSON.stringify(payload),
          }
        );
        toast.success(
          res.pendingApproval || !isAdmin
            ? "دوره جدید با وضعیت «در انتظار تأیید مدیر» ارسال شد و پس از تأیید منتشر می‌شود."
            : "دوره جدید با موفقیت ایجاد و منتشر شد."
        );
      }
      setCourseModalOpen(false);
      await Promise.all([loadAdminData(), refreshBootstrap()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در ذخیره دوره");
    } finally {
      setSavingCourse(false);
    }
  };

  const handleToggleFullAccess = async (course: CourseSummary) => {
    try {
      const detailRes = await apiRequest<{ course: any }>(
        `/api/admin/courses/${course.id}`
      );
      const nextVal = !course.fullAccess;
      await apiRequest(`/api/admin/courses/${course.id}`, {
        method: "PUT",
        body: JSON.stringify({
          ...detailRes.course,
          categoryId: detailRes.course.categoryId || course.category.id,
          fullAccess: nextVal,
        }),
      });
      toast.success(
        nextVal
          ? `دسترسی کامل برای «${course.title}» فعال شد.`
          : `دسترسی کامل برای «${course.title}» غیرفعال شد.`
      );
      await loadAdminData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در تغییر دسترسی");
    }
  };

  const handleDuplicateCourse = async (id: string) => {
    try {
      await apiRequest(`/api/admin/courses/${id}/duplicate`, {
        method: "POST",
      });
      toast.success("نسخه پیش‌نویس کپی از دوره ساخته شد.");
      await loadAdminData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در کپی دوره");
    }
  };

  const handleConfirmDeleteCourse = async () => {
    if (!courseToDelete) return;
    const target = courseToDelete;
    setDeletingCourse(true);
    try {
      await apiRequest(`/api/admin/courses/${target.id}`, { method: "DELETE" });
      setCourses((prev) => prev.filter((c) => c.id !== target.id));
      setCourseToDelete(null);
      toast.success(`دوره «${target.title}» به‌صورت دائمی حذف شد.`);
      await Promise.all([loadAdminData(), refreshBootstrap()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در حذف دوره");
    } finally {
      setDeletingCourse(false);
    }
  };

  const handleApproveCourseDirectly = async (course: CourseSummary) => {
    setApprovingCourseId(course.id);
    try {
      const matchingSub = pendingSubmissions.find(
        (s) =>
          s.status === "pending" &&
          (s.courseId === course.id ||
            (s.payload as Record<string, unknown> | undefined)?.courseId ===
              course.id)
      );
      if (matchingSub) {
        await apiRequest(`/api/admin/moderation/${matchingSub.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: "approved" }),
        });
      } else {
        const detailRes = await apiRequest<{ course: any }>(
          `/api/admin/courses/${course.id}`
        );
        await apiRequest(`/api/admin/courses/${course.id}`, {
          method: "PUT",
          body: JSON.stringify({
            ...detailRes.course,
            categoryId: detailRes.course.categoryId || course.category.id,
            isPublished: true,
            moderationStatus: "approved",
            approvalStatus: "approved",
          }),
        });
      }
      toast.success(`دوره «${course.title}» تایید و به‌صورت زنده منتشر شد.`);
      await Promise.all([loadAdminData(), refreshBootstrap()]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در تایید و انتشار دوره"
      );
    } finally {
      setApprovingCourseId(null);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim()) return;
    try {
      await apiRequest("/api/admin/coupons", {
        method: "POST",
        body: JSON.stringify({
          code: couponCode,
          type: couponType,
          value: couponValue,
          maxUses: couponMaxUses,
        }),
      });
      setCouponCode("");
      toast.success("کد تخفیف ایجاد شد.");
      await loadAdminData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در ساخت کد تخفیف");
    }
  };

  const handleToggleCoupon = async (id: string, isActive: boolean) => {
    try {
      await apiRequest(`/api/admin/coupons/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      });
      toast.success("وضعیت کد تخفیف تغییر یافت.");
      await loadAdminData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا");
    }
  };

  const handleDeleteCoupon = async (id: string) => {
    try {
      await apiRequest(`/api/admin/coupons/${id}`, { method: "DELETE" });
      toast.success("کد تخفیف حذف شد.");
      await loadAdminData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا");
    }
  };

  const handleToggleRole = async (
    userId: string,
    nextRole: "ADMIN" | "INSTRUCTOR" | "STUDENT"
  ) => {
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role: nextRole }),
      });
      toast.success("نقش کاربر به‌روزرسانی شد.");
      await loadAdminData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا");
    }
  };

  const handleToggleUserBan = async (
    targetUser: AdminUserRow,
    nextBanned: boolean
  ) => {
    setTogglingBanUserId(targetUser.id);
    try {
      await apiRequest(`/api/admin/users/${targetUser.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          isBanned: nextBanned,
          isActive: !nextBanned,
        }),
      });
      setUsers((prev) =>
        prev.map((row) =>
          row.id === targetUser.id
            ? { ...row, isBanned: nextBanned, isActive: !nextBanned }
            : row
        )
      );
      toast.success(
        nextBanned
          ? `کاربر «${targetUser.name}» مسدود شد و دسترسی او بلافاصله قطع گردید.`
          : `مسدودیت کاربر «${targetUser.name}» رفع شد.`
      );
      await loadAdminData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در تغییر وضعیت کاربر"
      );
    } finally {
      setTogglingBanUserId(null);
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    status: OrderStatus
  ) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast.success("وضعیت سفارش به‌روزرسانی شد.");
      await loadAdminData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در تغییر وضعیت سفارش"
      );
    }
  };

  const handleModerateReview = async (
    reviewId: string,
    status: "APPROVED" | "REJECTED"
  ) => {
    try {
      await updateSupabaseCourseReviewStatus(reviewId, status);
      await apiRequest(`/api/admin/reviews/${reviewId}/moderate`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      dispatchRealtimeUpdate("course_reviews", "UPDATE");
      toast.success(
        status === "APPROVED"
          ? "دیدگاه تایید و به‌صورت عمومی منتشر شد."
          : "دیدگاه رد شد."
      );
      await loadAdminData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در بررسی دیدگاه");
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    try {
      await deleteSupabaseCourseReview(reviewId);
      await apiRequest(`/api/reviews/${reviewId}`, { method: "DELETE" });
      dispatchRealtimeUpdate("course_reviews", "DELETE");
      toast.success("دیدگاه با موفقیت حذف شد.");
      await loadAdminData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در حذف دیدگاه");
    }
  };

  const handleThumbnailUpload = async (file: File) => {
    if (!courseForm) return;
    setUploadingThumbnail(true);
    try {
      const { url } = await uploadCourseAssetToSupabase(file, {
        folder: "thumbnails",
      });
      setCourseForm({ ...courseForm, thumbnail: url });
      toast.success("تصویر کاور با موفقیت در فضای ابری آپلود شد.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در آپلود تصویر");
    } finally {
      setUploadingThumbnail(false);
    }
  };

  const handleGrantEnrollment = async (userId: string) => {
    const courseId = grantCourseMap[userId] || courses[0]?.id;
    if (!courseId) return;
    try {
      await apiRequest("/api/admin/enrollments", {
        method: "POST",
        body: JSON.stringify({ userId, courseId }),
      });
      toast.success("دسترسی دوره برای دانشجو فعال شد.");
      await loadAdminData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در فعال‌سازی دسترسی"
      );
    }
  };

  const navTabs: AdminNavItem[] = [
    {
      id: "overview",
      label: t.tabs.overview,
      icon: LayoutDashboard,
      adminOnly: true,
      group: "main",
    },
    {
      id: "courses",
      label: t.tabs.courses,
      icon: BookOpen,
      group: "content",
    },
    {
      id: "media",
      label: t.tabs.media,
      icon: Film,
      group: "content",
    },
    {
      id: "categories",
      label: t.tabs.categories,
      icon: FolderTree,
      adminOnly: true,
      group: "content",
    },
    {
      id: "roadmaps",
      label: t.tabs.roadmaps,
      icon: Compass,
      adminOnly: true,
      group: "content",
    },
    {
      id: "graduates",
      label: t.tabs.graduates,
      icon: GraduationCap,
      adminOnly: true,
      group: "content",
    },
    {
      id: "instructors",
      label: t.tabs.instructors,
      icon: GraduationCap,
      adminOnly: true,
      group: "content",
    },
    {
      id: "news",
      label: t.tabs.news,
      icon: Newspaper,
      adminOnly: true,
      group: "content",
    },
    {
      id: "challenges",
      label: t.tabs.challenges,
      icon: Trophy,
      adminOnly: true,
      group: "content",
    },
    {
      id: "orders",
      label: t.tabs.orders,
      icon: Receipt,
      adminOnly: true,
      group: "sales",
    },
    {
      id: "users",
      label: t.tabs.users,
      icon: Users,
      adminOnly: true,
      group: "sales",
    },
    {
      id: "coupons",
      label: t.tabs.coupons,
      icon: Tag,
      adminOnly: true,
      group: "sales",
    },
    {
      id: "reviews",
      label: t.tabs.reviews,
      icon: MessageSquare,
      adminOnly: true,
      group: "sales",
    },
    {
      id: "notification",
      label: t.tabs.notification,
      icon: Bell,
      adminOnly: true,
      group: "sales",
    },
    {
      id: "settings",
      label: t.tabs.settings,
      icon: Settings,
      adminOnly: true,
      group: "system",
    },
  ];

  const pendingReviewsCount = reviews.filter(
    (r) => String(r.status || "").toUpperCase() === "PENDING"
  ).length;

  const visibleTabs = isAdmin
    ? navTabs
    : navTabs.filter((t) => !t.adminOnly);

  const activeTabItem =
    visibleTabs.find((t) => t.id === activeTab) || visibleTabs[0];

  const overviewOrdersSource =
    liveOverviewOrders.length > 0 ? liveOverviewOrders : allOrders;

  const canExportCsv =
    isAdmin &&
    (activeTab === "overview" ||
      activeTab === "orders" ||
      activeTab === "courses" ||
      activeTab === "users" ||
      activeTab === "reviews");

  const handleExportCsv = () => {
    let filename = "codeacademy-export.csv";
    let csv = "";
    if (activeTab === "orders" || activeTab === "overview") {
      filename = `codeacademy-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      csv = buildCsvContent(
        ["شماره سفارش", "نام خریدار", "ایمیل", "مبلغ نهایی", "وضعیت", "تاریخ"],
        overviewOrdersSource.map((o) => [
          o.orderNumber,
          o.userName || "",
          o.userEmail,
          o.finalAmount,
          o.status,
          o.createdAt,
        ])
      );
    } else if (activeTab === "courses") {
      filename = `codeacademy-courses-${new Date().toISOString().slice(0, 10)}.csv`;
      csv = buildCsvContent(
        ["شناسه", "عنوان دوره", "مدرس", "قیمت", "تخفیف", "تعداد دانشجو", "منتشرشده"],
        courses.map((c) => [
          c.id,
          c.title,
          c.instructorName,
          c.price,
          c.discountPrice ?? "",
          c.studentsCount ?? 0,
          c.isPublished ? "بله" : "خیر",
        ])
      );
    } else if (activeTab === "users") {
      filename = `codeacademy-users-${new Date().toISOString().slice(0, 10)}.csv`;
      csv = buildCsvContent(
        ["نام", "ایمیل", "نام کاربری", "نقش", "تعداد سفارش", "تاریخ عضویت"],
        users.map((u) => [
          u.name,
          u.email || "",
          u.username || "",
          u.role,
          u.ordersCount,
          u.createdAt,
        ])
      );
    } else if (activeTab === "reviews") {
      filename = `codeacademy-reviews-${new Date().toISOString().slice(0, 10)}.csv`;
      csv = buildCsvContent(
        ["نویسنده", "دوره", "امتیاز", "متن دیدگاه", "وضعیت", "تاریخ"],
        reviews.map((r) => [
          r.userName,
          r.courseTitle || "",
          r.rating,
          r.comment,
          r.status,
          r.createdAt,
        ])
      );
    }

    if (!csv) return;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(t.csvDoneToast);
  };

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="admin-console min-h-screen w-full">
      <AdminSidebar
        items={visibleTabs}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isAdmin={isAdmin}
        pendingModerationCount={pendingModerationCount}
        pendingReviewsCount={pendingReviewsCount}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        supabaseStatus={supabaseStatus}
        onOpenSqlModal={() => setSqlModalOpen(true)}
      />

      <div
        className={`flex min-h-screen flex-col transition-[padding] duration-200 ease-out ${
          sidebarCollapsed ? "lg:ps-[76px]" : "lg:ps-[260px]"
        }`}
      >
        <AdminTopbar
          activeTitle={
            activeTabItem?.label ||
            (isAdmin
              ? `${t.brandName} · ${t.consoleBreadcrumb}`
              : `${t.instructorBreadcrumb} · ${user.name}`)
          }
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
          globalMenuOpen={settingsDrawerOpen}
          onToggleGlobalMenu={() => setSettingsDrawerOpen((prev) => !prev)}
          onlineCount={onlineEntries.length}
          isAdmin={isAdmin}
          adminName={user.name}
          onAddCourse={openNewCourseModal}
          canExportCsv={canExportCsv}
          onExportCsv={handleExportCsv}
          navItems={visibleTabs}
          courses={courses}
          orders={overviewOrdersSource}
          users={users}
          onNavigateTab={setActiveTab}
        />

        <SettingsDrawer
          open={settingsDrawerOpen}
          onClose={() => setSettingsDrawerOpen(false)}
          searchQuery={globalDrawerSearch}
          onSearchQueryChange={setGlobalDrawerSearch}
        />

        <main className="flex-1 w-full max-w-[1680px] mx-auto px-4 py-5 sm:px-6 sm:py-6 space-y-5">
          {!isAdmin && (
            <div className="flex items-start gap-2.5 rounded-xl px-4 py-3 text-xs adm-badge-warning">
              <Clock className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                {t.instructorNoticePrefix}{" "}
                <strong>{t.instructorNoticeBold}</strong>{" "}
                {t.instructorNoticeSuffix}
              </span>
            </div>
          )}

          {loading &&
          !["settings", "graduates", "notification"].includes(activeTab) ? (
            <div
              className="space-y-5"
              aria-busy="true"
              aria-label={t.loadingDataAria}
            >
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-7 h-[340px] adm-card animate-pulse" />
                <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="h-[160px] adm-card animate-pulse" />
                  <div className="h-[160px] adm-card animate-pulse" />
                  <div className="h-[160px] adm-card animate-pulse" />
                  <div className="h-[160px] adm-card animate-pulse" />
                </div>
              </div>
              <div className="h-72 adm-card animate-pulse" />
            </div>
          ) : (
            <div className="adm-module-surface space-y-5">
              {/* 1. OVERVIEW */}
              {activeTab === "overview" && isAdmin && (
                <AdminOverviewBento
                  stats={stats}
                  allOrders={overviewOrdersSource}
                  recentOrders={recentOrders}
                  recentRegistrations={recentRegistrations}
                  courses={courses}
                  onlineEntries={onlineEntries}
                  onlineSnapshots={onlineSnapshots}
                  onViewAllOrders={() => setActiveTab("orders")}
                  onViewCourses={() => setActiveTab("courses")}
                  onViewUsers={() => setActiveTab("users")}
                />
              )}

          {/* 2. COURSES & PRICING / FULL ACCESS / INSTRUCTOR SHARE */}
          {activeTab === "courses" && (
            <div className="overflow-x-auto rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-300 dark:border-slate-800 bg-[#DFE7F2] dark:bg-slate-950/60 text-slate-700 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3.5">عنوان دوره</th>
                    <th className="px-4 py-3.5">دپارتمان</th>
                    <th className="px-4 py-3.5">قیمت / تخفیف</th>
                    <th className="px-4 py-3.5">سهم مدرس</th>
                    <th className="px-4 py-3.5">دسترسی کامل</th>
                    <th className="px-4 py-3.5">وضعیت</th>
                    <th className="px-4 py-3.5">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300/70 dark:divide-slate-800/70 tabular-nums">
                  {courses.map((c) => {
                    const share = c.instructorSharePercent ?? 70;
                    const shareDisc = c.instructorDiscountPercent ?? 0;
                    const effectiveShare = Math.max(0, share - shareDisc);
                    const pendingSub = pendingSubmissions.find(
                      (s) =>
                        s.status === "pending" &&
                        (s.courseId === c.id ||
                          (s.payload as Record<string, unknown> | undefined)
                            ?.courseId === c.id)
                    );
                    const isCoursePending =
                      c.approvalStatus === "pending" ||
                      c.moderationStatus === "pending";
                    const needsApproval = isCoursePending || Boolean(pendingSub);

                    return (
                      <tr
                        key={c.id}
                        data-testid={`admin-course-row-${c.id}`}
                        className="hover:bg-[#DFE7F2]/60 dark:hover:bg-slate-800/30"
                      >
                        <td className="px-4 py-3.5 max-w-xs">
                          <div className="font-bold text-slate-900 dark:text-white truncate">
                            {c.title}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400">
                            {c.instructorName} · {getLevelInfo(c.level).label}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-[var(--accent-700)] dark:text-[var(--accent-400)] font-semibold">
                          {c.category.name}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-emerald-700 dark:text-emerald-400">
                            {formatToman(c.discountPrice ?? c.price)}
                          </div>
                          {c.discountPrice !== null &&
                            c.discountPrice < c.price && (
                              <div className="text-[10px] text-slate-500 line-through">
                                {formatToman(c.price)}
                              </div>
                            )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-slate-800 dark:text-slate-200">
                            {toPersianDigits(effectiveShare)}٪ خالص
                          </div>
                          {shareDisc > 0 && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-400">
                              کسر تخفیف سهم: {toPersianDigits(shareDisc)}٪
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            disabled={!isAdmin}
                            onClick={() => handleToggleFullAccess(c)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                              c.fullAccess
                                ? "bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/40"
                                : "bg-[#DFE7F2] dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                            }`}
                          >
                            <KeyRound className="h-3 w-3" />
                            <span>{c.fullAccess ? "باز (کامل)" : "عادی"}</span>
                          </button>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="space-y-1">
                            {isCoursePending ? (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                <Clock className="h-3 w-3" />
                                در انتظار تأیید مدیر
                              </span>
                            ) : c.moderationStatus === "rejected" ? (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-400">
                                <XCircle className="h-3 w-3" />
                                رد شده
                              </span>
                            ) : c.isPublished ? (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3 w-3" />
                                منتشر شده
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-500/15 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                                پیش‌نویس
                              </span>
                            )}
                            {!isCoursePending && pendingSub && (
                              <div className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                <Clock className="h-3 w-3" />
                                ویرایش در انتظار تأیید
                              </div>
                            )}
                            {c.moderationStatus === "rejected" &&
                              c.rejectionReason && (
                                <div className="max-w-[200px] text-[10px] leading-snug text-rose-600 dark:text-rose-400">
                                  دلیل: {c.rejectionReason}
                                </div>
                              )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isAdmin && needsApproval && (
                              <button
                                type="button"
                                disabled={approvingCourseId === c.id}
                                data-testid={`approve-course-${c.id}`}
                                onClick={() => handleApproveCourseDirectly(c)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>
                                  {approvingCourseId === c.id
                                    ? "در حال انتشار..."
                                    : "تایید و انتشار"}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`ویرایش ${c.title}`}
                              onClick={() => openEditCourseModal(c.id)}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-300 hover:border-[var(--accent-500)] hover:text-[var(--accent-600)]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                aria-label={`کپی ${c.title}`}
                                onClick={() => handleDuplicateCourse(c.id)}
                                className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                aria-label={`حذف دوره ${c.title}`}
                                data-testid={`delete-course-${c.id}`}
                                onClick={() => setCourseToDelete(c)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white transition-colors whitespace-nowrap"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>حذف دوره</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* 2.2 VIDEO & FILE UPLOAD MANAGER */}
          {activeTab === "media" && (
            <AdminMediaUploadManager
              courses={courses}
              onSaved={async () => {
                await loadAdminData();
              }}
            />
          )}

          {/* 3. SPECIALIZED DEPARTMENTS CRUD */}
          {activeTab === "categories" && isAdmin && (
            <AdminDepartmentsTab
              categories={categories}
              onRefresh={async () => {
                await Promise.all([loadAdminData(), refreshBootstrap()]);
              }}
            />
          )}

          {/* 3.4 LEARNING PATHS */}
          {activeTab === "roadmaps" && isAdmin && <AdminLearningPathsTab />}

          {/* 3.5 INSTRUCTOR APPROVALS */}
          {activeTab === "instructors" && isAdmin && (
            <AdminInstructorsTab onStatusChanged={loadAdminData} />
          )}

          {/* 3.8 PROGRAMMING NEWS MANAGER */}
          {activeTab === "news" && isAdmin && <AdminNewsTab />}

          {activeTab === "challenges" && isAdmin && <AdminChallengesTab />}

          {/* 4. ORDERS */}
          {activeTab === "orders" && isAdmin && (
            <div className="overflow-x-auto rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-300 dark:border-slate-800 bg-[#DFE7F2] dark:bg-slate-950/60 text-slate-700 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3.5">شماره سفارش</th>
                    <th className="px-4 py-3.5">کاربر</th>
                    <th className="px-4 py-3.5">دوره‌ها</th>
                    <th className="px-4 py-3.5">مبلغ نهایی</th>
                    <th className="px-4 py-3.5">کد رهگیری</th>
                    <th className="px-4 py-3.5">وضعیت سفارش</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300/70 dark:divide-slate-800/70 tabular-nums">
                  {allOrders.map((ord) => (
                    <tr
                      key={ord.id}
                      className="hover:bg-[#DFE7F2]/60 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3.5 font-mono font-bold text-slate-900 dark:text-white">
                        {ord.orderNumber}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                        <div>{ord.userName}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {ord.userEmail}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300 max-w-xs truncate">
                        {ord.items.map((i) => i.courseTitle).join("، ")}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-emerald-700 dark:text-emerald-400">
                        {formatToman(ord.finalAmount)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-600 dark:text-slate-400">
                        {ord.paymentRef || "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`وضعیت سفارش ${ord.orderNumber}`}
                          value={ord.status}
                          onChange={(e) =>
                            handleUpdateOrderStatus(
                              ord.id,
                              e.target.value as OrderStatus
                            )
                          }
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="PENDING">در انتظار</option>
                          <option value="COMPLETED">پرداخت موفق</option>
                          <option value="FAILED">ناموفق</option>
                          <option value="REFUNDED">مرجوع‌شده</option>
                          <option value="CANCELLED">لغو‌شده</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 5. REVIEWS MODERATION */}
          {activeTab === "reviews" && isAdmin && (
            <div className="overflow-x-auto rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-300 dark:border-slate-800 bg-[#DFE7F2] dark:bg-slate-950/60 text-slate-700 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3.5">کاربر / نقش</th>
                    <th className="px-4 py-3.5">دوره</th>
                    <th className="px-4 py-3.5">امتیاز</th>
                    <th className="px-4 py-3.5">متن دیدگاه</th>
                    <th className="px-4 py-3.5">وضعیت</th>
                    <th className="px-4 py-3.5">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300/70 dark:divide-slate-800/70 tabular-nums">
                  {reviews.map((rev) => (
                    <tr
                      key={rev.id}
                      className="hover:bg-[#DFE7F2]/60 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {rev.userName}
                        </div>
                        <span className="text-[10px] font-bold text-[var(--accent-700)] dark:text-[var(--accent-400)]">
                          {rev.authorRole === "ADMIN"
                            ? "مدیریت"
                            : rev.authorRole === "INSTRUCTOR"
                            ? "مدرس"
                            : "دانشجو"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[var(--accent-700)] dark:text-[var(--accent-400)] max-w-[180px] truncate">
                        {rev.courseTitle || rev.courseId}
                      </td>
                      <td className="px-4 py-3.5 text-amber-600 dark:text-amber-400 font-bold">
                        {toPersianDigits(rev.rating)} / ۵
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300 max-w-sm">
                        {rev.comment}
                      </td>
                      <td className="px-4 py-3.5 font-bold">
                        <span
                          className={
                            rev.status === "APPROVED"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : rev.status === "REJECTED"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-amber-700 dark:text-amber-400"
                          }
                        >
                          {rev.status === "APPROVED"
                            ? "تاییدشده"
                            : rev.status === "REJECTED"
                            ? "ردشده"
                            : "در انتظار"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {rev.status !== "APPROVED" && (
                            <button
                              type="button"
                              aria-label="تایید و انتشار دیدگاه"
                              data-testid={`approve-review-${rev.id}`}
                              onClick={() =>
                                handleModerateReview(rev.id, "APPROVED")
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>تایید و انتشار</span>
                            </button>
                          )}
                          {rev.status !== "REJECTED" && (
                            <button
                              type="button"
                              aria-label="رد دیدگاه"
                              onClick={() =>
                                handleModerateReview(rev.id, "REJECTED")
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:border-amber-500 transition-colors"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>رد</span>
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label="حذف دیدگاه"
                            data-testid={`delete-review-${rev.id}`}
                            onClick={() => handleDeleteReview(rev.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>حذف / رد</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 6. COUPONS */}
          {activeTab === "coupons" && isAdmin && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 items-start">
              <form
                onSubmit={handleCreateCoupon}
                className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900 p-5 space-y-4"
              >
                <h2 className="text-sm font-black text-slate-900 dark:text-white">
                  ساخت کد تخفیف
                </h2>
                <div>
                  <label
                    htmlFor="cpn-code"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    کد تخفیف (حروف انگلیسی)
                  </label>
                  <input
                    id="cpn-code"
                    type="text"
                    required
                    dir="ltr"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    placeholder="SUMMER25"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono uppercase"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="cpn-type"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      نوع تخفیف
                    </label>
                    <select
                      id="cpn-type"
                      value={couponType}
                      onChange={(e) =>
                        setCouponType(e.target.value as "PERCENTAGE" | "FIXED")
                      }
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="PERCENTAGE">درصدی (٪)</option>
                      <option value="FIXED">مبلغ ثابت (تومان)</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="cpn-val"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      مقدار
                    </label>
                    <input
                      id="cpn-val"
                      type="number"
                      min={1}
                      value={couponValue}
                      onChange={(e) => setCouponValue(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="cpn-max"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    سقف تعداد استفاده
                  </label>
                  <input
                    id="cpn-max"
                    type="number"
                    min={1}
                    value={couponMaxUses}
                    onChange={(e) => setCouponMaxUses(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="btn-3d w-full rounded-xl py-2.5 text-xs font-bold"
                >
                  ایجاد کد تخفیف
                </button>
              </form>

              <div className="lg:col-span-2 overflow-x-auto rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-300 dark:border-slate-800 bg-[#DFE7F2] dark:bg-slate-950/60 text-slate-700 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">کد</th>
                      <th className="px-4 py-3">مقدار</th>
                      <th className="px-4 py-3">مصرف</th>
                      <th className="px-4 py-3">وضعیت</th>
                      <th className="px-4 py-3">حذف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300/70 dark:divide-slate-800/70 tabular-nums">
                    {coupons.map((cpn) => (
                      <tr key={cpn.id}>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 dark:text-white">
                          {cpn.code}
                        </td>
                        <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 font-bold">
                          {cpn.type === "PERCENTAGE"
                            ? `${toPersianDigits(cpn.value)}٪`
                            : formatToman(cpn.value)}
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {toPersianDigits(cpn.usedCount)} /{" "}
                          {toPersianDigits(cpn.maxUses)}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleCoupon(cpn.id, !cpn.isActive)
                            }
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                              cpn.isActive
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                : "bg-[#DFE7F2] dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                            }`}
                          >
                            {cpn.isActive ? "فعال" : "غیرفعال"}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            aria-label={`حذف کد ${cpn.code}`}
                            onClick={() => handleDeleteCoupon(cpn.id)}
                            className="text-slate-500 hover:text-rose-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. USERS & MANUAL ENROLLMENT */}
          {activeTab === "users" && isAdmin && (
            <div className="overflow-x-auto rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-300 dark:border-slate-800 bg-[#DFE7F2] dark:bg-slate-950/60 text-slate-700 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3.5">نام کاربر</th>
                    <th className="px-4 py-3.5">ایمیل / موبایل</th>
                    <th className="px-4 py-3.5">نقش</th>
                    <th className="px-4 py-3.5">وضعیت حساب</th>
                    <th className="px-4 py-3.5">دوره‌های فعال</th>
                    <th className="px-4 py-3.5">اعطای دستی دسترسی دوره</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300/70 dark:divide-slate-800/70 tabular-nums">
                  {users.map((u) => {
                    const isRowAdmin =
                      isAdminIdentity({ email: u.email, role: u.role }) ||
                      u.id === user.id;
                    const isBanned = isUserBannedRecord(u);
                    return (
                      <tr
                        key={u.id}
                        data-testid={`admin-user-row-${u.id}`}
                        className={
                          isBanned
                            ? "bg-rose-500/5 dark:bg-rose-950/20"
                            : "hover:bg-[#DFE7F2]/60 dark:hover:bg-slate-800/30"
                        }
                      >
                        <td className="px-4 py-3.5 font-bold text-slate-900 dark:text-white">
                          <div className="flex items-center gap-2">
                            <span>{u.name}</span>
                            {isBanned && (
                              <span
                                data-testid={`user-banned-badge-${u.id}`}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-700 dark:text-rose-300"
                              >
                                <Ban className="h-3 w-3" />
                                مسدود شده
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-600 dark:text-slate-400">
                          <div>{u.email || "—"}</div>
                          {u.phone && (
                            <div className="text-[10px]">{u.phone}</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <select
                            aria-label={`نقش کاربر ${u.name}`}
                            disabled={u.id === user.id}
                            value={u.role}
                            onChange={(e) =>
                              handleToggleRole(
                                u.id,
                                e.target.value as
                                  | "ADMIN"
                                  | "INSTRUCTOR"
                                  | "STUDENT"
                              )
                            }
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                          >
                            <option value="STUDENT">دانشجو</option>
                            <option value="INSTRUCTOR">مدرس</option>
                            <option value="ADMIN">مدیر سیستم</option>
                          </select>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              data-testid={`user-status-badge-${u.id}`}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                                isBanned
                                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35"
                                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30"
                              }`}
                            >
                              {isBanned ? (
                                <>
                                  <Ban className="h-3 w-3" />
                                  <span>مسدود شده</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>فعال</span>
                                </>
                              )}
                            </span>
                            {isRowAdmin ? (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-800/70 px-2 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                                <ShieldCheck className="h-3 w-3 text-emerald-500" />
                                محافظت‌شده
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={togglingBanUserId === u.id}
                                data-testid={`toggle-ban-${u.id}`}
                                onClick={() =>
                                  handleToggleUserBan(u, !isBanned)
                                }
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-50 whitespace-nowrap ${
                                  isBanned
                                    ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white"
                                    : "border-rose-500/45 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white"
                                }`}
                              >
                                {isBanned ? (
                                  <>
                                    <UserCheck className="h-3.5 w-3.5" />
                                    <span>رفع مسدودیت</span>
                                  </>
                                ) : (
                                  <>
                                    <Ban className="h-3.5 w-3.5" />
                                    <span>مسدودسازی</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-emerald-700 dark:text-emerald-400 font-bold">
                          {toPersianDigits(u.enrolledCourseIds.length)} دوره
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <select
                              aria-label={`انتخاب دوره برای ${u.name}`}
                              value={grantCourseMap[u.id] || courses[0]?.id || ""}
                              onChange={(e) =>
                                setGrantCourseMap((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value,
                                }))
                              }
                              className="max-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-200"
                            >
                              {courses.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.title}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleGrantEnrollment(u.id)}
                              className="rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[var(--accent-500)] shrink-0"
                            >
                              فعال‌سازی
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

            </div>
          )}

          {/* GRADUATES MANAGER */}
          {activeTab === "graduates" && isAdmin && <AdminGraduatesTab />}

          {/* LIVE NOTIFICATION (SUPABASE SQL) */}
          {activeTab === "notification" && isAdmin && (
            <AdminLiveNotificationTab />
          )}

          {/* 8. PLATFORM SETTINGS */}
          {activeTab === "settings" && isAdmin && <AdminSettingsTab />}
        </main>
      </div>

      <AdminSqlModal
        open={sqlModalOpen}
        onClose={() => setSqlModalOpen(false)}
        status={supabaseStatus}
      />

      {/* COURSE & CURRICULUM BUILDER MODAL */}
      {courseModalOpen && courseForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="ویرایشگر دوره، قیمت‌گذاری و سرفصل‌ها"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900 px-6 py-4">
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                {courseForm.id
                  ? "ویرایش دوره، تخفیف‌ها و سهم مدرس"
                  : "ایجاد دوره جدید"}
              </h2>
              <button
                type="button"
                aria-label="بستن ویرایشگر دوره"
                onClick={() => setCourseModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-400 hover:bg-[#E2E8F0] dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveCourse}
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="course-title"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    عنوان دوره *
                  </label>
                  <input
                    id="course-title"
                    type="text"
                    required
                    value={courseForm.title}
                    onChange={(e) =>
                      setCourseForm({ ...courseForm, title: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="course-category"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    دپارتمان تخصصی
                  </label>
                  <select
                    id="course-category"
                    value={courseForm.categoryId}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        categoryId: e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="course-level"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    سطح دوره
                  </label>
                  <select
                    id="course-level"
                    value={courseForm.level}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        level: e.target.value as CourseLevel,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="ALL_LEVELS">مقدماتی تا پیشرفته</option>
                    <option value="BEGINNER">مقدماتی</option>
                    <option value="INTERMEDIATE">متوسط</option>
                    <option value="ADVANCED">پیشرفته</option>
                  </select>
                </div>

                {/* Pricing & Quick Discount Panel */}
                <div className="sm:col-span-2 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950/60 p-4 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
                    <Percent className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>قیمت‌گذاری دوره، تخفیف و تنظیم سهم مدرس</span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="course-price"
                        className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        قیمت اصلی (تومان)
                      </label>
                      <input
                        id="course-price"
                        type="number"
                        min={0}
                        value={courseForm.price}
                        onChange={(e) =>
                          setCourseForm({
                            ...courseForm,
                            price: Number(e.target.value),
                          })
                        }
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="course-discount"
                        className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        قیمت با تخفیف دوره (اختیاری)
                      </label>
                      <input
                        id="course-discount"
                        type="number"
                        min={0}
                        value={courseForm.discountPrice}
                        onChange={(e) =>
                          setCourseForm({
                            ...courseForm,
                            discountPrice: e.target.value,
                          })
                        }
                        placeholder="خالی = بدون تخفیف"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                  </div>

                  {/* Quick % Discount Helpers */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-slate-600 dark:text-slate-400 font-semibold ml-1">
                      تخفیف سریع:
                    </span>
                    {[10, 20, 30, 50].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() =>
                          setCourseForm({
                            ...courseForm,
                            discountPrice: String(
                              Math.round((courseForm.price * (100 - pct)) / 100)
                            ),
                          })
                        }
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-900 px-2.5 py-1 font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15"
                      >
                        {toPersianDigits(pct)}٪ تخفیف
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setCourseForm({ ...courseForm, discountPrice: "" })
                      }
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-slate-600 dark:text-slate-400 hover:text-rose-500"
                    >
                      حذف تخفیف
                    </button>
                  </div>

                  {/* Instructor Share & Commission Discount */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-slate-300/80 dark:border-slate-800 pt-3">
                    <div>
                      <label
                        htmlFor="course-inst-share"
                        className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        درصد سهم پایه مدرس (٪)
                      </label>
                      <input
                        id="course-inst-share"
                        type="number"
                        min={0}
                        max={100}
                        value={courseForm.instructorSharePercent}
                        onChange={(e) =>
                          setCourseForm({
                            ...courseForm,
                            instructorSharePercent: Math.min(
                              100,
                              Math.max(0, Number(e.target.value))
                            ),
                          })
                        }
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="course-inst-discount"
                        className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        تخفیف / کسر از سهم مدرس (٪)
                      </label>
                      <input
                        id="course-inst-discount"
                        type="number"
                        min={0}
                        max={100}
                        value={courseForm.instructorDiscountPercent}
                        onChange={(e) =>
                          setCourseForm({
                            ...courseForm,
                            instructorDiscountPercent: Math.min(
                              100,
                              Math.max(0, Number(e.target.value))
                            ),
                          })
                        }
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                  </div>
                  <div className="text-[11px] font-bold text-[var(--accent-700)] dark:text-[var(--accent-300)] tabular-nums">
                    سهم خالص قابل پرداخت به مدرس از هر فروش:{" "}
                    {toPersianDigits(
                      Math.max(
                        0,
                        courseForm.instructorSharePercent -
                          courseForm.instructorDiscountPercent
                      )
                    )}
                    ٪
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="course-instructor"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    نام مدرس
                  </label>
                  <input
                    id="course-instructor"
                    type="text"
                    value={courseForm.instructorName}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        instructorName: e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="course-duration"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    مدت زمان آموزش
                  </label>
                  <input
                    id="course-duration"
                    type="text"
                    value={courseForm.duration}
                    onChange={(e) =>
                      setCourseForm({ ...courseForm, duration: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                {/* Thumbnail */}
                <div className="sm:col-span-2">
                  <label
                    htmlFor="course-thumbnail-preset"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    تصویر کاور دوره
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <img
                      src={resolveCourseThumbnail(courseForm.thumbnail)}
                      alt={courseForm.title || "پیش‌نمایش کاور"}
                      onError={(e) => {
                        e.currentTarget.src = DEFAULT_COURSE_THUMBNAIL;
                      }}
                      className="h-14 w-24 rounded-xl object-cover border border-slate-300 dark:border-slate-800 bg-slate-950 shrink-0"
                    />
                    <div className="flex-1 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          id="course-thumbnail-preset"
                          value={
                            COURSE_THUMBNAIL_PRESETS.some(
                              (p) => p.legacyPath === courseForm.thumbnail
                            )
                              ? courseForm.thumbnail
                              : "custom"
                          }
                          onChange={(e) => {
                            if (e.target.value !== "custom") {
                              setCourseForm({
                                ...courseForm,
                                thumbnail: e.target.value,
                              });
                            }
                          }}
                          className="rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                        >
                          {COURSE_THUMBNAIL_PRESETS.map((preset) => (
                            <option key={preset.id} value={preset.legacyPath}>
                              طرح آماده: {preset.label}
                            </option>
                          ))}
                          <option value="custom">آدرس تصویر دلخواه</option>
                        </select>
                        <input
                          id="course-thumbnail-url"
                          type="text"
                          dir="ltr"
                          aria-label="آدرس تصویر کاور دوره"
                          value={courseForm.thumbnail}
                          onChange={(e) =>
                            setCourseForm({
                              ...courseForm,
                              thumbnail: e.target.value,
                            })
                          }
                          placeholder="https://..."
                          className="rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft-bg)] px-3 py-1.5 text-[11px] font-bold text-[var(--accent-text)] transition-colors hover:opacity-90">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {uploadingThumbnail
                            ? "در حال آپلود..."
                            : "آپلود فایل تصویر کاور"}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          disabled={uploadingThumbnail}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleThumbnailUpload(file);
                            e.currentTarget.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="course-shortdesc"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    معرفی کوتاه *
                  </label>
                  <input
                    id="course-shortdesc"
                    type="text"
                    required
                    value={courseForm.shortDesc}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        shortDesc: e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="course-desc"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    توضیحات کامل دوره
                  </label>
                  <textarea
                    id="course-desc"
                    rows={3}
                    value={courseForm.description}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        description: e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={courseForm.isPublished}
                      onChange={(e) =>
                        setCourseForm({
                          ...courseForm,
                          isPublished: e.target.checked,
                        })
                      }
                    />
                    <span>انتشار عمومی در کاتالوگ</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={courseForm.isFeatured}
                      onChange={(e) =>
                        setCourseForm({
                          ...courseForm,
                          isFeatured: e.target.checked,
                        })
                      }
                    />
                    <span>نمایش در دوره‌های ویژه</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    <input
                      type="checkbox"
                      checked={courseForm.fullAccess}
                      onChange={(e) =>
                        setCourseForm({
                          ...courseForm,
                          fullAccess: e.target.checked,
                        })
                      }
                    />
                    <span>فعال‌سازی دسترسی کامل (Full Access)</span>
                  </label>
                </div>
              </div>

              {/* Dynamic Curriculum Builder */}
              <div className="border-t border-slate-300 dark:border-slate-800 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-[var(--accent-700)] dark:text-[var(--accent-400)]">
                    ساختار فصل‌ها و جلسات
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setCourseForm({
                        ...courseForm,
                        chapters: [
                          ...courseForm.chapters,
                          {
                            id: `ch_${Date.now()}`,
                            title: `فصل ${toPersianDigits(
                              courseForm.chapters.length + 1
                            )}`,
                            position: courseForm.chapters.length + 1,
                            lessons: [],
                          },
                        ],
                      })
                    }
                    className="rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[var(--accent-600)]"
                  >
                    + افزودن فصل
                  </button>
                </div>

                {courseForm.chapters.map((ch, cIdx) => (
                  <div
                    key={ch.id}
                    className="rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950/60 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ch.title}
                        onChange={(e) => {
                          const next = [...courseForm.chapters];
                          next[cIdx] = { ...ch, title: e.target.value };
                          setCourseForm({ ...courseForm, chapters: next });
                        }}
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...courseForm.chapters];
                          next[cIdx] = {
                            ...ch,
                            lessons: [
                              ...ch.lessons,
                              {
                                id: `ls_${Date.now()}`,
                                title: "جلسه جدید",
                                duration: "۲۰:۰۰",
                                videoUrl: "",
                                isFree: false,
                                position: ch.lessons.length + 1,
                                attachments: [],
                              },
                            ],
                          };
                          setCourseForm({ ...courseForm, chapters: next });
                        }}
                        className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft-bg)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-primary)] hover:text-[var(--accent-on-primary)]"
                      >
                        + جلسه
                      </button>
                      <button
                        type="button"
                        aria-label={`حذف فصل ${ch.title}`}
                        onClick={() =>
                          setCourseForm({
                            ...courseForm,
                            chapters: courseForm.chapters.filter(
                              (_, i) => i !== cIdx
                            ),
                          })
                        }
                        className="p-1.5 text-slate-500 hover:text-rose-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {ch.lessons.map((les, lIdx) => (
                      <div
                        key={les.id}
                        className="flex flex-wrap items-center gap-2 pr-4"
                      >
                        <input
                          type="text"
                          value={les.title}
                          onChange={(e) => {
                            const next = [...courseForm.chapters];
                            const lessons = [...ch.lessons];
                            lessons[lIdx] = { ...les, title: e.target.value };
                            next[cIdx] = { ...ch, lessons };
                            setCourseForm({ ...courseForm, chapters: next });
                          }}
                          placeholder="عنوان جلسه"
                          className="flex-1 min-w-[160px] rounded-lg border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-200"
                        />
                        <input
                          type="text"
                          value={les.duration}
                          onChange={(e) => {
                            const next = [...courseForm.chapters];
                            const lessons = [...ch.lessons];
                            lessons[lIdx] = { ...les, duration: e.target.value };
                            next[cIdx] = { ...ch, lessons };
                            setCourseForm({ ...courseForm, chapters: next });
                          }}
                          className="w-20 rounded-lg border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-200 text-center"
                        />
                        <label className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <input
                            type="checkbox"
                            checked={les.isFree}
                            onChange={(e) => {
                              const next = [...courseForm.chapters];
                              const lessons = [...ch.lessons];
                              lessons[lIdx] = {
                                ...les,
                                isFree: e.target.checked,
                              };
                              next[cIdx] = { ...ch, lessons };
                              setCourseForm({ ...courseForm, chapters: next });
                            }}
                          />
                          <span>رایگان</span>
                        </label>
                        <button
                          type="button"
                          aria-label={`حذف جلسه ${les.title}`}
                          onClick={() => {
                            const next = [...courseForm.chapters];
                            next[cIdx] = {
                              ...ch,
                              lessons: ch.lessons.filter((_, i) => i !== lIdx),
                            };
                            setCourseForm({ ...courseForm, chapters: next });
                          }}
                          className="p-1 text-slate-500 hover:text-rose-500"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-300 dark:border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => setCourseModalOpen(false)}
                  className="btn-3d-secondary rounded-xl px-5 py-2.5 text-xs font-bold"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={savingCourse}
                  className="btn-3d rounded-xl px-6 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  {savingCourse ? "در حال ذخیره..." : "ذخیره دوره"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE COURSE CONFIRMATION MODAL */}
      {courseToDelete && (
        <div
          data-testid="delete-course-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="تأیید حذف دائمی دوره"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-rose-500/40 bg-[#F1F5F9] dark:bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-300 dark:border-slate-800 bg-rose-500/10 px-5 py-4">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-5 w-5" />
                <h2 className="text-sm font-black">تأیید حذف دائمی دوره</h2>
              </div>
              <button
                type="button"
                aria-label="بستن پنجره حذف دوره"
                onClick={() => !deletingCourse && setCourseToDelete(null)}
                className="rounded-lg p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                آیا از حذف دائمی دوره{" "}
                <strong className="text-slate-900 dark:text-white">
                  «{courseToDelete.title}»
                </strong>{" "}
                اطمینان دارید؟ این عملیات غیرقابل بازگشت است و دوره بلافاصله از
                پایگاه‌داده Supabase، صفحه اصلی، کاتالوگ دوره‌ها، جستجو و
                مسیرهای یادگیری حذف خواهد شد.
              </p>
              <div
                data-testid="delete-course-enrolled-count"
                className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs"
              >
                <span className="font-bold text-amber-900 dark:text-amber-200">
                  تعداد دانشجویان ثبت‌نام‌شده در این دوره:
                </span>
                <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 font-black text-amber-900 dark:text-amber-200 tabular-nums">
                  {toPersianDigits(courseToDelete.studentsCount ?? 0)} دانشجو
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                تمامی ارجاعات باقی‌مانده (دسترسی‌های ثبت‌نام، دیدگاه‌ها، ارسال‌های
                در انتظار و مسیرهای یادگیری) نیز به‌صورت ایمن پاک‌سازی می‌شوند.
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={deletingCourse}
                  onClick={() => setCourseToDelete(null)}
                  className="btn-3d-secondary rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  disabled={deletingCourse}
                  data-testid="confirm-delete-course-btn"
                  onClick={handleConfirmDeleteCourse}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-rose-600/25 hover:bg-rose-500 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>
                    {deletingCourse ? "در حال حذف..." : "تأیید و حذف دائمی دوره"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
