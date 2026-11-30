"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Download,
  Gamepad2,
  Globe2,
  Network,
  RefreshCw,
  Server,
  Signal,
  Tv,
  Upload,
  Video,
  Wifi,
  Zap,
} from "lucide-react";

/* -------------------------------------------------------------------------- */
/* Types & configuration                                                      */
/* -------------------------------------------------------------------------- */

type Stage = "idle" | "ping" | "download" | "upload" | "done";

type TestResult = {
  ping: number | null;
  jitter: number | null;
  download: number | null;
  upload: number | null;
};

type NetworkInfo = {
  ip: string;
  company: string;
  isp: string;
  asn: string;
  domain: string;
  location: string;
  server: string;
};

type Quality = {
  score: number;
  label: string;
  description: string;
  color: string;
  textColor: string;
};

const DOWNLOAD_URL = "https://speed.cloudflare.com/__down";
const UPLOAD_URL = "https://speed.cloudflare.com/__up";

const PING_COUNT = 15;
const TEST_DURATION_MS = 10_000;
const WARMUP_MS = 1_500;
const LIVE_WINDOW_MS = 1_000;
const DOWNLOAD_STREAMS = 4;
const UPLOAD_STREAMS = 3;
const DOWNLOAD_CHUNK = 20_000_000;
const UPLOAD_CHUNK = 6_000_000;

const EMPTY_RESULT: TestResult = {
  ping: null,
  jitter: null,
  download: null,
  upload: null,
};

const STAGE_LABEL: Record<Stage, string> = {
  idle: "Siap diuji",
  ping: "Mengukur latency",
  download: "Mengukur download",
  upload: "Mengukur upload",
  done: "Pengujian selesai",
};

const STAGE_COLOR: Record<Stage, string> = {
  idle: "#22d3ee",
  ping: "#22d3ee",
  download: "#22d3ee",
  upload: "#a78bfa",
  done: "#34d399",
};

const toMbps = (bytes: number, ms: number) =>
  ms > 0 ? (bytes * 8) / (ms / 1000) / 1_000_000 : 0;

const formatNumber = (value: number | null, digits = 1) =>
  value === null || !Number.isFinite(value) ? "—" : value.toFixed(digits);

const clamp = (value: number, min = 0, max = 100) =>
  Math.min(max, Math.max(min, value));

/* -------------------------------------------------------------------------- */
/* Speed tracker                                                              */
/* -------------------------------------------------------------------------- */

type Sample = { time: number; bytes: number };

function createTracker() {
  const startedAt = performance.now();
  let totalBytes = 0;
  let warmupSample: Sample | null = null;
  let windowSamples: Sample[] = [{ time: startedAt, bytes: 0 }];

  return {
    add(bytes: number) {
      totalBytes += bytes;
      const now = performance.now();

      if (!warmupSample && now - startedAt >= WARMUP_MS) {
        warmupSample = { time: now, bytes: totalBytes };
      }
    },

    tick() {
      const now = performance.now();

      windowSamples.push({ time: now, bytes: totalBytes });
      windowSamples = windowSamples.filter(
        (sample) => now - sample.time <= LIVE_WINDOW_MS
      );

      const first = windowSamples[0];
      const live =
        first && now > first.time
          ? toMbps(totalBytes - first.bytes, now - first.time)
          : 0;

      return {
        live,
        progress: clamp(((now - startedAt) / TEST_DURATION_MS) * 100),
      };
    },

    result() {
      const now = performance.now();

      if (warmupSample && now - warmupSample.time > 500) {
        return toMbps(
          totalBytes - warmupSample.bytes,
          now - warmupSample.time
        );
      }

      return toMbps(totalBytes, now - startedAt);
    },
  };
}

type Worker = (
  signal: AbortSignal,
  addBytes: (bytes: number) => void
) => Promise<void>;

