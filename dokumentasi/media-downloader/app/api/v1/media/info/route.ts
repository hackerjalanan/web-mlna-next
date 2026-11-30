import {
  BASE_ARGS, MAX_DURATION, friendlyError, parseMediaUrl, runYtDlp,
} from "../../../../../lib/media";

export const runtime = "nodejs";

const fail = (message: string, status: number) =>
  Response.json({ success: false, message }, { status });

type Format = { vcodec?: string; width?: number; height?: number };

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const target = parseMediaUrl(body?.url);
  if (!target) return fail("Link tidak valid atau platform tidak didukung.", 400);

  try {
    const info = JSON.parse(
      await runYtDlp([...BASE_ARGS, "-J", "--", target.url], 60_000)
    );

    if (info._type === "playlist") return fail("Playlist/album belum didukung.", 400);
    if (info.is_live) return fail("Siaran langsung tidak didukung.", 400);
    if (info.duration > MAX_DURATION) return fail("Durasi maksimal 60 menit.", 400);

    // Sisi terpendek = "720p", juga benar untuk video vertikal.
    const sizes = ((info.formats ?? []) as Format[])
      .filter((f) => f.vcodec !== "none" && f.width && f.height)
      .map((f) => Math.min(f.width!, f.height!));
    const max = Math.max(0, ...sizes);
    const video = [1080, 720, 480, 360].filter((q) => q <= max);

    const formats = [
      ...(video.length
        ? video.map((q) => ({ format: "mp4", quality: String(q), label: `${q}p` }))
        : [{ format: "mp4", quality: "best", label: "Kualitas terbaik" }]),
      ...["320", "192", "128"].map((q) => ({
        format: "mp3", quality: q, label: `${q} kbps`,
      })),
    ];

    return Response.json({
      success: true,
      platform: target.platform,
      title: info.title,
      author: info.uploader ?? info.channel,
      thumbnail: info.thumbnail ?? null,
      previewUrl:
        target.platform === "youtube"
          ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(info.id)}`
          : null,
      originalUrl: target.url,
      formats,
      downloadAvailable: true,
    });
  } catch (err) {
    return fail(friendlyError(err), 422);
  }
}
