import React, { useCallback, useEffect, useState } from "react";
import { Link } from "../router";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../lib/api";
import { uploadCourseAssetToSupabase } from "../lib/supabaseStorage";
import { syncSupabaseAuthSessionToLocalStore } from "../lib/localBackend";
import { filterInstructorCourses } from "../lib/accessControl";
import {
  CODEACADEMY_REALTIME_EVENT,
  type RealtimeSyncEventDetail,
} from "../lib/realtimeSync";
import { AuthLoadingGate } from "../components/auth/AuthLoadingGate";
import { AdminMediaUploadManager } from "../components/admin/AdminMediaUploadManager";
import {
  COURSE_THUMBNAIL_PRESETS,
  DEFAULT_COURSE_THUMBNAIL,
  resolveCourseThumbnail,
} from "../data/courseAssets";
import {
  formatPersianDate,
  formatToman,
  getLevelInfo,
  toPersianDigits,
} from "../utils/formatters";
import type {
  ChapterItem,
  ContentSubmissionItem,
  CourseLevel,
  CourseSummary,
} from "../types";
import { toast } from "sonner";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Edit3,
  FileCheck2,
  Film,
  GraduationCap,
  Plus,
  ShieldAlert,
  Upload,
  X,
  XCircle,
} from "lucide-react";

type InstructorTab = "courses" | "media" | "submissions";

interface InstructorCourseFormState {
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
  chapters: ChapterItem[];
}

