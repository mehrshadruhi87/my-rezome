import React, { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { Link } from "../../router";
import { useAuth } from "../../context/AuthContext";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import {
  INTERACTIVE_ROADMAPS,
  computeTrackProgress,
  loadCompletedMilestones,
  saveCompletedMilestones,
  type RoadmapTrack,
} from "../../utils/interactiveCoding";
import {
  fetchAllSupabaseLearningPaths,
  getDefaultLearningPaths,
} from "../../lib/learningPathsSync";
import {
  CODEACADEMY_REALTIME_EVENT,
  type RealtimeSyncEventDetail,
} from "../../lib/realtimeSync";
import { pruneDeletedCourseFromLearningPaths } from "../../lib/accessControl";
import { toPersianDigits } from "../../utils/formatters";
import { getDictionary } from "../../lib/i18n";
import { localizeRoadmapTrack } from "../../lib/contentLocalization";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  FolderGit2,
  Layers,
  ListChecks,
} from "lucide-react";

export function InteractiveRoadmaps() {
  const { settings } = useAuth();
  const { motionDuration, language, isRtl } = useUserPreferences();
  const t = getDictionary(language);
  const DirArrow = isRtl ? ArrowLeft : ArrowRight;
  const formatNum = (val: number | string) =>
    language === "fa" ? toPersianDigits(val) : String(val);

  const [rawTracks, setRawTracks] = useState<RoadmapTrack[]>(() =>
    getDefaultLearningPaths()
  );

  const loadPaths = useCallback(async () => {
    try {
      const res = await fetchAllSupabaseLearningPaths();
      if (res.ok && res.data.length > 0) {
        setRawTracks(res.data);
      }
    } catch {
      // Keep current tracks on transient failure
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
        return;
      }
      if (detail.table === "courses" && detail.eventType === "DELETE") {
        const oldRec = detail.oldRecord as
          | { id?: string; slug?: string }
          | null
          | undefined;
        if (oldRec?.id || oldRec?.slug) {
          setRawTracks(
            (prev) =>
              pruneDeletedCourseFromLearningPaths(prev, {
                id: oldRec.id,
                slug: oldRec.slug,
              }).tracks
          );
        } else {
          void loadPaths();
        }
      }
    };
    window.addEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    return () => {
      window.removeEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    };
  }, [loadPaths]);

  const effectiveTracks =
    rawTracks.length > 0 ? rawTracks : INTERACTIVE_ROADMAPS;
  const localizedTracks = effectiveTracks.map((track) =>
    localizeRoadmapTrack(track, language)
  );

  const [selectedTrackId, setSelectedTrackId] = useState(
    localizedTracks[0].id
  );
  const [completedIds, setCompletedIds] = useState<string[]>(() =>
    loadCompletedMilestones()
  );

  const activeTrack =
    localizedTracks.find((tr) => tr.id === selectedTrackId) ??
    localizedTracks[0];

  const activeMilestones = Array.isArray(activeTrack?.milestones)
    ? activeTrack.milestones
    : [];

  const [selectedMilestoneId, setSelectedMilestoneId] = useState(
    activeMilestones[0]?.id ?? ""
  );

  useEffect(() => {
    if (
      activeMilestones.length > 0 &&
      !activeMilestones.some((m) => m.id === selectedMilestoneId)
    ) {
      setSelectedMilestoneId(activeMilestones[0].id);
    }
  }, [activeMilestones, selectedMilestoneId]);

  useEffect(() => {
    saveCompletedMilestones(completedIds);
  }, [completedIds]);

  const activeMilestone =
    activeMilestones.find((m) => m.id === selectedMilestoneId) ??
    activeMilestones[0] ?? {
      id: `${activeTrack.id}_fallback`,
      title: activeTrack.title,
      weeks: activeTrack.duration,
      summary: activeTrack.subtitle,
      skills: [],
      prerequisites: [],
      capstone: "",
      recommendedCourses: [],
    };

  const progress = computeTrackProgress(activeTrack, completedIds);
  const isSelectedMilestoneDone = completedIds.includes(activeMilestone.id);

  const toggleMilestoneComplete = (milestoneId: string) => {
    setCompletedIds((prev) =>
      prev.includes(milestoneId)
        ? prev.filter((id) => id !== milestoneId)
        : [...prev, milestoneId]
    );
  };

  return (
    <section
      id="roadmaps"
      className="scroll-mt-24 w-full max-w-[1840px] mx-auto px-5 sm:px-8 lg:px-12"
    >
      <div className="mb-8 flex flex-col">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-600)] dark:text-[var(--accent-400)]">
            <Compass className="h-4 w-4" />
            <span>{t.roadmaps.kicker}</span>
          </span>
          <h2 className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white sm:text-3xl">
            {language === "en" ? t.roadmaps.title : settings.roadmapsSectionTitle}
          </h2>
          <p className="mt-2 max-w-2xl text-xs sm:text-sm text-slate-700 dark:text-slate-400">
            {language === "en"
              ? t.roadmaps.subtitle
              : settings.roadmapsSectionSubtitle}
          </p>
        </div>

        {/* Dedicated Full-Width Unclipped Track Selector Row */}
        <div
          role="tablist"
          data-testid="roadmap-track-tablist"
          aria-label={
            language === "en" ? t.roadmaps.title : settings.roadmapsSectionTitle
          }
          className="w-full flex flex-wrap items-center gap-3 sm:gap-4 mt-5"
        >
          {localizedTracks.map((track) => {
            const active = track.id === activeTrack.id;
            const trackProg = computeTrackProgress(track, completedIds);
            return (
              <button
                key={track.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-active={active ? "true" : "false"}
                onClick={() => setSelectedTrackId(track.id)}
                className={`inline-flex items-center gap-3 rounded-xl border-2 px-5 py-3 text-xs sm:text-sm transition-all ${
                  active
                    ? "border-[var(--accent-primary)] bg-gradient-to-l from-[var(--accent-600)] to-[var(--accent-500)] text-white font-black shadow-[0_0_24px_rgb(var(--accent-rgb)/0.42)] ring-2 ring-[var(--accent-primary)]/30"
                    : "border-slate-300/90 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 text-slate-800 dark:text-slate-300 font-bold hover:border-[var(--accent-500)]/55 hover:text-[var(--accent-600)] dark:hover:text-[var(--accent-300)]"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)] shrink-0"
                  />
                )}
                <span>{track.title}</span>
                <span
                  className={`rounded-md px-2.5 py-0.5 text-[11px] font-black tabular-nums ${
                    active
                      ? "bg-white/25 text-white"
                      : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-400"
                  }`}
                >
                  {formatNum(trackProg.percent)}
                  {language === "fa" ? "٪" : "%"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Split Workspace */}
      <div className="cyber-glow-card rounded-3xl border border-slate-300/90 dark:border-slate-800/90 bg-[#E9EFF6]/90 dark:bg-slate-900/70 p-5 sm:p-7 backdrop-blur-xl shadow-xl shadow-slate-900/5 dark:shadow-black/30">
        {/* Track Header + Progress Bar */}
        <div className="flex flex-col gap-5 border-b border-slate-300 dark:border-slate-800 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-lg bg-[var(--accent-500)]/15 px-2.5 py-1 font-bold text-[var(--accent-700)] dark:text-[var(--accent-300)]">
                {activeTrack.duration}
              </span>
              <span className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 font-semibold text-slate-700 dark:text-slate-300">
                {t.roadmaps.levelLabel} {activeTrack.level}
              </span>
            </div>
            <h3 className="mt-2.5 text-lg sm:text-xl font-black text-slate-900 dark:text-white">
              {activeTrack.title}
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-700 dark:text-slate-400">
              {activeTrack.subtitle}
            </p>
          </div>

          <div className="w-full sm:w-80 shrink-0 rounded-2xl border border-slate-300/90 dark:border-slate-700/80 bg-[#F1F5F9]/90 dark:bg-slate-950/80 p-3.5 sm:p-4 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold tabular-nums">
              <span className="text-slate-800 dark:text-slate-200">
                {t.roadmaps.progressLabel}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  ({formatNum(progress.completed)} {t.roadmaps.of}{" "}
                  {formatNum(progress.total)})
                </span>
                <span
                  data-testid="roadmap-progress-percent"
                  className="inline-flex items-center rounded-lg border border-[var(--accent-primary)]/45 bg-[var(--accent-500)]/15 dark:bg-[var(--accent-500)]/25 px-2.5 py-0.5 text-sm font-black text-[var(--accent-700)] dark:text-[var(--accent-300)] shadow-sm"
                >
                  {formatNum(progress.percent)}
                  {language === "fa" ? "٪" : "%"}
                </span>
              </div>
            </div>
            <div
              data-testid="roadmap-progress-track"
              className="h-3.5 w-full overflow-hidden rounded-full border border-slate-300/90 dark:border-slate-700/90 bg-slate-200/90 dark:bg-slate-800/95 p-0.5"
            >
              <motion.div
                className="h-full rounded-full bg-gradient-to-l from-[var(--accent-300)] via-[var(--accent-500)] to-[var(--accent-600)] shadow-[0_0_12px_rgb(var(--accent-rgb)/0.55)]"
                initial={false}
                animate={{ width: `${progress.percent}%` }}
                transition={{ duration: motionDuration(0.35) }}
              />
            </div>
          </div>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-7 lg:grid-cols-12">
          {/* Interactive Milestone Steps List */}
          <div
            data-testid="roadmap-steps-list"
            className="lg:col-span-5 space-y-4"
          >
            {activeTrack.milestones.map((ms, index) => {
              const isDone = completedIds.includes(ms.id);
              const isSelected = ms.id === activeMilestone.id;
              return (
                <div
                  key={ms.id}
                  className={`group flex items-center gap-4 rounded-2xl border-2 p-4 sm:p-5 transition-all ${
                    isSelected
                      ? "border-[var(--accent-primary)] bg-[var(--accent-500)]/12 shadow-[0_0_20px_rgb(var(--accent-rgb)/0.16)]"
                      : "border-slate-300/85 dark:border-slate-800/90 bg-[#F1F5F9] dark:bg-slate-950/65 hover:border-[var(--accent-500)]/50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleMilestoneComplete(ms.id)}
                    aria-label={
                      isDone
                        ? `${t.roadmaps.unmarkDone}: ${ms.title}`
                        : `${t.roadmaps.markDone}: ${ms.title}`
                    }
                    aria-pressed={isDone}
                    data-testid={`roadmap-toggle-${ms.id}`}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      isDone
                        ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "border-slate-300 dark:border-slate-700 bg-[#E9EFF6] dark:bg-slate-900 text-slate-500 hover:border-[var(--accent-500)] hover:text-[var(--accent-500)]"
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-5 w-5" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid={`roadmap-step-${ms.id}`}
                    onClick={() => setSelectedMilestoneId(ms.id)}
                    className={`flex-1 min-w-0 ${isRtl ? "text-right" : "text-left"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--accent-600)] dark:text-[var(--accent-400)] tabular-nums">
                        {t.roadmaps.stepLabel} {formatNum(index + 1)} · {ms.weeks}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          isDone
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : "bg-slate-200/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {isDone ? t.roadmaps.done : t.roadmaps.pending}
                      </span>
                    </div>
                    <div className="mt-1.5 text-sm sm:text-[15px] font-extrabold text-slate-900 dark:text-white leading-snug">
                      {ms.title}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Adjacent Panel: Live Curriculum, Prerequisites & Recommended Courses */}
          <div
            data-testid="roadmap-detail-panel"
            className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-300/90 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950/75 p-6 sm:p-7"
          >
            <div className="space-y-5">
              {/* Top Meta Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-300/80 dark:border-slate-800/90">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-500)]/15 px-3 py-1.5 text-xs font-bold text-[var(--accent-700)] dark:text-[var(--accent-300)]">
                  <Clock className="h-3.5 w-3.5" />
                  <span>{activeMilestone.weeks}</span>
                </span>
                <button
                  type="button"
                  onClick={() => toggleMilestoneComplete(activeMilestone.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                    isSelectedMilestoneDone
                      ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "border-slate-300 dark:border-slate-700 bg-[#E9EFF6] dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-[var(--accent-500)]"
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {isSelectedMilestoneDone
                      ? t.roadmaps.unmarkDone
                      : t.roadmaps.markDone}
                  </span>
                </button>
              </div>

              {/* Step Title & Summary */}
              <div>
                <h4 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug">
                  {activeMilestone.title}
                </h4>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {activeMilestone.summary}
                </p>
              </div>

              {/* Prerequisites */}
              <div className="rounded-xl border border-slate-300/80 dark:border-slate-800/90 bg-[#E9EFF6]/85 dark:bg-slate-900/75 p-4">
                <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 mb-3">
                  <ListChecks className="h-4 w-4 text-[var(--accent-600)] dark:text-[var(--accent-400)] shrink-0" />
                  <span>{t.roadmaps.prerequisites}</span>
                </div>
                <ul className="flex flex-wrap items-center gap-2.5">
                  {activeMilestone.prerequisites.map((pre) => (
                    <li
                      key={pre}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300/80 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-slate-950/75 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)] shrink-0" />
                      <span>{pre}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Skills */}
              <div className="pt-4 border-t border-slate-300/75 dark:border-slate-800/90">
                <div className="mb-3 flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-slate-100">
                  <Layers className="h-4 w-4 text-[var(--accent-500)] shrink-0" />
                  <span>{t.roadmaps.skills}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {activeMilestone.skills.map((skill) => (
                    <span
                      key={skill}
                      dir="ltr"
                      className="inline-flex items-center rounded-lg border border-slate-300/90 dark:border-slate-700/90 bg-[#E9EFF6] dark:bg-slate-900/90 px-3.5 py-1.5 font-mono text-xs font-bold text-slate-900 dark:text-slate-100"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              {/* Capstone */}
              <div className="pt-4 border-t border-slate-300/75 dark:border-slate-800/90">
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                    <FolderGit2 className="h-4 w-4 shrink-0" />
                    <span>{t.roadmaps.capstone}</span>
                  </div>
                  <p className="mt-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                    {activeMilestone.capstone}
                  </p>
                </div>
              </div>

              {/* Recommended Courses for this Milestone */}
              {activeMilestone.recommendedCourses.length > 0 && (
                <div className="pt-4 border-t border-slate-300/75 dark:border-slate-800/90">
                  <div className="mb-3 flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-slate-100">
                    <BookOpen className="h-4 w-4 text-[var(--accent-500)] shrink-0" />
                    <span>{t.roadmaps.recommended}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeMilestone.recommendedCourses.map((rc) => (
                      <Link
                        key={rc.slug}
                        href={`/courses/${rc.slug}`}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-300/90 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900 px-3.5 py-3 text-xs font-bold text-slate-800 dark:text-slate-200 hover:border-[var(--accent-500)] hover:text-[var(--accent-600)] dark:hover:text-[var(--accent-400)] transition-colors"
                      >
                        <span className="truncate">{rc.title}</span>
                        <DirArrow className="h-3.5 w-3.5 shrink-0" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Well-Padded Bottom Action Bar */}
            <div className="mt-7 rounded-2xl border border-slate-300/85 dark:border-slate-800/90 bg-[#E9EFF6]/85 dark:bg-slate-900/80 px-4 py-4 sm:px-5 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300">
                {t.roadmaps.footerNote}
              </span>
              <Link
                href={`/courses?category=${activeTrack.categorySlug}`}
                className="btn-3d inline-flex items-center gap-2 rounded-xl bg-[var(--accent-600)] px-5 py-3 text-xs font-extrabold text-white hover:bg-[var(--accent-500)] transition-all"
              >
                <span>{t.roadmaps.viewPathCourses}</span>
                <DirArrow className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
