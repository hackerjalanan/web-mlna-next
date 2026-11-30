// "use client";

// import { useState } from "react";

// type MediaInfo = {
//   success: boolean;
//   platform: string;
//   title?: string;
//   author?: string;
//   thumbnail?: string | null;
//   previewUrl?: string | null;
//   originalUrl?: string;
//   mediaType?: "audio" | "video";
//   formats?: {
//     format: string;
//     quality: string;
//     label: string;
//   }[];
//   downloadAvailable?: boolean;
//   message?: string;
// };

// export default function DownloadMediaPage() {
//   const [url, setUrl] = useState("");
//   const [loading, setLoading] = useState(false);
//   const [media, setMedia] = useState<MediaInfo | null>(null);
//   const [error, setError] = useState("");
//   const [downloading, setDownloading] = useState(false);
//   const [selectedFormat, setSelectedFormat] = useState("");
//   const [selectedQuality, setSelectedQuality] = useState("original");

//   const handleAnalyze = async () => {
//     if (!url.trim()) {
//       setError("Masukkan link media terlebih dahulu.");
//       return;
//     }

//     try {
//       setLoading(true);
//       setError("");
//       setMedia(null);

//       const response = await fetch("/api/v1/media/info", {
//         method: "POST",
//         headers: {
//           "Content-Type": "application/json",
//         },
//         body: JSON.stringify({ url }),
//       });

//       const result: MediaInfo = await response.json();

//       if (!response.ok || !result.success) {
//         throw new Error(
//           result.message || "Gagal membaca link media."
//         );
//       }

//       setMedia(result);

//       if (result.formats?.length) {
//         setSelectedFormat(result.formats[0].format);
//         setSelectedQuality(result.formats[0].quality);
//       }
//     } catch (err) {
//       setError(
//         err instanceof Error ? err.message : "Terjadi kesalahan."
//       );
//     } finally {
//       setLoading(false);
//     }
//   };

//   const handleDownload = async () => {
//     if (!media?.downloadAvailable || !media.originalUrl) return;

//     const params = new URLSearchParams({
//       url: media.originalUrl,
//       format: selectedFormat,
//       quality: selectedQuality,
//     });

//     try {
//       setDownloading(true);
//       setError("");

//       const response = await fetch(`/api/v1/media/download?${params}`);

//       if (!response.ok) {
//         const result = await response.json().catch(() => null);
//         throw new Error(result?.message || "Download gagal.");
//       }

//       const blob = await response.blob();
//       const encoded = response.headers
//         .get("Content-Disposition")
//         ?.match(/filename\*=UTF-8''([^;]+)/)?.[1];
//       const href = URL.createObjectURL(blob);
//       const link = document.createElement("a");
//       link.href = href;
//       link.download = encoded
//         ? decodeURIComponent(encoded)
//         : `media.${selectedFormat}`;
//       document.body.appendChild(link);
//       link.click();
//       link.remove();
//       setTimeout(() => URL.revokeObjectURL(href), 60_000);
//     } catch (err) {
//       setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
//     } finally {
//       setDownloading(false);
//     }
//   };

//   const selectFormat = (format: string) => {
//     setSelectedFormat(format);
//     setSelectedQuality(
//       media?.formats?.find((f) => f.format === format)?.quality ?? ""
//     );
//   };

//   const isYoutube = media?.platform === "youtube";

//   return (
//     <main className="min-h-screen bg-[#080d18] px-3 py-6 text-white sm:px-6">

//       <div className="mx-auto max-w-4xl space-y-6">

//         {/* HEADER */}
//         <header className="flex items-center justify-between">
//           <div>
//             <h1 className="text-2xl font-bold tracking-tight">
//               Media Downloader
//             </h1>

//             <p className="mt-1 text-sm text-slate-400">
//               Preview dan download media dari URL yang didukung.
//             </p>
//           </div>

//           <div className="rounded-xl border border-blue-500/20 bg-blue-500/10 px-3 py-2 text-xs text-blue-400">
//             MEDIA TOOLS
//           </div>
//         </header>

//         {/* INPUT URL */}
//         <section className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">

