export type MapLibreModule = typeof import("maplibre-gl");

let workerConfigured = false;

export function hasWebGLSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

export async function loadMapLibreModule(): Promise<MapLibreModule | null> {
  const imported = await import("maplibre-gl");
  const maplibregl = (
    "Map" in imported ? imported : (imported as { default?: MapLibreModule }).default
  ) as MapLibreModule | undefined;

  if (!maplibregl || typeof maplibregl.Map !== "function") {
    return null;
  }

  if (!workerConfigured && typeof maplibregl.setWorkerUrl === "function") {
    try {
      const workerUrl = new URL(
        "maplibre-gl/dist/maplibre-gl-worker.mjs",
        import.meta.url,
      ).toString();
      if (workerUrl) {
        maplibregl.setWorkerUrl(workerUrl);
        workerConfigured = true;
      }
    } catch {
      // Fall back cleanly to MapLibre's default worker resolution.
    }
  }

  return maplibregl;
}
