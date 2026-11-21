import React, { useCallback, useEffect, useState } from "react";
import {
  deleteSupabaseLearningPath,
  fetchAllSupabaseLearningPaths,
  upsertSupabaseLearningPath,
} from "../../lib/learningPathsSync";
import {
  CODEACADEMY_REALTIME_EVENT,
  type RealtimeSyncEventDetail,
} from "../../lib/realtimeSync";
import type {
  RoadmapMilestone,
  RoadmapTrack,
} from "../../utils/interactiveCoding";
import { toPersianDigits } from "../../utils/formatters";
import { toast } from "sonner";
import {
  Compass,
  Edit3,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";

interface MilestoneDraft {
  id: string;
  title: string;
  weeks: string;
  summary: string;
  skillsText: string;
  prerequisitesText: string;
  capstone: string;
}

interface PathDraft {
  id: string;
  title: string;
  subtitle: string;
  duration: string;
  level: string;
  categorySlug: string;
  milestones: MilestoneDraft[];
}

function toDraft(track: RoadmapTrack): PathDraft {
  return {
    id: track.id,
    title: track.title,
    subtitle: track.subtitle,
    duration: track.duration,
    level: track.level,
    categorySlug: track.categorySlug,
    milestones: track.milestones.map((m) => ({
      id: m.id,
      title: m.title,
      weeks: m.weeks,
      summary: m.summary,
      skillsText: m.skills.join(", "),
      prerequisitesText: m.prerequisites.join("، "),
      capstone: m.capstone,
    })),
  };
}

function fromDraft(draft: PathDraft): RoadmapTrack {
  const milestones: RoadmapMilestone[] = draft.milestones
    .filter((m) => m.title.trim())
    .map((m, idx) => ({
      id: m.id.trim() || `${draft.id || "path"}_ms_${idx + 1}`,
      title: m.title.trim(),
      weeks: m.weeks.trim() || "۴ هفته",
      summary: m.summary.trim(),
      skills: m.skillsText
        .split(/[,،]+/)
        .map((s) => s.trim())
        .filter(Boolean),
      prerequisites: m.prerequisitesText
        .split(/[,،]+/)
        .map((s) => s.trim())
        .filter(Boolean),
      capstone: m.capstone.trim() || "پروژه عملی پایانی",
      recommendedCourses: [],
    }));

  return {
    id: draft.id.trim() || `path_${Date.now()}`,
    title: draft.title.trim(),
    subtitle: draft.subtitle.trim(),
    duration: draft.duration.trim() || "۴ ماه",
    level: draft.level.trim() || "مقدماتی تا پیشرفته",
    categorySlug: draft.categorySlug.trim() || "frontend",
    milestones,
  };
}

export function AdminLearningPathsTab() {
  const [tracks, setTracks] = useState<RoadmapTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<PathDraft | null>(null);
  const [saving, setSaving] = useState(false);

  const loadPaths = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAllSupabaseLearningPaths();
      setTracks(res.data || []);
    } catch {
      toast.error("خطا در بارگذاری مسیرهای یادگیری");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPaths();
  }, [loadPaths]);

  useEffect(() => {
    const onRealtime = (ev: Event) => {
      const detail = (ev as CustomEvent<RealtimeSyncEventDetail>).detail;
      if (!detail || detail.table === "learning_paths") {
        void loadPaths();
      }
    };
    window.addEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    return () => {
      window.removeEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    };
  }, [loadPaths]);

  const startNewPath = () => {
    const slugId = `track-${Date.now().toString().slice(-5)}`;
    setEditing({
      id: slugId,
      title: "",
      subtitle: "",
      duration: "۴ ماه · پروژه محور",
      level: "مقدماتی تا پیشرفته",
      categorySlug: "frontend",
      milestones: [
        {
          id: `${slugId}_step_1`,
          title: "گام اول: مبانی و معماری",
          weeks: "۴ هفته",
          summary: "",
          skillsText: "TypeScript, Architecture",
          prerequisitesText: "آشنایی پایه با برنامه‌نویسی",
          capstone: "ساخت پروژه عملی فاز اول",
        },
      ],
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim()) {
      toast.error("عنوان مسیر یادگیری الزامی است.");
      return;
    }
    setSaving(true);
    try {
      const payload = fromDraft(editing);
      await upsertSupabaseLearningPath(payload);
      toast.success("مسیر یادگیری ذخیره شد و به‌صورت زنده روی سایت به‌روزرسانی گردید.");
      setEditing(null);
      await loadPaths();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در ذخیره مسیر یادگیری");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSupabaseLearningPath(id);
      toast.success("مسیر یادگیری حذف شد.");
      await loadPaths();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در حذف مسیر یادگیری");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/80 p-5">
        <div>
          <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Compass className="h-5 w-5 text-[var(--accent-600)] dark:text-[var(--accent-400)]" />
            <span>مدیریت مسیرهای یادگیری (Learning Paths)</span>
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            ایجاد و ویرایش مسیرها و گام‌های یادگیری بلافاصله در جدول Supabase ذخیره و به‌صورت زنده روی بخش مسیرهای یادگیری نمایش داده می‌شود.
          </p>
        </div>
        <button
          type="button"
          data-testid="admin-new-learning-path-btn"
          onClick={startNewPath}
          className="btn-3d inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>مسیر یادگیری جدید</span>
        </button>
      </div>

      {editing && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-[var(--accent-500)]/40 bg-[#F1F5F9] dark:bg-slate-900/90 p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-300 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {tracks.some((t) => t.id === editing.id)
                ? `ویرایش مسیر: ${editing.title}`
                : "ایجاد مسیر یادگیری جدید"}
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                عنوان مسیر *
              </span>
              <input
                type="text"
                required
                value={editing.title}
                onChange={(e) =>
                  setEditing({ ...editing, title: e.target.value })
                }
                placeholder="مثلاً: مهندسی هوش مصنوعی"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                مدت زمان
              </span>
              <input
                type="text"
                value={editing.duration}
                onChange={(e) =>
                  setEditing({ ...editing, duration: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                سطح مسیر
              </span>
              <input
                type="text"
                value={editing.level}
                onChange={(e) =>
                  setEditing({ ...editing, level: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                اسلاگ دسته‌بندی دوره‌ها
              </span>
              <input
                type="text"
                dir="ltr"
                value={editing.categorySlug}
                onChange={(e) =>
                  setEditing({ ...editing, categorySlug: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              توضیح کوتاه مسیر
            </span>
            <input
              type="text"
              value={editing.subtitle}
              onChange={(e) =>
                setEditing({ ...editing, subtitle: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </label>

          {/* Milestones Editor */}
          <div className="space-y-3 border-t border-slate-300 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-900 dark:text-white">
                گام‌های مسیر ({toPersianDigits(editing.milestones.length)} گام)
              </span>
              <button
                type="button"
                onClick={() =>
                  setEditing({
                    ...editing,
                    milestones: [
                      ...editing.milestones,
                      {
                        id: `${editing.id}_step_${editing.milestones.length + 1}`,
                        title: "",
                        weeks: "۴ هفته",
                        summary: "",
                        skillsText: "",
                        prerequisitesText: "",
                        capstone: "",
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent-500)]/40 bg-[var(--accent-500)]/10 px-3 py-1.5 text-[11px] font-bold text-[var(--accent-700)] dark:text-[var(--accent-300)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>افزودن گام</span>
              </button>
            </div>

            {editing.milestones.map((ms, idx) => (
              <div
                key={ms.id}
                className="rounded-xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6]/70 dark:bg-slate-950/60 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-[var(--accent-600)] dark:text-[var(--accent-400)]">
                    گام {toPersianDigits(idx + 1)}
                  </span>
                  {editing.milestones.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          milestones: editing.milestones.filter(
                            (_, i) => i !== idx
                          ),
                        })
                      }
                      className="text-xs font-bold text-rose-600 hover:underline"
                    >
                      حذف گام
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={ms.title}
                    onChange={(e) => {
                      const next = [...editing.milestones];
                      next[idx] = { ...ms, title: e.target.value };
                      setEditing({ ...editing, milestones: next });
                    }}
                    placeholder="عنوان گام"
                    className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={ms.weeks}
                    onChange={(e) => {
                      const next = [...editing.milestones];
                      next[idx] = { ...ms, weeks: e.target.value };
                      setEditing({ ...editing, milestones: next });
                    }}
                    placeholder="مدت (مثلاً ۵ هفته)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <input
                  type="text"
                  value={ms.summary}
                  onChange={(e) => {
                    const next = [...editing.milestones];
                    next[idx] = { ...ms, summary: e.target.value };
                    setEditing({ ...editing, milestones: next });
                  }}
                  placeholder="توضیح کامل سرفصل این گام..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    dir="ltr"
                    value={ms.skillsText}
                    onChange={(e) => {
                      const next = [...editing.milestones];
                      next[idx] = { ...ms, skillsText: e.target.value };
                      setEditing({ ...editing, milestones: next });
                    }}
                    placeholder="Skills (comma separated)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={ms.prerequisitesText}
                    onChange={(e) => {
                      const next = [...editing.milestones];
                      next[idx] = { ...ms, prerequisitesText: e.target.value };
                      setEditing({ ...editing, milestones: next });
                    }}
                    placeholder="پیش‌نیازها (جداشده با ویرگول)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={ms.capstone}
                    onChange={(e) => {
                      const next = [...editing.milestones];
                      next[idx] = { ...ms, capstone: e.target.value };
                      setEditing({ ...editing, milestones: next });
                    }}
                    placeholder="پروژه عملی گام"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-3d inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? "در حال ذخیره..." : "ذخیره و انتشار زنده"}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-40 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E2E8F0] dark:bg-slate-900/50 animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {tracks.map((track) => (
            <div
              key={track.id}
              className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="rounded-lg bg-[var(--accent-500)]/15 px-2.5 py-1 font-bold text-[var(--accent-700)] dark:text-[var(--accent-300)]">
                    {track.duration}
                  </span>
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {toPersianDigits(track.milestones.length)} گام
                  </span>
                </div>
                <h3 className="mt-2.5 text-sm font-black text-slate-900 dark:text-white">
                  {track.title}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {track.subtitle}
                </p>
              </div>
              <div className="flex items-center gap-2 border-t border-slate-300/80 dark:border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setEditing(toDraft(track))}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 hover:border-[var(--accent-500)]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>ویرایش گام‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(track.id)}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>حذف</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
