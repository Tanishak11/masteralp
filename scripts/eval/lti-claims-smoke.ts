/**
 * Phase 17 — pure-function smoke for the LTI claim parsing + role
 * mapping + handoff token round-trip + AGS payload builder.
 *
 * No DB, no network. The handoff round-trip uses jose with an
 * in-process secret, so the test is hermetic.
 *
 * Run:
 *   npx tsx scripts/eval/lti-claims-smoke.ts
 *
 * Exit codes:
 *   0 — all assertions held
 *   1 — any assertion failed
 */

import {
  isTaRole,
  mapLtiRolesToUserRole,
  LTI_ROLE_INSTRUCTOR,
  LTI_ROLE_LEARNER,
  LTI_ROLE_ADMINISTRATOR,
  LTI_ROLE_TA,
} from "../../src/lib/types/lti";
import { extractLtiClaims } from "../../src/lib/integrations/lti/provider";
import { buildAgsScorePayload } from "../../src/lib/integrations/lti/grades";
import {
  mintHandoffToken,
  verifyHandoffToken,
} from "../../src/lib/integrations/lti/handoff";

// Provide an in-process secret so handoff tests are hermetic.
process.env.LTI_HANDOFF_SECRET =
  process.env.LTI_HANDOFF_SECRET ??
  "smoke-test-only-handoff-secret-please-rotate-in-real-env";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

// ── Role mapping ────────────────────────────────────────────────────────
{
  console.log("[mapLtiRolesToUserRole]");
  assert(
    mapLtiRolesToUserRole([LTI_ROLE_INSTRUCTOR]) === "PROFESSOR",
    "Instructor URI → PROFESSOR",
  );
  assert(
    mapLtiRolesToUserRole([LTI_ROLE_LEARNER]) === "STUDENT",
    "Learner URI → STUDENT",
  );
  assert(
    mapLtiRolesToUserRole([LTI_ROLE_ADMINISTRATOR]) === "PROFESSOR",
    "Administrator URI → PROFESSOR",
  );
  assert(
    mapLtiRolesToUserRole(["Instructor"]) === "PROFESSOR",
    "Short-form 'Instructor' → PROFESSOR",
  );
  assert(
    mapLtiRolesToUserRole(["Learner"]) === "STUDENT",
    "Short-form 'Learner' → STUDENT",
  );
  assert(
    mapLtiRolesToUserRole([LTI_ROLE_LEARNER, LTI_ROLE_INSTRUCTOR]) === "PROFESSOR",
    "Mixed roles favor PROFESSOR (higher tier)",
  );
  assert(
    mapLtiRolesToUserRole([]) === "STUDENT",
    "Empty roles default to STUDENT",
  );
  assert(
    mapLtiRolesToUserRole(["UnknownRole"]) === "STUDENT",
    "Unknown role collapses to STUDENT",
  );
}

{
  console.log("[isTaRole]");
  assert(isTaRole([LTI_ROLE_TA]) === true, "Full TA URI detected");
  assert(isTaRole(["TeachingAssistant"]) === true, "Short-form TA detected");
  assert(isTaRole([LTI_ROLE_LEARNER]) === false, "Learner is not TA");
}

