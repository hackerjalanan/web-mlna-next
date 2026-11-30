import { createReadStream } from "node:fs";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import {
  BASE_ARGS, MAX_DURATION, friendlyError, parseMediaUrl, runYtDlp,
} from "../../../../../lib/media";

export const runtime = "nodejs";

const MAX_ACTIVE = 2;
let active = 0;

const fail = (message: string, status: number) =>
  Response.json({ success: false, message }, { status });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const target = parseMediaUrl(params.get("url"));
  const format = params.get("format");
  const quality = params.get("quality") ?? "";

  const validQuality =
    format === "mp4"
      ? ["1080", "720", "480", "360", "best"].includes(quality)
      : format === "mp3" && ["320", "192", "128"].includes(quality);

  if (!target || !validQuality) return fail("Permintaan tidak valid.", 400);
  if (active >= MAX_ACTIVE) return fail("Server sibuk, coba lagi sebentar.", 429);

  active++;
  let dir = "";
  const cleanup = () => {
    if (dir) void rm(dir, { recursive: true, force: true });
  };

  try {
    dir = await mkdtemp(path.join(tmpdir(), "media-"));

    const formatArgs =
      format === "mp3"
        ? ["-f", "ba/b", "-x", "--audio-format", "mp3", "--audio-quality", `${quality}K`]
        : [
            "-f", "bv*+ba/b",
            "-S", `${quality === "best" ? "" : `res:${quality},`}vcodec:h264,acodec:aac`,
            "--merge-output-format", "mp4",
            "--remux-video", "mp4",
          ];

    await runYtDlp(
      [
        ...BASE_ARGS,
        ...formatArgs,
        "--match-filters", `!is_live & duration<=?${MAX_DURATION}`,
        "--max-filesize", "500M",
        "--trim-filenames", "100",
        "-o", path.join(dir, "%(title).80B [%(id)s].%(ext)s"),
        "--", target.url,
      ],
      10 * 60_000,
      request.signal
    );

    const name = (await readdir(dir)).find((f) => f.endsWith(`.${format}`));
    if (!name) {
      cleanup();
      return fail("File tidak dibuat (mungkin melebihi 500 MB / 60 menit).", 422);
    }

    const file = path.join(dir, name);
    const { size } = await stat(file);
    const stream = createReadStream(file);
    stream.on("close", cleanup); // hapus file sementara setelah terkirim

    return new Response(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        "Content-Type": format === "mp3" ? "audio/mpeg" : "video/mp4",
        "Content-Length": String(size),
        "Content-Disposition": `attachment; filename="media.${format}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    cleanup();
    return fail(friendlyError(err), 422);
  } finally {
    active--;
  }
}
