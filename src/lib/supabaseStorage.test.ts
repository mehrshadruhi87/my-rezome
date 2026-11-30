import test from "node:test";
import assert from "node:assert/strict";
import {
  COURSE_ASSETS_BUCKET,
  buildCourseAssetPath,
  isBase64DataUrl,
  sanitizeStorageFileName,
} from "./supabaseStorage";

test("isBase64DataUrl detects base64 data URIs and rejects normal URLs", () => {
  assert.equal(isBase64DataUrl("data:image/png;base64,iVBORw0KGgoAAA"), true);
  assert.equal(isBase64DataUrl("data:video/mp4;base64,AAAAIGZ0eXB"), true);
  assert.equal(
    isBase64DataUrl("https://mmimselvnkdbwjyziehj.supabase.co/storage/v1/object/public/course-assets/thumbnails/cover.jpg"),
    false
  );
  assert.equal(isBase64DataUrl("/src/assets/images/cover.jpg"), false);
});

test("sanitizeStorageFileName and buildCourseAssetPath produce clean storage paths", () => {
  assert.equal(sanitizeStorageFileName("My Course Cover 2026!.PNG"), "my-course-cover-2026.png");
  const path = buildCourseAssetPath("Lesson 01.mp4", "lessons", 1700000000000, "abc123");
  assert.equal(path, "lessons/1700000000000-abc123-lesson-01.mp4");
  assert.equal(COURSE_ASSETS_BUCKET, "course-assets");
});
