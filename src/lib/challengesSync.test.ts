import test from "node:test";
import assert from "node:assert/strict";
import {
  getAccountChallengeStorageKey,
  loadAccountChallengeProgressLocal,
  mergeChallengeLists,
  saveAccountChallengeProgressLocal,
} from "./challengesSync";
import { DAILY_CHALLENGES } from "../utils/interactiveCoding";

function createMockStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

test("per-account challenge storage isolates progress cleanly between different accounts", () => {
  const storage = createMockStorage();
  assert.notEqual(
    getAccountChallengeStorageKey("user-alpha"),
    getAccountChallengeStorageKey("user-beta")
  );

  saveAccountChallengeProgressLocal(
    "user-alpha",
    {
      solvedIds: ["ch-two-sum", "ch-palindrome"],
      xp: 250,
      streak: 3,
      lastSolvedDate: "2026-11-21",
    },
    storage
  );

  saveAccountChallengeProgressLocal(
    "user-beta",
    {
      solvedIds: ["ch-fizzbuzz"],
      xp: 80,
      streak: 1,
      lastSolvedDate: "2026-11-21",
    },
    storage
  );

  const alpha = loadAccountChallengeProgressLocal("user-alpha", storage);
  const beta = loadAccountChallengeProgressLocal("user-beta", storage);
  const guest = loadAccountChallengeProgressLocal(null, storage);

  assert.deepEqual(alpha.solvedIds, ["ch-two-sum", "ch-palindrome"]);
  assert.equal(alpha.xp, 250);
  assert.equal(alpha.streak, 3);

  assert.deepEqual(beta.solvedIds, ["ch-fizzbuzz"]);
  assert.equal(beta.xp, 80);

  assert.deepEqual(guest.solvedIds, []);
  assert.equal(guest.xp, 0);
});

test("mergeChallengeLists places admin-created/updated challenges first and preserves defaults", () => {
  const custom = {
    ...DAILY_CHALLENGES[0],
    id: "ch-custom-admin-1",
    title: "چالش ویژه ادمین",
    xp: 350,
  };
  const merged = mergeChallengeLists([custom], DAILY_CHALLENGES);
  assert.equal(merged[0].id, "ch-custom-admin-1");
  assert.equal(merged.length, DAILY_CHALLENGES.length + 1);
});
