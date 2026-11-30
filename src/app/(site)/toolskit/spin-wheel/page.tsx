"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ChangeEvent,
  CSSProperties,
  TransitionEvent as ReactTransitionEvent,
} from "react";

const COLORS = [
  "#06b6d4",
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#f43f5e",
  "#f59e0b",
  "#10b981",
  "#0ea5e9",
  "#a855f7",
  "#14b8a6",
];

const INITIAL_TEXT = "nama0\nnama1\nnama2\nnama3\nnama4\nnama5\nnama6\nnama7\nnama8\nnama9";
const MAX_OPTIONS = 50;

// Putaran: durasi & easing dibuat lembut supaya tidak "patah" di layar besar
const SPIN_SECONDS = 6;
const SPIN_ROUNDS = 5;
const SPIN_EASING = "cubic-bezier(0.2, 0.6, 0.15, 1)";

// Pointer ada di sisi kanan roda (90° dari atas)
const POINTER_ANGLE = 90;

type Tab = "input" | "record";

// Ambil daftar nama yang terisi (baris kosong dibuang)
const getNames = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const STORAGE_KEY = "spinwheel:v1";

// Buang penanda list ("- ", "* ", "1. ") dari satu baris
const stripMarker = (line: string) =>
  line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").trim();

// Susun isi file .md dari daftar input dan record
const buildMarkdown = (text: string, record: string) => {
  const names = getNames(text);
  const winners = getNames(record);

  return [
    "# Spin & Win",
    "",
    "## Input",
    "",
    ...names.map((n) => `- ${n}`),
    "",
    "## Record",
    "",
    ...winners.map((n, i) => `${i + 1}. ${n}`),
    "",
  ].join("\n");
};

