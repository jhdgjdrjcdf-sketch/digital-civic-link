
import { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, CheckCircle2, X } from "lucide-react";

type Props = {
  onCapture: (file: File) => void;
};

export default function LiveIdCapture({ onCapture }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [captured, setCaptured] = useState<string | null>(null);
  const [error, setError] = useState("");

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setCameraReady(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const startCamera = async () => {
    try {
      setError("");

      stopCamera();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraReady(true);
      }
    } catch {
      setError(
        "Could not start the camera. Check permissions and use a secure HTTPS connection."
      );
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;

    if (!video || !cameraReady) return;

    const canvas = document.createElement("canvas");

    const maxWidth = 2200;
    const scale = Math.min(1, maxWidth / video.videoWidth);

    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);

    const context = canvas.getContext("2d");

    if (!context) {
      setError("Could not process the image.");
      return;
    }

    context.drawImage(
      video,
      0,
      0,
      canvas.width,
      canvas.height
    );

    canvas.toBlob(blob => {
      if (!blob) {
        setError("Could not capture the image.");
        return;
      }

      const file = new File(
        [blob],
        `identity-${Date.now()}.jpg`,
        { type: "image/jpeg" }
      );

      const preview = URL.createObjectURL(blob);

      setCaptured(old => {
        if (old) URL.revokeObjectURL(old);
        return preview;
      });

      onCapture(file);
      stopCamera();
    }, "image/jpeg", 0.94);
  };

  const corner = "absolute h-6 w-6 border-gold";
  return (
    <div className="space-y-4 overflow-hidden rounded-3xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground">
          <Camera className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className="font-semibold">تصوير البطاقة الوطنية</h3>
          <p className="text-xs text-muted-foreground">Align the card inside the frame, in good light.</p>
        </div>
      </div>

      {captured ? (
        <div className="space-y-3">
          <div className="relative">
            <img src={captured} alt="ID card preview" className="w-full rounded-2xl border" />
            <span className="absolute top-3 start-3 flex items-center gap-1.5 rounded-full bg-emerald-600/90 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
              <CheckCircle2 size={14} /> Photo captured
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              URL.revokeObjectURL(captured);
              setCaptured(null);
              onCapture(null as unknown as File);
              startCamera();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-border p-3 text-sm font-medium transition hover:bg-muted"
          >
            <RefreshCw size={16} /> Retake
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-black sm:aspect-video">
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="relative aspect-[1.586] w-[82%] rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
                <span className={`${corner} -top-0.5 -left-0.5 rounded-tl-xl border-t-4 border-l-4`} />
                <span className={`${corner} -top-0.5 -right-0.5 rounded-tr-xl border-t-4 border-r-4`} />
                <span className={`${corner} -bottom-0.5 -left-0.5 rounded-bl-xl border-b-4 border-l-4`} />
                <span className={`${corner} -bottom-0.5 -right-0.5 rounded-br-xl border-b-4 border-r-4`} />
                {cameraReady && <span className="id-scan-line absolute inset-x-2 h-0.5 rounded-full bg-gold/80" />}
              </div>
            </div>
            <span className={`absolute top-3 start-3 flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-white backdrop-blur-sm ${cameraReady ? "bg-emerald-600/80" : "bg-white/15"}`}>
              <span className={`h-2 w-2 rounded-full ${cameraReady ? "animate-pulse bg-white" : "bg-white/60"}`} />
              {cameraReady ? "Camera live" : "Camera off"}
            </span>
            {cameraReady && (
              <button type="button" onClick={stopCamera} aria-label="Stop camera" className="absolute top-3 end-3 grid h-8 w-8 place-items-center rounded-full bg-black/50 text-white backdrop-blur-sm">
                <X size={16} />
              </button>
            )}
            {!cameraReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
                <Camera size={34} />
                <span className="text-xs">Tap below to start the camera</span>
              </div>
            )}
            {cameraReady && (
              <button type="button" onClick={capturePhoto} aria-label="Capture photo" className="absolute bottom-3 left-1/2 grid h-16 w-16 -translate-x-1/2 place-items-center rounded-full border-4 border-white/90 bg-white/20 backdrop-blur-sm transition active:scale-90">
                <span className="h-11 w-11 rounded-full bg-white" />
              </button>
            )}
          </div>

          {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

          {!cameraReady && (
            <button type="button" onClick={startCamera} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary p-3 font-medium text-primary-foreground transition active:scale-[0.98]">
              <Camera size={17} /> Start camera
            </button>
          )}
          <ul className="grid grid-cols-3 gap-2 text-center text-[11px] text-muted-foreground">
            <li className="rounded-xl bg-muted p-2">Good lighting</li>
            <li className="rounded-xl bg-muted p-2">No glare</li>
            <li className="rounded-xl bg-muted p-2">Text readable</li>
          </ul>
        </div>
      )}
    </div>
  );
}