const downloadWorker: Worker = async (signal, addBytes) => {
  while (!signal.aborted) {
    const response = await fetch(
      `${DOWNLOAD_URL}?bytes=${DOWNLOAD_CHUNK}&r=${Math.random()}`,
      { cache: "no-store", signal }
    );

    if (!response.ok) {
      throw new Error("Server download tidak merespons dengan benar.");
    }

    if (!response.body) {
      throw new Error("Browser tidak mendukung streaming response.");
    }

    const reader = response.body.getReader();

    try {
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) addBytes(value.byteLength);
      }
    } finally {
      reader.releaseLock();
    }
  }
};

function createUploadWorker(payload: Blob): Worker {
  return (signal, addBytes) =>
    new Promise<void>((resolve, reject) => {
      const send = () => {
        if (signal.aborted) {
          resolve();
          return;
        }

        const xhr = new XMLHttpRequest();
        let previousLoaded = 0;

        const cleanup = () => {
          signal.removeEventListener("abort", abortRequest);
        };

        const abortRequest = () => xhr.abort();
        signal.addEventListener("abort", abortRequest, { once: true });

        xhr.upload.onprogress = (event) => {
          if (!event.lengthComputable && event.loaded <= previousLoaded) return;

          const difference = event.loaded - previousLoaded;
          if (difference > 0) addBytes(difference);
          previousLoaded = event.loaded;
        };

        xhr.onload = () => {
          cleanup();

          if (xhr.status >= 200 && xhr.status < 300) {
            send();
          } else {
            reject(new Error("Server upload menolak permintaan."));
          }
        };

        xhr.onerror = () => {
          cleanup();
          reject(new Error("Upload gagal. Periksa koneksi internet."));
        };

        xhr.onabort = () => {
          cleanup();
          resolve();
        };

        xhr.open("POST", UPLOAD_URL);
        xhr.send(payload);
      };

      send();
    });
}

/* -------------------------------------------------------------------------- */
/* Gauge                                                                      */
/* -------------------------------------------------------------------------- */

const GAUGE_CENTER_X = 150;
const GAUGE_CENTER_Y = 142;
const GAUGE_RADIUS = 106;
const GAUGE_START = -120;
const GAUGE_SWEEP = 240;
const GAUGE_TICKS = [0, 5, 10, 25, 50, 100, 250, 500, 1000];

function valueToPosition(value: number) {
  if (value <= 0) return 0;
  if (value >= 1000) return 1;

  for (let index = 1; index < GAUGE_TICKS.length; index += 1) {
    if (value <= GAUGE_TICKS[index]) {
      const low = GAUGE_TICKS[index - 1];
      const high = GAUGE_TICKS[index];
      return (
        (index - 1 + (value - low) / (high - low)) /
        (GAUGE_TICKS.length - 1)
      );
    }
  }

  return 1;
}

function polarPoint(degrees: number, radius: number) {
  const radians = (degrees * Math.PI) / 180;

  return {
    x: GAUGE_CENTER_X + radius * Math.sin(radians),
    y: GAUGE_CENTER_Y - radius * Math.cos(radians),
  };
}

const ARC_START = polarPoint(GAUGE_START, GAUGE_RADIUS);
const ARC_END = polarPoint(GAUGE_START + GAUGE_SWEEP, GAUGE_RADIUS);
const ARC_PATH = `M ${ARC_START.x} ${ARC_START.y} A ${GAUGE_RADIUS} ${GAUGE_RADIUS} 0 1 1 ${ARC_END.x} ${ARC_END.y}`;

