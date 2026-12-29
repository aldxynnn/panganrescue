import { CreateListingForm } from "@/components/features/listings/create-listing-form";
import { requirePageRole } from "@/lib/auth/page-guard";
import {
  buildDuplicateListingPrefill,
  type DuplicateListingPrefill,
} from "@/lib/domain/listing-prefill";
import { uuidParamSchema } from "@/lib/validators/listing";
import { getSurplusListingById, parseGeographyPoint } from "@/services/listings";

export const dynamic = "force-dynamic";

interface NewListingPageProps {
  searchParams?: Promise<{
    duplicateFrom?: string | string[];
  }>;
}

export default async function NewListingPage({ searchParams }: NewListingPageProps) {
  const { profile, supabase } = await requirePageRole(["donor", "admin"]);

  const resolvedParams = searchParams ? await searchParams : undefined;
  const rawDuplicateId = Array.isArray(resolvedParams?.duplicateFrom)
    ? resolvedParams.duplicateFrom[0]
    : resolvedParams?.duplicateFrom;

  let initialPrefill: DuplicateListingPrefill | null = null;
  let duplicatedFromTitle: string | null = null;

  if (rawDuplicateId) {
    const parsedId = uuidParamSchema.safeParse(rawDuplicateId);
    if (parsedId.success) {
      try {
        const sourceListing = await getSurplusListingById(supabase, parsedId.data);
        if (profile.role === "admin" || sourceListing.donor_id === profile.id) {
          initialPrefill = buildDuplicateListingPrefill(sourceListing);
          duplicatedFromTitle = sourceListing.title;
        }
      } catch {
        // Silently fall back to blank form if source listing is missing or inaccessible.
      }
    }
  }

  return (
    <CreateListingForm
      defaultAddress={profile.address}
      defaultPin={parseGeographyPoint(profile.location)}
      initialPrefill={initialPrefill}
      duplicatedFromTitle={duplicatedFromTitle}
    />
  );
}
