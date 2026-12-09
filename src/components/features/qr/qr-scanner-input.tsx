"use client";

import jsQR from "jsqr";
import { Camera, CheckCircle2, QrCode, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  const [modalOpen, setModalOpen] = useState(false);
  const [cameraState, setCameraState] = useState<"idle" | "starting" | "active" | "unavailable">(
    "idle",
  );
  const [scannerEngine, setScannerEngine] = useState<"native" | "jsqr">("native");
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const [manualDraft, setManualDraft] = useState<string>(value);
  const [detectedCode, setDetectedCode] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeSessionRef = useRef(0);

  const stopCamera = useCallback(() => {
    activeSessionRef.current += 1;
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
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState("idle");
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCameraScan = useCallback(async () => {
    stopCamera();
    const sessionId = activeSessionRef.current;
    setCameraMessage(null);
    setDetectedCode(null);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraState("unavailable");
      setCameraMessage(dict.qr.noDeviceCamera);
      return;
    }

    const NativeDetector = getBarcodeDetectorCtor();
    setScannerEngine(NativeDetector ? "native" : "jsqr");
    setCameraState("starting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });

      if (sessionId !== activeSessionRef.current) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      streamRef.current = stream;
      setCameraState("active");

      const detector = NativeDetector ? new NativeDetector({ formats: ["qr_code"] }) : null;

      window.requestAnimationFrame(async () => {
        if (sessionId !== activeSessionRef.current) {
          return;
        }
        const videoEl = videoRef.current;
        if (!videoEl) {
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play().catch(() => undefined);

        const scanFrame = async () => {
          if (sessionId !== activeSessionRef.current || !streamRef.current || !videoRef.current) {
            return;
          }

          const currentVideo = videoRef.current;
          try {
            if (currentVideo.readyState >= 2 && currentVideo.videoWidth > 0) {
              let rawCode: string | null = null;

              if (detector) {
                const barcodes = await detector.detect(currentVideo);
                rawCode = barcodes.find((item) => Boolean(item.rawValue))?.rawValue ?? null;
              } else {
                const canvas = canvasRef.current ?? document.createElement("canvas");
                canvasRef.current = canvas;
                const targetWidth = Math.min(currentVideo.videoWidth, 640);
                const scale = targetWidth / currentVideo.videoWidth;
                const targetHeight = Math.max(1, Math.round(currentVideo.videoHeight * scale));
                if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
                  canvas.width = targetWidth;
                  canvas.height = targetHeight;
                }
                const ctx = canvas.getContext("2d", { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(currentVideo, 0, 0, targetWidth, targetHeight);
                  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
                  const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                    inversionAttempts: "dontInvert",
                  });
                  if (decoded?.data) {
                    rawCode = decoded.data;
                  }
                }
              }

              if (rawCode) {
                const normalized = normalizeHandoverCode(rawCode);
                setDetectedCode(normalized);
                setManualDraft(normalized);
                onChange(normalized);
                stopCamera();
                window.setTimeout(() => setModalOpen(false), 350);
                return;
              }
            }
          } catch {
            // Ignore transient frame detection errors and continue scanning.
          }

          rafRef.current = window.requestAnimationFrame(() => {
            void scanFrame();
          });
        };

        void scanFrame();
      });
    } catch {
      stopCamera();
      setCameraState("unavailable");
      setCameraMessage(dict.qr.cameraDenied);
    }
  }, [dict.qr.cameraDenied, dict.qr.noDeviceCamera, onChange, stopCamera]);

  useEffect(() => {
    if (modalOpen) {
      setManualDraft(value);
      setDetectedCode(null);
      void startCameraScan();
    } else {
      stopCamera();
    }
  }, [modalOpen, startCameraScan, stopCamera, value]);

  function handleApplyManualCode() {
    const cleaned = manualDraft.trim();
    if (!cleaned) {
      return;
    }
    const normalized = normalizeHandoverCode(cleaned);
    onChange(normalized);
    stopCamera();
    setModalOpen(false);
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id} className="flex items-center gap-1.5">
          <QrCode className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} aria-hidden="true" />
          {dict.qr.scannerLabel}
        </Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid={`open-qr-scanner-${id}`}
          onClick={() => setModalOpen(true)}
          disabled={disabled}
        >
          <Camera className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {dict.qr.scanQr}
        </Button>
      </div>

      <Input
        id={id}
        data-testid={`handover-code-input-${id}`}
        value={value}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
        placeholder={dict.qr.scannerPlaceholder}
        disabled={disabled}
        className="font-mono uppercase tracking-wider"
        autoComplete="off"
      />

      {/* WebRTC + jsQR Modal Scanner with Manual Code Fallback */}
      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) {
            stopCamera();
          }
        }}
      >
        <DialogContent className="max-w-md" data-testid="qr-scanner-modal">
          <DialogHeader>
            <DialogTitle>{dict.qr.modalTitle}</DialogTitle>
            <DialogDescription>{dict.qr.modalDesc}</DialogDescription>
          </DialogHeader>

          <div className="mt-3 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="brand" className="font-mono text-[10px]">
                {scannerEngine === "native" ? dict.qr.engineNative : dict.qr.engineJsQr}
              </Badge>
              {cameraState === "unavailable" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void startCameraScan()}
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {dict.qr.retryCamera}
                </Button>
              ) : null}
            </div>

            {cameraState === "active" || cameraState === "starting" ? (
              <div className="relative overflow-hidden rounded-lg border border-brand bg-ink-primary">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="aspect-video w-full object-cover"
                  aria-label={dict.qr.modalTitle}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <div className="h-36 w-36 rounded-lg border-2 border-brand-mint/90" />
                </div>
                <p className="bg-surface px-3 py-2 text-xs text-ink-secondary">
                  {cameraState === "starting" ? dict.qr.cameraStarting : dict.qr.scannerGuidance}
                </p>
              </div>
            ) : null}

            {cameraMessage ? (
              <div
                role="status"
                className="rounded-md border border-status-urgent/40 bg-status-urgentTint px-3 py-2.5 text-xs text-status-urgentInk"
              >
                {cameraMessage}
              </div>
            ) : null}

            {detectedCode ? (
              <div
                role="status"
                className="flex items-center gap-2 rounded-md border border-brand/30 bg-brand-mint px-3 py-2 text-xs font-semibold text-brand"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {dict.qr.detectedSuccess} <span className="font-mono">{detectedCode}</span>
                </span>
              </div>
            ) : null}

            {/* Manual PR-XXXXXX Fallback Form */}
            <div className="space-y-2 rounded-lg border border-border bg-subtle/60 p-3.5">
              <Label htmlFor={`${id}-modal-manual`} className="text-xs font-semibold">
                {dict.qr.manualSectionTitle}
              </Label>
              <div className="flex gap-2">
                <Input
                  id={`${id}-modal-manual`}
                  data-testid="qr-modal-manual-input"
                  value={manualDraft}
                  onChange={(event) => setManualDraft(event.target.value.toUpperCase())}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      handleApplyManualCode();
                    }
                  }}
                  placeholder={dict.qr.scannerPlaceholder}
                  className="font-mono uppercase tracking-wider"
                  autoComplete="off"
                />
                <Button
                  type="button"
                  data-testid="qr-modal-apply-btn"
                  onClick={handleApplyManualCode}
                  disabled={manualDraft.trim().length < 6}
                >
                  {dict.qr.applyManualCode}
                </Button>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                stopCamera();
                setModalOpen(false);
              }}
            >
              {dict.common.cancel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
