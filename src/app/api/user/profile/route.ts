import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, parseBody } from "@/lib/api-utils";
import { updateProfileSchema } from "@/lib/validations";

export async function PATCH(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const parsed = await parseBody(req, updateProfileSchema);
  if (parsed instanceof NextResponse) return parsed;

  const user = await db.user.update({
    where: { id: userId },
    data: { name: parsed.name.trim() },
    select: { id: true, name: true, email: true },
  });

  return NextResponse.json(user);
}
