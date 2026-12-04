"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Crosshair,
  ImagePlus,
  Loader2,
  MapPin,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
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
import { estimateMealsFromWeightKg } from "@/lib/domain/impact";
import { validateImageUploadMeta } from "@/lib/domain/upload";
import { cn } from "@/lib/utils";
import {
  createListingSchema,
  FOOD_CATEGORIES,
  FOOD_CATEGORY_LABELS,
  STORAGE_TYPE_LABELS,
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

export function CreateListingForm({ defaultAddress }: { defaultAddress?: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CreateListingInput>({
    resolver: zodResolver(createListingSchema),
    defaultValues: {
      title: "",
      foodCategory: "prepared_meal",
      storageType: "chilled",
      quantityPortions: 40,
      weightKg: 16,
      safeUntil: getDefaultSafeUntilIso(4),
      pickupAddress: defaultAddress ?? "",
      latitude: -6.1823,
      longitude: 106.8342,
      imageUrl: "",
      safetyNotes: "",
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
        throw new Error(json.error?.message ?? "Unable to publish surplus listing.");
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
    const meta = validateImageUploadMeta({ mimeType: file.type, sizeBytes: file.size });
    if (!meta.ok) {
      setUploadError(meta.message);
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
        setUploadError(json.error?.message ?? "Failed to upload photo.");
        return;
      }

      setValue("imageUrl", json.image.url, { shouldValidate: true });
    } catch {
      setUploadError("Network error while uploading image.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  function applySafeUntilPreset(hours: number) {
    setValue("safeUntil", getDefaultSafeUntilIso(hours), { shouldValidate: true });
  }

  function handleUseCurrentGps() {
    setGeoStatus(null);
    if (!navigator.geolocation) {
      setGeoStatus("Geolocation is unavailable in this browser.");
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
        setGeoStatus("Coordinates updated from device GPS.");
      },
      () => {
        setGeoStatus("Unable to read GPS location. Select a city preset or enter coordinates.");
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
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/dashboard/listings"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Back to My Listings
          </Link>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-ink-primary">
            Post Surplus Food Listing
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Publish verified surplus within its safe consumption window for immediate rescue.
          </p>
        </div>
        {!Number.isNaN(parsedSafeUntilMs) ? (
          <LiveCountdownBadge safeUntil={watchedSafeUntil} size="md" />
        ) : null}
      </div>

      {submitError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-status-critical/40 bg-red-50 px-4 py-3 text-sm text-status-critical"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{submitError}</span>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Core Food Details */}
          <Card>
            <CardHeader>
              <CardTitle>Surplus Details</CardTitle>
              <CardDescription>
                Accurate portions, weight, and storage tier help couriers prepare proper containers.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">Listing Title</Label>
                <Input
                  id="title"
                  placeholder="e.g., Nasi Box Banquet & Ayam Panggang Menteng"
                  {...register("title")}
                />
                {errors.title ? (
                  <p className="text-xs text-status-critical">{errors.title.message}</p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="foodCategory">Food Category</Label>
                  <Select
                    value={watchedCategory}
                    onValueChange={(value) =>
                      setValue("foodCategory", value as CreateListingInput["foodCategory"], {
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger id="foodCategory">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {FOOD_CATEGORIES.map((category) => (
                        <SelectItem key={category} value={category}>
                          {FOOD_CATEGORY_LABELS[category]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.foodCategory ? (
                    <p className="text-xs text-status-critical">{errors.foodCategory.message}</p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="storageType">Storage Temperature</Label>
                  <Select
                    value={watchedStorage}
                    onValueChange={(value) =>
                      setValue("storageType", value as CreateListingInput["storageType"], {
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger id="storageType">
                      <SelectValue placeholder="Select storage" />
                    </SelectTrigger>
                    <SelectContent>
                      {STORAGE_TYPES.map((storage) => (
                        <SelectItem key={storage} value={storage}>
                          {STORAGE_TYPE_LABELS[storage]}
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
                  <Label htmlFor="quantityPortions">Quantity (Portions)</Label>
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
                  <div className="flex items-center justify-between">
                    <Label htmlFor="weightKg">Estimated Total Weight (kg)</Label>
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
                        Use ~{estimatedPortions} portions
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
                <Label htmlFor="safetyNotes">Allergen &amp; Handling Notes (Optional)</Label>
                <Textarea
                  id="safetyNotes"
                  placeholder="e.g., Sealed food-grade boxes, halal, contains sesame/dairy, store below 5°C."
                  {...register("safetyNotes")}
                />
                {errors.safetyNotes ? (
                  <p className="text-xs text-status-critical">{errors.safetyNotes.message}</p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Safe Expiry Deadline & Pickup Location */}
          <Card>
            <CardHeader>
              <CardTitle>Safety Window &amp; Pickup Coordinates</CardTitle>
              <CardDescription>
                Listings lock automatically at 00:00:00 remaining for food safety compliance.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="safeUntilInput" className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} aria-hidden="true" />
                  Safe Consumption Deadline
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
                  Pickup Address &amp; Loading Instructions
                </Label>
                <Textarea
                  id="pickupAddress"
                  placeholder="Loading Dock B, street name, building floor, or security desk contact"
                  {...register("pickupAddress")}
                />
                {errors.pickupAddress ? (
                  <p className="text-xs text-status-critical">{errors.pickupAddress.message}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink-secondary">
                    Quick Location Presets or Device GPS
                  </span>
                  <Button type="button" variant="outline" size="sm" onClick={handleUseCurrentGps}>
                    <Crosshair className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Use Current GPS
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
                    <Label htmlFor="latitude">Latitude</Label>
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
                    <Label htmlFor="longitude">Longitude</Label>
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
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Food Packaging Photo</CardTitle>
              <CardDescription>
                JPEG, PNG, or WebP up to 5 MB. Stored with UUID key.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void handlePhotoFile(file);
                  }
                  event.target.value = "";
                }}
              />

              {watchedImageUrl ? (
                <div className="space-y-3">
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-border bg-subtle">
                    <Image
                      src={watchedImageUrl}
                      alt="Surplus food preview"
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
                      disabled={uploadingPhoto}
                    >
                      Replace Photo
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove uploaded photo"
                      onClick={() => setValue("imageUrl", "", { shouldValidate: true })}
                    >
                      <Trash2 className="h-4 w-4 text-status-critical" strokeWidth={1.75} />
                    </Button>
                  </div>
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
                        Validating and uploading photo...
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
                        Drop photo here or click to browse
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-ink-secondary">
                        JPEG, PNG, WEBP • MAX 5 MB
                      </p>
                    </>
                  )}
                </div>
              )}

              {uploadError ? <p className="text-xs text-status-critical">{uploadError}</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-5">
              <p className="text-xs leading-relaxed text-ink-secondary">
                By publishing, you confirm this food was stored hygienically and remains safe until
                the selected deadline.
              </p>
              <Button
                type="submit"
                className="w-full"
                disabled={createMutation.isPending || uploadingPhoto}
              >
                {createMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                    Publishing Listing...
                  </>
                ) : (
                  "Publish Surplus Listing"
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
