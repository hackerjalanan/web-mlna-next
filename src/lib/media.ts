import { spawn } from "node:child_process";

const PLATFORMS: Record<string, string[]> = {
  youtube: ["youtube.com", "youtu.be"],
  tiktok: ["tiktok.com"],
  instagram: ["instagram.com"],
  facebook: ["facebook.com", "fb.watch"],
};

export const MAX_DURATION = 60 * 60; // detik

/** Hanya menerima domain yang terdaftar, agar server tidak bisa disuruh membuka alamat lain. */
export function parseMediaUrl(input: unknown) {
  if (typeof input !== "string" || input.length > 2048) return null;
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || url.port) return null;
    const platform = Object.keys(PLATFORMS).find((name) =>
      PLATFORMS[name].some(
        (d) => url.hostname === d || url.hostname.endsWith(`.${d}`)
      )
    );
    return platform ? { url: url.href, platform } : null;
  } catch {
    return null;
  }
}

export const BASE_ARGS = [
  "--ignore-config",
  "--no-playlist",
  "--no-warnings",
  "--use-extractors", "default,-generic",
  "--js-runtimes", "node", // YouTube butuh JavaScript runtime
];

export function runYtDlp(args: string[], timeoutMs: number, signal?: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    // Tanpa shell: URL tidak bisa dipakai untuk menyisipkan perintah.
    const child = spawn(process.env.YTDLP_PATH || "yt-dlp", args, { signal });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);

    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr || "yt-dlp dihentikan (timeout)."));
    });
  });
}

export function friendlyError(err: unknown) {
  console.error(err);
  if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
    return "yt-dlp belum terpasang di server.";
  }
  const text = err instanceof Error ? err.message : "";
  const detail =
    text.split("\n").find((line) => line.startsWith("ERROR:"))?.slice(0, 300) ?? "";

  let message = "Gagal memproses media. Coba update yt-dlp.";
  if (/not a bot|429|too many requests|rate.?limit/i.test(detail)) {
    message =
      "Platform membatasi koneksi ini (anti-bot). Tunggu beberapa jam atau coba jaringan lain.";
  } else if (/private|log ?in|sign in|cookies/i.test(detail)) {
    message = "Platform meminta login untuk media ini.";
  }
  return detail ? `${message} Detail: ${detail}` : message;
}