// Baca file .md: ambil isi di bawah heading "Input" dan "Record"
const parseMarkdown = (md: string) => {
  let section: "input" | "record" | null = null;
  const input: string[] = [];
  const record: string[] = [];

  for (const raw of md.split(/\r?\n/)) {
    const heading = raw.match(/^#{1,6}\s+(.*)$/);
    if (heading) {
      const title = heading[1].trim().toLowerCase();
      section =
        title === "input" ? "input" : title === "record" ? "record" : null;
      continue;
    }
    if (!section) continue;

    const name = stripMarker(raw);
    if (!name) continue;
    (section === "input" ? input : record).push(name);
  }

  return { input, record };
};

export default function SpinWheel() {
  // Satu textarea: satu baris (Enter) = satu nama. Nama yang sama boleh berulang.
  const [text, setText] = useState<string>(INITIAL_TEXT);
  const [tab, setTab] = useState<Tab>("input");
  const [rotation, setRotation] = useState<number>(0);
  const [spinning, setSpinning] = useState<boolean>(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [winnerLine, setWinnerLine] = useState<number | null>(null);
  const [pendingWinner, setPendingWinner] = useState<string | null>(null);
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const [round, setRound] = useState<number>(0);
  const [record, setRecord] = useState<string>("");
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [notice, setNotice] = useState<string | null>(null);

  const wheelAreaRef = useRef<HTMLElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Setiap entri menyimpan nomor baris aslinya di textarea,
  // supaya nama kembar (mis. "ama", "ama") hanya terhapus satu.
  const entries = useMemo<
    Array<{ name: string; lineIndex: number }>
  >(  
    () =>
      text
        .split("\n")
        .map((line, lineIndex) => ({
          name: line.trim(),
          lineIndex,
        }))
        .filter((entry) => entry.name)
        .slice(0, MAX_OPTIONS),
    [text]
  );

  const options = useMemo(() => entries.map((e) => e.name), [entries]);

  // Berapa kali nama pemenang muncul di daftar (untuk tombol "Hapus semua")
  const winnerDuplicateCount = useMemo(
    () => (winner ? options.filter((name) => name === winner).length : 0),
    [options, winner]
  );

  // Confetti cannon: dua meriam dari sudut kiri & kanan bawah layar
  const confetti = useMemo(() => {
    if (round === 0) return [];
    return Array.from({ length: 140 }, (_, i) => {
      const fromLeft = i % 2 === 0;
      const spread = 18 + Math.random() * 62; // vw ke arah tengah
      return {
        id: i,
        fromLeft,
        dx: `${fromLeft ? spread : -spread}vw`,
        dy: `-${35 + Math.random() * 60}vh`,
        fall: `${10 + Math.random() * 20}vh`,
        rot: `${(Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 900)}deg`,
        delay: `${Math.random() * 0.35}s`,
        duration: `${2.4 + Math.random() * 1.6}s`,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        w: 6 + Math.random() * 7,
        h: 9 + Math.random() * 10,
        round: Math.random() > 0.7,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  const recordCount = useMemo(
    () => record.split("\n").filter((line) => line.trim()).length,
    [record]
  );

  // Nomor urut record (baris kosong tidak diberi nomor)
  const recordNumbers = useMemo(() => {
    let n = 0;
    return record.split("\n").map((line) => (line.trim() ? ++n : null));
  }, [record]);

  const slice = options.length > 0 ? 360 / options.length : 360;

  const wheelBackground =
    options.length > 0
      ? `conic-gradient(${options
          .map((_, i) => {
            const start = i * slice;
            const end = (i + 1) * slice;
            return `${COLORS[i % COLORS.length]} ${start}deg ${end}deg`;
          })
          .join(", ")})`
      : "#1e293b";

  // Sinkronkan state fullscreen (termasuk saat user menekan Esc)
  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Muat data tersimpan saat halaman dibuka
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.text === "string") setText(data.text);
      if (typeof data.record === "string") setRecord(data.record);
    } catch {
      // Data rusak / storage tidak tersedia
    }
  }, []);

  // Bersihkan timer notifikasi saat komponen dilepas
  useEffect(() => {
    return () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  }, []);

  const showNotice = (message: string) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2500);
  };

  // Simpan ke local storage
  const saveLocal = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ text, record }));
      showNotice("Tersimpan di browser");
    } catch {
      showNotice("Gagal menyimpan");
    }
  };

  // Unduh sebagai file .md
  const exportMarkdown = () => {
    const md = buildMarkdown(text, record);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spin-wheel-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice("File .md diunduh");
  };

  // Baca file .md yang dipilih
  const importMarkdown = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // supaya file yang sama bisa dipilih lagi
    if (!file) return;

    try {
      const { input, record: rec } = parseMarkdown(await file.text());

      if (input.length === 0 && rec.length === 0) {
        showNotice("Tidak ada data di file");
        return;
      }

      setText(input.join("\n"));
      setRecord(rec.join("\n"));
      setWinner(null);
      setWinnerLine(null);
      showNotice(`Import: ${input.length} nama, ${rec.length} record`);
    } catch {
      showNotice("Gagal membaca file");
    }
  };

  // Tutup popup tanpa menghapus nama apa pun
  const closeWinner = () => {
    setWinner(null);
    setWinnerLine(null);
  };

  // Hapus hanya satu nama yang terpilih (baris yang menang)
  const removeWinnerOnce = () => {
    if (winnerLine !== null) {
      setText((prev) =>
        prev
          .split("\n")
          .filter((_, i) => i !== winnerLine)
          .join("\n")
      );
    }
    closeWinner();
  };

  // Hapus semua nama yang sama dengan pemenang
  const removeWinnerAll = () => {
    if (winner) {
      setText((prev) =>
        prev
          .split("\n")
          .filter((line) => line.trim() !== winner)
          .join("\n")
      );
    }
    closeWinner();
  };

  // Acak urutan nama (Fisher-Yates)
  const shuffleNames = () => {
    setText((prev) => {
      const names = getNames(prev);
      for (let i = names.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [names[i], names[j]] = [names[j], names[i]];
      }
      return names.join("\n");
    });
  };

  // Urutkan A-Z, klik lagi untuk Z-A
  const sortNames = () => {
    setText((prev) => {
      const sorted = getNames(prev).sort((a, b) =>
        a.localeCompare(b, "id", { sensitivity: "base", numeric: true })
      );
      return (sortAsc ? sorted : sorted.reverse()).join("\n");
    });
    setSortAsc((v) => !v);
  };

  useEffect(() => {
    if (!winner) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeWinner();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [winner]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await wheelAreaRef.current?.requestFullscreen();
      }
    } catch {
      // Browser tidak mendukung / ditolak
    }
  };

  const handleSpin = () => {
    if (spinning || winner || options.length < 2) return;

    const randomIndex = Math.floor(Math.random() * options.length);
    const selected = options[randomIndex];

    // Posisi tengah segmen yang dipilih
    const centerAngle = randomIndex * slice + slice / 2;

    // Posisi roda saat ini
    const currentAngle = ((rotation % 360) + 360) % 360;

    // Putaran agar tengah segmen berhenti tepat di pointer (kanan)
    const adjustment =
      (POINTER_ANGLE - ((currentAngle + centerAngle) % 360) + 360) % 360;

    setPendingWinner(selected);
    setPendingIndex(randomIndex);
    setSpinning(true);
    setRotation(rotation + SPIN_ROUNDS * 360 + adjustment);
  };

  const handleTransitionEnd = (e: ReactTransitionEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!spinning || !pendingWinner) return;

    setSpinning(false);
    setWinner(pendingWinner);
    setRound((r) => r + 1);

    // Simpan nomor baris pemenang (untuk tombol "Hapus")
    setWinnerLine(
      pendingIndex !== null && entries[pendingIndex]
        ? entries[pendingIndex].lineIndex
        : null
    );

    // Masukkan ke record (satu baris per pemenang)
    setRecord((prev) =>
      prev.trim()
        ? `${prev.replace(/\n+$/, "")}\n${pendingWinner}`
        : pendingWinner
    );

    setPendingWinner(null);
    setPendingIndex(null);
  };

  const handleReset = () => {
    if (spinning) return;

    setText(INITIAL_TEXT);
    setRotation(0);
    setWinner(null);
    setWinnerLine(null);
    setPendingWinner(null);
    setPendingIndex(null);
    setRecord("");
    setSortAsc(true);
    setTab("input");
  };

  const canSpin = !spinning && !winner && options.length >= 2;

  return (
    <main className="flex h-[100dvh] flex-col gap-3 overflow-hidden bg-[#080d18] px-3 py-3 text-white sm:px-6 sm:py-4">
      {/* HEADER */}
      <header className="flex shrink-0 items-center justify-between gap-3">
        <p
          className={`text-xs text-emerald-400 transition-opacity ${
            notice ? "opacity-100" : "opacity-0"
          }`}
          aria-live="polite"
        >
          {notice ?? "\u00A0"}
        </p>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            onClick={saveLocal}
            disabled={spinning}
            title="Simpan ke browser"
            className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-300 transition hover:bg-white/10 disabled:opacity-40"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8" />
            </svg>
            <span className="hidden sm:inline">Simpan</span>
          </button>

          <button
            onClick={exportMarkdown}
            title="Export .md"
            className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-300 transition hover:bg-white/10"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
            </svg>
            <span className="hidden sm:inline">Export .md</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={spinning}
            title="Import .md"
            className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-300 transition hover:bg-white/10 disabled:opacity-40"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
            </svg>
            <span className="hidden sm:inline">Import .md</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".md,text/markdown,text/plain"
            onChange={importMarkdown}
            className="hidden"
          />

          <button
            onClick={handleReset}
            disabled={spinning}
            className="flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-300 transition hover:bg-white/10 disabled:opacity-40 sm:px-4"
          >
            <i className="fa-solid fa-rotate-left" />
            Reset
          </button>
        </div>
      </header>

      {/* MAIN CONTENT: selalu pas satu layar, tanpa scroll */}
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,3fr)_minmax(0,2fr)] gap-3 lg:grid-cols-[1.35fr_0.85fr] lg:grid-rows-1">
        {/* SPIN WHEEL (elemen ini yang di-fullscreen) */}
        <section
          ref={wheelAreaRef}
          className={
            isFullscreen
              ? "relative flex h-full w-full flex-col bg-[#080d18] p-4"
              : "relative flex min-h-0 flex-col"
          }
        >
          {/* Tombol fullscreen */}
          <button
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar layar penuh" : "Layar penuh"}
            aria-label={isFullscreen ? "Keluar layar penuh" : "Layar penuh"}
            className="absolute right-3 top-3 z-40 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              {isFullscreen ? (
                <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
              ) : (
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              )}
            </svg>
          </button>

          {!isFullscreen && (
            <p className="shrink-0 px-12 text-center text-xs text-slate-400">
              Klik roda untuk memulai
            </p>
          )}

          {/* AREA RODA: ukuran roda = sisi terkecil dari ruang yang tersedia */}
          <div
            className="flex min-h-0 min-w-0 flex-1 items-center justify-center p-3"
            style={{ containerType: "size" }}
          >
            <div
              className="relative shrink-0"
              style={{
                width: "min(100cqw, 100cqh)",
                height: "min(100cqw, 100cqh)",
              }}
            >
              {/* POINTER (kanan) */}
              <div className="pointer-events-none absolute -right-2 top-1/2 z-30 -translate-y-1/2">
                <div className="h-0 w-0 border-y-[14px] border-r-[28px] border-y-transparent border-r-white drop-shadow-[0_3px_8px_rgba(0,0,0,0.7)]" />
              </div>

              {/* AREA KLIK SELURUH LINGKARAN (tanpa bingkai) */}
              <div
                role="button"
                tabIndex={0}
                aria-label="Putar roda"
                aria-disabled={!canSpin}
                onClick={handleSpin}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSpin();
                  }
                }}
                className={`absolute inset-0 rounded-full shadow-[0_0_50px_rgba(6,182,212,0.12)] outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  canSpin ? "cursor-pointer" : "cursor-not-allowed"
                }`}
              >
                {/* WHEEL (berputar) */}
                <div
                  onTransitionEnd={handleTransitionEnd}
                  className="relative h-full w-full overflow-hidden rounded-full"
                  style={{
                    containerType: "inline-size",
                    background: wheelBackground,
                    transform: `rotate(${rotation}deg) translateZ(0)`,
                    transition: spinning
                      ? `transform ${SPIN_SECONDS}s ${SPIN_EASING}`
                      : "none",
                    willChange: "transform",
                    backfaceVisibility: "hidden",
                  }}
                >
                  {/* LABELS */}
                  {options.map((option, index) => {
                    const angle = index * slice + slice / 2;

                    return (
                      <div
                        key={`${option}-${index}`}
                        className="absolute left-1/2 top-1/2 flex items-center justify-center"
                        style={{
                          transform: `rotate(${angle}deg) translateY(-35cqw) rotate(90deg)`,
                          width: "29cqw",
                          marginLeft: "-14.5cqw",
                          marginTop: "-3cqw",
                        }}
                      >
                        <span
                          className="w-full truncate text-center font-bold text-white"
                          style={{
                            fontSize: "clamp(9px, 3.6cqw, 36px)",
                            textShadow: "0 1px 3px rgba(0,0,0,0.8)",
                          }}
                        >
                          {option}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* CENTER HUB (tidak ikut berputar) */}
                <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 flex h-[21%] w-[21%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[4px] border-slate-500 bg-[#101827] shadow-xl">
                  <span
                    className={`font-black tracking-widest ${
                      spinning ? "text-slate-500" : "text-cyan-400"
                    }`}
                    style={{ fontSize: "clamp(10px, 2.4vmin, 24px)" }}
                  >
                    {spinning ? "..." : "SPIN"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {options.length < 2 && (
            <p className="shrink-0 pt-1 text-center text-xs text-amber-400">
              Isi minimal 2 nama (satu nama per baris) untuk memutar roda.
            </p>
          )}

          {/* WINNER POPUP + CONFETTI */}
          {winner && (
            <>
              <style>{`
                @keyframes confetti-shoot {
                  0% {
                    transform: translate(0, 0) rotate(0deg);
                    opacity: 1;
                    animation-timing-function: cubic-bezier(0.15, 0.85, 0.35, 1);
                  }
                  45% {
                    transform: translate(var(--dx), var(--dy)) rotate(calc(var(--rot) * 0.5));
                    opacity: 1;
                    animation-timing-function: cubic-bezier(0.5, 0, 0.9, 0.6);
                  }
                  100% {
                    transform: translate(calc(var(--dx) * 1.2), var(--fall)) rotate(var(--rot));
                    opacity: 0;
                  }
                }
                @keyframes popup-in {
                  0% { transform: scale(0.6); opacity: 0; }
                  60% { transform: scale(1.06); opacity: 1; }
                  100% { transform: scale(1); }
                }
                @keyframes popper-wiggle {
                  0%, 100% { transform: rotate(-8deg) scale(1); }
                  50% { transform: rotate(8deg) scale(1.15); }
                }
                @media (prefers-reduced-motion: reduce) {
                  .confetti-piece { display: none; }
                }
              `}</style>

              {/* Overlay: menutup semua klik sampai popup ditutup */}
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
                onClick={closeWinner}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Pemenang"
                  onClick={(e) => e.stopPropagation()}
                  className="relative w-full max-w-sm rounded-3xl border border-emerald-400/30 bg-[#111a2b] p-6 text-center shadow-2xl shadow-emerald-500/10 sm:p-8"
                  style={{ animation: "popup-in 0.5s ease-out both" }}
                >
                  <div
                    className="mb-3 text-5xl"
                    style={{
                      animation: "popper-wiggle 0.8s ease-in-out infinite",
                    }}
                  >
                    🎉
                  </div>

                  <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                    Pemenangnya
                  </p>

                  <h3 className="mt-3 break-words text-3xl font-black text-white sm:text-4xl">
                    {winner}
                  </h3>

                  <div className="mt-7 flex flex-col gap-2">
                    <button
                      onClick={removeWinnerOnce}
                      className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-3 text-base font-bold text-white shadow-lg shadow-cyan-500/20 transition hover:scale-[1.02] active:scale-95"
                    >
                      Hapus
                    </button>

                    {/* Hanya muncul kalau ada nama yang sama */}
                    {winnerDuplicateCount > 1 && (
                      <button
                        onClick={removeWinnerAll}
                        className="w-full rounded-2xl border border-red-400/40 bg-red-500/10 px-6 py-3 text-base font-bold text-red-300 transition hover:bg-red-500/20 active:scale-95"
                      >
                        Hapus semua ({winnerDuplicateCount})
                      </button>
                    )}

                    <button
                      autoFocus
                      onClick={closeWinner}
                      className="w-full rounded-2xl border border-white/10 bg-white/5 px-6 py-3 text-base font-semibold text-slate-300 transition hover:bg-white/10 active:scale-95"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </div>

              {/* Confetti cannon dari dua sudut bawah */}
              <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
                <span className="absolute bottom-2 left-3 text-4xl">🎊</span>
                <span className="absolute bottom-2 right-3 -scale-x-100 text-4xl">
                  🎊
                </span>

                {confetti.map((c) => (
                  <span
                    key={`${round}-${c.id}`}
                    className="confetti-piece absolute bottom-6"
                    style={
                      {
                        [c.fromLeft ? "left" : "right"]: "2rem",
                        width: c.w,
                        height: c.round ? c.w : c.h,
                        borderRadius: c.round ? "9999px" : "2px",
                        backgroundColor: c.color,
                        "--dx": c.dx,
                        "--dy": c.dy,
                        "--fall": c.fall,
                        "--rot": c.rot,
                        animation: `confetti-shoot ${c.duration} ${c.delay} both`,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>
            </>
          )}
        </section>

        {/* SIDEBAR: Input & Record (tanpa frame kartu) */}
        <section className="flex min-h-0 flex-col">
          {/* TABS */}
          <div className="mb-3 grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-white/5 p-1">
            <button
              onClick={() => setTab("input")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                tab === "input"
                  ? "bg-cyan-500 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <i className="fa-solid fa-pen-to-square text-[11px]" />
              Input
              <span className="rounded-md bg-white/20 px-1 text-[10px]">
                {options.length}
              </span>
            </button>

            <button
              onClick={() => setTab("record")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                tab === "record"
                  ? "bg-cyan-500 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <i className="fa-solid fa-clock-rotate-left text-[11px]" />
              Record
              {recordCount > 0 && (
                <span className="rounded-md bg-white/20 px-1 text-[10px]">
                  {recordCount}
                </span>
              )}
            </button>
          </div>

          {tab === "input" ? (
            <>
              <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
                <p className="text-xs text-slate-400">
                  Satu nama per baris, tekan Enter untuk baris baru
                </p>

                <div className="flex shrink-0 gap-1.5">
                  <button
                    onClick={shuffleNames}
                    disabled={spinning || options.length < 2}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/10 disabled:opacity-40"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-3.5 w-3.5"
                    >
                      <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
                    </svg>
                    Acak
                  </button>

                  <button
                    onClick={sortNames}
                    disabled={spinning || options.length < 2}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/10 disabled:opacity-40"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-3.5 w-3.5"
                    >
                      <path d="M3 6h13M3 12h9M3 18h5M17 8v12m0 0-3-3m3 3 3-3" />
                    </svg>
                    Urutkan {sortAsc ? "A-Z" : "Z-A"}
                  </button>
                </div>
              </div>

              <textarea
                value={text}    
                onChange={(e) => setText(e.target.value)}
                disabled={spinning}
                placeholder={" name0\n name1\n name2"}
                spellCheck={false}
                className="min-h-0 flex-1 resize-none rounded-xl bg-white/5 px-4 py-3 text-sm leading-relaxed text-white outline-none transition placeholder:text-slate-600 focus:bg-white/[0.08] disabled:opacity-50"
              />

              <p className="mt-2 shrink-0 text-center text-[11px] text-slate-500">
                Minimal 2 nama · Maksimal {MAX_OPTIONS} nama · Nama sama boleh
                diulang
              </p>
            </>
          ) : (
            <>
              <p className="mb-2 shrink-0 text-xs text-slate-400">
                Pemenang tercatat otomatis, satu nama per baris
              </p>

              <div className="flex min-h-0 flex-1 gap-2">
                {/* Nomor urut (di luar textarea, ikut scroll) */}
                <div
                  ref={gutterRef}
                  aria-hidden
                  className="w-9 shrink-0 select-none overflow-hidden rounded-xl bg-white/5 py-3 pr-2 text-right text-sm leading-relaxed text-slate-500"
                >
                  {recordNumbers.map((num, i) => (
                    <div key={i}>{num ?? "\u00A0"}</div>
                  ))}
                </div>

                <textarea
                  value={record}
                  onChange={(e) => setRecord(e.target.value)}
                  onScroll={(e) => {
                    if (gutterRef.current) {
                      gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                    }
                  }}
                  wrap="off"
                  disabled={spinning}
                  placeholder="Belum ada hasil spin"
                  spellCheck={false}
                  className="min-h-0 flex-1 resize-none overflow-x-auto whitespace-pre rounded-xl bg-white/5 px-4 py-3 text-sm leading-relaxed text-white outline-none transition placeholder:text-slate-600 focus:bg-white/[0.08] disabled:opacity-50"
                />
              </div>

              <div className="mt-2 flex shrink-0 items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500">
                  Hapus nama dari roda lewat popup pemenang
                </p>

                {record.trim() && (
                  <button
                    onClick={() => setRecord("")}
                    disabled={spinning}
                    className="shrink-0 text-xs text-red-400 hover:underline disabled:opacity-40"
                  >
                    Hapus record
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}