export function InstructorPanelPage() {
  const { user, categories, refreshBootstrap, refreshAuthUser, isAuthLoading } =
    useAuth();

  const isAdmin = user?.role === "ADMIN";
  const isApprovedInstructor =
    user?.role === "INSTRUCTOR" &&
    user?.instructorStatus !== "pending" &&
    user?.instructorStatus !== "rejected";
  const isPendingInstructor = user?.instructorStatus === "pending";

  const [activeTab, setActiveTab] = useState<InstructorTab>("courses");
  const [loading, setLoading] = useState(true);
  const [myCourses, setMyCourses] = useState<CourseSummary[]>([]);
  const [submissions, setSubmissions] = useState<ContentSubmissionItem[]>([]);

  // Course Editor Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [savingCourse, setSavingCourse] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [thumbUploadProgress, setThumbUploadProgress] = useState(0);
  const [courseForm, setCourseForm] =
    useState<InstructorCourseFormState | null>(null);

  const hasLoadedOnceRef = React.useRef(false);

  const loadInstructorData = useCallback(async () => {
    if (!user || (!isApprovedInstructor && !isAdmin)) {
      setLoading(false);
      return;
    }
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    syncSupabaseAuthSessionToLocalStore(user);
    try {
      const [coursesRes, subsRes] = await Promise.allSettled([
        apiRequest<{ courses: CourseSummary[] }>(
          "/api/courses?includeUnpublished=true&scope=instructor&limit=100"
        ),
        apiRequest<{ submissions: ContentSubmissionItem[] }>(
          "/api/instructor/submissions"
        ),
      ]);

      if (coursesRes.status === "fulfilled") {
        // Strict defense-in-depth client scoping: ONLY courses owned by this instructor
        const scoped = isAdmin
          ? coursesRes.value.courses
          : filterInstructorCourses(coursesRes.value.courses, user);
        setMyCourses(scoped);
      }

      if (subsRes.status === "fulfilled") {
        setSubmissions(subsRes.value.submissions || []);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در بارگذاری پنل مدرس"
      );
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  }, [user, isApprovedInstructor, isAdmin]);

  useEffect(() => {
    if (isAuthLoading || !user) return;
    void refreshAuthUser();
  }, [isAuthLoading, user?.id, refreshAuthUser]);

  useEffect(() => {
    if (isAuthLoading) return;
    void loadInstructorData();
  }, [
    isAuthLoading,
    user?.id,
    user?.role,
    user?.instructorStatus,
    loadInstructorData,
  ]);

  useEffect(() => {
    if (!user) return;
    const onRealtime = (ev: Event) => {
      const detail = (ev as CustomEvent<RealtimeSyncEventDetail>).detail;
      if (!detail) return;
      if (detail.table === "users" || detail.table === "instructors") {
        void refreshAuthUser();
      }
      if (
        detail.table === "courses" ||
        detail.table === "content_submissions" ||
        detail.table === "instructors"
      ) {
        void loadInstructorData();
      }
    };
    window.addEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    return () => {
      window.removeEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    };
  }, [user, loadInstructorData, refreshAuthUser]);

  if (isAuthLoading) {
    return <AuthLoadingGate message="در حال بارگذاری پنل مدرسین..." />;
  }

  if (!user || (!isApprovedInstructor && !isAdmin)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900 p-8 space-y-4 shadow-xl">
          {isPendingInstructor ? (
            <>
              <Clock className="mx-auto h-10 w-10 text-amber-500" />
              <h1 className="text-lg font-black text-slate-900 dark:text-white">
                حساب مدرسی شما در انتظار تأیید مدیریت است
              </h1>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                درخواست شما ثبت شده است. بلافاصله پس از تأیید مدیر سیستم، پنل
                اختصاصی مدیریت دوره‌ها و آپلود ویدیو به‌صورت خودکار برای شما فعال
                خواهد شد.
              </p>
              <Link
                href="/dashboard"
                className="btn-3d inline-block rounded-xl px-6 py-3 text-xs font-bold"
              >
                بازگشت به پنل کاربری
              </Link>
            </>
          ) : (
            <>
              <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
              <h1 className="text-lg font-black text-slate-900 dark:text-white">
                دسترسی اختصاصی مدرسین تأییدشده
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                برای ورود به پنل تدریس و مدیریت دوره‌های خود باید با حساب مدرس
                تأییدشده وارد شوید.
              </p>
              <Link
                href="/auth/login?redirect=/instructor"
                className="btn-3d inline-block rounded-xl px-6 py-3 text-xs font-bold"
              >
                ورود با حساب مدرس
              </Link>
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
      duration: "۲۰ ساعت",
      prerequisites: "آشنایی مقدماتی با برنامه‌نویسی",
      instructorName: user.name,
      instructorTitle: "مدرس تخصصی کدآکادمی",
      categoryId: categories[0]?.id || "",
      chapters: [
        {
          id: `temp_ch_${Date.now()}`,
          title: "فصل اول: شروع سریع و معماری پروژه",
          position: 1,
          lessons: [
            {
              id: `temp_ls_${Date.now()}`,
              title: "معرفی دوره و نقشه راه",
              duration: "۱۲:۰۰",
              videoUrl: "",
              isFree: true,
              position: 1,
              attachments: [],
            },
          ],
        },
      ],
    });
    setModalOpen(true);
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
        instructorName: c.instructorName || user.name,
        instructorTitle: c.instructorTitle || "مدرس تخصصی کدآکادمی",
        categoryId: c.categoryId || c.category?.id || categories[0]?.id || "",
        chapters: c.chapters || [],
      });
      setModalOpen(true);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در بارگذاری اطلاعات دوره"
      );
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
        const res = await apiRequest<{
          pendingApproval?: boolean;
          queuedEdit?: boolean;
        }>(`/api/admin/courses/${courseForm.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        if (res.queuedEdit) {
          toast.success(
            "تغییرات دوره با وضعیت «در انتظار تأیید مدیر» ثبت شد. نسخه فعلی تا زمان تأیید همچنان در سایت فعال می‌ماند."
          );
        } else {
          toast.success(
            res.pendingApproval || !isAdmin
              ? "ویرایش دوره با وضعیت «در انتظار تأیید مدیر» ثبت شد و پس از بررسی منتشر می‌شود."
              : "دوره با موفقیت به‌روزرسانی شد."
          );
        }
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
            ? "دوره جدید با وضعیت «در انتظار تأیید مدیر» ثبت شد و تا زمان تأیید در کاتالوگ عمومی نمایش داده نمی‌شود."
            : "دوره جدید ایجاد شد."
        );
      }
      setModalOpen(false);
      await Promise.all([loadInstructorData(), refreshBootstrap()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در ذخیره دوره");
    } finally {
      setSavingCourse(false);
    }
  };

  const handleThumbnailUpload = async (file: File) => {
    if (!courseForm) return;
    setUploadingThumb(true);
    setThumbUploadProgress(15);
    try {
      const { url } = await uploadCourseAssetToSupabase(file, {
        folder: "thumbnails",
        onProgress: (pct) => setThumbUploadProgress(pct),
      });
      setCourseForm({ ...courseForm, thumbnail: url });
      toast.success("تصویر کاور دوره در فضای ابری آپلود شد.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در آپلود تصویر");
    } finally {
      setUploadingThumb(false);
      setThumbUploadProgress(0);
    }
  };

  const pendingSubmissionsList = submissions.filter(
    (s) => s.status === "pending"
  );
  const publishedCount = myCourses.filter(
    (c) => c.isPublished && c.approvalStatus !== "pending"
  ).length;
  const pendingCoursesCount = myCourses.filter(
    (c) => c.approvalStatus === "pending" || c.moderationStatus === "pending"
  ).length;
  const totalStudents = myCourses.reduce(
    (sum, c) => sum + (c.studentsCount || 0),
    0
  );

  return (
    <div
      data-testid="instructor-panel-page"
      className="w-full max-w-[1840px] mx-auto px-5 py-10 sm:px-8 lg:px-12 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-300 dark:border-slate-800 pb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <GraduationCap className="h-4 w-4" />
            <span>پنل اختصاصی مدرسین کدآکادمی</span>
          </span>
          <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">
            مدیریت دوره‌های من · {user.name}
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            در این بخش فقط دوره‌های ثبت‌شده توسط شما نمایش داده می‌شوند و تمام
            ارسال‌ها پیش از انتشار عمومی توسط مدیریت بررسی می‌گردند.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {isAdmin && (
            <Link
              href="/admin"
              className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"
            >
              <span>کنسول مدیریت کل</span>
            </Link>
          )}
          <button
            type="button"
            data-testid="instructor-new-course-btn"
            onClick={openNewCourseModal}
            className="btn-3d inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>ثبت دوره جدید</span>
          </button>
        </div>
      </div>

      {/* Approval Policy Notice */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
        <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <span>
          دوره‌های جدید شما با وضعیت{" "}
          <strong>«در انتظار تأیید مدیر»</strong> ذخیره می‌شوند و تا زمان تأیید
          در کاتالوگ عمومی مخفی می‌مانند. همچنین ویرایش دوره‌های منتشرشده به‌صورت
          صف تأیید ثبت می‌شود تا نسخه فعلی دوره بدون قطعی برای دانشجویان در دسترس
          بماند.
        </span>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 tabular-nums">
        <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-4">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            دوره‌های من
          </div>
          <div
            data-testid="instructor-courses-count"
            className="mt-1.5 text-xl font-black text-slate-900 dark:text-white"
          >
            {toPersianDigits(myCourses.length)} دوره
          </div>
        </div>
        <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-4">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            منتشرشده در کاتالوگ
          </div>
          <div className="mt-1.5 text-xl font-black text-emerald-700 dark:text-emerald-400">
            {toPersianDigits(publishedCount)} دوره
          </div>
        </div>
        <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-4">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            در انتظار تأیید مدیر
          </div>
          <div className="mt-1.5 text-xl font-black text-amber-700 dark:text-amber-400">
            {toPersianDigits(
              Math.max(pendingCoursesCount, pendingSubmissionsList.length)
            )}{" "}
            مورد
          </div>
        </div>
        <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-4">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            دانشجویان دوره‌های من
          </div>
          <div className="mt-1.5 text-xl font-black text-[var(--accent-700)] dark:text-[var(--accent-400)]">
            {toPersianDigits(totalStudents)} نفر
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          {
            id: "courses" as const,
            label: `دوره‌های من (${toPersianDigits(myCourses.length)})`,
            icon: BookOpen,
          },
          {
            id: "media" as const,
            label: "ویدیو و فایل سرفصل‌ها",
            icon: Film,
          },
          {
            id: "submissions" as const,
            label: `ارسال‌ها و تأییدیه مدیر (${toPersianDigits(submissions.length)})`,
            icon: FileCheck2,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`instructor-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                active
                  ? "bg-[var(--accent-600)] text-white shadow-sm"
                  : "border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-[#DFE7F2] dark:hover:bg-slate-800"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      {loading ? (
        <div className="h-64 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E2E8F0] dark:bg-slate-900/50 animate-pulse" />
      ) : (
        <>
          {activeTab === "courses" && (
            <div>
              {myCourses.length === 0 ? (
                <div
                  data-testid="instructor-empty-courses"
                  className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70 p-10 text-center space-y-4"
                >
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-500)]/15 text-[var(--accent-600)] dark:text-[var(--accent-400)]">
                    <BookOpen className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-black text-slate-900 dark:text-white">
                      هنوز دوره‌ای ثبت نکرده‌اید
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                      اولین دوره آموزشی خود را بسازید. پس از ثبت سرفصل‌ها و
                      تأیید مدیریت، دوره به‌صورت زنده در کاتالوگ سایت منتشر
                      می‌شود.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openNewCourseModal}
                    className="btn-3d inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
                  >
                    <Plus className="h-4 w-4" />
                    <span>ایجاد اولین دوره</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70">
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-slate-300 dark:border-slate-800 bg-[#DFE7F2] dark:bg-slate-950/60 text-slate-700 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3.5">دوره</th>
                        <th className="px-4 py-3.5">دپارتمان</th>
                        <th className="px-4 py-3.5">قیمت</th>
                        <th className="px-4 py-3.5">دانشجویان</th>
                        <th className="px-4 py-3.5">وضعیت انتشار</th>
                        <th className="px-4 py-3.5">عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-300/70 dark:divide-slate-800/70 tabular-nums">
                      {myCourses.map((c) => {
                        const isPending =
                          c.approvalStatus === "pending" ||
                          c.moderationStatus === "pending";
                        const hasPendingEdit = pendingSubmissionsList.some(
                          (s) =>
                            s.type === "course_edit" &&
                            (s.courseId === c.id ||
                              (s.payload as Record<string, unknown> | undefined)
                                ?.courseId === c.id)
                        );
                        return (
                          <tr
                            key={c.id}
                            data-testid={`instructor-course-row-${c.id}`}
                            className="hover:bg-[#DFE7F2]/60 dark:hover:bg-slate-800/30"
                          >
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-3">
                                <img
                                  src={resolveCourseThumbnail(c.thumbnail)}
                                  alt={c.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    e.currentTarget.src =
                                      DEFAULT_COURSE_THUMBNAIL;
                                  }}
                                  className="h-11 w-16 rounded-lg object-cover shrink-0 bg-slate-950"
                                />
                                <div className="min-w-0 max-w-xs">
                                  <div className="font-bold text-slate-900 dark:text-white truncate">
                                    {c.title}
                                  </div>
                                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                    {getLevelInfo(c.level).label} · {c.duration}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-[var(--accent-700)] dark:text-[var(--accent-400)] font-semibold">
                              {c.category.name}
                            </td>
                            <td className="px-4 py-3.5 font-bold text-emerald-700 dark:text-emerald-400">
                              {formatToman(c.discountPrice ?? c.price)}
                            </td>
                            <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300 font-bold">
                              {toPersianDigits(c.studentsCount ?? 0)} نفر
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="space-y-1">
                                {isPending ? (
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
                                {!isPending && hasPendingEdit && (
                                  <div className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                    <Clock className="h-3 w-3" />
                                    ویرایش در انتظار تأیید
                                  </div>
                                )}
                                {c.moderationStatus === "rejected" &&
                                  c.rejectionReason && (
                                    <div className="max-w-[220px] text-[10px] leading-snug text-rose-600 dark:text-rose-400">
                                      دلیل: {c.rejectionReason}
                                    </div>
                                  )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <button
                                type="button"
                                data-testid={`instructor-edit-course-${c.id}`}
                                onClick={() => openEditCourseModal(c.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-200 hover:border-[var(--accent-500)] hover:text-[var(--accent-600)] transition-colors whitespace-nowrap"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>ویرایش و سرفصل‌ها</span>
                              </button>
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

          {activeTab === "media" &&
            (myCourses.length === 0 ? (
              <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70 p-10 text-center space-y-3">
                <Film className="mx-auto h-8 w-8 text-slate-500" />
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  ابتدا یک دوره برای خود ایجاد کنید
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  پس از ایجاد دوره، می‌توانید ویدیوها و فایل‌های تمرینی هر فصل را
                  از این بخش آپلود و مدیریت کنید.
                </p>
                <button
                  type="button"
                  onClick={openNewCourseModal}
                  className="btn-3d inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold"
                >
                  <Plus className="h-4 w-4" />
                  <span>ثبت دوره جدید</span>
                </button>
              </div>
            ) : (
              <AdminMediaUploadManager
                courses={myCourses}
                onSaved={loadInstructorData}
              />
            ))}

          {activeTab === "submissions" && (
            <div className="overflow-x-auto rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70">
              {submissions.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-600 dark:text-slate-400">
                  هنوز درخواستی برای تأیید ثبت نشده است.
                </div>
              ) : (
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-300 dark:border-slate-800 bg-[#DFE7F2] dark:bg-slate-950/60 text-slate-700 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3.5">عنوان ارسال</th>
                      <th className="px-4 py-3.5">نوع</th>
                      <th className="px-4 py-3.5">تاریخ ثبت</th>
                      <th className="px-4 py-3.5">وضعیت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300/70 dark:divide-slate-800/70 tabular-nums">
                    {submissions.map((sub) => (
                      <tr key={sub.id}>
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {sub.courseTitle}
                          </div>
                          {sub.summary && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                              {sub.summary}
                            </div>
                          )}
                          {sub.status === "rejected" && sub.rejectionReason && (
                            <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                              دلیل رد: {sub.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                          {sub.type === "course_create"
                            ? "دوره جدید"
                            : sub.type === "course_edit"
                            ? "ویرایش دوره / سرفصل"
                            : "محتوای آموزشی"}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400">
                          {formatPersianDate(sub.createdAt)}
                        </td>
                        <td className="px-4 py-3.5">
                          {sub.status === "approved" ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              تأیید و منتشر شده
                            </span>
                          ) : sub.status === "rejected" ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-400">
                              <XCircle className="h-3 w-3" />
                              رد شده
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                              <Clock className="h-3 w-3" />
                              در انتظار تأیید مدیر
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}

      {/* COURSE & CHAPTERS MODAL */}
      {modalOpen && courseForm && (
        <div
          data-testid="instructor-course-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="ویرایشگر دوره مدرس"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900 px-6 py-4">
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                {courseForm.id
                  ? "ویرایش دوره و سرفصل‌ها (ارسال برای تأیید)"
                  : "ثبت دوره جدید (ارسال برای تأیید مدیر)"}
              </h2>
              <button
                type="button"
                aria-label="بستن فرم دوره"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-400 hover:bg-[#E2E8F0] dark:hover:bg-slate-800"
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
                    htmlFor="inst-course-title"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    عنوان دوره *
                  </label>
                  <input
                    id="inst-course-title"
                    data-testid="instructor-course-title-input"
                    type="text"
                    required
                    value={courseForm.title}
                    onChange={(e) =>
                      setCourseForm({ ...courseForm, title: e.target.value })
                    }
                    placeholder="مثلاً: آموزش جامع معماری میکروسرویس با Go"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:border-[var(--accent-500)] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inst-course-cat"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    دپارتمان *
                  </label>
                  <select
                    id="inst-course-cat"
                    required
                    value={courseForm.categoryId}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        categoryId: e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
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
                    htmlFor="inst-course-level"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    سطح دوره
                  </label>
                  <select
                    id="inst-course-level"
                    value={courseForm.level}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        level: e.target.value as CourseLevel,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="BEGINNER">مقدماتی</option>
                    <option value="INTERMEDIATE">متوسط</option>
                    <option value="ADVANCED">پیشرفته</option>
                    <option value="ALL_LEVELS">مقدماتی تا پیشرفته</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="inst-course-price"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    قیمت اصلی (تومان) *
                  </label>
                  <input
                    id="inst-course-price"
                    type="number"
                    min={0}
                    required
                    value={courseForm.price}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        price: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white font-mono"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inst-course-duration"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    مدت زمان دوره
                  </label>
                  <input
                    id="inst-course-duration"
                    type="text"
                    value={courseForm.duration}
                    onChange={(e) =>
                      setCourseForm({ ...courseForm, duration: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="inst-course-short"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    معرفی کوتاه *
                  </label>
                  <input
                    id="inst-course-short"
                    data-testid="instructor-course-short-input"
                    type="text"
                    required
                    value={courseForm.shortDesc}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        shortDesc: e.target.value,
                      })
                    }
                    placeholder="خلاصه یک‌خطی از پروژه و خروجی دوره"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="inst-course-desc"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    توضیحات کامل دوره *
                  </label>
                  <textarea
                    id="inst-course-desc"
                    data-testid="instructor-course-desc-input"
                    rows={3}
                    required
                    value={courseForm.description}
                    onChange={(e) =>
                      setCourseForm({
                        ...courseForm,
                        description: e.target.value,
                      })
                    }
                    placeholder="توضیحات کامل درباره مباحث، پروژه‌ها و پیش‌نیازهای دوره..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    تصویر کاور دوره
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={courseForm.thumbnail}
                      onChange={(e) =>
                        setCourseForm({
                          ...courseForm,
                          thumbnail: e.target.value,
                        })
                      }
                      className="flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#E9EFF6] dark:bg-slate-950 px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 hover:border-[var(--accent-500)]">
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {uploadingThumb
                          ? `در حال آپلود (${toPersianDigits(thumbUploadProgress)}٪)...`
                          : "آپلود تصویر"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingThumb}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleThumbnailUpload(file);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Chapters & Lessons Builder */}
              <div className="space-y-3 border-t border-slate-300 dark:border-slate-800 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-slate-900 dark:text-white">
                    سرفصل‌ها و جلسات دوره
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setCourseForm({
                        ...courseForm,
                        chapters: [
                          ...courseForm.chapters,
                          {
                            id: `temp_ch_${Date.now()}`,
                            title: `فصل ${toPersianDigits(courseForm.chapters.length + 1)}`,
                            position: courseForm.chapters.length + 1,
                            lessons: [
                              {
                                id: `temp_ls_${Date.now()}`,
                                title: "جلسه جدید",
                                duration: "۱۵:۰۰",
                                videoUrl: "",
                                isFree: false,
                                position: 1,
                                attachments: [],
                              },
                            ],
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[var(--accent-500)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>افزودن فصل</span>
                  </button>
                </div>

                {courseForm.chapters.map((ch, cIdx) => (
                  <div
                    key={ch.id}
                    className="rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950/60 p-4 space-y-3"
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
                        placeholder="عنوان فصل"
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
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
                                id: `temp_ls_${Date.now()}`,
                                title: "جلسه جدید",
                                duration: "۱۵:۰۰",
                                videoUrl: "",
                                isFree: false,
                                position: ch.lessons.length + 1,
                                attachments: [],
                              },
                            ],
                          };
                          setCourseForm({ ...courseForm, chapters: next });
                        }}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-[var(--accent-700)] dark:text-[var(--accent-400)]"
                      >
                        + جلسه
                      </button>
                      {courseForm.chapters.length > 1 && (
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
                          className="p-1 text-slate-500 hover:text-rose-500"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {ch.lessons.map((les, lIdx) => (
                      <div
                        key={les.id}
                        className="flex flex-wrap items-center gap-2 pr-3"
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
                          className="flex-1 min-w-[160px] rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-200"
                        />
                        <input
                          type="text"
                          value={les.duration}
                          onChange={(e) => {
                            const next = [...courseForm.chapters];
                            const lessons = [...ch.lessons];
                            lessons[lIdx] = {
                              ...les,
                              duration: e.target.value,
                            };
                            next[cIdx] = { ...ch, lessons };
                            setCourseForm({ ...courseForm, chapters: next });
                          }}
                          className="w-20 rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-200 text-center"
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
                  onClick={() => setModalOpen(false)}
                  className="btn-3d-secondary rounded-xl px-5 py-2.5 text-xs font-bold"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={savingCourse}
                  data-testid="instructor-save-course-btn"
                  className="btn-3d rounded-xl px-6 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  {savingCourse
                    ? "در حال ارسال..."
                    : "ثبت و ارسال برای تأیید مدیر"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
