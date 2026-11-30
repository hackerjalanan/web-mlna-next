
"use client";

import { useState } from "react";

type Platform = "android" | "ios";

const TRACKERS: Record<
  Platform,
  { label: string; name: string; url: string; hint: string }
> = {
  android: {
    label: "Android",
    name: "Google Find Hub",
    url: "https://www.google.com/android/find",
    hint: "Login dengan akun Google yang sama dengan HP yang hilang.",
  },
  ios: {
    label: "iPhone",
    name: "Apple Find My (iCloud)",
    url: "https://www.icloud.com/find",
    hint: "Login dengan Apple ID yang sama dengan iPhone yang hilang.",
  },
};

const STEPS = [
  "Telepon nomor HP kamu, siapa tahu hanya terselip atau ditemukan orang baik",
  "Buka halaman pelacak resmi dan lihat lokasi terakhir HP",
  "Aktifkan mode hilang / kunci perangkat dan tampilkan nomor kontak",
  "Ganti password akun Google / Apple, e-mail, dan media sosial",
  "Ganti PIN m-banking dan hubungi bank jika ada akun terkait di HP",
  "Hubungi operator untuk memblokir SIM dan minta nomor dipulihkan",
  "Catat IMEI lalu buat laporan kehilangan ke kantor polisi",
  "Hapus data dari jarak jauh jika HP tidak mungkin kembali",
];

export default function LacakHpHilang() {
  const [platform, setPlatform] = useState<Platform>("android");
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [imei, setImei] = useState("");
  const [copied, setCopied] = useState(false);

  const tracker = TRACKERS[platform];
  const doneCount = Object.values(checked).filter(Boolean).length;

  const toggleStep = (index: number) =>
    setChecked((prev) => ({ ...prev, [index]: !prev[index] }));

  const handleCopyReport = async () => {
    const report = [
      "LAPORAN HP HILANG",
      `Pemilik: ${name.trim() || "-"}`,
      `Kontak: ${phone.trim() || "-"}`,
      `Perangkat: ${tracker.label}`,
      `IMEI: ${imei.trim() || "-"}`,
      `Waktu laporan: ${new Date().toLocaleString("id-ID")}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Gagal menyalin laporan:", err);
    }
  };

  return (
    <div className="mx-auto max-w-sm space-y-6 p-6">
      <h1 className="text-xl font-bold text-slate-800">HP Saya Hilang</h1>

      {/* 1. Lacak */}
      <section className="space-y-3">
        <h2 className="font-semibold text-slate-800">1. Lacak lokasi HP</h2>

        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(TRACKERS) as Platform[]).map((key) => (
            <button
              key={key}
              onClick={() => setPlatform(key)}
              className={`rounded border py-2 font-semibold ${
                platform === key
                  ? "border-cyan-500 bg-cyan-500 text-white"
                  : "bg-white text-slate-800"
              }`}
            >
              {TRACKERS[key].label}
            </button>
          ))}
        </div>

        <a
          href={tracker.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block w-full rounded bg-slate-800 py-2 text-center font-semibold text-white"
        >
          Buka {tracker.name}
        </a>
        <p className="text-sm text-slate-500">{tracker.hint}</p>
      </section>

      {/* 2. Checklist */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">2. Langkah pengamanan</h2>
          <span className="text-sm text-slate-500">
            {doneCount}/{STEPS.length}
          </span>
        </div>

        <ul className="space-y-2">
          {STEPS.map((step, i) => (
            <li key={step}>
              <label className="flex cursor-pointer items-start gap-3 rounded border px-3 py-2">
                <input
                  type="checkbox"
                  checked={!!checked[i]}
                  onChange={() => toggleStep(i)}
                  className="mt-1"
                />
                <span
                  className={`text-sm ${
                    checked[i] ? "text-slate-400 line-through" : "text-slate-800"
                  }`}
                >
                  {step}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      {/* 3. Laporan */}
      <section className="space-y-3">
        <h2 className="font-semibold text-slate-800">3. Siapkan laporan</h2>

        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nama pemilik..."
          className="w-full rounded border px-4 py-2"
        />
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Nomor kontak lain (mis. 0812...)"
          className="w-full rounded border px-4 py-2"
        />
        <input
          type="text"
          value={imei}
          onChange={(e) => setImei(e.target.value)}
          placeholder="IMEI (tekan *#06# di HP lain, atau cek di dus HP)"
          className="w-full rounded border px-4 py-2"
        />

        <button
          onClick={handleCopyReport}
          disabled={!name.trim() && !phone.trim() && !imei.trim()}
          className="w-full rounded bg-cyan-500 py-2 font-semibold text-white disabled:opacity-50"
        >
          {copied ? "Tersalin!" : "Salin data laporan"}
        </button>
      </section>
    </div>
  );
}