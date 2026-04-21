import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

// ── Types ───────────────────────────────────────────────────────────

export interface LMSConfig {
  canvasUrl: string;
  clientId: string;
  clientSecret: string;
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: string;
  canvasCourseId?: string;
}

interface CanvasUser {
  id: number;
  name: string;
  login_id: string;
  email?: string;
  sis_user_id?: string;
}

interface CanvasEnrollment {
  id: number;
  user_id: number;
  course_id: number;
  type: string;
  enrollment_state: string;
  user: CanvasUser;
}

interface CanvasCourse {
  id: number;
  name: string;
  course_code: string;
  enrollment_term_id: number;
  workflow_state: string;
  total_students: number;
}

interface CanvasAssignment {
  id: number;
  name: string;
  points_possible: number;
  due_at: string | null;
}

interface SyncResult {
  matched: number;
  created: number;
  skipped: number;
  errors: string[];
}

// ── Canvas API Client ───────────────────────────────────────────────

async function canvasFetch<T>(
  config: LMSConfig,
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = config.accessToken;
  if (!token) throw new Error("Canvas access token not configured");

  const baseUrl = config.canvasUrl.replace(/\/+$/, "");
  const url = `${baseUrl}/api/v1${path}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Canvas API ${res.status}: ${text.slice(0, 200)}`);
  }

  return res.json() as Promise<T>;
}

async function canvasFetchPaginated<T>(
  config: LMSConfig,
  path: string
): Promise<T[]> {
  const results: T[] = [];
  let nextPath: string | null = path.includes("?") ? path + "&per_page=100" : path + "?per_page=100";

  while (nextPath) {
    const token: string | undefined = config.accessToken;
    if (!token) throw new Error("Canvas access token not configured");

    const baseUrl: string = config.canvasUrl.replace(/\/+$/, "");
    const url: string = `${baseUrl}/api/v1${nextPath}`;

    const res: Response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Canvas API ${res.status}: ${text.slice(0, 200)}`);
    }

    const data = (await res.json()) as T[];
    results.push(...data);

    const linkHeader: string | null = res.headers.get("Link");
    const nextMatch: RegExpMatchArray | null | undefined = linkHeader?.match(/<[^>]*api\/v1([^>]+)>;\s*rel="next"/);
    nextPath = nextMatch?.[1] ?? null;
  }

  return results;
}

// ── OAuth2 Flow ─────────────────────────────────────────────────────

export function getCanvasAuthUrl(config: LMSConfig, redirectUri: string, state: string): string {
  const baseUrl = config.canvasUrl.replace(/\/+$/, "");
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    state,
    scope: "url:GET|/api/v1/courses url:GET|/api/v1/courses/:course_id/enrollments url:GET|/api/v1/courses/:course_id/assignments url:PUT|/api/v1/courses/:course_id/assignments/:assignment_id/submissions/:user_id",
  });
  return `${baseUrl}/login/oauth2/auth?${params.toString()}`;
}

export async function exchangeCanvasCode(
  config: LMSConfig,
  code: string,
  redirectUri: string
): Promise<{ access_token: string; refresh_token: string; expires_in: number }> {
  const baseUrl = config.canvasUrl.replace(/\/+$/, "");
  const res = await fetch(`${baseUrl}/login/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Canvas token exchange failed: ${res.status} ${text.slice(0, 200)}`);
  }

  return res.json();
}

export async function refreshCanvasToken(
  config: LMSConfig
): Promise<{ access_token: string; refresh_token?: string; expires_in: number }> {
  if (!config.refreshToken) throw new Error("No refresh token available");

  const baseUrl = config.canvasUrl.replace(/\/+$/, "");
  const res = await fetch(`${baseUrl}/login/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
    }),
  });

  if (!res.ok) {
    throw new Error(`Canvas token refresh failed: ${res.status}`);
  }

  return res.json();
}

// ── Canvas Data Fetchers ────────────────────────────────────────────

export async function fetchCanvasCourses(config: LMSConfig): Promise<CanvasCourse[]> {
  return canvasFetchPaginated<CanvasCourse>(
    config,
    "/courses?enrollment_type=teacher&state[]=available"
  );
}

export async function fetchCanvasEnrollments(
  config: LMSConfig,
  canvasCourseId: string
): Promise<CanvasEnrollment[]> {
  return canvasFetchPaginated<CanvasEnrollment>(
    config,
    `/courses/${canvasCourseId}/enrollments?type[]=StudentEnrollment&state[]=active`
  );
}

export async function fetchCanvasAssignments(
  config: LMSConfig,
  canvasCourseId: string
): Promise<CanvasAssignment[]> {
  return canvasFetchPaginated<CanvasAssignment>(
    config,
    `/courses/${canvasCourseId}/assignments`
  );
}

// ── Roster Sync ─────────────────────────────────────────────────────

