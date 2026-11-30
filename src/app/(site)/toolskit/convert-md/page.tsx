    "use client";

import { useMemo, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";

type Status = "converting" | "done" | "error";

type Item = {
  id: string;
  name: string;
  size: number;
  status: Status;
  md: string;
  error?: string;
  open: boolean;
};

// Ekstensi teks/kode yang dibungkus code block (bahasa untuk fence)
const CODE_LANG: Record<string, string> = {
  json: "json",
  xml: "xml",
  yaml: "yaml",
  yml: "yaml",
  js: "js",
  jsx: "jsx",
  ts: "ts",
  tsx: "tsx",
  py: "python",
  sql: "sql",
  css: "css",
  java: "java",
  php: "php",
  sh: "bash",
  go: "go",
  rs: "rust",
  c: "c",
  cpp: "cpp",
  cs: "csharp",
  rb: "ruby",
  toml: "toml",
  ini: "ini",
  env: "",
  log: "",
};

const PLAIN_EXT = ["txt", "md", "markdown", "text"];
const SHEET_EXT = ["xlsx", "xls", "xlsm", "ods"];
const CSV_EXT = ["csv", "tsv"];

const getExt = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";
const baseName = (name: string) => name.replace(/\.[^.]+$/, "");
const estimateTokens = (text: string) => Math.ceil(text.length / 4);

const formatSize = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const escapeCell = (value: unknown) =>
  String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();

// Rapikan hasil: buang spasi berlebih & baris kosong beruntun
const cleanMd = (md: string, compact: boolean) => {
  let out = md
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
  if (compact) out = out.replace(/(\S)[ \t]{2,}/g, "$1 ");
  return out.trim() + "\n";
};

// Baris-baris data -> tabel markdown
const rowsToTable = (rows: unknown[][]) => {
  const cleaned = rows
    .map((r) => r.map(escapeCell))
    .filter((r) => r.some((c) => c !== ""));
  if (cleaned.length === 0) return "";

  let width = 0;
  for (const r of cleaned) {
    for (let i = r.length - 1; i >= 0; i--) {
      if (r[i] !== "") {
        width = Math.max(width, i + 1);
        break;
      }
    }
  }
  if (width === 0) return "";

  const fit = (r: string[]) =>
    Array.from({ length: width }, (_, i) => r[i] ?? "");
  const [head, ...body] = cleaned.map(fit);

  return [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...body.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
};

const tableElToMd = (table: HTMLTableElement) =>
  rowsToTable(
    Array.from(table.querySelectorAll("tr")).map((tr) =>
      Array.from(tr.children).map((c) => c.textContent ?? "")
    )
  );

// HTML -> Markdown (gambar dibuang supaya tidak membengkakkan token)
const htmlToMd = async (html: string) => {
  const TurndownService = (await import("turndown")).default;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc
    .querySelectorAll("script,style,noscript,svg,iframe,img,picture,video")
    .forEach((n) => n.remove());

  const td = new TurndownService({
    headingStyle: "atx",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "*",
  });
  td.addRule("table", {
    filter: "table",
    replacement: (_content, node) =>
      "\n\n" + tableElToMd(node as HTMLTableElement) + "\n\n",
  });

  return td.turndown(doc.body);
};

const convertPdf = async (buf: ArrayBuffer) => {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();

  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages: string[] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();

    const lines: string[] = [];
    let line = "";
    let lastY: number | null = null;

    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = item.transform[5] as number;
      if (lastY !== null && Math.abs(y - lastY) > 3 && line.trim()) {
        lines.push(line.trim());
        line = "";
      }
      line += item.str;
      lastY = y;
    }
    if (line.trim()) lines.push(line.trim());

    if (lines.length) {
      pages.push(
        doc.numPages > 1
          ? `## Halaman ${p}\n\n${lines.join("\n")}`
          : lines.join("\n")
      );
    }
  }

  const text = pages.join("\n\n");
  if (text.replace(/\s/g, "").length < 20) {
    throw new Error(
      "PDF tidak berisi teks (kemungkinan hasil scan). Butuh OCR."
    );
  }
  return text;
};

const convertDocx = async (buf: ArrayBuffer) => {
  const mod = await import("mammoth");
  const mammoth = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const { value } = await mammoth.convertToHtml({ arrayBuffer: buf });
  return htmlToMd(value);
};