function SpeedGauge({
  value,
  stage,
}: {
  value: number;
  stage: Stage;
}) {
  const position = valueToPosition(value);
  const angle = GAUGE_START + position * GAUGE_SWEEP;
  const color = STAGE_COLOR[stage];

  return (
    <svg
      viewBox="0 0 300 245"
      className="mx-auto w-full max-w-[390px]"
      role="img"
      aria-label={`Kecepatan ${value.toFixed(1)} Mbps`}
    >
      <path
        d={ARC_PATH}
        fill="none"
        stroke="#1e293b"
        strokeWidth="11"
        strokeLinecap="round"
      />

      <path
        d={ARC_PATH}
        pathLength="100"
        fill="none"
        stroke={color}
        strokeWidth="11"
        strokeLinecap="round"
        strokeDasharray="100"
        strokeDashoffset={100 - position * 100}
        className="transition-[stroke-dashoffset,stroke] duration-200"
        style={{ filter: `drop-shadow(0 0 7px ${color}88)` }}
      />

      {GAUGE_TICKS.map((tick, index) => {
        const point = polarPoint(
          GAUGE_START + (index / (GAUGE_TICKS.length - 1)) * GAUGE_SWEEP,
          GAUGE_RADIUS - 22
        );

        return (
          <text
            key={tick}
            x={point.x}
            y={point.y}
            fill="#64748b"
            fontSize="9"
            textAnchor="middle"
            dominantBaseline="middle"
          >
            {tick}
          </text>
        );
      })}

      <g
        className="transition-transform duration-200"
        style={{
          transform: `rotate(${angle}deg)`,
          transformOrigin: `${GAUGE_CENTER_X}px ${GAUGE_CENTER_Y}px`,
        }}
      >
        <line
          x1={GAUGE_CENTER_X}
          y1={GAUGE_CENTER_Y}
          x2={GAUGE_CENTER_X}
          y2={GAUGE_CENTER_Y - 73}
          stroke="#f8fafc"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>

      <circle
        cx={GAUGE_CENTER_X}
        cy={GAUGE_CENTER_Y}
        r="9"
        fill="#0f172a"
        stroke={color}
        strokeWidth="3"
      />

      <text
        x={GAUGE_CENTER_X}
        y="211"
        fill="#f8fafc"
        fontSize="35"
        fontWeight="700"
        textAnchor="middle"
      >
        {value >= 100 ? value.toFixed(0) : value.toFixed(1)}
      </text>
      <text
        x={GAUGE_CENTER_X}
        y="233"
        fill="#94a3b8"
        fontSize="11"
        textAnchor="middle"
      >
        Mbps · {STAGE_LABEL[stage]}
      </text>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Network information                                                        */
/* -------------------------------------------------------------------------- */

function countryName(code?: string) {
  if (!code) return "";

  try {
    return new Intl.DisplayNames(["id"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function joinParts(...parts: Array<string | undefined>) {
  return parts.filter((part) => part && part !== "-").join(", ") || "-";
}

async function getJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, cache: "no-store" });

  if (!response.ok) {
    throw new Error("Tidak dapat mengambil informasi jaringan.");
  }

  return response.json();
}

async function fetchNetworkInfo(signal: AbortSignal): Promise<NetworkInfo> {
  const [cloudflareResult, ipResult] = await Promise.allSettled([
    getJson("https://speed.cloudflare.com/meta", signal),
    getJson("https://ipwho.is/", signal),
  ]);

  const cloudflare =
    cloudflareResult.status === "fulfilled" ? cloudflareResult.value : null;

  const ipData =
    ipResult.status === "fulfilled" && ipResult.value.success !== false
      ? ipResult.value
      : null;

  if (!cloudflare && !ipData) {
    throw new Error("Informasi jaringan tidak tersedia.");
  }

  const asn = cloudflare?.asn ?? ipData?.connection?.asn;

  return {
    ip: cloudflare?.clientIp ?? ipData?.ip ?? "-",
    company:
      cloudflare?.asOrganization ??
      ipData?.connection?.org ??
      ipData?.connection?.isp ??
      "-",
    isp: ipData?.connection?.isp ?? "-",
    asn: asn ? `AS${asn}` : "-",
    domain: ipData?.connection?.domain ?? "-",
    location: cloudflare
      ? joinParts(
          cloudflare.city,
          cloudflare.region,
          countryName(cloudflare.country)
        )
      : joinParts(ipData?.city, ipData?.region, ipData?.country),
    server: cloudflare?.colo?.city ?? cloudflare?.colo?.iata ?? "-",
  };
}

/* -------------------------------------------------------------------------- */
/* Quality assessment                                                         */
/* -------------------------------------------------------------------------- */

function scoreDownload(download: number | null) {
  if (download === null) return 0;
  if (download >= 100) return 100;
  if (download >= 50) return 90;
  if (download >= 25) return 80;
  if (download >= 10) return 65;
  if (download >= 5) return 45;
  if (download >= 2) return 25;
  return 10;
}

function scoreUpload(upload: number | null) {
  if (upload === null) return 0;
  if (upload >= 20) return 100;
  if (upload >= 10) return 90;
  if (upload >= 5) return 75;
  if (upload >= 2) return 55;
  if (upload >= 1) return 35;
  return 15;
}

function scoreLatency(ping: number | null) {
  if (ping === null) return 0;
  if (ping <= 20) return 100;
  if (ping <= 40) return 90;
  if (ping <= 60) return 75;
  if (ping <= 100) return 55;
  if (ping <= 150) return 35;
  return 15;
}

function scoreJitter(jitter: number | null) {
  if (jitter === null) return 0;
  if (jitter <= 5) return 100;
  if (jitter <= 10) return 90;
  if (jitter <= 20) return 70;
  if (jitter <= 30) return 50;
  return 25;
}

function getQuality(score: number): Quality {
  if (score >= 90) {
    return {
      score,
      label: "Excellent",
      description: "Koneksi sangat baik untuk berbagai aktivitas online.",
      color: "bg-emerald-400",
      textColor: "text-emerald-400",
    };
  }

  if (score >= 75) {
    return {
      score,
      label: "Good",
      description: "Koneksi baik untuk sebagian besar aktivitas internet.",
      color: "bg-cyan-400",
      textColor: "text-cyan-400",
    };
  }

  if (score >= 55) {
    return {
      score,
      label: "Fair",
      description: "Cukup untuk aktivitas umum, tetapi bisa terbatas pada beban tinggi.",
      color: "bg-amber-400",
      textColor: "text-amber-400",
    };
  }

  return {
    score,
    label: "Poor",
    description: "Koneksi berpotensi mengalami keterlambatan atau buffering.",
    color: "bg-rose-400",
    textColor: "text-rose-400",
  };
}

function getActivityQuality(
  kind: "gaming" | "streaming" | "browsing" | "videoCall",
  result: TestResult
): Quality | null {
  const { ping, jitter, download, upload } = result;

  if (
    ping === null ||
    jitter === null ||
    download === null ||
    upload === null
  ) {
    return null;
  }

  let score = 0;

  if (kind === "gaming") {
    // Gaming lebih sensitif terhadap latency dan jitter daripada bandwidth.
    score =
      scoreLatency(ping) * 0.55 +
      scoreJitter(jitter) * 0.35 +
      scoreDownload(download) * 0.05 +
      scoreUpload(upload) * 0.05;
  } else if (kind === "streaming") {
    // Streaming terutama membutuhkan download yang cukup.
    score =
      scoreDownload(download) * 0.8 +
      scoreLatency(ping) * 0.1 +
      scoreJitter(jitter) * 0.1;
  } else if (kind === "browsing") {
    score =
      scoreDownload(download) * 0.45 +
      scoreLatency(ping) * 0.35 +
      scoreJitter(jitter) * 0.1 +
      scoreUpload(upload) * 0.1;
  } else {
    // Video call membutuhkan upload, download, dan latency yang stabil.
    score =
      scoreUpload(upload) * 0.35 +
      scoreDownload(download) * 0.25 +
      scoreLatency(ping) * 0.25 +
      scoreJitter(jitter) * 0.15;
  }

  return getQuality(Math.round(score));
}

function getStreamingRecommendation(download: number | null) {
  if (download === null) return "Belum diuji";
  if (download >= 25) return "4K / Ultra HD";
  if (download >= 8) return "Full HD 1080p";
  if (download >= 5) return "HD 720p";
  if (download >= 3) return "SD 480p";
  return "Kualitas rendah / buffering";
}

/* -------------------------------------------------------------------------- */
/* UI helpers                                                                 */
/* -------------------------------------------------------------------------- */

function MetricCard({
  icon: Icon,
  label,
  value,
  unit,
  active,
  accent,
}: {
  icon: typeof Download;
  label: string;
  value: string;
  unit: string;
  active?: boolean;
  accent: string;
}) {
  return (
    <div
      className={`rounded-2xl border p-4 transition ${
        active
          ? "border-cyan-400/50 bg-slate-800"
          : "border-slate-800 bg-slate-900/80"
      }`}
    >
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <Icon size={16} className={accent} />
        {label}
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-100">
        {value}
        <span className="ml-1 text-xs font-medium text-slate-500">{unit}</span>
      </p>
    </div>
  );
}

function QualityCard({
  icon: Icon,
  title,
  quality,
  detail,
}: {
  icon: typeof Gamepad2;
  title: string;
  quality: Quality | null;
  detail: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="rounded-xl border border-slate-700 bg-slate-800 p-2.5">
            <Icon size={20} className="text-cyan-300" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-100">
              {title}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">{detail}</p>
          </div>
        </div>

        {quality ? (
          <div className="shrink-0 text-right">
            <p className={`text-sm font-bold ${quality.textColor}`}>
              {quality.label}
            </p>
            <p className="text-xs text-slate-500">{quality.score}/100</p>
          </div>
        ) : (
          <span className="shrink-0 text-xs text-slate-500">Belum diuji</span>
        )}
      </div>

      {quality && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-500 ${quality.color}`}
            style={{ width: `${quality.score}%` }}
          />
        </div>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="break-all text-right text-slate-200">{value || "—"}</dd>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main component                                                             */
/* -------------------------------------------------------------------------- */

export default function SpeedTest() {
  const [stage, setStage] = useState<Stage>("idle");
  const [result, setResult] = useState<TestResult>(EMPTY_RESULT);
  const [liveSpeed, setLiveSpeed] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(true);
  const controllerRef = useRef<AbortController | null>(null);

  const isRunning = stage === "ping" || stage === "download" || stage === "upload";

  useEffect(() => {
    const controller = new AbortController();

    fetchNetworkInfo(controller.signal)
      .then(setNetworkInfo)
      .catch(() => {
        if (!controller.signal.aborted) setNetworkInfo(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setInfoLoading(false);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    return () => controllerRef.current?.abort();
  }, []);

  const measurePing = async (signal: AbortSignal) => {
    const samples: number[] = [];

    for (let index = 0; index < PING_COUNT; index += 1) {
      const startedAt = performance.now();

      const response = await fetch(
        `${DOWNLOAD_URL}?bytes=0&r=${Math.random()}`,
        { cache: "no-store", signal }
      );

      if (!response.ok) {
        throw new Error("Gagal mengukur latency.");
      }

      samples.push(performance.now() - startedAt);
      setProgress(((index + 1) / PING_COUNT) * 100);
    }

    // Buang sampel pertama untuk mengurangi pengaruh koneksi awal.
    const measured = samples.slice(1);
    const sorted = [...measured].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;

    const differences = measured
      .slice(1)
      .map((sample, index) => Math.abs(sample - measured[index]));

    const jitter =
      differences.length > 0
        ? differences.reduce((sum, value) => sum + value, 0) /
          differences.length
        : 0;

    return { ping: median, jitter };
  };

  const runSpeedPhase = async (
    worker: Worker,
    streams: number,
    signal: AbortSignal
  ) => {
    const phaseController = new AbortController();

    const forwardAbort = () => phaseController.abort();
    signal.addEventListener("abort", forwardAbort, { once: true });

    const tracker = createTracker();

    const interval = window.setInterval(() => {
      const sample = tracker.tick();
      setLiveSpeed(sample.live);
      setProgress(sample.progress);
    }, 150);

    const timeout = window.setTimeout(
      () => phaseController.abort(),
      TEST_DURATION_MS
    );

    try {
      await Promise.all(
        Array.from({ length: streams }, async () => {
          try {
            await worker(phaseController.signal, tracker.add);
          } catch (workerError) {
            if (!phaseController.signal.aborted) throw workerError;
          }
        })
      );
    } finally {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", forwardAbort);
      phaseController.abort();
    }

    if (signal.aborted) {
      throw new DOMException("Pengujian dibatalkan.", "AbortError");
    }

    return tracker.result();
  };

  const handleStart = async () => {
    if (isRunning) return;

    const controller = new AbortController();
    controllerRef.current = controller;

    setResult(EMPTY_RESULT);
    setError(null);
    setLiveSpeed(0);
    setProgress(0);

    try {
      setStage("ping");

      const pingResult = await measurePing(controller.signal);
      setResult((current) => ({ ...current, ...pingResult }));

      setStage("download");
      setProgress(0);

      const download = await runSpeedPhase(
        downloadWorker,
        DOWNLOAD_STREAMS,
        controller.signal
      );

      setResult((current) => ({ ...current, download }));
      setLiveSpeed(download);

      await new Promise((resolve) => window.setTimeout(resolve, 600));

      if (controller.signal.aborted) {
        throw new DOMException("Pengujian dibatalkan.", "AbortError");
      }

      setLiveSpeed(0);
      setProgress(0);
      setStage("upload");

      const uploadPayload = new Blob([
        new Uint8Array(UPLOAD_CHUNK),
      ]);

      const upload = await runSpeedPhase(
        createUploadWorker(uploadPayload),
        UPLOAD_STREAMS,
        controller.signal
      );

      setResult((current) => ({ ...current, upload }));
      setLiveSpeed(upload);
      setProgress(100);
      setStage("done");
    } catch (testError) {
      setLiveSpeed(0);
      setProgress(0);

      if ((testError as Error).name === "AbortError") {
        setStage("idle");
      } else {
        console.error("Speed test error:", testError);
        setError(
          testError instanceof Error
            ? testError.message
            : "Tes gagal. Periksa koneksi internet lalu coba lagi."
        );
        setStage("idle");
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    }
  };

  const handleCancel = () => {
    controllerRef.current?.abort();
  };

  const qualityItems = useMemo(
    () => [
      {
        title: "Online Gaming",
        detail: "Latency & jitter",
        icon: Gamepad2,
        quality: getActivityQuality("gaming", result),
      },
      {
        title: "Video Streaming",
        detail: getStreamingRecommendation(result.download),
        icon: Tv,
        quality: getActivityQuality("streaming", result),
      },
      {
        title: "Web Browsing",
        detail: "Respons membuka website",
        icon: Globe2,
        quality: getActivityQuality("browsing", result),
      },
      {
        title: "Video Call",
        detail: "Upload, download & latency",
        icon: Video,
        quality: getActivityQuality("videoCall", result),
      },
    ],
    [result]
  );

  const overallQuality = useMemo(() => {
    const scores = [
      scoreDownload(result.download),
      scoreUpload(result.upload),
      scoreLatency(result.ping),
      scoreJitter(result.jitter),
    ];

    const hasAllResults =
      result.download !== null &&
      result.upload !== null &&
      result.ping !== null &&
      result.jitter !== null;

    if (!hasAllResults) return null;

    const overallScore = Math.round(
      scores[0] * 0.3 +
        scores[1] * 0.2 +
        scores[2] * 0.3 +
        scores[3] * 0.2
    );

    return getQuality(overallScore);
  }, [result]);

  const metrics = [
    {
      key: "download",
      label: "Download",
      value: formatNumber(result.download),
      unit: "Mbps",
      icon: Download,
      accent: "text-cyan-300",
      active: isRunning && stage === "download",
    },
    {
      key: "upload",
      label: "Upload",
      value: formatNumber(result.upload),
      unit: "Mbps",
      icon: Upload,
      accent: "text-violet-300",
      active: isRunning && stage === "upload",
    },
    {
      key: "ping",
      label: "Ping",
      value: formatNumber(result.ping, 0),
      unit: "ms",
      icon: Zap,
      accent: "text-amber-300",
      active: isRunning && stage === "ping",
    },
    {
      key: "jitter",
      label: "Jitter",
      value: formatNumber(result.jitter, 1),
      unit: "ms",
      icon: Activity,
      accent: "text-emerald-300",
      active: false,
    },
  ];

  const seconds = Math.round((progress / 100) * (TEST_DURATION_MS / 1000));

  return (
    <main className="min-h-screen bg-slate-950 px-3 py-6 text-slate-100 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-6xl space-y-5">
        {/* Header */}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-cyan-300">
              <Wifi size={18} />
              <span className="text-xs font-semibold uppercase tracking-[0.2em]">
                Network Diagnostics
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Internet Speed Test
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Uji kecepatan, latency, dan kualitas pengalaman internet kamu.
            </p>
          </div>

          <div className="flex w-fit items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-400">
            <span
              className={`h-2 w-2 rounded-full ${
                isRunning ? "animate-pulse bg-cyan-400" : "bg-emerald-400"
              }`}
            />
            {isRunning ? "Test sedang berjalan" : "Siap digunakan"}
          </div>
        </header>

        {/* Main test panel */}
        <section className="grid gap-5 rounded-3xl border border-slate-800 bg-slate-900/70 p-4 shadow-2xl shadow-cyan-950/10 sm:p-6 lg:grid-cols-[1.05fr_0.95fr] lg:p-8">
          <div className="flex flex-col justify-center">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 px-3 pb-4 pt-5">
              <SpeedGauge value={liveSpeed} stage={stage} />

              <div className="mx-auto mt-2 max-w-md space-y-2">
                <div
                  className="h-2 overflow-hidden rounded-full bg-slate-800"
                  role="progressbar"
                  aria-label="Progress pengujian"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress)}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-150"
                    style={{
                      width: `${progress}%`,
                      backgroundColor: STAGE_COLOR[stage],
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                  <span>{STAGE_LABEL[stage]}</span>
                  <span>
                    {stage === "ping"
                      ? `${Math.round(progress)}%`
                      : stage === "download" || stage === "upload"
                        ? `${seconds}/${TEST_DURATION_MS / 1000} detik`
                        : stage === "done"
                          ? "100%"
                          : "Durasi sekitar 30 detik"}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={isRunning ? handleCancel : handleStart}
              className={`mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
                isRunning
                  ? "border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
                  : "bg-cyan-400 text-slate-950 hover:bg-cyan-300"
              }`}
            >
              {isRunning ? (
                <>
                  <Activity size={17} />
                  Batalkan Pengujian
                </>
              ) : stage === "done" ? (
                <>
                  <RefreshCw size={17} />
                  Test Ulang
                </>
              ) : (
                <>
                  <Zap size={17} />
                  Mulai Test
                </>
              )}
            </button>

            {error && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-sm text-rose-300"
              >
                {error}
              </p>
            )}

            <p className="mt-3 text-center text-xs leading-5 text-slate-500">
              Pengujian menggunakan server Cloudflare dan dapat memakai kuota
              internet. Hasil dapat berubah sesuai kondisi jaringan.
            </p>
          </div>

          {/* Metrics */}
          <div className="flex flex-col justify-center gap-3">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">
                Hasil Pengujian
              </h2>
              <span className="text-xs text-slate-500">Real-time metrics</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {metrics.map((metric) => (
                <MetricCard
                  key={metric.key}
                  icon={metric.icon}
                  label={metric.label}
                  value={metric.value}
                  unit={metric.unit}
                  active={metric.active}
                  accent={metric.accent}
                />
              ))}
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Signal size={17} className="text-cyan-300" />
                Ringkasan Koneksi
              </div>

              {overallQuality ? (
                <div className="mt-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">Overall quality</p>
                    <p
                      className={`mt-1 text-2xl font-bold ${overallQuality.textColor}`}
                    >
                      {overallQuality.label}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {overallQuality.description}
                    </p>
                  </div>
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4 border-slate-800 text-xl font-bold tabular-nums">
                    {overallQuality.score}
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  Jalankan pengujian untuk mendapatkan skor kualitas koneksi
                  berdasarkan download, upload, ping, dan jitter.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Experience quality */}
        <section className="space-y-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-cyan-300">
                <CheckCircle2 size={17} />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Quality of Experience
                </span>
              </div>
              <h2 className="mt-1 text-xl font-bold">
                Kualitas untuk Aktivitas Internet
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Estimasi berdasarkan hasil speed test
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {qualityItems.map((item) => (
              <QualityCard
                key={item.title}
                icon={item.icon}
                title={item.title}
                quality={item.quality}
                detail={item.detail}
              />
            ))}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Tv size={17} className="text-violet-300" />
              Rekomendasi Streaming
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">
                  Estimasi kualitas berdasarkan download
                </p>
                <p className="mt-1 text-lg font-bold text-slate-100">
                  {getStreamingRecommendation(result.download)}
                </p>
              </div>
              <span className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-300">
                {result.download === null
                  ? "Menunggu pengujian"
                  : `${result.download.toFixed(1)} Mbps download`}
              </span>
            </div>
          </div>

          <p className="text-xs leading-5 text-slate-500">
            Catatan: kategori kualitas adalah estimasi, bukan pengujian langsung
            terhadap server game, platform streaming, browser, atau aplikasi
            video call. Kualitas nyata juga dipengaruhi Wi-Fi, perangkat,
            server tujuan, jumlah pengguna, dan kondisi jaringan.
          </p>
        </section>

        {/* Network information */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-cyan-300">
                <Network size={17} />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Network Information
                </span>
              </div>
              <h2 className="mt-1 text-lg font-bold">Informasi Jaringan</h2>
            </div>
            <Server size={22} className="text-slate-500" />
          </div>

          {infoLoading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-slate-500">
              <Activity size={16} className="animate-pulse" />
              Mendeteksi informasi jaringan...
            </div>
          ) : networkInfo ? (
            <div className="grid gap-5 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                <p className="text-xs text-slate-500">Perusahaan jaringan</p>
                <p className="mt-1 break-words text-lg font-bold text-slate-100">
                  {networkInfo.company}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {[networkInfo.asn, networkInfo.domain]
                    .filter((value) => value && value !== "-")
                    .join(" · ") || "Informasi ASN tidak tersedia"}
                </p>
              </div>

              <dl className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                {networkInfo.isp !== "-" &&
                  networkInfo.isp.toLowerCase() !==
                    networkInfo.company.toLowerCase() && (
                    <InfoRow label="Operator / ISP" value={networkInfo.isp} />
                  )}
                <InfoRow
                  label="Lokasi"
                  value={networkInfo.location}
                />
                <InfoRow label="Alamat IP" value={networkInfo.ip} />
                <InfoRow
                  label="Server pengujian"
                  value={networkInfo.server}
                />
              </dl>
            </div>
          ) : (
            <p className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-200">
              Informasi jaringan tidak dapat dimuat. Pengujian kecepatan tetap
              dapat digunakan.
            </p>
          )}
        </section>

        {/* Footer */}
        <footer className="flex flex-col items-center justify-between gap-2 pb-3 text-center text-xs text-slate-600 sm:flex-row sm:text-left">
          <span className="flex items-center gap-2">
            <Wifi size={14} />
            Internet Speed Test
          </span>
          <span>Powered by Cloudflare Speed Test endpoint</span>
        </footer>
      </div>
    </main>
  );
}
