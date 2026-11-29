import type { CourseSummary, ModerationStatus, PublicUser } from "../types";
import type { RoadmapTrack } from "../utils/interactiveCoding";

export const BANNED_ACCOUNT_MESSAGE =
  "حساب کاربری شما توسط مدیریت مسدود شده است.";

export const PRIMARY_ADMIN_EMAIL = "mehrshadruhi87@gmail.com";

export interface CourseOwnershipFields {
  id?: string;
  slug?: string;
  instructorId?: string | null;
  instructorEmail?: string | null;
  instructorName?: string | null;
  isPublished?: boolean;
  moderationStatus?: ModerationStatus | string | null;
  approvalStatus?: ModerationStatus | string | null;
}

export interface InstructorIdentity {
  id?: string | null;
  email?: string | null;
  role?: string | null;
  instructorProfileId?: string | null;
}

function normalizeEmail(value?: string | null): string {
  return String(value ?? "").trim().toLowerCase();
}

export function isAdminIdentity(user?: InstructorIdentity | null): boolean {
  if (!user) return false;
  return (
    String(user.role || "").toUpperCase() === "ADMIN" ||
    normalizeEmail(user.email) === PRIMARY_ADMIN_EMAIL
  );
}

/**
 * Strict course ownership check for instructors.
 * Matches ONLY by exact instructor_id === user.id, instructor_id === instructorProfileId,
 * or normalized instructor_email === user.email.
 * Never matches platform/admin courses (where instructorId/instructorEmail are null)
 * or other instructors' courses.
 */
export function isCourseOwnedByInstructor(
  course: CourseOwnershipFields | null | undefined,
  user: InstructorIdentity | null | undefined
): boolean {
  if (!course || !user) return false;

  const userId = String(user.id ?? "").trim();
  const profileId = String(user.instructorProfileId ?? "").trim();
  const userEmail = normalizeEmail(user.email);

  const courseInstructorId = String(course.instructorId ?? "").trim();
  const courseInstructorEmail = normalizeEmail(course.instructorEmail);

  if (courseInstructorId) {
    if (userId && courseInstructorId === userId) return true;
    if (profileId && courseInstructorId === profileId) return true;
  }

  if (courseInstructorEmail && userEmail && courseInstructorEmail === userEmail) {
    return true;
  }

  return false;
}

export function filterInstructorCourses<T extends CourseOwnershipFields>(
  courses: T[],
  user: InstructorIdentity | null | undefined
): T[] {
  if (!user) return [];
  if (isAdminIdentity(user)) return courses;
  return courses.filter((course) => isCourseOwnedByInstructor(course, user));
}

export function isCourseApprovedAndPublished(
  course: CourseOwnershipFields | null | undefined
): boolean {
  if (!course || !course.isPublished) return false;
  const rawApproval = course.approvalStatus ?? course.moderationStatus;
  if (rawApproval === undefined || rawApproval === null || rawApproval === "") {
    return true;
  }
  const normalized = String(rawApproval).toLowerCase().trim();
  return normalized === "approved";
}

export interface BanCheckRecord {
  id?: string | null;
  email?: string | null;
  role?: string | null;
  is_banned?: boolean | null;
  isBanned?: boolean | null;
  is_active?: boolean | null;
  isActive?: boolean | null;
}

/**
 * Authoritative ban detector across Supabase (`is_banned` / `is_active`)
 * and local user objects (`isBanned` / `isActive`).
 * Admin accounts are always protected from lockout.
 */
export function isUserBannedRecord(
  record: BanCheckRecord | null | undefined
): boolean {
  if (!record) return false;
  if (isAdminIdentity({ email: record.email, role: record.role })) {
    return false;
  }
  if (record.is_banned === true || record.isBanned === true) {
    return true;
  }
  if (record.is_active === false || record.isActive === false) {
    return true;
  }
  return false;
}

export function matchesUserIdentity(
  record: { id?: unknown; email?: unknown } | null | undefined,
  user: Pick<PublicUser, "id" | "email"> | null | undefined
): boolean {
  if (!record || !user) return false;
  const recId = String(record.id ?? "").trim();
  const recEmail = normalizeEmail(
    typeof record.email === "string" ? record.email : null
  );
  if (recId && user.id && recId === user.id) return true;
  if (recEmail && user.email && recEmail === normalizeEmail(user.email)) {
    return true;
  }
  return false;
}

export function pruneDeletedCourseFromLearningPaths(
  tracks: RoadmapTrack[],
  deleted: { id?: string | null; slug?: string | null }
): { tracks: RoadmapTrack[]; changed: boolean } {
  const targetId = String(deleted.id ?? "").trim().toLowerCase();
  const targetSlug = String(deleted.slug ?? "").trim().toLowerCase();
  if (!targetId && !targetSlug) {
    return { tracks, changed: false };
  }

  let changed = false;
  const nextTracks = tracks.map((track) => {
    let trackChanged = false;
    const nextMilestones = track.milestones.map((milestone) => {
      if (
        !Array.isArray(milestone.recommendedCourses) ||
        milestone.recommendedCourses.length === 0
      ) {
        return milestone;
      }
      const filtered = milestone.recommendedCourses.filter((rc) => {
        const rcSlug = String(rc.slug ?? "").trim().toLowerCase();
        if (targetSlug && rcSlug === targetSlug) return false;
        if (targetId && rcSlug === targetId) return false;
        return true;
      });
      if (filtered.length !== milestone.recommendedCourses.length) {
        trackChanged = true;
        changed = true;
        return { ...milestone, recommendedCourses: filtered };
      }
      return milestone;
    });
    return trackChanged ? { ...track, milestones: nextMilestones } : track;
  });

  return { tracks: changed ? nextTracks : tracks, changed };
}

export function filterValidCourseList(
  courses: CourseSummary[],
  deletedIds: Iterable<string>
): CourseSummary[] {
  const deletedSet = new Set(Array.from(deletedIds));
  if (deletedSet.size === 0) return courses;
  return courses.filter((c) => !deletedSet.has(c.id));
}