const convertSheet = async (data: ArrayBuffer | string, isText: boolean) => {
  const XLSX = await import("xlsx");
  const wb = isText
    ? XLSX.read(data as string, { type: "string" })
    : XLSX.read(data as ArrayBuffer, { type: "array" });

  const parts = wb.SheetNames.map((name) => {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], {
      header: 1,
      raw: false,
      defval: "",
    });
    const table = rowsToTable(rows);
    return table ? `## ${name}\n\n${table}` : "";
  }).filter(Boolean);

  if (parts.length === 0) throw new Error("Spreadsheet kosong");
  return parts.join("\n\n");
};

const convertPptx = async (buf: ArrayBuffer) => {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buf);

  const num = (n: string) => Number(n.match(/slide(\d+)\.xml$/)?.[1] ?? 0);
  const slideNames = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => num(a) - num(b));

  if (slideNames.length === 0) throw new Error("Slide tidak ditemukan");

  const out: string[] = [];
  for (let i = 0; i < slideNames.length; i++) {
    const xml = await zip.files[slideNames[i]].async("string");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const paras = Array.from(doc.getElementsByTagName("a:p"))
      .map((p) =>
        Array.from(p.getElementsByTagName("a:t"))
          .map((t) => t.textContent ?? "")
          .join("")
          .trim()
      )
      .filter(Boolean);

    if (paras.length) {
      out.push(`## Slide ${i + 1}\n\n${paras.map((p) => `- ${p}`).join("\n")}`);
    }
  }
  return out.join("\n\n");
};

const convertFile = async (file: File): Promise<string> => {
  const ext = getExt(file.name);

  if (ext === "pdf") return convertPdf(await file.arrayBuffer());
  if (ext === "docx") return convertDocx(await file.arrayBuffer());
  if (ext === "pptx") return convertPptx(await file.arrayBuffer());
  if (SHEET_EXT.includes(ext)) {
    return convertSheet(await file.arrayBuffer(), false);
  }
  if (CSV_EXT.includes(ext)) return convertSheet(await file.text(), true);

  if (ext === "doc" || ext === "ppt") {
    throw new Error(
      `Format .${ext} lama tidak didukung. Simpan ulang sebagai .${ext}x.`
    );
  }

  // Sisanya: coba baca sebagai teks
  const text = await file.text();
  if (text.includes("\u0000") || (text.match(/\uFFFD/g)?.length ?? 0) > 20) {
    throw new Error("Format file tidak didukung (bukan teks).");
  }

  if (ext === "html" || ext === "htm") return htmlToMd(text);
  if (PLAIN_EXT.includes(ext) || ext === "") return text;

  if (ext === "json") {
    try {
      // Minify supaya hemat token
      return "```json\n" + JSON.stringify(JSON.parse(text)) + "\n```";
    } catch {
      return "```json\n" + text + "\n```";
    }
  }

  if (ext in CODE_LANG) return "```" + CODE_LANG[ext] + "\n" + text + "\n```";

  return text;
};