//           <label className="mb-3 block text-sm font-medium text-slate-300">
//             Masukkan Link Media
//           </label>

//           <div className="flex flex-col gap-3 sm:flex-row">

//             <input
//               type="url"
//               value={url}
//               onChange={(e) => setUrl(e.target.value)}
//               onKeyDown={(e) => {
//                 if (e.key === "Enter") handleAnalyze();
//               }}
//               placeholder="https://youtube.com/watch?v=..."
//               className="h-12 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080d18] px-4 text-sm outline-none transition placeholder:text-slate-600 focus:border-blue-500"
//             />

//             <button
//               onClick={handleAnalyze}
//               disabled={loading}
//               className="h-12 rounded-xl bg-blue-600 px-6 text-sm font-semibold transition hover:bg-blue-500 disabled:opacity-50"
//             >
//               {loading ? "Memeriksa..." : "Preview Media"}
//             </button>

//           </div>

//           <p className="mt-3 text-xs text-slate-500">
//             Mendukung deteksi YouTube, TikTok, Instagram,
//             dan Facebook (konten publik).
//           </p>

//           {error && !media && (
//             <div className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-400">
//               {error}
//             </div>
//           )}

//         </section>

//         {/* MEDIA RESULT */}
//         {media && (
//           <section className="space-y-5 rounded-2xl border border-white/10 bg-[#111a2b] p-5">

//             {/* PLATFORM */}
//             <div className="flex items-center justify-between">
//               <span className="text-xs text-slate-400">
//                 PLATFORM TERDETEKSI
//               </span>

//               <span className="rounded-lg bg-blue-500/10 px-3 py-1.5 text-xs font-semibold uppercase text-blue-400">
//                 {media.platform}
//               </span>
//             </div>

//             {/* PREVIEW */}
//             <div className="overflow-hidden rounded-xl border border-white/10 bg-[#080d18]">

//               {isYoutube && media.previewUrl && (
//                 <iframe
//                   src={media.previewUrl}
//                   title="YouTube Preview"
//                   className="aspect-video w-full"
//                   allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
//                   allowFullScreen
//                 />
//               )}

//               {!isYoutube && media.thumbnail && (
//                 // eslint-disable-next-line @next/next/no-img-element
//                 <img
//                   src={media.thumbnail}
//                   alt="Thumbnail media"
//                   referrerPolicy="no-referrer"
//                   className="aspect-video w-full object-contain"
//                 />
//               )}

//               {!isYoutube && !media.thumbnail && (
//                 <div className="flex aspect-video flex-col items-center justify-center gap-3 p-5 text-center">
//                   <div className="text-5xl">▶</div>
//                   <p className="text-sm text-slate-400">
//                     Preview tidak tersedia untuk media ini.
//                   </p>
//                   {media.originalUrl && (
//                     <a
//                       href={media.originalUrl}
//                       target="_blank"
//                       rel="noopener noreferrer"
//                       className="text-sm text-blue-400 hover:underline"
//                     >
//                       Buka media asli
//                     </a>
//                   )}
//                 </div>
//               )}

//             </div>

//             {/* INFORMATION */}
//             <div>
//               <h2 className="text-lg font-semibold">
//                 {media.title || "Media tanpa judul"}
//               </h2>

//               <p className="mt-1 text-sm text-slate-400">
//                 {media.author || "Unknown"}
//               </p>
//             </div>

//             {/* FORMATS */}
//             <div>
//               <label className="mb-3 block text-sm font-medium text-slate-300">
//                 Pilih Format
//               </label>

//               <div className="grid grid-cols-2 gap-3">

//                 <button
//                   onClick={() => selectFormat("mp4")}
//                   disabled={!media.formats?.some((f) => f.format === "mp4")}
//                   className={`rounded-xl border p-4 text-left transition ${selectedFormat === "mp4"
//                       ? "border-blue-500 bg-blue-500/10"
//                       : "border-white/10 bg-[#080d18]"
//                     } disabled:cursor-not-allowed disabled:opacity-30`}
//                 >
//                   <span className="block font-bold">MP4</span>
//                   <span className="mt-1 block text-xs text-slate-400">
//                     Video
//                   </span>
//                 </button>

