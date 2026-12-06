import React, { useState, useEffect, useMemo } from "react";
import {
  Check,
  X,
  Search,
  RotateCcw,
  Clock,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon
} from "lucide-react";
import { getUsers, getPresensi, recordPresensi, getKamar, updatePresensiStatus } from "../../services/api";
import { showToast } from "../../utils/toast";
import { downloadExcelHtml, printOfficialDocument } from "../../utils/exportUtils";
import {
  checkPresensiSession,
  getPresensiRecordSessionKey,
  ASRAMA_LIST,
  calculateDistanceMeters
} from "../../utils/asramaConfig";
import { getTodayLocalISO } from "../../utils/dateUtils";

export default function PresensiLantaiPage({ user, sessionConfig, onOpenSessionModal }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [manualStatus, setManualStatus] = useState("Hadir");
  const [manualNote, setManualNote] = useState("");
  const [mahasiswaList, setMahasiswaList] = useState([]);
  const [rawPresensiList, setRawPresensiList] = useState([]);
  const [kamarList, setKamarList] = useState([]);
  const [loading, setLoading] = useState(true);

  // Date, Day-Box Strip, Session & Filter state
  const todayISO = useMemo(() => getTodayLocalISO(), []);
  const [selectedDate, setSelectedDate] = useState(() => getTodayLocalISO());
  const [dayRangeEndOffset, setDayRangeEndOffset] = useState(0); // 0 = 7 hari terakhir hingga hari ini
  const [filterSession, setFilterSession] = useState("semua"); // "semua" | "pagi" | "malam"
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("semua");
  const [filterFloor, setFilterFloor] = useState("semua");

  const getRecordDateKey = (p) => {
    const raw = p?.tanggal || p?.waktu;
    if (!raw) return "";
    if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
      return raw.trim();
    }
    const d = new Date(raw);
    if (isNaN(d.getTime())) return "";
    return getTodayLocalISO(d);
  };

  const getRecordSessionType = (p) => {
    const key = getPresensiRecordSessionKey(p, sessionConfig);
    return key === "Malam" ? "malam" : "pagi";
  };

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      try {
        const [users, presensi, kamars] = await Promise.all([
          getUsers(),
          getPresensi(),
          getKamar()
        ]);

        const dbKamars = Array.isArray(kamars) ? kamars : [];
        setKamarList(dbKamars);
        setRawPresensiList(Array.isArray(presensi) ? presensi : []);

        if (Array.isArray(users) && users.length > 0) {
          const list = users.filter(
            (u) =>
              u.role?.toLowerCase() === "penghuni" ||
              u.role?.toLowerCase() === "mahasiswa"
          );
          setMahasiswaList(list);
        } else {
          setMahasiswaList([]);
        }
      } catch (err) {
        console.warn("Gagal memuat presensi:", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // Bangun 7 kotak hari (default: 6 hari sebelumnya sampai hari ini)
  const dayBoxes = useMemo(() => {
    const boxes = [];
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    base.setDate(base.getDate() + dayRangeEndOffset);

    for (let i = 6; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      const iso = getTodayLocalISO(d);
      const dayRecords = rawPresensiList.filter((p) => {
        if (getRecordDateKey(p) !== iso) return false;
        if (filterSession === "semua") return true;
        return getRecordSessionType(p) === filterSession;
      });
      const hadirCount = dayRecords.filter((p) => p.status === "Hadir").length;

      boxes.push({
        iso,
        dayShort: d.toLocaleDateString("id-ID", { weekday: "short" }),
        dateNum: d.getDate(),
        monthShort: d.toLocaleDateString("id-ID", { month: "short" }),
        isToday: iso === todayISO,
        totalRecords: dayRecords.length,
        hadirCount
      });
    }
    return boxes;
  }, [rawPresensiList, dayRangeEndOffset, filterSession, todayISO, sessionConfig]);

  // Helper format radius untuk record presensi
  const formatRadius = (p) => {
    if (!p) return "—";
    if (p.latitude != null && p.longitude != null && (p.latitude !== 0 || p.longitude !== 0)) {
      const minDist = Math.min(
        ...ASRAMA_LIST.map((a) => calculateDistanceMeters(p.latitude, p.longitude, a.lat, a.lng))
      );
      return `${minDist} m`;
    }
    if (typeof p.keterangan === "string" && p.keterangan.toLowerCase().includes("manual")) {
      return "Verifikasi Fasil";
    }
    return "Area Asrama";
  };

  // Bentuk daftar presensi sesuai Tanggal (kotak hari / date picker) & Sesi (Pagi / Malam / Semua)
  const attendanceList = useMemo(() => {
    const recordsOnDate = rawPresensiList.filter((p) => getRecordDateKey(p) === selectedDate);

    const buildRow = (u, floor, record, fallbackSessionType) => {
      const sesiType = record ? getRecordSessionType(record) : fallbackSessionType;
      const sesiLabel =
        sesiType === "pagi"
          ? "Sesi Pagi"
          : sesiType === "malam"
          ? "Sesi Malam"
          : "Pagi / Malam";

      return {
        rowKey: `${u.idUser}-${record?.idPresensi || sesiType || "none"}`,
        idPresensi: record?.idPresensi || null,
        idUser: u.idUser,
        floor,
        room: u.nomorKamar || `B-${floor}01`,
        name: u.nama,
        nim: u.nim || "-",
        gender: u.jenisKelamin || "-",
        sesiType,
        sesiLabel,
        time: record?.waktu
          ? new Date(record.waktu).toLocaleTimeString("id-ID", {
              hour: "2-digit",
              minute: "2-digit"
            }) + " WIB"
          : "—",
        radius: formatRadius(record),
        status: record?.status || "Belum presensi",
        keterangan: record?.keterangan || "-"
      };
    };

    const rows = [];
    mahasiswaList.forEach((u) => {
      const kInfo = kamarList.find((k) => k.noKamar === u.nomorKamar);
      let floor = kInfo?.lantai;
      if (!floor && u.nomorKamar) {
        const match = u.nomorKamar.match(/-?([1-9])\d{2}/);
        if (match) floor = parseInt(match[1], 10);
      }
      floor = floor || 1;

      const userDateRecords = recordsOnDate.filter((p) => p.idUser === u.idUser);

      if (filterSession === "pagi") {
        const pagiRec = userDateRecords.find((p) => getRecordSessionType(p) === "pagi") || null;
        rows.push(buildRow(u, floor, pagiRec, "pagi"));
      } else if (filterSession === "malam") {
        const malamRec = userDateRecords.find((p) => getRecordSessionType(p) === "malam") || null;
        rows.push(buildRow(u, floor, malamRec, "malam"));
      } else {
        if (userDateRecords.length > 0) {
          userDateRecords.forEach((rec) => rows.push(buildRow(u, floor, rec, getRecordSessionType(rec))));
        } else {
          rows.push(buildRow(u, floor, null, "semua"));
        }
      }
    });

    return rows;
  }, [mahasiswaList, rawPresensiList, kamarList, selectedDate, filterSession, sessionConfig]);

  // Summary counts
  const countHadir = attendanceList.filter((a) => a.status === "Hadir").length;
  const countIzin = attendanceList.filter((a) => a.status === "Izin" || a.status === "Sakit").length;
  const countBelum = attendanceList.filter((a) => a.status === "Belum presensi").length;
  const countAlpha = attendanceList.filter((a) => a.status === "Alpha").length;

  // Unique floors for dropdown
  const uniqueFloors = useMemo(() => {
    const floorsFromList = attendanceList.map((a) => a.floor).filter(Boolean);
    const floorsFromKamar = kamarList.map((k) => k.lantai).filter(Boolean);
    const all = Array.from(new Set([...floorsFromList, ...floorsFromKamar]));
    if (all.length === 0) return [1, 2, 3];
    return all.sort((a, b) => a - b);
  }, [attendanceList, kamarList]);

  // Filtered List
  const filteredList = useMemo(() => {
    return attendanceList.filter((item) => {
      const query = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.nim.toLowerCase().includes(query) ||
        item.room.toLowerCase().includes(query);

      let matchesStatus = true;
      if (filterStatus !== "semua") {
        if (filterStatus === "hadir") {
          matchesStatus = item.status === "Hadir";
        } else if (filterStatus === "izin") {
          matchesStatus = item.status === "Izin" || item.status === "Sakit";
        } else if (filterStatus === "belum") {
          matchesStatus = item.status === "Belum presensi";
        } else if (filterStatus === "alpha") {
          matchesStatus = item.status === "Alpha";
        }
      }

      let matchesFloor = true;
      if (filterFloor !== "semua") {
        matchesFloor = String(item.floor) === String(filterFloor);
      }

      return matchesSearch && matchesStatus && matchesFloor;
    });
  }, [attendanceList, searchQuery, filterStatus, filterFloor]);

  const handleResetFilters = () => {
    setSearchQuery("");
    setFilterStatus("semua");
    setFilterFloor("semua");
    setFilterSession("semua");
    setSelectedDate(todayISO);
    setDayRangeEndOffset(0);
  };

  const handleExportExcel = () => {
    if (filteredList.length === 0) {
      showToast("Tidak ada data presensi lantai untuk diunduh.", "warning");
      return;
    }
    const headers = ["No", "Kamar", "Nama Penghuni", "NIM", "Jenis Kelamin", "Waktu Absen", "Radius", "Status Presensi", "Keterangan"];
    const rows = filteredList.map((item, idx) => [
      idx + 1,
      item.room,
      item.name,
      item.nim,
      item.gender,
      item.time,
      item.radius,
      item.status,
      item.keterangan
    ]);
    downloadExcelHtml(
      `Laporan_Presensi_Lantai_${new Date().toISOString().slice(0, 10)}.xls`,
      "LAPORAN PRESENSI LANTAI BINAAN ASRAMA",
      headers,
      rows,
      {
        subtitle: "Monitoring Kehadiran Mahasiswa Penghuni Lantai Asrama Universitas Andalas",
        metaInfo: [
          { label: "Unit Fasilitator", value: user?.nama || "Fasilitator Lantai Binaan Asrama Unand" },
          { label: "Ringkasan Kehadiran", value: `${countHadir} Hadir · ${countIzin} Izin/Sakit · ${countBelum} Belum Absen · ${countAlpha} Alpha` }
        ],
        signerName: user?.nama || "Fasilitator Lantai",
        signerRole: "Fasilitator Pendamping Asrama"
      }
    );
  };

  const handlePrintPDF = () => {
    if (filteredList.length === 0) {
      showToast("Tidak ada data presensi lantai untuk dicetak.", "warning");
      return;
    }
    const headers = ["Kamar", "Nama Penghuni", "NIM", "Waktu", "Status", "Keterangan"];
    const rows = filteredList.map((item) => [
      item.room,
      item.name,
      item.nim,
      item.time,
      item.status,
      item.keterangan
    ]);
    printOfficialDocument({
      title: "REKAPITULASI PRESENSI LANTAI BINAAN ASRAMA",
      subtitle: "Monitoring Kehadiran Mahasiswa Penghuni Lantai Asrama Universitas Andalas",
      metaInfo: [
        { label: "Unit Fasilitator", value: "Fasilitator Lantai Binaan Asrama Unand" },
        { label: "Ringkasan Kehadiran", value: `${countHadir} Hadir · ${countIzin} Izin/Sakit · ${countBelum} Belum Absen` },
        { label: "Tanggal Pencatatan", value: new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) }
      ],
      headers,
      rows,
      signerName: "Fasilitator Lantai",
      signerRole: "Fasilitator Pendamping Asrama"
    });
  };

  const handleOpenManual = (item) => {
    setSelectedStudent(item);
    setManualStatus("Hadir");
    setManualNote("");
    setModalOpen(true);
  };

  const handleSaveManual = async (e) => {
    e.preventDefault();
    if (!selectedStudent) return;

    const currentTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit"
    });

    if (selectedStudent.idUser) {
      const targetSessionKey =
        selectedStudent.sesiType === "malam" || filterSession === "malam"
          ? "Malam"
          : selectedStudent.sesiType === "pagi" || filterSession === "pagi"
          ? "Subuh"
          : undefined;
      const noteText = manualNote || "Verifikasi manual oleh Fasilitator";

      try {
        if (selectedStudent.idPresensi) {
          await updatePresensiStatus(selectedStudent.idPresensi, manualStatus, noteText);
          setRawPresensiList((prev) =>
            prev.map((p) =>
              p.idPresensi === selectedStudent.idPresensi
                ? { ...p, status: manualStatus, keterangan: noteText }
                : p
            )
          );
        } else {
          const res = await recordPresensi({
            idUser: selectedStudent.idUser,
            status: manualStatus,
            keterangan: noteText,
            sesi: targetSessionKey
          });
          const created = res?.presensi || {
            idPresensi: Date.now(),
            idUser: selectedStudent.idUser,
            tanggal: selectedDate,
            waktu: `${selectedDate}T${targetSessionKey === "Malam" ? "19:00:00" : "05:15:00"}`,
            status: manualStatus,
            sesi: targetSessionKey,
            keterangan: noteText
          };
          setRawPresensiList((prev) => [created, ...prev]);
        }
        showToast(`Status presensi ${selectedStudent.name} diubah ke "${manualStatus}"`, "success");
      } catch (err) {
        console.warn("Gagal menyimpan presensi manual:", err);
        showToast("Gagal menyimpan presensi. Coba lagi.", "error");
      }
    }

    setModalOpen(false);
  };

  const sessionInfo = checkPresensiSession(sessionConfig);

  const fontStack = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", system-ui, sans-serif';

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px", fontFamily: fontStack }}>
      {/* 1. Header Row (Keterangan deskripsi dihapus sesuai revisi) */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "16px"
        }}
      >
        <h1
          style={{
            fontSize: "26px",
            fontWeight: "700",
            color: "#1c1c1e",
            margin: 0,
            letterSpacing: "-0.5px"
          }}
        >
          Presensi
        </h1>

        {/* Attendance Counter on Right */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "18px",
            backgroundColor: "#ffffff",
            padding: "10px 22px",
            borderRadius: "16px",
            border: "1px solid rgba(0, 0, 0, 0.05)",
            boxShadow: "0 2px 8px rgba(0, 0, 0, 0.03)"
          }}
        >
          <div style={{ textAlign: "center", minWidth: "55px" }}>
            <div style={{ fontSize: "11px", color: "#8e8e93", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Hadir
            </div>
            <div style={{ fontSize: "20px", fontWeight: "700", color: "#34c759", marginTop: "2px" }}>
              {countHadir}
            </div>
          </div>
          <div style={{ width: "1px", height: "26px", backgroundColor: "#e5e5ea" }} />
          <div style={{ textAlign: "center", minWidth: "55px" }}>
            <div style={{ fontSize: "11px", color: "#8e8e93", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Izin/Sakit
            </div>
            <div style={{ fontSize: "20px", fontWeight: "700", color: "#007aff", marginTop: "2px" }}>
              {countIzin}
            </div>
          </div>
          <div style={{ width: "1px", height: "26px", backgroundColor: "#e5e5ea" }} />
          <div style={{ textAlign: "center", minWidth: "55px" }}>
            <div style={{ fontSize: "11px", color: "#8e8e93", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Belum
            </div>
            <div style={{ fontSize: "20px", fontWeight: "700", color: "#ff9500", marginTop: "2px" }}>
              {countBelum}
            </div>
          </div>
          <div style={{ width: "1px", height: "26px", backgroundColor: "#e5e5ea" }} />
          <div style={{ textAlign: "center", minWidth: "55px" }}>
            <div style={{ fontSize: "11px", color: "#8e8e93", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Alpha
            </div>
            <div style={{ fontSize: "20px", fontWeight: "700", color: "#ff3b30", marginTop: "2px" }}>
              {countAlpha}
            </div>
          </div>
        </div>
      </div>

      {/* Jadwal Sesi Banner */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          backgroundColor: "#ffffff",
          borderRadius: "16px",
          padding: "12px 20px",
          border: "1px solid rgba(0, 0, 0, 0.05)",
          boxShadow: "0 2px 8px rgba(0, 0, 0, 0.02)",
          gap: "12px",
          flexWrap: "wrap"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "10px",
              backgroundColor: "rgba(0, 122, 255, 0.1)",
              color: "#007aff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            <Clock size={18} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "13px", fontWeight: "700", color: "#1c1c1e" }}>
                Jadwal Sesi Presensi Aktif
              </span>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: "600",
                  padding: "2px 8px",
                  borderRadius: "10px",
                  backgroundColor: sessionInfo.isActive ? "#ecfdf5" : "#fef3c7",
                  color: sessionInfo.isActive ? "#059669" : "#b45309"
                }}
              >
                {sessionInfo.isActive ? `Sedang Dibuka: Sesi ${sessionInfo.session}` : "Di Luar Jam Sesi"}
              </span>
            </div>
            <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
              Sesi Subuh / Pagi:{" "}
              <strong style={{ color: "#007aff" }}>
                {sessionConfig?.subuhStart || "04:00"} - {sessionConfig?.subuhEnd || "06:00"} WIB
              </strong>
              {" • "}
              Sesi Malam (Magrib & Isya):{" "}
              <strong style={{ color: "#007aff" }}>
                {sessionConfig?.malamStart || "18:00"} - {sessionConfig?.malamEnd || "20:30"} WIB
              </strong>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenSessionModal && onOpenSessionModal()}
          style={{
            backgroundColor: "rgba(0, 122, 255, 0.08)",
            color: "#007aff",
            border: "1px solid rgba(0, 122, 255, 0.25)",
            borderRadius: "10px",
            padding: "8px 16px",
            fontSize: "12.5px",
            fontWeight: "600",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            transition: "all 0.15s ease"
          }}
        >
          <Clock size={14} />
          <span>Edit Jam Sesi</span>
        </button>
      </div>

      {/* Kotak Pemilihan Hari (Klik kotak hari untuk menampilkan data presensi pada hari tersebut) & Filter Sesi */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: "18px",
          border: "1px solid rgba(0, 0, 0, 0.05)",
          padding: "18px 20px",
          boxShadow: "0 2px 10px rgba(0, 0, 0, 0.03)",
          display: "flex",
          flexDirection: "column",
          gap: "14px"
        }}
      >
        {/* Bar Atas: Info Tanggal Aktif + Pilih Tanggal + Filter Sesi Pagi/Malam */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13.5px", fontWeight: "700", color: "#1c1c1e" }}>
              <Calendar size={16} color="#007aff" />
              <span>
                {new Date(`${selectedDate}T00:00:00`).toLocaleDateString("id-ID", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric"
                })}
              </span>
            </div>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  setSelectedDate(val);
                  const picked = new Date(`${val}T00:00:00`);
                  const todayD = new Date(`${todayISO}T00:00:00`);
                  const diffDays = Math.round((picked - todayD) / (1000 * 60 * 60 * 24));
                  if (diffDays <= 0 && (diffDays < dayRangeEndOffset - 6 || diffDays > dayRangeEndOffset)) {
                    setDayRangeEndOffset(Math.min(0, diffDays + 3));
                  }
                }
              }}
              aria-label="Filter berdasarkan tanggal"
              style={{
                padding: "6px 10px",
                borderRadius: "10px",
                border: "1px solid #e5e5ea",
                backgroundColor: "#f2f2f7",
                fontSize: "12.5px",
                fontWeight: "600",
                color: "#1c1c1e",
                cursor: "pointer",
                outline: "none",
                fontFamily: fontStack
              }}
            />

            {selectedDate !== todayISO && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(todayISO);
                  setDayRangeEndOffset(0);
                }}
                style={{
                  padding: "6px 10px",
                  borderRadius: "10px",
                  border: "1px solid rgba(0, 122, 255, 0.25)",
                  backgroundColor: "rgba(0, 122, 255, 0.08)",
                  color: "#007aff",
                  fontSize: "12px",
                  fontWeight: "600",
                  cursor: "pointer",
                  fontFamily: fontStack
                }}
              >
                Hari Ini
              </button>
            )}
          </div>

          {/* Filter Sesi Presensi (Semua / Pagi / Malam) */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "12.5px", fontWeight: "600", color: "#8e8e93" }}>Sesi:</span>
            <div
              style={{
                display: "inline-flex",
                backgroundColor: "#e5e5ea",
                padding: "3px",
                borderRadius: "11px",
                gap: "2px"
              }}
            >
              {[
                { key: "semua", label: "Semua Sesi", icon: null },
                { key: "pagi", label: "Pagi", icon: Sun },
                { key: "malam", label: "Malam", icon: Moon }
              ].map((tab) => {
                const active = filterSession === tab.key;
                const IconComp = tab.icon;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilterSession(tab.key)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      border: "none",
                      backgroundColor: active ? "#ffffff" : "transparent",
                      color: active ? "#1c1c1e" : "#64748b",
                      fontWeight: active ? "700" : "500",
                      fontSize: "12.5px",
                      padding: "6px 13px",
                      borderRadius: "8px",
                      cursor: "pointer",
                      boxShadow: active ? "0 1px 4px rgba(0,0,0,0.1)" : "none",
                      transition: "all 0.15s ease",
                      fontFamily: fontStack
                    }}
                  >
                    {IconComp && <IconComp size={13} color={active ? "#007aff" : "#64748b"} />}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Strip Kotak Per Hari */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button
            type="button"
            onClick={() => setDayRangeEndOffset((prev) => prev - 7)}
            title="7 hari sebelumnya"
            style={{
              width: "34px",
              height: "74px",
              borderRadius: "12px",
              border: "1px solid #e5e5ea",
              backgroundColor: "#f8fafc",
              color: "#475569",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0
            }}
          >
            <ChevronLeft size={16} />
          </button>

          <div
            style={{
              flex: 1,
              display: "grid",
              gridTemplateColumns: "repeat(7, minmax(84px, 1fr))",
              gap: "8px",
              overflowX: "auto"
            }}
          >
            {dayBoxes.map((day) => {
              const isSelected = selectedDate === day.iso;
              return (
                <button
                  key={day.iso}
                  type="button"
                  onClick={() => setSelectedDate(day.iso)}
                  style={{
                    border: isSelected ? "2px solid #007aff" : "1px solid #e5e5ea",
                    backgroundColor: isSelected ? "#007aff" : day.isToday ? "#f0f7ff" : "#fafafc",
                    color: isSelected ? "#ffffff" : "#1c1c1e",
                    borderRadius: "14px",
                    padding: "10px 8px",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "3px",
                    transition: "all 0.15s ease",
                    boxShadow: isSelected ? "0 4px 12px rgba(0, 122, 255, 0.28)" : "none",
                    fontFamily: fontStack
                  }}
                >
                  <span
                    style={{
                      fontSize: "10.5px",
                      fontWeight: "600",
                      textTransform: "uppercase",
                      color: isSelected ? "rgba(255,255,255,0.85)" : day.isToday ? "#007aff" : "#8e8e93"
                    }}
                  >
                    {day.isToday ? "Hari Ini" : day.dayShort}
                  </span>
                  <span style={{ fontSize: "17px", fontWeight: "700", lineHeight: 1.15 }}>
                    {day.dateNum} {day.monthShort}
                  </span>
                  <span
                    style={{
                      marginTop: "2px",
                      fontSize: "10.5px",
                      fontWeight: "600",
                      padding: "2px 7px",
                      borderRadius: "8px",
                      backgroundColor: isSelected
                        ? "rgba(255,255,255,0.2)"
                        : day.totalRecords > 0
                        ? "rgba(52, 199, 89, 0.14)"
                        : "rgba(142, 142, 147, 0.12)",
                      color: isSelected
                        ? "#ffffff"
                        : day.totalRecords > 0
                        ? "#15803d"
                        : "#8e8e93"
                    }}
                  >
                    {day.totalRecords > 0 ? `${day.hadirCount} Hadir` : "Kosong"}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={dayRangeEndOffset >= 0}
            onClick={() => setDayRangeEndOffset((prev) => Math.min(0, prev + 7))}
            title="7 hari berikutnya"
            style={{
              width: "34px",
              height: "74px",
              borderRadius: "12px",
              border: "1px solid #e5e5ea",
              backgroundColor: dayRangeEndOffset >= 0 ? "#f1f5f9" : "#f8fafc",
              color: dayRangeEndOffset >= 0 ? "#cbd5e1" : "#475569",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: dayRangeEndOffset >= 0 ? "not-allowed" : "pointer",
              flexShrink: 0
            }}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* 2. Filter & Search Toolbar (Filter Kamar diganti Lantai sesuai revisi) */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: "16px",
          border: "1px solid rgba(0, 0, 0, 0.05)",
          padding: "16px 20px",
          boxShadow: "0 2px 8px rgba(0, 0, 0, 0.03)",
          display: "flex",
          flexWrap: "wrap",
          gap: "14px",
          alignItems: "center",
          justifyContent: "space-between"
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", flex: "1 1 500px" }}>
          {/* Search Input */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              backgroundColor: "#f2f2f7",
              border: "1px solid #e5e5ea",
              borderRadius: "12px",
              padding: "8px 14px",
              flex: "1 1 240px",
              minWidth: "220px"
            }}
          >
            <Search size={16} color="#8e8e93" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama mahasiswa, NIM, atau nomor kamar..."
              style={{
                border: "none",
                background: "transparent",
                outline: "none",
                fontSize: "13.5px",
                width: "100%",
                color: "#1c1c1e",
                fontFamily: fontStack
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#8e8e93", padding: 0 }}
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Filter Status */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "13px", fontWeight: "500", color: "#8e8e93" }}>Status:</span>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              style={{
                padding: "8px 12px",
                borderRadius: "12px",
                border: "1px solid #e5e5ea",
                backgroundColor: "#f2f2f7",
                fontSize: "13px",
                color: "#1c1c1e",
                cursor: "pointer",
                outline: "none",
                fontFamily: fontStack
              }}
            >
              <option value="semua">Semua Status</option>
              <option value="hadir">Hadir</option>
              <option value="izin">Izin / Sakit</option>
              <option value="alpha">Alpha</option>
              <option value="belum">Belum Presensi</option>
            </select>
          </div>

          {/* Filter Lantai (Sesuai database gedung/kamar) */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "13px", fontWeight: "500", color: "#8e8e93" }}>Lantai:</span>
            <select
              value={filterFloor}
              onChange={(e) => setFilterFloor(e.target.value)}
              style={{
                padding: "8px 12px",
                borderRadius: "12px",
                border: "1px solid #e5e5ea",
                backgroundColor: "#f2f2f7",
                fontSize: "13px",
                color: "#1c1c1e",
                cursor: "pointer",
                outline: "none",
                fontFamily: fontStack
              }}
            >
              <option value="semua">Semua Lantai</option>
              {uniqueFloors.map((fl) => (
                <option key={fl} value={fl}>
                  Lantai {fl}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Counter & Reset Filter */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <span style={{ fontSize: "13px", color: "#8e8e93" }}>
            Menampilkan <strong style={{ color: "#1c1c1e" }}>{filteredList.length}</strong> dari {attendanceList.length} mahasiswa
          </span>
          {(searchQuery || filterStatus !== "semua" || filterFloor !== "semua" || filterSession !== "semua" || selectedDate !== todayISO) && (
            <button
              type="button"
              onClick={handleResetFilters}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                backgroundColor: "#f2f2f7",
                color: "#1c1c1e",
                border: "1px solid #e5e5ea",
                borderRadius: "10px",
                padding: "7px 12px",
                fontSize: "12.5px",
                fontWeight: "600",
                cursor: "pointer",
                fontFamily: fontStack
              }}
            >
              <RotateCcw size={13} /> Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* 3. Main Table Card */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: "18px",
          border: "1px solid rgba(0, 0, 0, 0.05)",
          boxShadow: "0 2px 10px rgba(0, 0, 0, 0.03)",
          overflow: "hidden"
        }}
      >
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13.5px" }}>
            <thead>
              <tr
                style={{
                  backgroundColor: "#fafafc",
                  borderBottom: "1px solid #e5e5ea",
                  color: "#8e8e93",
                  fontSize: "11.5px",
                  fontWeight: "600",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px"
                }}
              >
                <th style={{ padding: "16px 20px" }}>No</th>
                <th style={{ padding: "16px 20px" }}>Nama Mahasiswa</th>
                <th style={{ padding: "16px 20px" }}>NIM</th>
                <th style={{ padding: "16px 20px" }}>Lantai</th>
                <th style={{ padding: "16px 20px" }}>Kamar</th>
                <th style={{ padding: "16px 20px" }}>Waktu Presensi</th>
                <th style={{ padding: "16px 20px" }}>Sesi</th>
                <th style={{ padding: "16px 20px" }}>Jarak / Radius</th>
                <th style={{ padding: "16px 20px" }}>Status</th>
                <th style={{ padding: "16px 20px", textAlign: "right" }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: "center", padding: "48px 16px", color: "#8e8e93" }}>
                    <div style={{ fontSize: "15px", fontWeight: "600", color: "#1c1c1e" }}>
                      Tidak Ada Data Mahasiswa yang Cocok
                    </div>
                    <div style={{ fontSize: "13px", marginTop: "4px", color: "#8e8e93" }}>
                      {searchQuery || filterStatus !== "semua" || filterFloor !== "semua"
                        ? "Coba ubah kata kunci pencarian atau reset filter yang sedang aktif."
                        : "Belum ada mahasiswa asrama terdaftar di database."}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredList.map((row, index) => {
                  let badgeBg = "rgba(142, 142, 147, 0.12)";
                  let badgeColor = "#8e8e93";

                  if (row.status === "Hadir") {
                    badgeBg = "rgba(52, 199, 89, 0.12)";
                    badgeColor = "#34c759";
                  } else if (row.status === "Izin" || row.status === "Sakit") {
                    badgeBg = "rgba(0, 122, 255, 0.12)";
                    badgeColor = "#007aff";
                  } else if (row.status === "Alpha") {
                    badgeBg = "rgba(255, 59, 48, 0.12)";
                    badgeColor = "#ff3b30";
                  } else if (row.status === "Terlambat") {
                    badgeBg = "rgba(255, 59, 48, 0.08)";
                    badgeColor = "#c0392b";
                  } else if (row.status === "Belum presensi") {
                    badgeBg = "rgba(255, 149, 0, 0.12)";
                    badgeColor = "#ff9500";
                  }

                  return (
                    <tr
                      key={row.rowKey || row.idUser || index}
                      style={{
                        borderBottom: index === filteredList.length - 1 ? "none" : "1px solid #f2f2f7",
                        transition: "background-color 0.1s ease"
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f9f9fb")}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                    >
                      <td style={{ padding: "14px 20px", color: "#8e8e93", fontWeight: "600", fontSize: "12.5px" }}>
                        {index + 1}
                      </td>
                      <td style={{ padding: "14px 20px", fontWeight: "600", color: "#1c1c1e" }}>
                        {row.name}
                      </td>
                      <td style={{ padding: "14px 20px", color: "#8e8e93", fontSize: "12.5px" }}>
                        {row.nim}
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#1c1c1e",
                            backgroundColor: "#f2f2f7",
                            padding: "3px 8px",
                            borderRadius: "6px",
                            fontSize: "12px"
                          }}
                        >
                          Lantai {row.floor}
                        </span>
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#007aff",
                            backgroundColor: "rgba(0, 122, 255, 0.08)",
                            padding: "4px 8px",
                            borderRadius: "8px",
                            fontSize: "12px"
                          }}
                        >
                          {row.room}
                        </span>
                      </td>
                      <td style={{ padding: "14px 20px", color: "#8e8e93" }}>
                        {row.time}
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <span
                          style={{
                            fontWeight: "600",
                            fontSize: "11.5px",
                            padding: "3px 9px",
                            borderRadius: "8px",
                            backgroundColor:
                              row.sesiType === "pagi"
                                ? "rgba(245, 158, 11, 0.12)"
                                : row.sesiType === "malam"
                                ? "rgba(88, 86, 214, 0.12)"
                                : "#f2f2f7",
                            color:
                              row.sesiType === "pagi"
                                ? "#b45309"
                                : row.sesiType === "malam"
                                ? "#5856d6"
                                : "#8e8e93",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {row.sesiLabel}
                        </span>
                      </td>
                      <td style={{ padding: "14px 20px", color: "#8e8e93" }}>
                        {row.radius}
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <span
                          style={{
                            backgroundColor: badgeBg,
                            color: badgeColor,
                            fontSize: "12px",
                            fontWeight: "600",
                            padding: "4px 10px",
                            borderRadius: "12px",
                            display: "inline-block"
                          }}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td style={{ padding: "14px 20px", textAlign: "right" }}>
                        {row.status === "Belum presensi" ? (
                          <button
                            type="button"
                            onClick={() => handleOpenManual(row)}
                            style={{
                              backgroundColor: "#007aff",
                              color: "#ffffff",
                              border: "none",
                              borderRadius: "10px",
                              padding: "6px 14px",
                              fontSize: "12.5px",
                              fontWeight: "600",
                              cursor: "pointer",
                              transition: "all 0.15s ease",
                              boxShadow: "0 2px 6px rgba(0, 122, 255, 0.25)",
                              fontFamily: fontStack
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#0062cc")}
                            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#007aff")}
                          >
                            Catat manual
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenManual(row)}
                            style={{
                              backgroundColor: "transparent",
                              color: "#8e8e93",
                              border: "1px solid #e5e5ea",
                              borderRadius: "10px",
                              padding: "5px 12px",
                              fontSize: "12px",
                              fontWeight: "600",
                              cursor: "pointer",
                              fontFamily: fontStack
                            }}
                          >
                            Ubah
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Attendance Modal */}
      {modalOpen && selectedStudent && (
        <div
          className="mynava-modal-overlay"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="mynava-modal-card"
            style={{
              maxWidth: "460px",
              padding: "26px",
              fontFamily: fontStack
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: "700", color: "#1c1c1e", margin: 0 }}>
                Catat Presensi Manual
              </h2>
              <button
                type="button"
                className="mynava-modal-close-btn"
                onClick={() => setModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ backgroundColor: "#f2f2f7", padding: "12px 16px", borderRadius: "12px", marginBottom: "20px", border: "1px solid #e5e5ea" }}>
              <div style={{ fontSize: "14.5px", fontWeight: "700", color: "#1c1c1e" }}>
                {selectedStudent.name}
              </div>
              <div style={{ fontSize: "12.5px", color: "#8e8e93", marginTop: "2px" }}>
                NIM: {selectedStudent.nim} · Lantai {selectedStudent.floor} · Kamar: {selectedStudent.room}
              </div>
            </div>

            <form onSubmit={handleSaveManual} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#1c1c1e", marginBottom: "8px" }}>
                  Status Kehadiran
                </label>
                <div style={{ display: "flex", gap: "8px" }}>
                  {["Hadir", "Izin", "Sakit", "Alpha"].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setManualStatus(st)}
                      style={{
                        flex: 1,
                        padding: "9px",
                        borderRadius: "10px",
                        fontSize: "13px",
                        fontWeight: "600",
                        border: manualStatus === st ? "1.5px solid #007aff" : "1px solid #e5e5ea",
                        backgroundColor: manualStatus === st ? "rgba(0, 122, 255, 0.1)" : "#ffffff",
                        color: manualStatus === st ? "#007aff" : "#8e8e93",
                        cursor: "pointer",
                        fontFamily: fontStack,
                        transition: "all 0.15s ease"
                      }}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#1c1c1e", marginBottom: "8px" }}>
                  Keterangan / Alasan Manual
                </label>
                <textarea
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Contoh: Sudah berada di kamar, verifikasi langsung oleh fasilitator."
                  rows={3}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "12px",
                    border: "1px solid #e5e5ea",
                    fontSize: "13.5px",
                    fontFamily: fontStack,
                    resize: "none",
                    outline: "none",
                    backgroundColor: "#f2f2f7",
                    color: "#1c1c1e",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "10px" }}>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  style={{
                    padding: "9px 18px",
                    borderRadius: "10px",
                    fontSize: "13px",
                    fontWeight: "600",
                    backgroundColor: "#f2f2f7",
                    color: "#8e8e93",
                    border: "none",
                    cursor: "pointer",
                    fontFamily: fontStack
                  }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "9px 22px",
                    borderRadius: "10px",
                    fontSize: "13px",
                    fontWeight: "600",
                    backgroundColor: "#007aff",
                    color: "#ffffff",
                    border: "none",
                    cursor: "pointer",
                    fontFamily: fontStack,
                    boxShadow: "0 2px 8px rgba(0, 122, 255, 0.3)"
                  }}
                >
                  Simpan Presensi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