// ── extractLtiClaims ────────────────────────────────────────────────────
{
  console.log("[extractLtiClaims]");
  const payload = {
    iss: "https://canvas.example.edu",
    sub: "user-12345",
    aud: "client-abc",
    name: "Karan Vazirani",
    email: "  Karan@SJSU.edu  ",
    "https://purl.imsglobal.org/spec/lti/claim/roles": [
      LTI_ROLE_INSTRUCTOR,
    ],
    "https://purl.imsglobal.org/spec/lti/claim/context": {
      id: "course-cs47",
      title: "CS 47 — Spring 2026",
    },
    "https://purl.imsglobal.org/spec/lti/claim/resource_link": {
      id: "rl-final",
    },
    "https://purl.imsglobal.org/spec/lti-ags/claim/endpoint": {
      lineitem: "https://canvas.example.edu/api/lti/courses/1/line_items/1",
    },
    "https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice": {
      context_memberships_url:
        "https://canvas.example.edu/api/lti/courses/1/names_and_roles",
    },
  };
  const claims = extractLtiClaims(payload);
  assert(claims.iss === "https://canvas.example.edu", "iss extracted");
  assert(claims.sub === "user-12345", "sub extracted");
  assert(claims.email === "karan@sjsu.edu", "email lowercased + trimmed");
  assert(claims.name === "Karan Vazirani", "name extracted");
  assert(
    claims.roles[0] === LTI_ROLE_INSTRUCTOR,
    "roles array extracted",
  );
  assert(claims.contextId === "course-cs47", "contextId extracted");
  assert(
    claims.contextTitle === "CS 47 — Spring 2026",
    "contextTitle extracted",
  );
  assert(claims.resourceLinkId === "rl-final", "resourceLinkId extracted");
  assert(
    claims.agsLineItemUrl?.includes("line_items") === true,
    "AGS lineitem URL extracted",
  );
  assert(
    claims.nrpsMembershipUrl?.includes("names_and_roles") === true,
    "NRPS membership URL extracted",
  );
}

{
  console.log("[extractLtiClaims defaults]");
  const minimal = { iss: "https://x", sub: "u", aud: "c" };
  const claims = extractLtiClaims(minimal);
  assert(claims.email === null, "missing email → null");
  assert(claims.name === null, "missing name → null");
  assert(claims.roles.length === 0, "missing roles → empty array");
  assert(claims.contextId === null, "missing context → null");
}

// ── AGS score payload ──────────────────────────────────────────────────
{
  console.log("[buildAgsScorePayload]");
  const at = new Date("2026-04-29T12:00:00Z");
  const payload = buildAgsScorePayload({
    studentSub: "u-1",
    score: 85,
    maxScore: 100,
    comment: "AlpScore",
    at,
  });
  assert(payload.scoreGiven === 85, "scoreGiven = 85");
  assert(payload.scoreMaximum === 100, "scoreMaximum = 100");
  assert(payload.userSub === "u-1", "userSub passes through");
  assert(payload.activityProgress === "Completed", "activity = Completed");
  assert(payload.gradingProgress === "FullyGraded", "grading = FullyGraded");
  assert(payload.timestamp === at.toISOString(), "timestamp = ISO of `at`");
}

// ── Handoff token round-trip + tampered signature ──────────────────────
// Wrapped in an async main so this script runs under tsx's CJS target.
async function runHandoffTests() {
  console.log("[handoff token round-trip]");
  const token = await mintHandoffToken({
    userId: "user-x",
    courseId: "course-y",
    ltiLaunchId: "launch-z",
  });
  assert(token.split(".").length === 3, "minted token is a 3-part JWT");
  const verified = await verifyHandoffToken(token);
  assert(verified.userId === "user-x", "userId round-trips");
  assert(verified.courseId === "course-y", "courseId round-trips");
  assert(verified.ltiLaunchId === "launch-z", "ltiLaunchId round-trips");

  let threw = false;
  try {
    await verifyHandoffToken(token);
  } catch {
    threw = true;
  }
  assert(threw, "second verify rejects (single-use)");

  console.log("[handoff token tampered]");
  const token2 = await mintHandoffToken({
    userId: "u",
    courseId: null,
    ltiLaunchId: "L",
  });
  const tampered = token2.slice(0, -2) + "AB";
  let threw2 = false;
  try {
    await verifyHandoffToken(tampered);
  } catch {
    threw2 = true;
  }
  assert(threw2, "tampered signature rejected");
}

void runHandoffTests().then(() => {
  if (failed > 0) {
    console.error(`\n[fail] ${failed} assertion(s) failed`);
    process.exit(1);
  }
  console.log("\n[pass] all lti-claims smoke assertions held");
  process.exit(0);
});
