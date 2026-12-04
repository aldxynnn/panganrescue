"use client";

import { Camera, QrCode, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeHandoverCode } from "@/lib/domain/handover";
import { useI18n } from "@/lib/i18n/i18n-provider";

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
}

function getBarcodeDetectorCtor(): BarcodeDetectorConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const maybeWindow = window as unknown as {
    BarcodeDetector?: BarcodeDetectorConstructor;
  };
  return typeof maybeWindow.BarcodeDetector === "function" ? maybeWindow.BarcodeDetector : null;
}

interface QrScannerInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function QrScannerInput({ id, value, onChange, disabled = false }: QrScannerInputProps) {
  const { dict } = useI18n();
  const [scanning, setScanning] = useState(false);
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  async function startCameraScan() {
    setCameraMessage(null);
    const Detector = getBarcodeDetectorCtor();
    if (!Detector) {
      setCameraMessage(dict.qr.cameraUnavailable);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraMessage(dict.qr.noDeviceCamera);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setScanning(true);

      window.requestAnimationFrame(async () => {
        const videoEl = videoRef.current;
        if (!videoEl) {
          return;
        }
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => undefined);

        const detector = new Detector({ formats: ["qr_code"] });

        const scanFrame = async () => {
          if (!streamRef.current || !videoRef.current) {
            return;
          }
          try {
            if (videoRef.current.readyState >= 2) {
              const barcodes = await detector.detect(videoRef.current);
              const firstCode = barcodes.find((item) => Boolean(item.rawValue))?.rawValue;
              if (firstCode) {
                onChange(normalizeHandoverCode(firstCode));
                stopCamera();
                return;
              }
            }
          } catch {
            // Ignore transient frame detection errors.
          }
          rafRef.current = window.requestAnimationFrame(() => {
            void scanFrame();
          });
        };

        void scanFrame();
      });
    } catch {
      stopCamera();
      setCameraMessage(dict.qr.cameraDenied);
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id} className="flex items-center gap-1.5">
          <QrCode className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} aria-hidden="true" />
          {dict.qr.scannerLabel}
        </Label>
        {scanning ? (
          <Button type="button" variant="outline" size="sm" onClick={stopCamera}>
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {dict.qr.stopCamera}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void startCameraScan()}
            disabled={disabled}
          >
            <Camera className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {dict.qr.scanQr}
          </Button>
        )}
      </div>

      {scanning ? (
        <div className="overflow-hidden rounded-lg border border-brand bg-ink-primary">
          <video
            ref={videoRef}
            playsInline
            muted
            className="aspect-video w-full object-cover"
            aria-label={dict.qr.scannerLabel}
          />
          <p className="bg-surface px-3 py-2 text-xs text-ink-secondary">
            {dict.qr.scannerGuidance}
          </p>
        </div>
      ) : null}

      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
        placeholder={dict.qr.scannerPlaceholder}
        disabled={disabled}
        className="font-mono uppercase tracking-wider"
        autoComplete="off"
      />

      {cameraMessage ? <p className="text-xs text-status-urgentInk">{cameraMessage}</p> : null}
    </div>
  );
}
