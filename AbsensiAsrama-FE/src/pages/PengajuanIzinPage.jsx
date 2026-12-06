import React, { useState, useEffect, useRef } from "react";
import {
  Download,
  FileSpreadsheet,
  Printer,
  Plus,
  Search,
  ChevronDown,
  Calendar,
  FileText,
  X,
  UploadCloud,
  Trash2,
  Info,
  CheckCircle2,
  Clock,
  Briefcase,
  HeartPulse,
  Filter,
  Check,
  AlertCircle
} from "lucide-react";
import {
  submitIzin,
  getPerizinan,
  uploadIzinFile,
  getKuotaIzin,
  submitIzinWithResponse,
  API_BASE_URL
} from "../services/api";
import { showToast } from "../utils/toast";
import { downloadExcelHtml, printOfficialDocument } from "../utils/exportUtils";
import { getTodayLocalISO } from "../utils/dateUtils";

export default function PengajuanIzinPage({ user }) {
  const todayStr = getTodayLocalISO();
  const [showModal, setShowModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("Semua");
  const [statusFilter, setStatusFilter] = useState("Semua");

  // Kuota Izin
  const [kuotaInfo, setKuotaInfo] = useState({ kuotaMaksimal: 6, kuotaTerpakai: 0, kuotaSisa: 6 });

  // Form State
  const [jenisIzin, setJenisIzin] = useState("sakit");
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [waktuIzin, setWaktuIzin] = useState("Seharian Full"); // "Seharian Full" | "Sesi Subuh (Pagi)" | "Sesi Malam"
  const [reason, setReason] = useState("");
  const [attachedFile, setAttachedFile] = useState(null);
  const [selectedRawFile, setSelectedRawFile] = useState(null);
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);
  const fileInputRef = useRef(null);

  // Table Data
  const [izinList, setIzinList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Load Izin from API
  useEffect(() => {
    async function loadIzin() {
      setIsLoading(true);
      try {
        const [data, kuota] = await Promise.all([
          getPerizinan(),
          user?.nim ? getKuotaIzin(user.nim) : Promise.resolve({ kuotaMaksimal: 6, kuotaTerpakai: 0, kuotaSisa: 6 })
        ]);
        if (kuota && typeof kuota.kuotaSisa === "number") {
          setKuotaInfo(kuota);
        }
        if (Array.isArray(data)) {
          const userIzin = user?.nim ? data.filter((d) => d.nim === user.nim) : data;
          setIzinList(
            userIzin.map((item, idx) => ({
              id: item.idIzin || idx + 1,
              jenis: item.alasan?.toLowerCase().includes("sakit") ? "Sakit" : "Izin",
              rentang: item.tanggal
                ? new Date(item.tanggal).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric"
                  })
                : "-",
              waktuIzin: item.waktuIzin || "Seharian Full",
              alasan: item.alasan || "Pengajuan Perizinan",
              dokumen: item.fileBukti || "",
              hasFile: Boolean(item.fileBukti),
              status: item.status || "Menunggu Konfirmasi",
              statusType: (item.status && item.status.toLowerCase().includes("setuju")) ? "green" : (item.status && (item.status.toLowerCase().includes("tolak") || item.status.toLowerCase().includes("batal"))) ? "red" : "orange"
            }))
          );
        }
      } catch (err) {
        console.warn("Gagal memuat izin:", err);
      } finally {
        setIsLoading(false);
      }
    }
    loadIzin();
  }, [user]);

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const minToday = getTodayLocalISO();
    if (!startDate || startDate < minToday) {
      showToast("Tidak dapat memilih tanggal sebelum hari ini.", "warning");
      return;
    }
    if (endDate && endDate < startDate) {
      showToast("Tanggal selesai tidak boleh lebih awal dari tanggal mulai.", "warning");
      return;
    }
    setIsSubmittingForm(true);

    let finalFileName = attachedFile ? attachedFile.name : null;

    if (selectedRawFile) {
      try {
        const uploadRes = await uploadIzinFile(selectedRawFile);
        if (uploadRes && uploadRes.fileName) {
          finalFileName = uploadRes.fileName;
        }
      } catch (err) {
        console.warn("Gagal unggah file bukti:", err);
      }
    }

    try {
      const result = await submitIzinWithResponse({
        nim: user?.nim || "2311523005",
        tanggal: startDate ? new Date(startDate) : new Date(),
        alasan: `${jenisIzin === "sakit" ? "Sakit: " : "Izin: "}${reason}`,
        fileBukti: finalFileName,
        waktuIzin
      });

      if (!result.ok) {
        const msg = result.data?.message || result.data?.error || "Gagal mengajukan izin.";
        showToast(msg, "error");
        setIsSubmittingForm(false);
        return;
      }

      const freshData = await getPerizinan();
      if (Array.isArray(freshData)) {
        const userIzin = user?.nim ? freshData.filter((d) => d.nim === user.nim) : freshData;
        setIzinList(
          userIzin.map((item, idx) => ({
            id: item.idIzin || idx + 1,
            jenis: item.alasan?.toLowerCase().includes("sakit") ? "Sakit" : "Izin",
            rentang: item.tanggal
              ? new Date(item.tanggal).toLocaleDateString("id-ID", {
                  day: "numeric",
                  month: "short",
                  year: "numeric"
                })
              : "-",
            waktuIzin: item.waktuIzin || waktuIzin || "Seharian Full",
            alasan: item.alasan || "Pengajuan Perizinan",
            dokumen: item.fileBukti || "",
            hasFile: Boolean(item.fileBukti),
            status: item.status || "Menunggu Konfirmasi",
            statusType: (item.status && item.status.toLowerCase().includes("setuju")) ? "green" : (item.status && (item.status.toLowerCase().includes("tolak") || item.status.toLowerCase().includes("batal"))) ? "red" : "orange"
          }))
        );
      }
      // Refresh kuota
      if (user?.nim) {
        const kuota = await getKuotaIzin(user.nim);
        if (kuota && typeof kuota.kuotaSisa === "number") setKuotaInfo(kuota);
      }
      showToast("Permohonan izin berhasil diajukan!", "success");
    } catch (err) {
      console.warn("Gagal simpan izin ke backend:", err);
      showToast("Gagal mengajukan izin. Coba lagi.", "error");
    } finally {
      setIsSubmittingForm(false);
      setShowModal(false);
      setReason("");
      setAttachedFile(null);
      setSelectedRawFile(null);
    }
  };

  const filteredList = izinList.filter((item) => {
    const matchSearch =
      item.alasan.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.jenis.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.dokumen.toLowerCase().includes(searchQuery.toLowerCase());
    const matchCategory =
      categoryFilter === "Semua" || item.jenis.toLowerCase() === categoryFilter.toLowerCase();
    
    let matchStatus = true;
    if (statusFilter !== "Semua") {
      const st = (item.status || "").toLowerCase();
      if (statusFilter === "Disetujui") matchStatus = st.includes("setuju");
      else if (statusFilter === "Menunggu") matchStatus = st.includes("menunggu") || st.includes("tinjau") || st.includes("pending");
      else if (statusFilter === "Ditolak") matchStatus = st.includes("tolak") || st.includes("batal");
    }

    return matchSearch && matchCategory && matchStatus;
  });

  const countSakit = izinList.filter((i) => i.jenis === "Sakit").length;
  const countIzin = izinList.filter((i) => i.jenis === "Izin").length;
  const countDisetujui = izinList.filter((i) => i.status?.toLowerCase().includes("setuju")).length;
  const countReview = izinList.filter((i) => i.status?.toLowerCase().includes("tinjau") || i.status?.toLowerCase().includes("menunggu") || i.status?.toLowerCase().includes("pending")).length;
  const countDitolak = izinList.filter((i) => i.status?.toLowerCase().includes("tolak") || i.status?.toLowerCase().includes("batal")).length;

  const totalPengajuan = izinList.length;

  const handleDownloadRekapIzin = () => {
    if (filteredList.length === 0) {
      showToast("Tidak ada data riwayat perizinan untuk diunduh.", "warning");
      return;
    }
    const headers = ["No", "NIM", "Jenis Izin", "Tanggal", "Waktu Izin", "Alasan", "Berkas Lampiran", "Status Pengajuan"];
    const rows = filteredList.map((item, idx) => [
      idx + 1,
      user?.nim || "2311523005",
      item.jenis,
      item.rentang,
      item.waktuIzin || "Seharian Full",
      item.alasan,
      item.dokumen || "-",
      item.status
    ]);
    const cleanNim = (user?.nim || "2311523005").replace(/\s+/g, "_");
    downloadExcelHtml(
      `Laporan_Perizinan_${cleanNim}_${new Date().toISOString().slice(0, 10)}.xls`,
      "LAPORAN REKAPITULASI PERIZINAN MAHASISWA ASRAMA",
      headers,
      rows,
      {
        subtitle: "Rekap Riwayat Pengajuan Izin & Sakit Penghuni UPT Asrama Mahasiswa Universitas Andalas",
        metaInfo: [
          { label: "Nama Mahasiswa", value: user?.displayName || user?.nama || user?.name || "Mahasiswa" },
          { label: "NIM", value: user?.nim || "-" },
          { label: "Gedung / Kamar", value: `${user?.building || user?.namaGedung || "Asrama"} · ${user?.room || user?.nomorKamar || "-"}` },
          { label: "Ringkasan Permohonan", value: `${totalPengajuan} Total · ${countDisetujui} Disetujui · ${countReview} Menunggu · ${countDitolak} Ditolak` }
        ],
        summaryRow: ["-", "-", "TOTAL DATA", `${filteredList.length} Permohonan`, "-", `Sakit: ${countSakit} | Izin: ${countIzin}`, "-", `Disetujui: ${countDisetujui}`],
        signerName: "Fasilitator Asrama",
        signerRole: "Pengelola Asrama Mahasiswa Unand"
      }
    );
  };

  const handlePrintIzinPDF = () => {
    if (filteredList.length === 0) {
      showToast("Tidak ada data riwayat perizinan untuk dicetak.", "warning");
      return;
    }
    const headers = ["Jenis", "Tanggal", "Waktu Izin", "Alasan / Keterangan", "Lampiran", "Status"];
    const rows = filteredList.map((item) => [
      item.jenis,
      item.rentang,
      item.waktuIzin || "Seharian Full",
      item.alasan,
      item.dokumen || "-",
      item.status
    ]);
    printOfficialDocument({
      title: "LAPORAN REKAPITULASI PERIZINAN MAHASISWA",
      subtitle: "Riwayat Pengajuan Izin & Sakit Penghuni Asrama Universitas Andalas",
      metaInfo: [
        { label: "Nama Mahasiswa", value: user?.displayName || user?.nama || user?.name || "Mahasiswa" },
        { label: "NIM", value: user?.nim || "-" },
        { label: "Gedung / Kamar", value: `${user?.building || user?.namaGedung || "Asrama"} · ${user?.room || user?.nomorKamar || "-"}` },
        { label: "Ringkasan Permohonan", value: `${totalPengajuan} Total · ${countDisetujui} Disetujui · ${countReview} Menunggu · ${countDitolak} Ditolak` }
      ],
      headers,
      rows,
      summaryRow: ["TOTAL", `${filteredList.length} Pengajuan`, "-", `Sakit: ${countSakit} | Izin: ${countIzin}`, "-", `Disetujui: ${countDisetujui}`],
      signerName: "Fasilitator Asrama",
      signerRole: "Pengelola Asrama Mahasiswa Unand"
    });
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "20px",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", system-ui, sans-serif',
        maxWidth: "1180px",
        margin: "0 auto",
        paddingBottom: "40px",
        color: "#1c1c1e"
      }}
    >
      {/* 1. iOS-Style Minimalist Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "14px",
          padding: "4px 2px"
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <h1
              style={{
                fontSize: "26px",
                fontWeight: "700",
                color: "#1c1c1e",
                margin: 0,
                letterSpacing: "-0.5px"
              }}
            >
              Perizinan Asrama
            </h1>
            <span
              style={{
                backgroundColor: "#e5e5ea",
                color: "#636366",
                fontSize: "12px",
                fontWeight: "600",
                padding: "3px 10px",
                borderRadius: "20px"
              }}
            >
              {user?.nim || "2311523005"}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handlePrintIzinPDF}
            style={{
              backgroundColor: "#f2f2f7",
              border: "1px solid #e5e5ea",
              color: "#1c1c1e",
              fontWeight: "600",
              fontSize: "13px",
              padding: "9px 16px",
              borderRadius: "12px",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              cursor: "pointer"
            }}
          >
            <Printer size={15} color="#007aff" />
            <span>Cetak PDF</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadRekapIzin}
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e5e5ea",
              color: "#1c1c1e",
              fontWeight: "600",
              fontSize: "13px",
              padding: "9px 16px",
              borderRadius: "12px",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              cursor: "pointer",
              boxShadow: "0 1px 3px rgba(0,0,0,0.03)"
            }}
          >
            <FileSpreadsheet size={15} color="#007aff" />
            <span>Unduh Rekap (.xls)</span>
          </button>

          <button
            onClick={() => setShowModal(true)}
            style={{
              backgroundColor: "#007aff",
              border: "none",
              color: "#ffffff",
              fontWeight: "600",
              fontSize: "13px",
              padding: "9px 18px",
              borderRadius: "12px",
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              cursor: "pointer",
              boxShadow: "0 2px 8px rgba(0,122,255,0.25)"
            }}
          >
            <Plus size={16} />
            <span>Ajukan Izin</span>
          </button>
        </div>
      </div>

      {/* 2. Banner Kuota Izin Semester */}
      {(() => {
        const sisa = kuotaInfo.kuotaSisa;
        const terpakai = kuotaInfo.kuotaTerpakai;
        const maks = kuotaInfo.kuotaMaksimal;
        const pct = Math.round((terpakai / maks) * 100);
        const warna = sisa <= 1 ? "#ff3b30" : sisa <= 3 ? "#ff9500" : "#34c759";
        return (
          <div style={{
            backgroundColor: sisa <= 1 ? "#fff5f5" : sisa <= 3 ? "#fffbf0" : "#f0fff4",
            borderRadius: "16px",
            border: `1px solid ${sisa <= 1 ? "#ffcdd2" : sisa <= 3 ? "#ffe0a0" : "#b7ebc0"}`,
            padding: "16px 20px",
            display: "flex",
            alignItems: "center",
            gap: "16px",
            flexWrap: "wrap"
          }}>
            <div style={{ flex: "1 1 200px" }}>
              <div style={{ fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                KUOTA IZIN SEMESTER INI
              </div>
              <div style={{ fontSize: "15px", fontWeight: "600", color: "#1c1c1e" }}>
                <span style={{ color: warna, fontSize: "22px", fontWeight: "700" }}>{sisa}</span>
                <span style={{ color: "#8e8e93", fontSize: "13px" }}> / {maks} sisa</span>
                &nbsp;·&nbsp;
                <span style={{ color: "#8e8e93", fontSize: "13px" }}>{terpakai} terpakai</span>
              </div>
            </div>
            <div style={{ flex: "2 1 300px" }}>
              <div style={{ width: "100%", height: "8px", backgroundColor: "#e5e5ea", borderRadius: "9999px", overflow: "hidden" }}>
                <div style={{ width: `${pct}%`, height: "100%", backgroundColor: warna, borderRadius: "9999px", transition: "width 0.4s ease" }} />
              </div>
              <div style={{ fontSize: "12px", color: "#8e8e93", marginTop: "6px" }}>
                {sisa === 0 ? "⚠️ Kuota izin semester ini sudah habis. Hubungi fasilitator untuk klarifikasi." :
                 sisa <= 2 ? `⚠️ Hanya tersisa ${sisa} kuota izin. Gunakan dengan bijak.` :
                 `Kuota izin tersedia hingga akhir semester.`}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 3. Top Summary Stat Widgets (Murni Berdasarkan Data Riil Database - Tanpa Kuota) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
          gap: "14px"
        }}
      >
        {/* Card 1: Total Pengajuan */}
        <div
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "18px",
            padding: "20px 22px",
            border: "1px solid rgba(0,0,0,0.04)",
            boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between"
          }}
        >
          <div>
            <div style={{ fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              TOTAL PERMOHONAN
            </div>
            <div style={{ fontSize: "24px", fontWeight: "700", color: "#1c1c1e", marginTop: "6px", display: "flex", alignItems: "baseline", gap: "6px", letterSpacing: "-0.5px" }}>
              <span>{totalPengajuan}</span>
              <span style={{ fontSize: "12px", fontWeight: "500", color: "#8e8e93", letterSpacing: "normal" }}>Permohonan</span>
            </div>
            <div style={{ fontSize: "12px", color: "#8e8e93", marginTop: "4px" }}>
              {totalPengajuan > 0 ? "Total permohonan tercatat" : "Belum ada permohonan izin diajukan"}
            </div>
          </div>
          <div style={{ width: "100%", height: "4px", backgroundColor: "#f2f2f7", borderRadius: "9999px", marginTop: "16px", overflow: "hidden" }}>
            <div style={{ width: totalPengajuan > 0 ? "100%" : "0%", height: "100%", backgroundColor: "#007aff", borderRadius: "9999px" }} />
          </div>
        </div>

        {/* Card 2: Disetujui */}
        <div
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "18px",
            padding: "20px 22px",
            border: "1px solid rgba(0,0,0,0.04)",
            boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between"
          }}
        >
          <div>
            <div style={{ fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              DISETUJUI
            </div>
            <div style={{ fontSize: "24px", fontWeight: "700", color: "#34c759", marginTop: "6px", display: "flex", alignItems: "baseline", gap: "6px", letterSpacing: "-0.5px" }}>
              <span>{countDisetujui}</span>
              <span style={{ fontSize: "12px", fontWeight: "600", color: "#34c759", letterSpacing: "normal" }}>Sesi</span>
            </div>
            <div style={{ fontSize: "12px", color: "#8e8e93", marginTop: "4px" }}>
              {countDisetujui > 0 ? "Semua permohonan telah diverifikasi" : "Belum ada permohonan disetujui"}
            </div>
          </div>
          <div style={{ width: "100%", height: "4px", backgroundColor: "#f2f2f7", borderRadius: "9999px", marginTop: "16px", overflow: "hidden" }}>
            <div style={{ width: totalPengajuan > 0 ? `${Math.round((countDisetujui / totalPengajuan) * 100)}%` : "0%", height: "100%", backgroundColor: "#34c759", borderRadius: "9999px" }} />
          </div>
        </div>

        {/* Card 3: Menunggu Review */}
        <div
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "18px",
            padding: "20px 22px",
            border: "1px solid rgba(0,0,0,0.04)",
            boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between"
          }}
        >
          <div>
            <div style={{ fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              MENUNGGU REVIEW
            </div>
            <div style={{ fontSize: "24px", fontWeight: "700", color: "#ff9500", marginTop: "6px", display: "flex", alignItems: "baseline", gap: "6px", letterSpacing: "-0.5px" }}>
              <span>{countReview}</span>
              <span style={{ fontSize: "12px", fontWeight: "500", color: "#ff9500", letterSpacing: "normal" }}>Permohonan</span>
            </div>
            <div style={{ fontSize: "12px", color: "#8e8e93", marginTop: "4px" }}>
              {countReview > 0 ? "Sedang ditinjau oleh fasilitator" : "Tidak ada permohonan menunggu review"}
            </div>
          </div>
          <div style={{ width: "100%", height: "4px", backgroundColor: "#f2f2f7", borderRadius: "9999px", marginTop: "16px", overflow: "hidden" }}>
            <div style={{ width: totalPengajuan > 0 ? `${Math.round((countReview / totalPengajuan) * 100)}%` : "0%", height: "100%", backgroundColor: "#ff9500", borderRadius: "9999px" }} />
          </div>
        </div>

        {/* Card 4: Ditolak / Dibatalkan */}
        <div
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "18px",
            padding: "20px 22px",
            border: "1px solid rgba(0,0,0,0.04)",
            boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between"
          }}
        >
          <div>
            <div style={{ fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              DITOLAK / DIBATALKAN
            </div>
            <div style={{ fontSize: "24px", fontWeight: "700", color: countDitolak > 0 ? "#ff3b30" : "#1c1c1e", marginTop: "6px", display: "flex", alignItems: "baseline", gap: "6px", letterSpacing: "-0.5px" }}>
              <span>{countDitolak}</span>
              <span style={{ fontSize: "12px", fontWeight: "500", color: "#8e8e93", letterSpacing: "normal" }}>Permohonan</span>
            </div>
            <div style={{ fontSize: "12px", color: "#8e8e93", marginTop: "4px" }}>
              {countDitolak > 0 ? "Permohonan tidak disetujui" : "Tidak ada permohonan ditolak"}
            </div>
          </div>
          <div style={{ width: "100%", height: "4px", backgroundColor: "#f2f2f7", borderRadius: "9999px", marginTop: "16px", overflow: "hidden" }}>
            <div style={{ width: totalPengajuan > 0 ? `${Math.round((countDitolak / totalPengajuan) * 100)}%` : "0%", height: "100%", backgroundColor: "#ff3b30", borderRadius: "9999px" }} />
          </div>
        </div>
      </div>

      {/* 3. Main Card with Search, Filter & Table */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: "18px",
          padding: "22px",
          border: "1px solid rgba(0,0,0,0.04)",
          boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
          display: "flex",
          flexDirection: "column",
          gap: "16px"
        }}
      >
        {/* Controls Bar: Search & Category Filter */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px"
          }}
        >
          {/* Search Field */}
          <div style={{ position: "relative", minWidth: "260px", flex: 1 }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: "14px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "#8e8e93"
              }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari alasan izin atau dokumen..."
              style={{
                width: "100%",
                height: "38px",
                paddingLeft: "36px",
                paddingRight: "14px",
                borderRadius: "10px",
                border: "1px solid #e5e5ea",
                backgroundColor: "#f2f2f7",
                fontSize: "13px",
                color: "#1c1c1e",
                outline: "none",
                boxSizing: "border-box"
              }}
            />
          </div>

          {/* Segmented / Filter Dropdowns */}
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              style={{
                height: "38px",
                padding: "0 14px",
                borderRadius: "10px",
                border: "1px solid #e5e5ea",
                backgroundColor: "#ffffff",
                fontSize: "12.5px",
                fontWeight: "500",
                color: "#1c1c1e",
                outline: "none",
                cursor: "pointer"
              }}
            >
              <option value="Semua">Semua Kategori</option>
              <option value="Sakit">Sakit</option>
              <option value="Izin">Izin</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                height: "38px",
                padding: "0 14px",
                borderRadius: "10px",
                border: "1px solid #e5e5ea",
                backgroundColor: "#ffffff",
                fontSize: "12.5px",
                fontWeight: "500",
                color: "#1c1c1e",
                outline: "none",
                cursor: "pointer"
              }}
            >
              <option value="Semua">Semua Status</option>
              <option value="Menunggu">Menunggu Review</option>
              <option value="Disetujui">Disetujui</option>
              <option value="Ditolak">Ditolak</option>
            </select>
          </div>
        </div>

        {/* Clean iOS Table */}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #f2f2f7" }}>
                <th style={{ padding: "12px 14px", fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  KATEGORI
                </th>
                <th style={{ padding: "12px 14px", fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  TANGGAL
                </th>
                <th style={{ padding: "12px 14px", fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  WAKTU IZIN
                </th>
                <th style={{ padding: "12px 14px", fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  ALASAN / KETERANGAN
                </th>
                <th style={{ padding: "12px 14px", fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  BERKAS BUKTI
                </th>
                <th style={{ padding: "12px 14px", fontSize: "11px", fontWeight: "600", color: "#8e8e93", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  STATUS
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "48px 16px", color: "#8e8e93" }}>
                    <FileText size={36} style={{ margin: "0 auto 10px", color: "#c7c7cc" }} />
                    <div style={{ fontSize: "14px", fontWeight: "600", color: "#1c1c1e" }}>
                      Belum Ada Permohonan Izin
                    </div>
                    <div style={{ fontSize: "12px", marginTop: "4px", color: "#8e8e93" }}>
                      Klik "Ajukan Izin" di atas untuk membuat permohonan baru.
                    </div>
                  </td>
                </tr>
              ) : (
                filteredList.map((item) => (
                  <tr
                    key={item.id}
                    style={{
                      borderBottom: "1px solid #f2f2f7",
                      transition: "background-color 0.1s"
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f9fafb")}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    {/* Kategori Badge */}
                    <td style={{ padding: "14px" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "4px 10px",
                          borderRadius: "20px",
                          fontSize: "11.5px",
                          fontWeight: "600",
                          backgroundColor:
                            item.jenis === "Sakit"
                              ? "rgba(255, 59, 48, 0.1)"
                              : "rgba(0, 122, 255, 0.1)",
                          color: item.jenis === "Sakit" ? "#ff3b30" : "#007aff"
                        }}
                      >
                        {item.jenis}
                      </span>
                    </td>

                    {/* Tanggal */}
                    <td style={{ padding: "14px" }}>
                      <div style={{ fontSize: "13px", fontWeight: "600", color: "#1c1c1e" }}>
                        {item.rentang}
                      </div>
                    </td>

                    {/* Waktu Izin */}
                    <td style={{ padding: "14px" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          padding: "4px 10px",
                          borderRadius: "10px",
                          fontSize: "11.5px",
                          fontWeight: "600",
                          backgroundColor:
                            (item.waktuIzin || "").toLowerCase().includes("full") ||
                            (item.waktuIzin || "").toLowerCase().includes("seharian")
                              ? "rgba(88, 86, 214, 0.1)"
                              : "rgba(0, 122, 255, 0.1)",
                          color:
                            (item.waktuIzin || "").toLowerCase().includes("full") ||
                            (item.waktuIzin || "").toLowerCase().includes("seharian")
                              ? "#5856d6"
                              : "#007aff"
                        }}
                      >
                        <Clock size={12} />
                        {item.waktuIzin || "Seharian Full"}
                      </span>
                    </td>

                    {/* Alasan */}
                    <td style={{ padding: "14px" }}>
                      <div style={{ fontSize: "13px", fontWeight: "600", color: "#1c1c1e" }}>
                        {item.alasan}
                      </div>
                    </td>

                    {/* Dokumen Bukti */}
                    <td style={{ padding: "14px" }}>
                      {item.hasFile && item.dokumen ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              title: item.alasan,
                              rentang: item.rentang,
                              fileName: item.dokumen,
                              url:
                                item.dokumen.startsWith("http") ||
                                item.dokumen.startsWith("data:") ||
                                item.dokumen.startsWith("blob:")
                                  ? item.dokumen
                                  : `${API_BASE_URL}/uploads/${item.dokumen}`
                            })
                          }
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            color: "#007aff",
                            backgroundColor: "rgba(0, 122, 255, 0.08)",
                            border: "1px solid rgba(0, 122, 255, 0.2)",
                            borderRadius: "8px",
                            padding: "5px 10px",
                            fontSize: "12px",
                            fontWeight: "600",
                            cursor: "pointer"
                          }}
                          title="Klik untuk preview berkas"
                        >
                          <FileText size={14} />
                          <span>Preview Berkas</span>
                        </button>
                      ) : (
                        <span style={{ fontSize: "12px", color: "#94a3b8" }}>Tidak ada lampiran</span>
                      )}
                    </td>

                    {/* Status Pill */}
                    <td style={{ padding: "14px" }}>
                      {(() => {
                        const rawStatus = (item.status || "Menunggu").toLowerCase();
                        const isApproved = rawStatus.includes("setuju");
                        const isRejected = rawStatus.includes("tolak") || rawStatus.includes("batal");

                        const bg = isApproved
                          ? "rgba(52, 199, 89, 0.12)"
                          : isRejected
                          ? "rgba(255, 59, 48, 0.12)"
                          : "rgba(255, 149, 0, 0.12)";

                        const color = isApproved
                          ? "#34c759"
                          : isRejected
                          ? "#ff3b30"
                          : "#ff9500";

                        const label = isApproved
                          ? "Disetujui"
                          : isRejected
                          ? "Ditolak"
                          : "Menunggu Review";

                        return (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                              backgroundColor: bg,
                              color: color,
                              padding: "4px 10px",
                              borderRadius: "20px",
                              fontSize: "11.5px",
                              fontWeight: "600"
                            }}
                          >
                            {isApproved ? (
                              <CheckCircle2 size={13} color={color} />
                            ) : isRejected ? (
                              <X size={13} color={color} />
                            ) : (
                              <Clock size={13} color={color} />
                            )}
                            {label}
                          </span>
                        );
                      })()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. MODAL: Formulir Ajukan Izin Baru (iOS Sheet Style) */}
      {showModal && (
        <div
          className="mynava-modal-overlay"
          onClick={() => setShowModal(false)}
        >
          <div
            className="mynava-modal-card"
            style={{
              padding: "26px",
              maxWidth: "540px",
              display: "flex",
              flexDirection: "column",
              gap: "18px"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h3 style={{ fontSize: "18px", fontWeight: "700", color: "#0f172a", margin: 0 }}>
                  Pengajuan Izin Baru
                </h3>
                <p style={{ fontSize: "12.5px", color: "#64748b", margin: "4px 0 0 0" }}>
                  Lengkapi data permohonan izin untuk verifikasi fasilitator
                </p>
              </div>

              <button
                type="button"
                className="mynava-modal-close-btn"
                onClick={() => setShowModal(false)}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleFormSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              {/* Jenis Izin (iOS Segmented Choice) */}
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#475569", marginBottom: "8px" }}>
                  Kategori Izin
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  {/* Sakit Option */}
                  <div
                    onClick={() => setJenisIzin("sakit")}
                    style={{
                      border: jenisIzin === "sakit" ? "2px solid #ef4444" : "1px solid #e2e8f0",
                      backgroundColor: jenisIzin === "sakit" ? "#fef2f2" : "#ffffff",
                      borderRadius: "14px",
                      padding: "12px 14px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      transition: "all 0.15s ease"
                    }}
                  >
                    <div
                      style={{
                        width: "36px",
                        height: "36px",
                        borderRadius: "10px",
                        backgroundColor: "#fee2e2",
                        color: "#ef4444",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0
                      }}
                    >
                      <HeartPulse size={18} />
                    </div>
                    <div>
                      <div style={{ fontSize: "13.5px", fontWeight: "700", color: "#0f172a" }}>Sakit</div>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>Medis / Istirahat</div>
                    </div>
                  </div>

                  {/* Izin Option */}
                  <div
                    onClick={() => setJenisIzin("izin")}
                    style={{
                      border: jenisIzin === "izin" ? "2px solid #2563eb" : "1px solid #e2e8f0",
                      backgroundColor: jenisIzin === "izin" ? "#eff6ff" : "#ffffff",
                      borderRadius: "14px",
                      padding: "12px 14px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      transition: "all 0.15s ease"
                    }}
                  >
                    <div
                      style={{
                        width: "36px",
                        height: "36px",
                        borderRadius: "10px",
                        backgroundColor: "#dbeafe",
                        color: "#2563eb",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0
                      }}
                    >
                      <Briefcase size={18} />
                    </div>
                    <div>
                      <div style={{ fontSize: "13.5px", fontWeight: "700", color: "#0f172a" }}>Izin Keluar</div>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>Akademik / Keluarga</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tanggal */}
              <div className="mobile-stack-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#475569", marginBottom: "6px" }}>
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    required
                    min={todayStr}
                    value={startDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val && val < todayStr) {
                        showToast("Tidak bisa memilih tanggal sebelum hari ini.", "warning");
                        setStartDate(todayStr);
                        if (endDate < todayStr) setEndDate(todayStr);
                        return;
                      }
                      setStartDate(val);
                      if (endDate < val) setEndDate(val);
                    }}
                    style={{
                      width: "100%",
                      height: "40px",
                      padding: "0 12px",
                      borderRadius: "12px",
                      border: "1px solid #e2e8f0",
                      backgroundColor: "#f8fafc",
                      fontSize: "13px",
                      color: "#0f172a",
                      outline: "none",
                      boxSizing: "border-box"
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#475569", marginBottom: "6px" }}>
                    Tanggal Selesai
                  </label>
                  <input
                    type="date"
                    required
                    min={startDate || todayStr}
                    value={endDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      const minLimit = startDate || todayStr;
                      if (val && val < minLimit) {
                        showToast("Tanggal selesai tidak boleh sebelum tanggal mulai/hari ini.", "warning");
                        setEndDate(minLimit);
                        return;
                      }
                      setEndDate(val);
                    }}
                    style={{
                      width: "100%",
                      height: "40px",
                      padding: "0 12px",
                      borderRadius: "12px",
                      border: "1px solid #e2e8f0",
                      backgroundColor: "#f8fafc",
                      fontSize: "13px",
                      color: "#0f172a",
                      outline: "none",
                      boxSizing: "border-box"
                    }}
                  />
                </div>
              </div>

              {/* Waktu Izin (Seharian Full / Salah Satu Sesi) */}
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#475569", marginBottom: "8px" }}>
                  Waktu / Cakupan Sesi Izin
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
                  {[
                    { value: "Seharian Full", title: "Seharian Full", sub: "Subuh & Malam" },
                    { value: "Sesi Subuh (Pagi)", title: "Sesi Subuh", sub: "Pagi saja" },
                    { value: "Sesi Malam", title: "Sesi Malam", sub: "Maghrib & Isya" }
                  ].map((opt) => {
                    const active = waktuIzin === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setWaktuIzin(opt.value)}
                        style={{
                          border: active ? "2px solid #2563eb" : "1px solid #e2e8f0",
                          backgroundColor: active ? "#eff6ff" : "#ffffff",
                          borderRadius: "12px",
                          padding: "10px 8px",
                          cursor: "pointer",
                          textAlign: "center",
                          transition: "all 0.15s ease"
                        }}
                      >
                        <div style={{ fontSize: "12.5px", fontWeight: "700", color: active ? "#1d4ed8" : "#0f172a" }}>
                          {opt.title}
                        </div>
                        <div style={{ fontSize: "10.5px", color: active ? "#3b82f6" : "#64748b", marginTop: "2px" }}>
                          {opt.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Alasan */}
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#475569", marginBottom: "6px" }}>
                  Alasan & Keterangan
                </label>
                <textarea
                  rows={3}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Tuliskan keterangan detail alasan izin..."
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    backgroundColor: "#f8fafc",
                    fontSize: "13px",
                    color: "#0f172a",
                    outline: "none",
                    boxSizing: "border-box",
                    fontFamily: "inherit",
                    resize: "none"
                  }}
                />
              </div>

              {/* Upload Berkas Bukti */}
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#475569", marginBottom: "6px" }}>
                  Lampiran Dokumen Bukti (Opsional)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setSelectedRawFile(file);
                      setAttachedFile({
                        name: file.name,
                        size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`
                      });
                    }
                  }}
                />

                <div
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: "1.5px dashed #cbd5e1",
                    backgroundColor: "#f8fafc",
                    borderRadius: "14px",
                    padding: "14px",
                    textAlign: "center",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "4px",
                    color: "#2563eb",
                    fontSize: "12.5px",
                    fontWeight: "600"
                  }}
                >
                  <UploadCloud size={20} />
                  <span>Pilih berkas dari perangkat Anda</span>
                  <span style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "normal" }}>
                    PDF, JPG, PNG (Maks 5MB)
                  </span>
                </div>

                {attachedFile && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 12px",
                      borderRadius: "10px",
                      backgroundColor: "#ecfdf5",
                      border: "1px solid #a7f3d0",
                      marginTop: "8px",
                      fontSize: "12px",
                      gap: "8px"
                    }}
                  >
                    <span style={{ fontWeight: "600", color: "#065f46", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {attachedFile.name} ({attachedFile.size})
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                      {selectedRawFile && (
                        <button
                          type="button"
                          onClick={() => {
                            const blobUrl = URL.createObjectURL(selectedRawFile);
                            setPreviewDoc({
                              title: "Preview Lampiran Sebelum Dikirim",
                              rentang: `${startDate} s/d ${endDate}`,
                              fileName: selectedRawFile.name,
                              url: blobUrl,
                              isLocalBlob: true
                            });
                          }}
                          style={{
                            border: "1px solid #93c5fd",
                            backgroundColor: "#eff6ff",
                            color: "#2563eb",
                            borderRadius: "8px",
                            padding: "4px 10px",
                            fontSize: "11.5px",
                            fontWeight: "600",
                            cursor: "pointer"
                          }}
                        >
                          Preview
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAttachedFile(null);
                          setSelectedRawFile(null);
                        }}
                        style={{ border: "none", background: "none", cursor: "pointer", color: "#94a3b8" }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{
                    padding: "10px 18px",
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    backgroundColor: "#ffffff",
                    color: "#475569",
                    fontSize: "13px",
                    fontWeight: "600",
                    cursor: "pointer"
                  }}
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={isSubmittingForm}
                  style={{
                    padding: "10px 22px",
                    borderRadius: "12px",
                    border: "none",
                    backgroundColor: "#2563eb",
                    color: "#ffffff",
                    fontSize: "13px",
                    fontWeight: "600",
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(37,99,235,0.25)"
                  }}
                >
                  {isSubmittingForm ? "Mengirim..." : "Kirim Pengajuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. MODAL: Preview Berkas Perizinan */}
      {previewDoc && (
        <div
          className="mynava-modal-overlay"
          style={{ zIndex: 1300 }}
          onClick={() => {
            if (previewDoc.isLocalBlob && previewDoc.url) URL.revokeObjectURL(previewDoc.url);
            setPreviewDoc(null);
          }}
        >
          <div
            className="mynava-modal-card"
            style={{
              maxWidth: "600px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    backgroundColor: "#eff6ff",
                    color: "#007aff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center"
                  }}
                >
                  <FileText size={18} />
                </div>
                <div>
                  <h3 style={{ fontSize: "16.5px", fontWeight: "700", color: "#0f172a", margin: 0 }}>
                    Preview Berkas Perizinan
                  </h3>
                  <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                    {previewDoc.fileName} • {previewDoc.rentang}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="mynava-modal-close-btn"
                onClick={() => {
                  if (previewDoc.isLocalBlob && previewDoc.url) URL.revokeObjectURL(previewDoc.url);
                  setPreviewDoc(null);
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                borderRadius: "14px",
                border: "1px solid #e2e8f0",
                backgroundColor: "#f8fafc",
                padding: "16px",
                minHeight: "240px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "12px",
                overflow: "hidden"
              }}
            >
              {(() => {
                const fn = previewDoc.fileName || "";
                const url = previewDoc.url || "";
                const isImage =
                  /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(fn) ||
                  url.startsWith("data:image");
                const isPdf = /\.pdf$/i.test(fn);

                if (isImage) {
                  return (
                    <img
                      src={url}
                      alt={fn}
                      style={{
                        maxWidth: "100%",
                        maxHeight: "380px",
                        objectFit: "contain",
                        borderRadius: "10px",
                        border: "1px solid #e2e8f0"
                      }}
                    />
                  );
                }

                if (isPdf) {
                  return (
                    <iframe
                      src={url}
                      title={fn}
                      style={{
                        width: "100%",
                        height: "420px",
                        border: "none",
                        borderRadius: "10px",
                        backgroundColor: "#ffffff"
                      }}
                    />
                  );
                }

                return (
                  <div style={{ textAlign: "center", padding: "20px" }}>
                    <FileText size={36} color="#007aff" style={{ margin: "0 auto 10px" }} />
                    <div style={{ fontSize: "14px", fontWeight: "700", color: "#0f172a" }}>{fn}</div>
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px" }}>
                      Format file ini tidak mendukung pratinjau langsung di browser.
                    </div>
                  </div>
                );
              })()}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-start", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <a
                href={previewDoc.url}
                target="_blank"
                rel="noopener noreferrer"
                download={previewDoc.fileName}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  backgroundColor: "#eff6ff",
                  color: "#007aff",
                  border: "1px solid #bfdbfe",
                  padding: "8px 14px",
                  borderRadius: "10px",
                  fontSize: "12.5px",
                  fontWeight: "600",
                  textDecoration: "none"
                }}
              >
                <Download size={14} /> Unduh / Buka di Tab Baru
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