//                 <button
//                   onClick={() => selectFormat("mp3")}
//                   disabled={!media.formats?.some((f) => f.format === "mp3")}
//                   className={`rounded-xl border p-4 text-left transition ${selectedFormat === "mp3"
//                       ? "border-blue-500 bg-blue-500/10"
//                       : "border-white/10 bg-[#080d18]"
//                     } disabled:cursor-not-allowed disabled:opacity-30`}
//                 >
//                   <span className="block font-bold">MP3</span>
//                   <span className="mt-1 block text-xs text-slate-400">
//                     Audio
//                   </span>
//                 </button>

//               </div>
//             </div>

//             {/* QUALITY */}
//             <div>
//               <label className="mb-3 block text-sm font-medium text-slate-300">
//                 Kualitas Media
//               </label>

//               {media.downloadAvailable && (
//                 <select
//                   value={selectedQuality}
//                   onChange={(e) => setSelectedQuality(e.target.value)}
//                   className="h-12 w-full rounded-xl border border-white/10 bg-[#080d18] px-4 text-sm outline-none focus:border-blue-500"
//                 >
//                   {media.formats
//                     ?.filter((f) => f.format === selectedFormat)
//                     .map((format) => (
//                       <option
//                         key={`${format.format}-${format.quality}`}
//                         value={format.quality}
//                       >
//                         {format.label}
//                       </option>
//                     ))}
//                 </select>
//               )}

//               {!media.downloadAvailable && (
//                 <div className="rounded-xl border border-white/10 bg-[#080d18] p-4">
//                   <p className="text-sm font-medium text-amber-400">
//                     Format belum tersedia
//                   </p>

//                   <p className="mt-2 text-xs leading-6 text-slate-400">
//                     Sumber ini belum menyediakan format download
//                     melalui integrasi yang tersedia.
//                   </p>
//                 </div>
//               )}
//             </div>

//             {/* STATUS */}
//             {!media.downloadAvailable && (
//               <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
//                 <p className="text-sm font-semibold text-amber-400">
//                   Download belum tersedia
//                 </p>

//                 <p className="mt-2 text-xs leading-6 text-slate-400">
//                   {media.message}
//                 </p>
//               </div>
//             )}

//             {/* DOWNLOAD */}
//             <button
//               onClick={handleDownload}
//               disabled={
//                 downloading ||
//                 !media.downloadAvailable ||
//                 !selectedFormat ||
//                 !media.formats?.some(
//                   (f) =>
//                     f.format === selectedFormat &&
//                     f.quality === selectedQuality
//                 )
//               }
//               className="flex h-12 w-full items-center justify-center rounded-xl bg-blue-600 font-semibold transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
//             >
//               {downloading
//                 ? "Memproses, mohon tunggu..."
//                 : `↓ Download ${selectedFormat.toUpperCase() || "Media"}`}
//             </button>

//             {error && (
//               <p role="alert" className="text-sm text-red-400">
//                 {error}
//               </p>
//             )}

//           </section>
//         )}

//         {/* FOOTER */}
//         <footer className="pb-5 text-center text-xs text-slate-600">
//           Media Downloader · Hanya untuk konten yang boleh diunduh.
//         </footer>

//       </div>
//     </main>
//   );
// }
"use client";

import { useState } from "react";

type MediaInfo = {
  success: boolean;
  platform: string;
  title?: string;
  author?: string;
  thumbnail?: string | null;
  previewUrl?: string | null;
  originalUrl?: string;
  mediaType?: "audio" | "video";
  formats?: {
    format: string;
    quality: string;
    label: string;
  }[];
  downloadAvailable?: boolean;
  message?: string;
};