export async function syncRoster(
  integrationId: string,
  atlasCourseId: string
): Promise<SyncResult> {
  const integration = await db.integration.findUnique({ where: { id: integrationId } });
  if (!integration) throw new Error("Integration not found");

  const config = integration.config as unknown as LMSConfig;
  if (!config.canvasCourseId) throw new Error("No Canvas course mapped");

  const syncJob = await db.syncJob.create({
    data: { integrationId, type: "ROSTER_SYNC", status: "RUNNING" },
  });

  const result: SyncResult = { matched: 0, created: 0, skipped: 0, errors: [] };

  try {
    const enrollments = await fetchCanvasEnrollments(config, config.canvasCourseId);

    for (const enrollment of enrollments) {
      const email = enrollment.user.email || enrollment.user.login_id;
      if (!email) {
        result.skipped++;
        continue;
      }

      try {
        const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });

        if (!user) {
          result.skipped++;
          result.errors.push(`No MasterAlp account for ${email}`);
          continue;
        }

        if (user.role !== "STUDENT") {
          result.skipped++;
          continue;
        }

        const existing = await db.enrollment.findUnique({
          where: { courseId_studentId: { courseId: atlasCourseId, studentId: user.id } },
        });

        if (existing) {
          result.matched++;
        } else {
          await db.enrollment.create({
            data: { courseId: atlasCourseId, studentId: user.id },
          });
          result.created++;
        }
      } catch (err) {
        result.errors.push(`Error processing ${email}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    await db.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        result: JSON.parse(JSON.stringify(result)),
      },
    });

    await db.integration.update({
      where: { id: integrationId },
      data: { lastSyncAt: new Date() },
    });

    logger.info("Roster sync completed", { integrationId, atlasCourseId, ...result });
  } catch (err) {
    await db.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: "FAILED",
        completedAt: new Date(),
        result: { error: err instanceof Error ? err.message : String(err) },
      },
    });
    throw err;
  }

  return result;
}

// ── Grade Sync ──────────────────────────────────────────────────────

export async function pushGrades(
  integrationId: string,
  atlasAssessmentId: string
): Promise<{ synced: number; errors: string[] }> {
  const integration = await db.integration.findUnique({ where: { id: integrationId } });
  if (!integration) throw new Error("Integration not found");

  const config = integration.config as unknown as LMSConfig;
  if (!config.canvasCourseId) throw new Error("No Canvas course mapped");

  const assessment = await db.assessment.findUnique({
    where: { id: atlasAssessmentId },
    include: {
      attempts: {
        where: { status: "GRADED" },
        include: {
          student: { select: { email: true } },
        },
      },
    },
  });

  if (!assessment) throw new Error("Assessment not found");

  const syncJob = await db.syncJob.create({
    data: { integrationId, type: "GRADE_SYNC", status: "RUNNING" },
  });

  const result = { synced: 0, errors: [] as string[] };

  try {
    const canvasAssignments = await fetchCanvasAssignments(config, config.canvasCourseId);
    let canvasAssignment = canvasAssignments.find(
      (a) => a.name.toLowerCase() === assessment.title.toLowerCase()
    );

    if (!canvasAssignment) {
      const created = await canvasFetch<CanvasAssignment>(
        config,
        `/courses/${config.canvasCourseId}/assignments`,
        {
          method: "POST",
          body: JSON.stringify({
            assignment: {
              name: assessment.title,
              points_possible: assessment.totalPoints,
              submission_types: ["external_tool"],
              published: true,
            },
          }),
        }
      );
      canvasAssignment = created;
    }

    const canvasEnrollments = await fetchCanvasEnrollments(config, config.canvasCourseId);
    const emailToCanvasId = new Map<string, number>();
    for (const e of canvasEnrollments) {
      const email = (e.user.email || e.user.login_id)?.toLowerCase();
      if (email) emailToCanvasId.set(email, e.user_id);
    }

    for (const attempt of assessment.attempts) {
      const studentEmail = attempt.student.email.toLowerCase();
      const canvasUserId = emailToCanvasId.get(studentEmail);

      if (!canvasUserId) {
        result.errors.push(`No Canvas user for ${studentEmail}`);
        continue;
      }

      try {
        await canvasFetch(
          config,
          `/courses/${config.canvasCourseId}/assignments/${canvasAssignment.id}/submissions/${canvasUserId}`,
          {
            method: "PUT",
            body: JSON.stringify({
              submission: {
                posted_grade: attempt.totalScore ?? 0,
              },
            }),
          }
        );
        result.synced++;
      } catch (err) {
        result.errors.push(`Grade push failed for ${studentEmail}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    await db.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        result: JSON.parse(JSON.stringify(result)),
      },
    });

    logger.info("Grade sync completed", { integrationId, atlasAssessmentId, ...result });
  } catch (err) {
    await db.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: "FAILED",
        completedAt: new Date(),
        result: { error: err instanceof Error ? err.message : String(err) },
      },
    });
    throw err;
  }

  return result;
}

// ── Helpers ─────────────────────────────────────────────────────────

export async function getIntegrationConfig(integrationId: string): Promise<LMSConfig | null> {
  const integration = await db.integration.findUnique({ where: { id: integrationId } });
  if (!integration) return null;
  return integration.config as unknown as LMSConfig;
}

export async function ensureValidToken(integrationId: string): Promise<LMSConfig> {
  const integration = await db.integration.findUnique({ where: { id: integrationId } });
  if (!integration) throw new Error("Integration not found");

  const config = integration.config as unknown as LMSConfig;

  if (config.tokenExpiresAt && new Date(config.tokenExpiresAt) < new Date()) {
    const tokens = await refreshCanvasToken(config);
    const updatedConfig: LMSConfig = {
      ...config,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? config.refreshToken,
      tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    };

    await db.integration.update({
      where: { id: integrationId },
      data: { config: JSON.parse(JSON.stringify(updatedConfig)) },
    });

    return updatedConfig;
  }

  return config;
}