const downloadText = (filename: string, content: string) => {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export default function ConvertToMarkdownPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [compact, setCompact] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const doneItems = useMemo(
    () => items.filter((i) => i.status === "done"),
    [items]
  );
  const totalTokens = useMemo(
    () => doneItems.reduce((sum, i) => sum + estimateTokens(i.md), 0),
    [doneItems]
  );

  const patch = (id: string, changes: Partial<Item>) =>
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...changes } : i)));

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const newItems: Item[] = files.map((f) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: f.name,
      size: f.size,
      status: "converting",
      md: "",
      open: false,
    }));
    setItems((prev) => [...newItems, ...prev]);

    for (let i = 0; i < files.length; i++) {
      const id = newItems[i].id;
      try {
        const md = cleanMd(await convertFile(files[i]), compact);
        patch(id, { status: "done", md });
      } catch (err) {
        patch(id, {
          status: "error",
          error: err instanceof Error ? err.message : "Gagal mengonversi",
        });
      }
    }
  };

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) handleFiles(e.target.files);
    e.target.value = "";
  };

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const copy = async (item: Item) => {
    try {
      await navigator.clipboard.writeText(item.md);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard ditolak browser
    }
  };

  const downloadAll = () => {
    const combined = doneItems
      .map((i) => `# ${i.name}\n\n${i.md.trim()}`)
      .join("\n\n---\n\n");
    downloadText("gabungan.md", combined + "\n");
  };

  return (
    <main className="min-h-[100dvh] bg-[#080d18] px-4 py-8 text-white sm:px-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        {/* HEADER */}
        <header>
          <h1 className="text-2xl font-bold sm:text-3xl">Konversi ke Markdown</h1>
          <p className="mt-1 text-sm text-slate-400">
            Ubah PDF, Word, Excel, PowerPoint, CSV, HTML, JSON, dan file teks
            jadi .md yang ringkas untuk AI. Semua diproses di browser, file tidak
            diunggah ke server.
          </p>
        </header>

        {/* DROPZONE */}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition ${
            dragging
              ? "border-cyan-400 bg-cyan-500/10"
              : "border-white/15 bg-white/5 hover:bg-white/[0.08]"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-8 w-8 text-cyan-400"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
          </svg>
          <p className="text-sm font-semibold">
            Tarik file ke sini atau klik untuk memilih
          </p>
          <p className="text-xs text-slate-500">
            PDF · DOCX · XLSX/XLS · PPTX · CSV · HTML · JSON · TXT · kode
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            onChange={onInputChange}
            className="hidden"
          />
        </label>

        {/* OPSI */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={compact}
              onChange={(e) => setCompact(e.target.checked)}
              className="h-4 w-4 accent-cyan-500"
            />
            Mode hemat token (rapatkan spasi & baris kosong)
          </label>

          {doneItems.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">
                {doneItems.length} file · ~{totalTokens.toLocaleString("id-ID")}{" "}
                token
              </span>
              <button
                onClick={downloadAll}
                className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cyan-400"
              >
                Unduh gabungan .md
              </button>
              <button
                onClick={() => setItems([])}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10"
              >
                Hapus semua
              </button>
            </div>
          )}
        </div>

        {/* DAFTAR HASIL */}
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="rounded-2xl bg-white/5 p-4 transition"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{item.name}</p>

                  {item.status === "converting" && (
                    <p className="mt-0.5 text-xs text-amber-400">
                      Mengonversi...
                    </p>
                  )}
                  {item.status === "error" && (
                    <p className="mt-0.5 text-xs text-red-400">{item.error}</p>
                  )}
                  {item.status === "done" && (
                    <p className="mt-0.5 text-xs text-slate-400">
                      {formatSize(item.size)} → {formatSize(item.md.length)} ·
                      ~{estimateTokens(item.md).toLocaleString("id-ID")} token
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {item.status === "done" && (
                    <>
                      <button
                        onClick={() => patch(item.id, { open: !item.open })}
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/10"
                      >
                        {item.open ? "Tutup" : "Lihat"}
                      </button>
                      <button
                        onClick={() => copy(item)}
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/10"
                      >
                        {copiedId === item.id ? "Tersalin" : "Salin"}
                      </button>
                      <button
                        onClick={() =>
                          downloadText(`${baseName(item.name)}.md`, item.md)
                        }
                        className="rounded-lg bg-cyan-500 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-cyan-400"
                      >
                        Unduh .md
                      </button>
                    </>
                  )}
                  <button
                    onClick={() =>
                      setItems((prev) => prev.filter((i) => i.id !== item.id))
                    }
                    aria-label="Hapus"
                    className="rounded-lg px-2 py-1 text-xs text-red-400 transition hover:bg-red-500/10"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {item.open && item.status === "done" && (
                <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-[#080d18] p-3 text-xs leading-relaxed text-slate-300">
                  {item.md.length > 8000
                    ? item.md.slice(0, 8000) + "\n\n... (pratinjau dipotong)"
                    : item.md}
                </pre>
              )}
            </li>
          ))}
        </ul>
{/* //aas */}
        {items.length === 0 && (
          <p className="text-center text-xs text-slate-600">
            Belum ada file. Format .doc dan .ppt lama perlu disimpan ulang
            sebagai .docx / .pptx. PDF hasil scan butuh OCR.
          </p>
        )}
      </div>
    </main>
  );
}

