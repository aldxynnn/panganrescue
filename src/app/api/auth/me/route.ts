import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/api-guard";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) {
    return auth.response;
  }

  return NextResponse.json(
    {
      user: {
        id: auth.user.id,
        email: auth.user.email ?? null,
      },
      profile: auth.profile,
    },
    { status: 200 },
  );
}
