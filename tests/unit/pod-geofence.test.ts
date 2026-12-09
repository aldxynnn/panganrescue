import { describe, expect, it } from "vitest";
import {
  evaluatePodGeofence,
  formatPodDistance,
  haversineDistanceMeters,
  POD_GEOFENCE_RADIUS_METERS,
} from "@/lib/domain/pod-geofence";
import { claimTransitionSchema } from "@/lib/validators/claim";

describe("Geofenced Proof of Delivery (POD) distance & verification", () => {
  const targetLat = -6.2022;
  const targetLng = 106.8229;

  it("verifies locations within <= 250 meters of target", () => {
    const exactMatch = evaluatePodGeofence({
      courierLat: targetLat,
      courierLng: targetLng,
      targetLat,
      targetLng,
    });
    expect(exactMatch.status).toBe("verified");
    expect(exactMatch.verified).toBe(true);
    expect(exactMatch.distanceMeters).toBe(0);
    expect(exactMatch.maxRadiusMeters).toBe(POD_GEOFENCE_RADIUS_METERS);

    // ~111 m north (0.001 degree latitude)
    const nearby = evaluatePodGeofence({
      courierLat: targetLat + 0.001,
      courierLng: targetLng,
      targetLat,
      targetLng,
    });
    expect(nearby.status).toBe("verified");
    expect(nearby.verified).toBe(true);
    expect(nearby.distanceMeters).toBeGreaterThan(100);
    expect(nearby.distanceMeters).toBeLessThan(125);

    // ~245 m north (just inside 250 m threshold)
    const insideEdge = evaluatePodGeofence({
      courierLat: targetLat + 0.0022,
      courierLng: targetLng,
      targetLat,
      targetLng,
    });
    expect(insideEdge.status).toBe("verified");
    expect(insideEdge.verified).toBe(true);
    expect(insideEdge.distanceMeters).toBeLessThanOrEqual(250);
  });

  it("marks locations beyond 250 meters as outside_radius", () => {
    // ~333 m north (0.003 degree latitude)
    const outsideNear = evaluatePodGeofence({
      courierLat: targetLat + 0.003,
      courierLng: targetLng,
      targetLat,
      targetLng,
    });
    expect(outsideNear.status).toBe("outside_radius");
    expect(outsideNear.verified).toBe(false);
    expect(outsideNear.distanceMeters).toBeGreaterThan(250);

    // Far away (~2.5 km)
    const farAway = haversineDistanceMeters(-6.1823, 106.8342, targetLat, targetLng);
    expect(farAway).toBeGreaterThan(2000);
    expect(formatPodDistance(farAway)).toMatch(/km$/);
    expect(formatPodDistance(185.4)).toBe("185 m");
  });

  it("returns unverified cleanly when GPS coordinates are unavailable", () => {
    const res = evaluatePodGeofence({
      courierLat: null,
      courierLng: null,
      targetLat,
      targetLng,
    });
    expect(res).toEqual({
      status: "unverified",
      verified: false,
      distanceMeters: null,
      maxRadiusMeters: 250,
    });
    expect(formatPodDistance(null)).toBe("—");
  });

  it("validates paired podLat/podLng in claimTransitionSchema deliver payload", () => {
    expect(
      claimTransitionSchema.safeParse({
        action: "deliver",
        podLat: -6.2022,
        podLng: 106.8229,
      }).success,
    ).toBe(true);

    // Rejects unpaired coordinate
    expect(
      claimTransitionSchema.safeParse({
        action: "deliver",
        podLat: -6.2022,
      }).success,
    ).toBe(false);

    // Rejects out-of-range latitude
    expect(
      claimTransitionSchema.safeParse({
        action: "deliver",
        podLat: 120,
        podLng: 106.8229,
      }).success,
    ).toBe(false);
  });
});
