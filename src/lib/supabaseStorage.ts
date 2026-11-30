import { getSupabaseClient } from "./supabase";

export const COURSE_ASSETS_BUCKET = "course-assets";

export type CourseAssetFolder =
  | "thumbnails"
  | "lessons"
  | "attachments"
  | "avatars"
  | string;

export interface UploadCourseAssetOptions {
  folder?: CourseAssetFolder;
  onProgress?: (percent: number) => void;
}

export interface UploadCourseAssetResult {
  url: string;
  path: string;
  bucket: string;
}

export function isBase64DataUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  return /^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,/i.test(value.trim());
}

export function sanitizeStorageFileName(rawName: string): string {
  const base = rawName.trim() || "asset.bin";
  const lastDot = base.lastIndexOf(".");
  const ext =
    lastDot > 0
      ? base
          .slice(lastDot + 1)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
      : "";
  const stem = (lastDot > 0 ? base.slice(0, lastDot) : base)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  const safeStem = stem || "file";
  return ext ? `${safeStem}.${ext}` : safeStem;
}

export function buildCourseAssetPath(
  fileName: string,
  folder: CourseAssetFolder = "lessons",
  nowMs: number = Date.now(),
  randomSuffix?: string
): string {
  const cleanFolder =
    String(folder || "lessons")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "") || "lessons";
  const safeName = sanitizeStorageFileName(fileName);
  const rand =
    randomSuffix ?? Math.random().toString(36).slice(2, 8).toLowerCase();
  return `${cleanFolder}/${nowMs}-${rand}-${safeName}`;
}

export async function uploadCourseAssetToSupabase(
  file: File | Blob,
  options: UploadCourseAssetOptions = {}
): Promise<UploadCourseAssetResult> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error("کلاینت فضای ابری Supabase در دسترس نیست.");
  }

  const rawName =
    typeof File !== "undefined" && file instanceof File && file.name
      ? file.name
      : "upload.bin";
  const folder = options.folder || "lessons";
  const objectPath = buildCourseAssetPath(rawName, folder);

  options.onProgress?.(20);

  const { data, error } = await client.storage
    .from(COURSE_ASSETS_BUCKET)
    .upload(objectPath, file, {
      cacheControl: "3600",
      upsert: true,
      contentType: file.type || "application/octet-stream",
    });

  if (error) {
    throw new Error(
      `خطا در آپلود فایل در فضای ابری Supabase (${COURSE_ASSETS_BUCKET}): ${error.message}`
    );
  }

  options.onProgress?.(85);

  const storedPath = data?.path || objectPath;
  const { data: pubData } = client.storage
    .from(COURSE_ASSETS_BUCKET)
    .getPublicUrl(storedPath);

  const publicUrl = pubData?.publicUrl;
  if (!publicUrl || isBase64DataUrl(publicUrl)) {
    throw new Error("دریافت لینک عمومی از Supabase Storage ناموفق بود.");
  }

  options.onProgress?.(100);

  return {
    url: publicUrl,
    path: storedPath,
    bucket: COURSE_ASSETS_BUCKET,
  };
}
