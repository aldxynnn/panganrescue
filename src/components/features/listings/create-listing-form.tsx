"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Crosshair,
  ImagePlus,
  Loader2,
  MapPin,
  ScanSearch,
  Sparkles,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  buildHeuristicFoodAnalysis,
  mergeAllergenTagsIntoNotes,
  type AiAnalyzeFoodResponse,
} from "@/lib/domain/ai-food-analysis";
import { estimateMealsFromWeightKg } from "@/lib/domain/impact";
import type { DuplicateListingPrefill } from "@/lib/domain/listing-prefill";
import { validateImageUploadMeta } from "@/lib/domain/upload";
import { interpolateMessage, useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import {
  createListingSchema,
  FOOD_CATEGORIES,
  STORAGE_TYPES,
  type CreateListingInput,
} from "@/lib/validators/listing";

const SAFE_PRESET_HOURS = [2, 4, 6, 8] as const;

const CITY_PRESETS = [
  {
    label: "Menteng, Jakarta",
    address: "Jl. Prajurit KKO Usman dan Harun No. 44, Menteng, Jakarta Pusat",
    latitude: -6.1823,
    longitude: 106.8342,
  },
  {
    label: "Senopati, Jakarta",
    address: "Jl. Senopati No. 68, Kebayoran Baru, Jakarta Selatan",
    latitude: -6.2325,
    longitude: 106.8109,
  },
  {
    label: "BSD City, Tangerang",
    address: "Jl. Letnan Sutopo Sektor 1.2, BSD City, Tangerang Selatan",
    latitude: -6.3016,
    longitude: 106.6524,
  },
  {
    label: "Braga, Bandung",
    address: "Jl. Braga No. 57, Sumur Bandung, Kota Bandung",
    latitude: -6.9178,
    longitude: 107.6094,
  },
] as const;

function toLocalDatetimeInputValue(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function getDefaultSafeUntilIso(hours = 4): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

export function CreateListingForm({
  defaultAddress,
  initialPrefill = null,
  duplicatedFromTitle = null,
  demoMode = false,
}: {
  defaultAddress?: string | null;
  initialPrefill?: DuplicateListingPrefill | null;
  duplicatedFromTitle?: string | null;
  demoMode?: boolean;
}) {
  const { locale, dict } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiAnalyzeFoodResponse | null>(null);
  const [aiApplied, setAiApplied] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CreateListingInput>({
    resolver: zodResolver(createListingSchema),
    defaultValues: {
      title: initialPrefill?.title ?? "",
      foodCategory: initialPrefill?.foodCategory ?? "prepared_meal",
      storageType: initialPrefill?.storageType ?? "chilled",
      quantityPortions: initialPrefill?.quantityPortions ?? 40,
      weightKg: initialPrefill?.weightKg ?? 16,
      safeUntil: initialPrefill?.safeUntil ?? getDefaultSafeUntilIso(4),
      pickupAddress: initialPrefill?.pickupAddress ?? defaultAddress ?? "",
      latitude: initialPrefill?.latitude ?? -6.1823,
      longitude: initialPrefill?.longitude ?? 106.8342,
      imageUrl: initialPrefill?.imageUrl ?? "",
      safetyNotes: initialPrefill?.safetyNotes ?? "",
    },
  });

  const watchedWeightKg = watch("weightKg");
  const watchedSafeUntil = watch("safeUntil");
  const watchedImageUrl = watch("imageUrl");
  const watchedCategory = watch("foodCategory");
  const watchedStorage = watch("storageType");

  const estimatedPortions =
    Number.isFinite(watchedWeightKg) && watchedWeightKg > 0
      ? estimateMealsFromWeightKg(watchedWeightKg)
      : 0;

  const createMutation = useMutation({
    mutationFn: async (payload: CreateListingInput) => {
      const response = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        throw new Error(json.error?.message ?? dict.donor.publishErrorFallback);
      }
      return json;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["listings"] });
      router.push("/dashboard/listings");
      router.refresh();
    },
    onError: (err: Error) => {
      setSubmitError(err.message);
    },
  });

  async function handlePhotoFile(file: File) {
    setUploadError(null);
    setAiError(null);
    setAiResult(null);
    setAiApplied(false);

    const meta = validateImageUploadMeta({ mimeType: file.type, sizeBytes: file.size });
    if (!meta.ok) {
      setUploadError(meta.message);
      return;
    }

    setSelectedPhotoFile(file);
    const nextPreview = URL.createObjectURL(file);
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextPreview;
    });

    if (demoMode) {
      return;
    }

    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/uploads/listing-image", {
        method: "POST",
        body: formData,
      });

      const json = (await response.json()) as {
        image?: { url: string };
        error?: { message?: string };
      };

      if (!response.ok || !json.image?.url) {
        setUploadError(json.error?.message ?? dict.donor.uploadFailed);
        return;
      }

      setValue("imageUrl", json.image.url, { shouldValidate: true });
    } catch {
      setUploadError(dict.donor.uploadNetworkError);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleAnalyzePhoto() {
    setAiError(null);
    setAiApplied(false);

    let fileToAnalyze = selectedPhotoFile;

    if (!fileToAnalyze && watchedImageUrl) {
      try {
        const res = await fetch(watchedImageUrl);
        if (res.ok) {
          const blob = await res.blob();
          const mimeType =
            blob.type === "image/png" || blob.type === "image/webp" ? blob.type : "image/jpeg";
          const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
          fileToAnalyze = new File([blob], `surplus-photo.${ext}`, { type: mimeType });
        }
      } catch {
        // Fall through to validation error below if remote image cannot be retrieved.
      }
    }

    if (!fileToAnalyze) {
      setAiError(dict.donor.aiErrorFallback);
      return;
    }

    const meta = validateImageUploadMeta({
      mimeType: fileToAnalyze.type,
      sizeBytes: fileToAnalyze.size,
    });
    if (!meta.ok) {
      setAiError(meta.message);
      return;
    }

    setAnalyzingPhoto(true);
    try {
      const formData = new FormData();
      formData.append("file", fileToAnalyze);
      formData.append("locale", locale);

      const response = await fetch("/api/ai/analyze-food", {
        method: "POST",
        body: formData,
      });

      const json = (await response.json()) as Partial<AiAnalyzeFoodResponse> & {
        error?: { message?: string };
      };

      if (response.ok && json.analysis && json.mode && json.model) {
        setAiResult({
          analysis: json.analysis,
          mode: json.mode,
          model: json.model,
          fallbackReason: json.fallbackReason,
        });
        return;
      }

      if (demoMode && response.status === 401) {
        setAiResult({
          analysis: buildHeuristicFoodAnalysis({
            filename: fileToAnalyze.name,
            mimeType: meta.mimeType,
            sizeBytes: fileToAnalyze.size,
            locale,
          }),
          mode: "heuristic_fallback",
          model: "heuristic-v1",
          fallbackReason: "missing_api_key",
        });
        return;
      }

      setAiError(json.error?.message ?? dict.donor.aiErrorFallback);
    } catch {
      if (demoMode) {
        setAiResult({
          analysis: buildHeuristicFoodAnalysis({
            filename: fileToAnalyze.name,
            mimeType: meta.mimeType,
            sizeBytes: fileToAnalyze.size,
            locale,
          }),
          mode: "heuristic_fallback",
          model: "heuristic-v1",
          fallbackReason: "upstream_error",
        });
      } else {
        setAiError(dict.donor.aiErrorFallback);
      }
    } finally {
      setAnalyzingPhoto(false);
    }
  }

  function handleApplyAiResult() {
    if (!aiResult) {
      return;
    }
    const { analysis } = aiResult;
    setValue("title", analysis.title, { shouldValidate: true });
    setValue("foodCategory", analysis.category, { shouldValidate: true });
    setValue("storageType", analysis.storageTier, { shouldValidate: true });
    setValue("quantityPortions", analysis.estimatedPortions, { shouldValidate: true });
    setValue("weightKg", analysis.estimatedWeightKg, { shouldValidate: true });
    setValue("safeUntil", getDefaultSafeUntilIso(analysis.recommendedSafeWindowHours), {
      shouldValidate: true,
    });
    const mergedNotes = mergeAllergenTagsIntoNotes(
      watch("safetyNotes"),
      analysis.allergenTags,
      locale,
    );
    if (mergedNotes) {
      setValue("safetyNotes", mergedNotes, { shouldValidate: true });
    }
    setAiApplied(true);
  }

  function handleClearPhoto() {
    setValue("imageUrl", "", { shouldValidate: true });
    setSelectedPhotoFile(null);
    setAiResult(null);
    setAiError(null);
    setAiApplied(false);
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }

  function applySafeUntilPreset(hours: number) {
    setValue("safeUntil", getDefaultSafeUntilIso(hours), { shouldValidate: true });
  }

  function handleUseCurrentGps() {
    setGeoStatus(null);
    if (!navigator.geolocation) {
      setGeoStatus(dict.donor.gpsUnavailable);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setValue("latitude", Number(position.coords.latitude.toFixed(6)), {
          shouldValidate: true,
        });
        setValue("longitude", Number(position.coords.longitude.toFixed(6)), {
          shouldValidate: true,
        });
        setGeoStatus(dict.donor.gpsUpdated);
      },
      () => {
        setGeoStatus(dict.donor.gpsFailed);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  const parsedSafeUntilMs = Date.parse(watchedSafeUntil);
  const safeUntilDatetimeLocal = Number.isNaN(parsedSafeUntilMs)
    ? ""
    : toLocalDatetimeInputValue(new Date(parsedSafeUntilMs));

  return (
    <form
      onSubmit={handleSubmit((values) => {
        setSubmitError(null);
        createMutation.mutate(values);
      })}
      className="w-full min-w-0 max-w-full space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/dashboard/listings"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {dict.donor.backToListings}
          </Link>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-ink-primary">
            {dict.donor.createTitle}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{dict.donor.createSubtitle}</p>
        </div>
        {!Number.isNaN(parsedSafeUntilMs) ? (
          <LiveCountdownBadge safeUntil={watchedSafeUntil} size="md" />
        ) : null}
      </div>

      {duplicatedFromTitle ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-brand/30 bg-brand-mint px-4 py-3 text-xs text-ink-primary"
        >
          <Copy
            className="mt-0.5 h-4 w-4 shrink-0 text-brand"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="font-semibold text-brand">
              {dict.donor.prefillBannerTitle}: {duplicatedFromTitle}
            </p>
            <p className="mt-0.5 text-ink-secondary">{dict.donor.prefillBannerDesc}</p>
          </div>
        </div>
      ) : null}

      {submitError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-status-critical/40 bg-status-criticalTint px-4 py-3 text-sm text-status-criticalInk"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{submitError}</span>
        </div>
      ) : null}

      <div className="grid min-w-0 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {/* Core Food Details */}
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>{dict.donor.surplusDetailsTitle}</CardTitle>
              <CardDescription>{dict.donor.surplusDetailsDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">{dict.donor.listingTitleLabel}</Label>
                <Input
                  id="title"
                  placeholder={dict.donor.listingTitlePlaceholder}
                  {...register("title")}
                />
                {errors.title ? (
                  <p className="text-xs text-status-critical">{errors.title.message}</p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="foodCategory">{dict.rescue.categoryLabel}</Label>
                  <Select
                    value={watchedCategory}
                    onValueChange={(value) =>
                      setValue("foodCategory", value as CreateListingInput["foodCategory"], {
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger id="foodCategory" className="w-full min-w-0">
                      <SelectValue placeholder={dict.donor.categorySelectPlaceholder} />
                    </SelectTrigger>
                    <SelectContent>
                      {FOOD_CATEGORIES.map((category) => (
                        <SelectItem key={category} value={category}>
                          {dict.common.foodCategories[category]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.foodCategory ? (
                    <p className="text-xs text-status-critical">{errors.foodCategory.message}</p>
                  ) : null}
                </div>

                <div className="min-w-0 space-y-2">
                  <Label htmlFor="storageType">{dict.rescue.storageLabel}</Label>
                  <Select
                    value={watchedStorage}
                    onValueChange={(value) =>
                      setValue("storageType", value as CreateListingInput["storageType"], {
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger id="storageType" className="w-full min-w-0">
                      <SelectValue placeholder={dict.donor.storageSelectPlaceholder} />
                    </SelectTrigger>
                    <SelectContent>
                      {STORAGE_TYPES.map((storage) => (
                        <SelectItem key={storage} value={storage}>
                          {dict.common.storageTypes[storage]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.storageType ? (
                    <p className="text-xs text-status-critical">{errors.storageType.message}</p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="quantityPortions">{dict.donor.portionsLabel}</Label>
                  <Input
                    id="quantityPortions"
                    type="number"
                    min={1}
                    max={5000}
                    className="font-mono"
                    {...register("quantityPortions", { valueAsNumber: true })}
                  />
                  {errors.quantityPortions ? (
                    <p className="text-xs text-status-critical">
                      {errors.quantityPortions.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <Label htmlFor="weightKg">{dict.donor.weightLabel}</Label>
                    {estimatedPortions > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setValue("quantityPortions", estimatedPortions, {
                            shouldValidate: true,
                          })
                        }
                        className="font-mono text-[11px] font-medium text-brand hover:underline"
                      >
                        {interpolateMessage(dict.donor.useEstimatedTemplate, {
                          count: estimatedPortions,
                        })}
                      </button>
                    ) : null}
                  </div>
                  <Input
                    id="weightKg"
                    type="number"
                    step="0.1"
                    min={0.1}
                    max={5000}
                    className="font-mono"
                    {...register("weightKg", { valueAsNumber: true })}
                  />
                  {errors.weightKg ? (
                    <p className="text-xs text-status-critical">{errors.weightKg.message}</p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="safetyNotes">{dict.donor.safetyNotesLabel}</Label>
                <Textarea
                  id="safetyNotes"
                  placeholder={dict.donor.safetyNotesPlaceholder}
                  {...register("safetyNotes")}
                />
                {errors.safetyNotes ? (
                  <p className="text-xs text-status-critical">{errors.safetyNotes.message}</p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Safe Expiry Deadline & Pickup Location */}
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>{dict.donor.windowCoordsTitle}</CardTitle>
              <CardDescription>{dict.donor.windowCoordsDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="safeUntilInput" className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} aria-hidden="true" />
                  {dict.donor.safeDeadlineLabel}
                </Label>
                <div className="flex flex-wrap gap-2">
                  {SAFE_PRESET_HOURS.map((hours) => (
                    <Button
                      key={hours}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="font-mono"
                      onClick={() => applySafeUntilPreset(hours)}
                    >
                      +{hours}h
                    </Button>
                  ))}
                </div>
                <Input
                  id="safeUntilInput"
                  type="datetime-local"
                  value={safeUntilDatetimeLocal}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (!value) return;
                    const parsed = new Date(value);
                    if (!Number.isNaN(parsed.getTime())) {
                      setValue("safeUntil", parsed.toISOString(), { shouldValidate: true });
                    }
                  }}
                  className="font-mono"
                />
                {errors.safeUntil ? (
                  <p className="text-xs text-status-critical">{errors.safeUntil.message}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="pickupAddress" className="flex items-center gap-1.5">
                  <MapPin
                    className="h-3.5 w-3.5 text-brand"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {dict.donor.pickupAddressLabel}
                </Label>
                <Textarea
                  id="pickupAddress"
                  placeholder={dict.donor.pickupAddressPlaceholder}
                  {...register("pickupAddress")}
                />
                {errors.pickupAddress ? (
                  <p className="text-xs text-status-critical">{errors.pickupAddress.message}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink-secondary">
                    {dict.donor.presetsOrGps}
                  </span>
                  <Button type="button" variant="outline" size="sm" onClick={handleUseCurrentGps}>
                    <Crosshair className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {dict.donor.useCurrentGps}
                  </Button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {CITY_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setValue("latitude", preset.latitude, { shouldValidate: true });
                        setValue("longitude", preset.longitude, { shouldValidate: true });
                        if (!watch("pickupAddress")) {
                          setValue("pickupAddress", preset.address, { shouldValidate: true });
                        }
                      }}
                      className="rounded-md border border-border bg-subtle px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-brand hover:text-ink-primary"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="latitude">{dict.donor.latitudeLabel}</Label>
                    <Input
                      id="latitude"
                      type="number"
                      step="0.000001"
                      className="font-mono"
                      {...register("latitude", { valueAsNumber: true })}
                    />
                    {errors.latitude ? (
                      <p className="text-xs text-status-critical">{errors.latitude.message}</p>
                    ) : null}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="longitude">{dict.donor.longitudeLabel}</Label>
                    <Input
                      id="longitude"
                      type="number"
                      step="0.000001"
                      className="font-mono"
                      {...register("longitude", { valueAsNumber: true })}
                    />
                    {errors.longitude ? (
                      <p className="text-xs text-status-critical">{errors.longitude.message}</p>
                    ) : null}
                  </div>
                </div>
                {geoStatus ? <p className="text-xs text-ink-secondary">{geoStatus}</p> : null}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Photo Upload & Submit */}
        <div className="min-w-0 space-y-6">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>{dict.donor.photoTitle}</CardTitle>
              <CardDescription>{dict.donor.photoDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <input
                ref={fileInputRef}
                data-testid="listing-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label={dict.donor.photoTitle}
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void handlePhotoFile(file);
                  }
                  event.target.value = "";
                }}
              />

              {watchedImageUrl || localPreviewUrl ? (
                <div className="space-y-3">
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-border bg-subtle">
                    <Image
                      src={watchedImageUrl || localPreviewUrl || ""}
                      alt={dict.donor.photoTitle}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingPhoto || analyzingPhoto}
                    >
                      {dict.donor.replacePhoto}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={dict.donor.removePhotoAria}
                      onClick={handleClearPhoto}
                      disabled={uploadingPhoto || analyzingPhoto}
                    >
                      <Trash2 className="h-4 w-4 text-status-critical" strokeWidth={1.75} />
                    </Button>
                  </div>

                  {/* AI Photo-to-Listing Assistant Trigger */}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="ai-analyze-photo-btn"
                    className="w-full border border-brand/30 bg-brand-mint text-brand hover:bg-brand-mint/80"
                    onClick={() => void handleAnalyzePhoto()}
                    disabled={uploadingPhoto || analyzingPhoto}
                    aria-busy={analyzingPhoto}
                  >
                    {analyzingPhoto ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {dict.donor.aiAnalyzing}
                      </>
                    ) : (
                      <>
                        <ScanSearch className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        {dict.donor.aiAnalyzeBtn}
                      </>
                    )}
                  </Button>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragActive(false);
                    const file = event.dataTransfer.files?.[0];
                    if (file) {
                      void handlePhotoFile(file);
                    }
                  }}
                  className={cn(
                    "flex min-h-[180px] cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed p-5 text-center transition-colors",
                    dragActive
                      ? "border-brand bg-brand-mint"
                      : "border-border bg-subtle hover:border-brand",
                  )}
                >
                  {uploadingPhoto ? (
                    <>
                      <Loader2
                        className="h-6 w-6 animate-spin text-brand"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-xs font-medium text-ink-secondary">
                        {dict.donor.uploadingPhoto}
                      </p>
                    </>
                  ) : (
                    <>
                      <ImagePlus
                        className="h-6 w-6 text-ink-secondary"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-sm font-medium text-ink-primary">
                        {dict.donor.dropPhotoPrompt}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-ink-secondary">
                        {dict.donor.photoHint}
                      </p>
                    </>
                  )}
                </div>
              )}

              {uploadError ? <p className="text-xs text-status-critical">{uploadError}</p> : null}

              {aiError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-status-critical/40 bg-status-criticalTint p-3 text-xs text-status-criticalInk"
                >
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{aiError}</span>
                </div>
              ) : null}

              {aiResult ? (
                <div
                  data-testid="ai-analysis-result"
                  className="space-y-3 rounded-lg border border-border bg-subtle/60 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
                      <Sparkles
                        className="h-3.5 w-3.5 text-brand"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      {dict.donor.aiResultTitle}
                    </span>
                    <Badge
                      data-testid="ai-analysis-mode-badge"
                      variant={aiResult.mode === "gemini" ? "ok" : "urgent"}
                      className="font-mono text-[10px]"
                    >
                      {aiResult.mode === "gemini"
                        ? dict.donor.aiModeGemini
                        : dict.donor.aiModeHeuristic}
                    </Badge>
                  </div>

                  {aiResult.mode === "heuristic_fallback" ? (
                    <p className="rounded-md border border-status-urgent/35 bg-status-urgentTint px-2.5 py-2 text-[11px] leading-relaxed text-status-urgentInk">
                      {dict.donor.aiHeuristicNotice}
                    </p>
                  ) : null}

                  <dl className="space-y-2 text-xs">
                    <div>
                      <dt className="text-[11px] text-ink-secondary">
                        {dict.donor.aiSuggestedTitle}
                      </dt>
                      <dd className="font-semibold text-ink-primary">{aiResult.analysis.title}</dd>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <dt className="text-[11px] text-ink-secondary">
                          {dict.rescue.categoryLabel}
                        </dt>
                        <dd className="font-medium text-ink-primary">
                          {dict.common.foodCategories[aiResult.analysis.category]}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-ink-secondary">
                          {dict.rescue.storageLabel}
                        </dt>
                        <dd className="font-medium text-ink-primary">
                          {dict.common.storageShort[aiResult.analysis.storageTier]}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-ink-secondary">
                          {dict.donor.aiSuggestedPortions}
                        </dt>
                        <dd className="font-mono font-semibold text-ink-primary tabular-nums">
                          {aiResult.analysis.estimatedPortions} {dict.common.portionsUnit} ·{" "}
                          {aiResult.analysis.estimatedWeightKg.toFixed(1)} kg
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-ink-secondary">
                          {dict.donor.aiSuggestedWindow}
                        </dt>
                        <dd className="font-mono font-semibold text-brand tabular-nums">
                          +{aiResult.analysis.recommendedSafeWindowHours}h ·{" "}
                          {dict.donor.aiConfidenceLabel}:{" "}
                          {dict.donor.aiConfidence[aiResult.analysis.confidence]}
                        </dd>
                      </div>
                    </div>
                    <div>
                      <dt className="text-[11px] text-ink-secondary">
                        {dict.donor.aiSuggestedAllergens}
                      </dt>
                      <dd className="mt-1 flex flex-wrap gap-1">
                        {aiResult.analysis.allergenTags.length > 0 ? (
                          aiResult.analysis.allergenTags.map((tag) => (
                            <Badge key={tag} variant="default" className="font-mono text-[10px]">
                              {tag}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-[11px] text-ink-secondary">
                            {dict.donor.aiNoAllergens}
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>

                  {aiApplied ? (
                    <p
                      role="status"
                      className="flex items-center gap-1.5 rounded-md border border-brand/30 bg-brand-mint px-2.5 py-2 text-[11px] font-medium text-brand"
                    >
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{dict.donor.aiAppliedNotice}</span>
                    </p>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      data-testid="ai-apply-result-btn"
                      className="flex-1"
                      onClick={handleApplyAiResult}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      {dict.donor.aiApplyBtn}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setAiResult(null);
                        setAiApplied(false);
                      }}
                    >
                      {dict.donor.aiDismissBtn}
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardContent className="space-y-3 p-5">
              <p className="text-xs leading-relaxed text-ink-secondary">
                {dict.donor.hygieneNotice}
              </p>
              <Button
                type="submit"
                className="w-full"
                disabled={demoMode || createMutation.isPending || uploadingPhoto}
              >
                {createMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                    {dict.donor.publishing}
                  </>
                ) : (
                  dict.donor.publishBtn
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
