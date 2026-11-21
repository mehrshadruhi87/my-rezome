import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  deleteLiveDailyChallenge,
  fetchLiveDailyChallenges,
  upsertLiveDailyChallenge,
} from "../../lib/challengesSync";
import { toPersianDigits } from "../../utils/formatters";
import type { DailyChallengeItem } from "../../utils/interactiveCoding";
import { Edit3, Plus, Save, Trash2, Trophy, X } from "lucide-react";

interface ChallengeFormState {
  id: string;
  title: string;
  difficulty: DailyChallengeItem["difficulty"];
  xp: number;
  category: string;
  description: string;
  hint: string;
  functionName: string;
  starterCode: string;
  solutionCode: string;
  testCasesJson: string;
}

const DEFAULT_NEW_CHALLENGE: ChallengeFormState = {
  id: "",
  title: "",
  difficulty: "متوسط",
  xp: 120,
  category: "الگوریتم و جاوااسکریپت",
  description: "",
  hint: "",
  functionName: "solve",
  starterCode: "function solve(input) {\n  // کد خود را اینجا بنویسید\n  return input;\n}",
  solutionCode: "function solve(input) {\n  return input;\n}",
  testCasesJson: JSON.stringify(
    [{ label: "تست نمونه ۱", args: [10], expected: 10 }],
    null,
    2
  ),
};

