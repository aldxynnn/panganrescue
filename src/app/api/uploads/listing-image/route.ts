import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/api-guard";
import { ServiceError } from "@/services/listings";
import { uploadListingImage } from "@/services/storage";

function apiError(status: number, code: string, message: string) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
      },
    },
    { status },
  );
}

export async function POST(request: Request) {
  const auth = await requireApiRole(["donor", "admin"]);
  if (!auth.ok) {
    return auth.response;
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(400, "INVALID_FORM_DATA", "Request must be multipart/form-data.");
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return apiError(400, "MISSING_FILE", "An image file field named 'file' is required.");
  }

  try {
    const uploaded = await uploadListingImage(auth.supabase, auth.user.id, fileEntry);
    return NextResponse.json({ image: uploaded }, { status: 201 });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    return apiError(500, "UPLOAD_FAILED", "Unable to upload listing photo.");
  }
}
