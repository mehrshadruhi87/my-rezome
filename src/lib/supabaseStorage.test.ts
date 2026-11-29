import test from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  resetSupabaseClientForTests,
  setSupabaseClientForTests,
} from "./supabase";
import {
  COURSE_ASSETS_BUCKET,
  buildCourseAssetPath,
  isBase64DataUrl,
  sanitizeStorageFileName,
  uploadCourseAssetToSupabase,
} from "./supabaseStorage";
import {
  createMemoryStorage,
  readLocalDb,
  safeStorageSetItem,
  stripBase64Payloads,
  writeLocalDb,
} from "./localBackend";

test("sanitizeStorageFileName and buildCourseAssetPath produce clean course-assets paths", () => {
  assert.equal(sanitizeStorageFileName("Lesson 01 Intro!.MP4"), "Lesson_01_Intro.mp4");
  assert.equal(sanitizeStorageFileName("ویدیو جلسه اول.webm"), "asset.webm");
  const path = buildCourseAssetPath("lessons", "my video (final).mp4", 1730000000000);
  assert.equal(path, "lessons/1730000000000_my_video_final.mp4");
});

test("uploadCourseAssetToSupabase uploads directly to course-assets and returns only public https URL", async () => {
  let uploadedBucket = "";
  let uploadedPath = "";
  let upsertOption = false;

  const mockClient = {
    storage: {
      from(bucket: string) {
        uploadedBucket = bucket;
        return {
          async upload(path: string, _file: Blob, opts?: { upsert?: boolean }) {
            uploadedPath = path;
            upsertOption = Boolean(opts?.upsert);
            return { data: { path }, error: null };
          },
          getPublicUrl(path: string) {
            return {
              data: {
                publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${path}`,
              },
            };
          },
        };
      },
    },
  } as unknown as SupabaseClient;

  setSupabaseClientForTests(mockClient);
  try {
    const progressEvents: number[] = [];
    const blob = new Blob(["fake-mp4-binary"], { type: "video/mp4" });
    const file = new File([blob], "chapter-1.mp4", { type: "video/mp4" });

    const result = await uploadCourseAssetToSupabase(file, {
      folder: "lessons",
      onProgress: (p) => progressEvents.push(p),
    });

    assert.equal(uploadedBucket, COURSE_ASSETS_BUCKET);
    assert.ok(uploadedPath.startsWith("lessons/"));
    assert.ok(uploadedPath.endsWith("_chapter-1.mp4"));
    assert.equal(upsertOption, true);
    assert.ok(result.url.startsWith("https://"));
    assert.equal(isBase64DataUrl(result.url), false);
    assert.ok(progressEvents.includes(100));
  } finally {
    resetSupabaseClientForTests();
  }
});

test("uploadCourseAssetToSupabase rejects gracefully on storage error without Base64 fallback", async () => {
  const failingClient = {
    storage: {
      from() {
        return {
          async upload() {
            return { data: null, error: { message: "Bucket quota exceeded" } };
          },
          getPublicUrl() {
            return { data: { publicUrl: "" } };
          },
        };
      },
    },
  } as unknown as SupabaseClient;

  setSupabaseClientForTests(failingClient);
  try {
    const blob = new Blob(["content"], { type: "application/pdf" });
    await assert.rejects(
      () => uploadCourseAssetToSupabase(blob, { folder: "attachments" }),
      /Bucket quota exceeded/
    );
  } finally {
    resetSupabaseClientForTests();
  }
});

test("stripBase64Payloads and writeLocalDb prevent Base64 bloat and QuotaExceededError crashes", () => {
  const sample = {
    thumbnail: "data:image/png;base64,AAAA",
    videoUrl: "data:video/mp4;base64,BBBB",
    regularUrl: "https://cdn.example.com/video.mp4",
  };

  const cleaned = stripBase64Payloads(sample);
  assert.equal(isBase64DataUrl(cleaned.thumbnail), false);
  assert.equal(cleaned.videoUrl, "");
  assert.equal(cleaned.regularUrl, "https://cdn.example.com/video.mp4");

  const memStorage = createMemoryStorage();
  const db = readLocalDb(memStorage);
  db.courses[0].thumbnail = "data:image/jpeg;base64,ZZZZZZZZZZZZ";
  db.courses[0].chapters[0].lessons[0].videoUrl = "data:video/mp4;base64,YYYY";
  writeLocalDb(db, memStorage);

  const reloaded = readLocalDb(memStorage);
  assert.equal(isBase64DataUrl(reloaded.courses[0].thumbnail), false);
  assert.equal(reloaded.courses[0].chapters[0].lessons[0].videoUrl, "");

  // Simulate QuotaExceededError on setItem -> must NOT throw
  const quotaThrowingStorage = {
    getItem: () => null,
    setItem: () => {
      throw new DOMException("QuotaExceededError", "QuotaExceededError");
    },
    removeItem: () => {},
  };
  assert.equal(safeStorageSetItem(quotaThrowingStorage, "k", "v"), false);
  assert.doesNotThrow(() => writeLocalDb(db, quotaThrowingStorage));
});