export function AdminChallengesTab() {
  const [challenges, setChallenges] = useState<DailyChallengeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<ChallengeFormState | null>(null);

  const loadChallenges = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchLiveDailyChallenges();
      setChallenges(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges]);

  const openCreate = () => {
    setForm({
      ...DEFAULT_NEW_CHALLENGE,
      id: `challenge-${Date.now()}`,
    });
  };

  const openEdit = (item: DailyChallengeItem) => {
    setForm({
      id: item.id,
      title: item.title,
      difficulty: item.difficulty,
      xp: item.xp,
      category: item.category,
      description: item.description,
      hint: item.hint,
      functionName: item.functionName,
      starterCode: item.starterCode,
      solutionCode: item.solutionCode,
      testCasesJson: JSON.stringify(item.testCases, null, 2),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (!form.title.trim() || !form.functionName.trim()) {
      toast.error("عنوان چالش و نام تابع الزامی است.");
      return;
    }

    let parsedTests: DailyChallengeItem["testCases"];
    try {
      const parsed = JSON.parse(form.testCasesJson);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error("empty");
      }
      parsedTests = parsed;
    } catch {
      toast.error("فرمت JSON تست‌کیس‌ها نامعتبر است (حداقل یک تست لازم است).");
      return;
    }

    setSaving(true);
    try {
      const payload: DailyChallengeItem = {
        id: form.id.trim() || `challenge-${Date.now()}`,
        title: form.title.trim(),
        difficulty: form.difficulty,
        xp: Math.max(10, Number(form.xp) || 100),
        category: form.category.trim() || "الگوریتم",
        description: form.description.trim(),
        hint: form.hint.trim(),
        functionName: form.functionName.trim(),
        starterCode: form.starterCode,
        solutionCode: form.solutionCode,
        testCases: parsedTests,
      };
      const res = await upsertLiveDailyChallenge(payload);
      toast.success(
        res.syncedToSupabase
          ? "چالش روزانه ذخیره شد و به‌صورت زنده در سایت منتشر گردید."
          : "چالش روزانه ذخیره شد و به‌صورت زنده نمایش داده می‌شود."
      );
      setForm(null);
      await loadChallenges();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteLiveDailyChallenge(id);
    toast.success("چالش با موفقیت حذف شد.");
    await loadChallenges();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--accent-600)] dark:text-[var(--accent-400)]">
            <Trophy className="h-4 w-4" />
            <span>مدیریت زنده چالش‌های روزانه (همگام‌سازی آنلاین با همه کاربران)</span>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            هر چالشی که اضافه، ویرایش یا حذف کنید بلافاصله در بخش چالش‌های روزانه برای تمام حساب‌های کاربری به‌روزرسانی می‌شود.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="btn-3d inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"
        >
          <Plus className="h-4 w-4" />
          <span>افزودن چالش جدید</span>
        </button>
      </div>

      {form && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-[var(--accent-500)]/40 bg-[#E9EFF6] dark:bg-slate-900 p-5 space-y-4 shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-slate-300 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              افزودن / ویرایش چالش روزانه
            </h3>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                عنوان چالش *
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                سطح دشواری
              </label>
              <select
                value={form.difficulty}
                onChange={(e) =>
                  setForm({
                    ...form,
                    difficulty: e.target.value as DailyChallengeItem["difficulty"],
                  })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="مبتدی">مبتدی</option>
                <option value="متوسط">متوسط</option>
                <option value="پیشرفته">پیشرفته</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                امتیاز XP
              </label>
              <input
                type="number"
                min={10}
                step={10}
                value={form.xp}
                onChange={(e) =>
                  setForm({ ...form, xp: Number(e.target.value) || 100 })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                دسته‌بندی
              </label>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                نام تابع جاوااسکریپت (Function Name) *
              </label>
              <input
                type="text"
                dir="ltr"
                required
                value={form.functionName}
                onChange={(e) =>
                  setForm({ ...form, functionName: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                شرح مسئله
              </label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                راهنما (Hint)
              </label>
              <textarea
                rows={2}
                value={form.hint}
                onChange={(e) => setForm({ ...form, hint: e.target.value })}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                کد اولیه (Starter Code)
              </label>
              <textarea
                rows={5}
                dir="ltr"
                value={form.starterCode}
                onChange={(e) =>
                  setForm({ ...form, starterCode: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                پاسخ نمونه (Solution Code)
              </label>
              <textarea
                rows={5}
                dir="ltr"
                value={form.solutionCode}
                onChange={(e) =>
                  setForm({ ...form, solutionCode: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                تست‌کیس‌ها (JSON)
              </label>
              <textarea
                rows={5}
                dir="ltr"
                value={form.testCasesJson}
                onChange={(e) =>
                  setForm({ ...form, testCasesJson: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setForm(null)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-3d inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? "در حال ذخیره..." : "ذخیره و انتشار زنده"}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-44 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E2E8F0] dark:bg-slate-900/50 animate-pulse" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-slate-300 dark:border-slate-800 bg-[#DFE7F2] dark:bg-slate-950/60 text-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3.5">عنوان چالش</th>
                <th className="px-4 py-3.5">دسته‌بندی</th>
                <th className="px-4 py-3.5">سطح</th>
                <th className="px-4 py-3.5">امتیاز XP</th>
                <th className="px-4 py-3.5">تابع</th>
                <th className="px-4 py-3.5">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300/70 dark:divide-slate-800/70 tabular-nums">
              {challenges.map((ch) => (
                <tr
                  key={ch.id}
                  className="hover:bg-[#DFE7F2]/60 dark:hover:bg-slate-800/30"
                >
                  <td className="px-4 py-3.5 font-bold text-slate-900 dark:text-white">
                    {ch.title}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                    {ch.category}
                  </td>
                  <td className="px-4 py-3.5 font-semibold text-amber-700 dark:text-amber-400">
                    {ch.difficulty}
                  </td>
                  <td className="px-4 py-3.5 font-black text-[var(--accent-700)] dark:text-[var(--accent-400)]">
                    +{toPersianDigits(ch.xp)} XP
                  </td>
                  <td
                    dir="ltr"
                    className="px-4 py-3.5 font-mono text-slate-600 dark:text-slate-400"
                  >
                    {ch.functionName}()
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(ch)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-[var(--accent-500)]"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>ویرایش</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(ch.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:border-rose-500"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