export default function DownloadMediaPage() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [media, setMedia] = useState<MediaInfo | null>(null);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [selectedFormat, setSelectedFormat] = useState("");
  const [selectedQuality, setSelectedQuality] = useState("original");

  const handleAnalyze = async () => {
    if (!url.trim()) {
      setError("Masukkan link media terlebih dahulu.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      setMedia(null);

      const response = await fetch("/api/media", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url }),
      });

      // Error dari Vercel (timeout dll.) bukan JSON
      const result: MediaInfo | null = await response.json().catch(() => null);

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message || `Gagal membaca link media (HTTP ${response.status}).`
        );
      }

      setMedia(result);

      if (result.formats?.length) {
        setSelectedFormat(result.formats[0].format);
        setSelectedQuality(result.formats[0].quality);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Terjadi kesalahan."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    if (!media?.downloadAvailable || !media.originalUrl) return;

    const params = new URLSearchParams({
      url: media.originalUrl,
      format: selectedFormat,
      quality: selectedQuality,
    });

    try {
      setDownloading(true);
      setError("");

      const response = await fetch(`/api/media?${params}`);

      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || `Download gagal (HTTP ${response.status}).`);
      }

      const blob = await response.blob();
      const encoded = response.headers
        .get("Content-Disposition")
        ?.match(/filename\*=UTF-8''([^;]+)/)?.[1];
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = encoded
        ? decodeURIComponent(encoded)
        : `media.${selectedFormat}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 60_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setDownloading(false);
    }
  };

  const selectFormat = (format: string) => {
    setSelectedFormat(format);
    setSelectedQuality(
      media?.formats?.find((f) => f.format === format)?.quality ?? ""
    );
  };

  const isYoutube = media?.platform === "youtube";

  return (
    <main className="min-h-screen bg-[#080d18] px-3 py-6 text-white sm:px-6">

      <div className="mx-auto max-w-4xl space-y-6">

        {/* HEADER */}
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Media Downloader
            </h1>

            <p className="mt-1 text-sm text-slate-400">
              Preview dan download media dari URL yang didukung.
            </p>
          </div>

          <div className="rounded-xl border border-blue-500/20 bg-blue-500/10 px-3 py-2 text-xs text-blue-400">
            MEDIA TOOLS
          </div>
        </header>

        {/* INPUT URL */}
        <section className="rounded-2xl border border-white/10 bg-[#111a2b] p-5">

          <label className="mb-3 block text-sm font-medium text-slate-300">
            Masukkan Link Media
          </label>

          <div className="flex flex-col gap-3 sm:flex-row">

            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAnalyze();
              }}
              placeholder="https://youtube.com/watch?v=..."
              className="h-12 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080d18] px-4 text-sm outline-none transition placeholder:text-slate-600 focus:border-blue-500"
            />

            <button
              onClick={handleAnalyze}
              disabled={loading}
              className="h-12 rounded-xl bg-blue-600 px-6 text-sm font-semibold transition hover:bg-blue-500 disabled:opacity-50"
            >
              {loading ? "Memeriksa..." : "Preview Media"}
            </button>

          </div>

          <p className="mt-3 text-xs text-slate-500">
            Mendukung deteksi YouTube, TikTok, Instagram,
            dan Facebook (konten publik).
          </p>

          {error && !media && (
            <div className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-400">
              {error}
            </div>
          )}

        </section>

        {/* MEDIA RESULT */}
        {media && (
          <section className="space-y-5 rounded-2xl border border-white/10 bg-[#111a2b] p-5">

            {/* PLATFORM */}
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">
                PLATFORM TERDETEKSI
              </span>

              <span className="rounded-lg bg-blue-500/10 px-3 py-1.5 text-xs font-semibold uppercase text-blue-400">
                {media.platform}
              </span>
            </div>

            {/* PREVIEW */}
            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#080d18]">

              {isYoutube && media.previewUrl && (
                <iframe
                  src={media.previewUrl}
                  title="YouTube Preview"
                  className="aspect-video w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              )}

              {!isYoutube && media.thumbnail && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={media.thumbnail}
                  alt="Thumbnail media"
                  referrerPolicy="no-referrer"
                  className="aspect-video w-full object-contain"
                />
              )}

              {!isYoutube && !media.thumbnail && (
                <div className="flex aspect-video flex-col items-center justify-center gap-3 p-5 text-center">
                  <div className="text-5xl">▶</div>
                  <p className="text-sm text-slate-400">
                    Preview tidak tersedia untuk media ini.
                  </p>
                  {media.originalUrl && (
                    <a
                      href={media.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-blue-400 hover:underline"
                    >
                      Buka media asli
                    </a>
                  )}
                </div>
              )}

            </div>

            {/* INFORMATION */}
            <div>
              <h2 className="text-lg font-semibold">
                {media.title || "Media tanpa judul"}
              </h2>

              <p className="mt-1 text-sm text-slate-400">
                {media.author || "Unknown"}
              </p>
            </div>

            {/* FORMATS */}
            <div>
              <label className="mb-3 block text-sm font-medium text-slate-300">
                Pilih Format
              </label>

              <div className="grid grid-cols-2 gap-3">

                <button
                  onClick={() => selectFormat("mp4")}
                  disabled={!media.formats?.some((f) => f.format === "mp4")}
                  className={`rounded-xl border p-4 text-left transition ${selectedFormat === "mp4"
                      ? "border-blue-500 bg-blue-500/10"
                      : "border-white/10 bg-[#080d18]"
                    } disabled:cursor-not-allowed disabled:opacity-30`}
                >
                  <span className="block font-bold">MP4</span>
                  <span className="mt-1 block text-xs text-slate-400">
                    Video
                  </span>
                </button>

                <button
                  onClick={() => selectFormat("mp3")}
                  disabled={!media.formats?.some((f) => f.format === "mp3")}
                  className={`rounded-xl border p-4 text-left transition ${selectedFormat === "mp3"
                      ? "border-blue-500 bg-blue-500/10"
                      : "border-white/10 bg-[#080d18]"
                    } disabled:cursor-not-allowed disabled:opacity-30`}
                >
                  <span className="block font-bold">MP3</span>
                  <span className="mt-1 block text-xs text-slate-400">
                    Audio
                  </span>
                </button>

              </div>
            </div>

            {/* QUALITY */}
            <div>
              <label className="mb-3 block text-sm font-medium text-slate-300">
                Kualitas Media
              </label>

              {media.downloadAvailable && (
                <select
                  value={selectedQuality}
                  onChange={(e) => setSelectedQuality(e.target.value)}
                  className="h-12 w-full rounded-xl border border-white/10 bg-[#080d18] px-4 text-sm outline-none focus:border-blue-500"
                >
                  {media.formats
                    ?.filter((f) => f.format === selectedFormat)
                    .map((format) => (
                      <option
                        key={`${format.format}-${format.quality}`}
                        value={format.quality}
                      >
                        {format.label}
                      </option>
                    ))}
                </select>
              )}

              {!media.downloadAvailable && (
                <div className="rounded-xl border border-white/10 bg-[#080d18] p-4">
                  <p className="text-sm font-medium text-amber-400">
                    Format belum tersedia
                  </p>

                  <p className="mt-2 text-xs leading-6 text-slate-400">
                    Sumber ini belum menyediakan format download
                    melalui integrasi yang tersedia.
                  </p>
                </div>
              )}
            </div>

            {/* STATUS */}
            {!media.downloadAvailable && (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
                <p className="text-sm font-semibold text-amber-400">
                  Download belum tersedia
                </p>

                <p className="mt-2 text-xs leading-6 text-slate-400">
                  {media.message}
                </p>
              </div>
            )}

            {/* DOWNLOAD */}
            <button
              onClick={handleDownload}
              disabled={
                downloading ||
                !media.downloadAvailable ||
                !selectedFormat ||
                !media.formats?.some(
                  (f) =>
                    f.format === selectedFormat &&
                    f.quality === selectedQuality
                )
              }
              className="flex h-12 w-full items-center justify-center rounded-xl bg-blue-600 font-semibold transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {downloading
                ? "Memproses, mohon tunggu..."
                : `↓ Download ${selectedFormat.toUpperCase() || "Media"}`}
            </button>

            {error && (
              <p role="alert" className="text-sm text-red-400">
                {error}
              </p>
            )}

          </section>
        )}

        {/* FOOTER */}
        <footer className="pb-5 text-center text-xs text-slate-600">
          Media Downloader · Hanya untuk konten yang boleh diunduh.
        </footer>

      </div>
    </main>
  );
}