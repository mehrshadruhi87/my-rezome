import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { GraduateItem } from "../../types";
import {
  deleteGraduate,
  fetchAllGraduates,
  loadLocalGraduates,
  upsertGraduate,
} from "../../lib/graduatesSync";
import {
  CODEACADEMY_REALTIME_EVENT,
  type RealtimeSyncEventDetail,
} from "../../lib/realtimeSync";
import { toPersianDigits } from "../../utils/formatters";
import {
  CheckCircle2,
  Edit3,
  EyeOff,
  GraduationCap,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";

interface GraduateFormState {
  id?: string;
  fullName: string;
  roleTitle: string;
  company: string;
  testimonial: string;
  avatarInitial: string;
  avatarUrl: string;
  isPublished: boolean;
  sortOrder: number;
  createdAt?: string;
}

const EMPTY_FORM: GraduateFormState = {
  fullName: "",
  roleTitle: "",
  company: "فارغ‌التحصیل برتر کدآکادمی",
  testimonial: "",
  avatarInitial: "",
  avatarUrl: "",
  isPublished: true,
  sortOrder: 1,
};

export function AdminGraduatesTab() {
  const [graduates, setGraduates] = useState<GraduateItem[]>(() =>
    loadLocalGraduates()
  );
  const [loading, setLoading] = useState(graduates.length === 0);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<GraduateFormState>(EMPTY_FORM);

  const loadData = useCallback(async () => {
    try {
      const res = await fetchAllGraduates();
      setGraduates(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    const onRealtime = (ev: Event) => {
      const detail = (ev as CustomEvent<RealtimeSyncEventDetail>).detail;
      if (!detail || detail.table === "graduates") {
        void loadData();
      }
    };
    window.addEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    return () => {
      window.removeEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    };
  }, [loadData]);

  const handleStartNew = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      sortOrder: graduates.length + 1,
    });
  };

  const handleEdit = (grad: GraduateItem) => {
    setEditingId(grad.id);
    setForm({
      id: grad.id,
      fullName: grad.fullName,
      roleTitle: grad.roleTitle,
      company: grad.company || "",
      testimonial: grad.testimonial,
      avatarInitial: grad.avatarInitial,
      avatarUrl: grad.avatarUrl || "",
      isPublished: grad.isPublished,
      sortOrder: grad.sortOrder,
      createdAt: grad.createdAt,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.roleTitle.trim() || !form.testimonial.trim()) {
      toast.error("لطفاً نام کامل، عنوان شغلی و متن تجربه فارغ‌التحصیل را وارد کنید.");
      return;
    }

    setSaving(true);
    try {
      const item: GraduateItem = {
        id:
          form.id ||
          `grad-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fullName: form.fullName.trim(),
        roleTitle: form.roleTitle.trim(),
        company: form.company.trim(),
        testimonial: form.testimonial.trim(),
        avatarInitial:
          form.avatarInitial.trim().slice(0, 2) ||
          form.fullName.trim().slice(0, 1),
        avatarUrl: form.avatarUrl.trim(),
        isPublished: form.isPublished,
        sortOrder: Number.isFinite(Number(form.sortOrder))
          ? Number(form.sortOrder)
          : 0,
        createdAt: form.createdAt || new Date().toISOString(),
      };

      const res = await upsertGraduate(item);
      toast.success(
        res.syncedToSupabase
          ? editingId
            ? "اطلاعات فارغ‌التحصیل در Supabase به‌روزرسانی شد."
            : "فارغ‌التحصیل جدید در Supabase ثبت و به‌صورت زنده منتشر شد."
          : "اطلاعات فارغ‌التحصیل ذخیره شد و به‌صورت زنده در صفحه اصلی نمایش داده می‌شود."
      );
      handleStartNew();
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در ذخیره فارغ‌التحصیل"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (grad: GraduateItem) => {
    try {
      await upsertGraduate({ ...grad, isPublished: !grad.isPublished });
      toast.success(
        !grad.isPublished
          ? `«${grad.fullName}» در صفحه اصلی منتشر شد.`
          : `«${grad.fullName}» از نمایش عمومی مخفی شد.`
      );
      await loadData();
    } catch {
      toast.error("خطا در تغییر وضعیت انتشار");
    }
  };

  const handleDelete = async (grad: GraduateItem) => {
    try {
      await deleteGraduate(grad.id);
      if (editingId === grad.id) {
        handleStartNew();
      }
      toast.success(`«${grad.fullName}» حذف شد.`);
      await loadData();
    } catch {
      toast.error("خطا در حذف فارغ‌التحصیل");
    }
  };

  const publishedCount = graduates.filter((g) => g.isPublished).length;

  return (
    <div className="space-y-6" data-testid="admin-graduates-tab">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/80 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-500)]/15 text-[var(--accent-600)] dark:text-[var(--accent-400)]">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              مدیریت فارغ‌التحصیلان کدآکادمی
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              با انتشار ۲ فارغ‌التحصیل یا بیشتر، کارت «به‌زودی...» در صفحه اصلی به‌صورت خودکار با لیست واقعی فارغ‌التحصیلان جایگزین می‌شود.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold shrink-0">
          <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-emerald-700 dark:text-emerald-300 tabular-nums">
            {toPersianDigits(publishedCount)} منتشرشده
          </span>
          <span className="rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-1.5 text-slate-700 dark:text-slate-300 tabular-nums">
            کل: {toPersianDigits(graduates.length)}
          </span>
        </div>
      </div>

      {/* Add / Edit Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-300 dark:border-slate-800 pb-3.5">
          <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Plus className="h-4 w-4 text-[var(--accent-500)]" />
            <span>
              {editingId ? "ویرایش فارغ‌التحصیل" : "افزودن فارغ‌التحصیل جدید"}
            </span>
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={handleStartNew}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-rose-500"
            >
              <X className="h-3.5 w-3.5" />
              <span>لغو ویرایش</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label
              htmlFor="grad-full-name"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              نام و نام خانوادگی *
            </label>
            <input
              id="grad-full-name"
              type="text"
              required
              value={form.fullName}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, fullName: e.target.value }))
              }
              placeholder="مثلاً: سارا محمدی"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="grad-role-title"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              عنوان شغلی / تخصص *
            </label>
            <input
              id="grad-role-title"
              type="text"
              required
              value={form.roleTitle}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, roleTitle: e.target.value }))
              }
              placeholder="مثلاً: مهندس ارشد فرانت‌اند در دیجی‌کالا"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="grad-company"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              برچسب / بوت‌کمپ (اختیاری)
            </label>
            <input
              id="grad-company"
              type="text"
              value={form.company}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, company: e.target.value }))
              }
              placeholder="مثلاً: بوت‌کمپ فول‌استک وب"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="grad-initial"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              حرف اول آواتار (در صورت نبود عکس)
            </label>
            <input
              id="grad-initial"
              type="text"
              maxLength={2}
              value={form.avatarInitial}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, avatarInitial: e.target.value }))
              }
              placeholder="مثلاً: س"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="grad-avatar-url"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              لینک تصویر پروفایل (اختیاری)
            </label>
            <input
              id="grad-avatar-url"
              type="url"
              dir="ltr"
              value={form.avatarUrl}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, avatarUrl: e.target.value }))
              }
              placeholder="https://..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div>
            <label
              htmlFor="grad-order"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              ترتیب نمایش
            </label>
            <input
              id="grad-order"
              type="number"
              min={0}
              max={999}
              value={form.sortOrder}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  sortOrder: Number(e.target.value) || 0,
                }))
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label
              htmlFor="grad-testimonial"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              متن دیدگاه و تجربه یادگیری *
            </label>
            <textarea
              id="grad-testimonial"
              rows={3}
              required
              value={form.testimonial}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, testimonial: e.target.value }))
              }
              placeholder="تجربه واقعی فارغ‌التحصیل از دوره‌ها، پروژه‌ها و ورود به بازار کار..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isPublished}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, isPublished: e.target.checked }))
              }
              className="h-4 w-4 rounded border-slate-400 text-[var(--accent-600)]"
            />
            <span>انتشار فوری در صفحه اصلی</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            data-testid="save-graduate-btn"
            className="btn-3d inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>
              {saving
                ? "در حال ذخیره..."
                : editingId
                  ? "به‌روزرسانی فارغ‌التحصیل"
                  : "ثبت و انتشار فارغ‌التحصیل"}
            </span>
          </button>
        </div>
      </form>

      {/* Graduates List */}
      <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 overflow-hidden">
        <div className="border-b border-slate-300 dark:border-slate-800 px-5 py-3.5 text-sm font-black text-slate-900 dark:text-white">
          لیست فارغ‌التحصیلان ثبت‌شده
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">
            در حال بارگذاری...
          </div>
        ) : graduates.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-400">
            هنوز فارغ‌التحصیلی ثبت نشده است. با افزودن ۲ فارغ‌التحصیل منتشرشده، بخش فارغ‌التحصیلان در صفحه اصلی به‌صورت خودکار به‌روزرسانی می‌شود.
          </div>
        ) : (
          <div className="divide-y divide-slate-300/70 dark:divide-slate-800/70">
            {graduates.map((grad) => (
              <div
                key={grad.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 hover:bg-[#DFE7F2]/50 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {grad.avatarUrl ? (
                    <img
                      src={grad.avatarUrl}
                      alt={grad.fullName}
                      className="h-11 w-11 shrink-0 rounded-xl object-cover border border-[var(--accent-500)]/30"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-600)] text-sm font-black text-white">
                      {grad.avatarInitial || grad.fullName.slice(0, 1)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-900 dark:text-white">
                        {grad.fullName}
                      </span>
                      <span className="rounded-md bg-[var(--accent-500)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-700)] dark:text-[var(--accent-300)]">
                        {grad.roleTitle}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        ترتیب: {toPersianDigits(grad.sortOrder)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      {grad.testimonial}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(grad)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                      grad.isPublished
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "bg-slate-300/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {grad.isPublished ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>منتشرشده</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        <span>پیش‌نویس</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(grad)}
                    aria-label={`ویرایش ${grad.fullName}`}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:border-[var(--accent-500)] hover:text-[var(--accent-500)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(grad)}
                    aria-label={`حذف ${grad.fullName}`}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:border-rose-500 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
