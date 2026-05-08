import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import {
  PreferencesSchema,
  getPreferences,
  updatePreferences,
} from "@/lib/services/preferences";

export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const prefs = await getPreferences(authResult.userId);
  return NextResponse.json(prefs);
}

const PatchSchema = PreferencesSchema.partial().passthrough();

export async function PATCH(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", issues: parsed.error.issues },
      { status: 422 },
    );
  }

  const updated = await updatePreferences(authResult.userId, parsed.data);
  return NextResponse.json(updated);
}
