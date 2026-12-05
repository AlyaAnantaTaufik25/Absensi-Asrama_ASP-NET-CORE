import React, { useState, useEffect } from "react";
import { Plus, UserPlus, Clock, CheckCircle, X, Check, LogOut, Moon } from "lucide-react";
import {
  getKeluarMasuk,
  createKeluarMasuk,
  returnKeluarMasuk,
  getBukuTamu,
  createBukuTamu,
  updateBukuTamuStatus,
  getUsers
} from "../../services/api";
import { showToast } from "../../utils/toast";
import { getCurrentTimeLocalHHMM, getTodayLocalISO, isPastTimeForDate } from "../../utils/dateUtils";

export default function KeluarMasukPage() {
  const [subTab, setSubTab] = useState("keluar-masuk"); // "keluar-masuk" | "buku-tamu"

  // Keluar-masuk malam records
  const [nightLogs, setNightLogs] = useState([]);

  // Buku tamu records
  const [guestLogs, setGuestLogs] = useState([]);
  const [residentOptions, setResidentOptions] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modals
  const [guestModalOpen, setGuestModalOpen] = useState(false);
  const [nightModalOpen, setNightModalOpen] = useState(false);

  const [newGuest, setNewGuest] = useState({
    guestName: "",
    relation: "",
    residentName: "",
    nimMahasiswa: "",
    kamar: "",
    notes: ""
  });

  const [newNightLog, setNewNightLog] = useState({
    namaSantri: "",
    nim: "",
    kamar: "",
    alasan: "Keperluan mendesak / kegiatan kampus",
    jamKeluar: ""
  });

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      try {
        const [kmList, guestList, usersList] = await Promise.all([
          getKeluarMasuk(),
          getBukuTamu(),
          getUsers()
        ]);
        const residents = Array.isArray(usersList)
          ? usersList.filter(
              (u) =>
                u.role?.toLowerCase() === "penghuni" ||
                u.role?.toLowerCase() === "mahasiswa"
            )
          : [];
        setResidentOptions(residents);

        if (Array.isArray(kmList)) {
          setNightLogs(
            kmList.map((item) => {
              const matchedUser = residents.find(
                (r) =>
                  (item.nim && r.nim === item.nim) ||
                  (item.namaSantri && r.nama?.toLowerCase() === item.namaSantri?.toLowerCase())
              );
              return {
                id: item.idLog,
                name: item.namaSantri,
                nim: item.nim || matchedUser?.nim || "-",
                room: item.kamar || matchedUser?.nomorKamar || "-",
                reason: item.alasan,
                timeOut: item.jamKeluar,
                timeIn: item.jamKembali || "—",
                status: item.status === "Sudah kembali" ? "Sudah kembali" : "Di luar"
              };
            })
          );
        }
        if (Array.isArray(guestList)) {
          setGuestLogs(
            guestList.map((item) => {
              const matchedUser = residents.find(
                (r) =>
                  (item.nimMahasiswa && r.nim === item.nimMahasiswa) ||
                  (item.namaPenghuni && r.nama?.toLowerCase() === item.namaPenghuni?.toLowerCase())
              );
              return {
                id: item.idTamu,
                code: `TM-${String(item.idTamu).padStart(3, "0")}`,
                guestName: item.namaTamu,
                relation: item.relasi || "Teman",
                residentName: item.namaPenghuni || "Mahasiswa Asrama",
                nimMahasiswa: item.nimMahasiswa || matchedUser?.nim || "-",
                kamar: item.kamar || matchedUser?.nomorKamar || "-",
                timeIn: item.waktuMasuk || "—",
                timeOut: item.waktuKeluar || "—",
                status: item.status || "Sedang berkunjung",
                notes: item.catatan || "Kunjungan"
              };
            })
          );
        }
      } catch (err) {
        console.warn("Gagal memuat keluar-masuk / buku tamu:", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handleMarkReturned = async (id) => {
    const currentTime = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + " WIB";
    setNightLogs((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
            ...item,
            timeIn: currentTime,
            status: "Sudah kembali"
          }
          : item
      )
    );
    try {
      await returnKeluarMasuk(id);
    } catch (err) {
      console.warn("Gagal update status kembali ke backend:", err);
    }
  };

  const handleAddNightLog = async (e) => {
    e.preventDefault();
    if (!newNightLog.namaSantri.trim()) return;
    if (!newNightLog.nim.trim() || !newNightLog.kamar.trim()) {
      showToast("NIM dan Nomor Kamar mahasiswa wajib diisi.", "warning");
      return;
    }

    if (newNightLog.jamKeluar && isPastTimeForDate(getTodayLocalISO(), newNightLog.jamKeluar)) {
      showToast("Jam keluar tidak boleh menggunakan waktu yang sudah berlalu.", "warning");
      return;
    }

    const currentTime = newNightLog.jamKeluar
      ? `${newNightLog.jamKeluar} WIB`
      : new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + " WIB";

    const payload = {
      namaSantri: newNightLog.namaSantri.trim(),
      nim: newNightLog.nim.trim(),
      kamar: newNightLog.kamar.trim(),
      alasan: newNightLog.alasan,
      jamKeluar: currentTime
    };

    try {
      const res = await createKeluarMasuk(payload);
      const newId = res?.idLog || Date.now();
      setNightLogs((prev) => [
        {
          id: newId,
          name: payload.namaSantri,
          nim: payload.nim,
          room: payload.kamar,
          reason: payload.alasan,
          timeOut: currentTime,
          timeIn: "—",
          status: "Di luar"
        },
        ...prev
      ]);
      showToast("Catatan keluar-masuk malam berhasil disimpan.", "success");
    } catch (err) {
      console.warn("Gagal simpan keluar masuk:", err);
      showToast("Gagal menyimpan catatan keluar masuk.", "error");
    }

    setNewNightLog({
      namaSantri: "",
      nim: "",
      kamar: "",
      alasan: "Keperluan mendesak / kegiatan kampus",
      jamKeluar: ""
    });
    setNightModalOpen(false);
  };

  const handleAddGuest = async (e) => {
    e.preventDefault();
    if (!newGuest.guestName.trim()) return;

    const currentTime = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + " WIB";

    const payload = {
      namaTamu: newGuest.guestName.trim(),
      relasi: newGuest.relation || "Teman",
      namaPenghuni: newGuest.residentName.trim(),
      nimMahasiswa: newGuest.nimMahasiswa.trim(),
      kamar: newGuest.kamar.trim(),
      waktuMasuk: currentTime,
      catatan: newGuest.notes || "Kunjungan"
    };

    try {
      const res = await createBukuTamu(payload);
      const newId = res?.idTamu || Date.now();
      setGuestLogs((prev) => [
        {
          id: newId,
          code: `TM-${String(newId).padStart(3, "0")}`,
          guestName: payload.namaTamu,
          relation: payload.relasi,
          residentName: payload.namaPenghuni,
          nimMahasiswa: payload.nimMahasiswa || "-",
          kamar: payload.kamar || "-",
          timeIn: currentTime,
          timeOut: "—",
          status: "Sedang berkunjung",
          notes: payload.catatan
        },
        ...prev
      ]);
      showToast("Data tamu masuk berhasil dicatat.", "success");
    } catch (err) {
      console.warn("Gagal simpan buku tamu:", err);
      showToast("Gagal menyimpan data buku tamu.", "error");
    }

    setNewGuest({
      guestName: "",
      relation: "",
      residentName: "",
      nimMahasiswa: "",
      kamar: "",
      notes: ""
    });
    setGuestModalOpen(false);
  };

  const handleUpdateGuestStatus = async (idTamu, nextStatus) => {
    const nowTime = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + " WIB";
    setGuestLogs((prev) =>
      prev.map((item) =>
        item.id === idTamu
          ? {
              ...item,
              status: nextStatus,
              timeOut:
                nextStatus === "Selesai berkunjung"
                  ? item.timeOut && item.timeOut !== "—"
                    ? item.timeOut
                    : nowTime
                  : nextStatus === "Sedang berkunjung"
                  ? "—"
                  : item.timeOut
            }
          : item
      )
    );
    try {
      await updateBukuTamuStatus(idTamu, nextStatus);
      showToast(`Status tamu diperbarui menjadi "${nextStatus}".`, "success");
    } catch (err) {
      console.warn("Gagal ubah status buku tamu:", err);
    }
  };

  const fontStack = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", system-ui, sans-serif';

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px", fontFamily: fontStack }}>
      {/* 1. Header & Sub-tabs */}
      <div>
        <h1 style={{ fontSize: "26px", fontWeight: "700", color: "#1c1c1e", margin: "0 0 6px 0", letterSpacing: "-0.5px" }}>
          Keluar-Masuk & Buku Tamu
        </h1>
        <p style={{ margin: 0, fontSize: "14px", color: "#8e8e93" }}>
          Gerbang ditutup pukul 22:00 WIB. Jam kunjungan tamu 08:00 - 21:00 WIB, tanpa menginap.
        </p>

        {/* Apple HIG Segmented Control Switcher */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "20px", flexWrap: "wrap", gap: "12px" }}>
          <div
            style={{
              display: "inline-flex",
              backgroundColor: "#e5e5ea",
              padding: "3px",
              borderRadius: "12px",
              gap: "2px"
            }}
          >
            <button
              type="button"
              onClick={() => setSubTab("keluar-masuk")}
              style={{
                padding: "7px 18px",
                borderRadius: "10px",
                fontSize: "13px",
                fontWeight: "600",
                border: "none",
                cursor: "pointer",
                backgroundColor: subTab === "keluar-masuk" ? "#ffffff" : "transparent",
                color: subTab === "keluar-masuk" ? "#1c1c1e" : "#8e8e93",
                boxShadow: subTab === "keluar-masuk" ? "0 2px 6px rgba(0, 0, 0, 0.08)" : "none",
                transition: "all 0.15s ease",
                fontFamily: fontStack
              }}
            >
              Keluar-Masuk Malam
            </button>
            <button
              type="button"
              onClick={() => setSubTab("buku-tamu")}
              style={{
                padding: "7px 18px",
                borderRadius: "10px",
                fontSize: "13px",
                fontWeight: "600",
                border: "none",
                cursor: "pointer",
                backgroundColor: subTab === "buku-tamu" ? "#ffffff" : "transparent",
                color: subTab === "buku-tamu" ? "#1c1c1e" : "#8e8e93",
                boxShadow: subTab === "buku-tamu" ? "0 2px 6px rgba(0, 0, 0, 0.08)" : "none",
                transition: "all 0.15s ease",
                fontFamily: fontStack
              }}
            >
              Buku Tamu
            </button>
          </div>

          {subTab === "keluar-masuk" && (
            <button
              type="button"
              onClick={() => setNightModalOpen(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                backgroundColor: "#007aff",
                color: "#ffffff",
                border: "none",
                borderRadius: "10px",
                padding: "8px 16px",
                fontSize: "13px",
                fontWeight: "600",
                cursor: "pointer",
                boxShadow: "0 2px 8px rgba(0, 122, 255, 0.25)",
                fontFamily: fontStack
              }}
            >
              <Moon size={15} />
              Catat Keluar Malam
            </button>
          )}

          {subTab === "buku-tamu" && (
            <button
              type="button"
              onClick={() => setGuestModalOpen(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                backgroundColor: "#007aff",
                color: "#ffffff",
                border: "none",
                borderRadius: "10px",
                padding: "8px 16px",
                fontSize: "13px",
                fontWeight: "600",
                cursor: "pointer",
                boxShadow: "0 2px 8px rgba(0, 122, 255, 0.25)",
                fontFamily: fontStack
              }}
            >
              <UserPlus size={15} />
              Catat Tamu
            </button>
          )}
        </div>
      </div>

      {/* 2. Main Table Card */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: "18px",
          border: "1px solid rgba(0, 0, 0, 0.05)",
          boxShadow: "0 2px 10px rgba(0, 0, 0, 0.03)",
          overflow: "hidden"
        }}
      >
        {subTab === "keluar-masuk" ? (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13.5px" }}>
              <thead>
                <tr style={{ backgroundColor: "#fafafc", borderBottom: "1px solid #e5e5ea", color: "#8e8e93", fontSize: "11.5px", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  <th style={{ padding: "16px 20px" }}>Penghuni</th>
                  <th style={{ padding: "16px 20px" }}>NIM</th>
                  <th style={{ padding: "16px 20px" }}>No. Kamar</th>
                  <th style={{ padding: "16px 20px" }}>Keperluan</th>
                  <th style={{ padding: "16px 20px" }}>Keluar</th>
                  <th style={{ padding: "16px 20px" }}>Kembali</th>
                  <th style={{ padding: "16px 20px" }}>Status</th>
                  <th style={{ padding: "16px 20px", textAlign: "right" }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {nightLogs.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: "48px 16px", color: "#8e8e93", fontSize: "13.5px" }}>
                      Belum ada catatan keluar-masuk malam tercatat.
                    </td>
                  </tr>
                ) : (
                  nightLogs.map((row, index) => {
                    const isOut = row.status === "Di luar";
                    return (
                      <tr
                        key={row.id}
                        style={{
                          borderBottom: index === nightLogs.length - 1 ? "none" : "1px solid #f2f2f7",
                          transition: "background-color 0.1s ease"
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f9f9fb")}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                      >
                        <td style={{ padding: "14px 20px" }}>
                          <div style={{ fontWeight: "600", color: "#1c1c1e" }}>{row.name}</div>
                        </td>
                        <td style={{ padding: "14px 20px", color: "#475569", fontWeight: "500" }}>
                          {row.nim || "-"}
                        </td>
                        <td style={{ padding: "14px 20px" }}>
                          <span style={{ fontWeight: "600", color: "#007aff", backgroundColor: "rgba(0, 122, 255, 0.08)", padding: "3px 9px", borderRadius: "8px", fontSize: "12px" }}>
                            {row.room || "-"}
                          </span>
                        </td>
                        <td style={{ padding: "14px 20px", color: "#1c1c1e", fontWeight: "500" }}>
                          {row.reason || "-"}
                        </td>
                        <td style={{ padding: "14px 20px", color: "#8e8e93" }}>
                          {row.timeOut}
                        </td>
                        <td style={{ padding: "14px 20px", color: "#8e8e93" }}>
                          {row.timeIn}
                        </td>
                        <td style={{ padding: "14px 20px" }}>
                          <span
                            style={{
                              backgroundColor: isOut ? "rgba(255, 149, 0, 0.12)" : "rgba(52, 199, 89, 0.12)",
                              color: isOut ? "#ff9500" : "#34c759",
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
                          {isOut && (
                            <button
                              type="button"
                              onClick={() => handleMarkReturned(row.id)}
                              style={{
                                backgroundColor: "rgba(0, 122, 255, 0.08)",
                                color: "#007aff",
                                border: "1px solid rgba(0, 122, 255, 0.2)",
                                borderRadius: "8px",
                                padding: "6px 14px",
                                fontSize: "12px",
                                fontWeight: "600",
                                cursor: "pointer",
                                transition: "all 0.15s ease",
                                fontFamily: fontStack
                              }}
                            >
                              Catat kembali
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
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13.5px" }}>
              <thead>
                <tr style={{ backgroundColor: "#fafafc", borderBottom: "1px solid #e5e5ea", color: "#8e8e93", fontSize: "11.5px", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  <th style={{ padding: "16px 20px" }}>ID Tamu</th>
                  <th style={{ padding: "16px 20px" }}>Nama Tamu</th>
                  <th style={{ padding: "16px 20px" }}>Hubungan</th>
                  <th style={{ padding: "16px 20px" }}>Mahasiswa Dikunjungi</th>
                  <th style={{ padding: "16px 20px" }}>NIM & Kamar</th>
                  <th style={{ padding: "16px 20px" }}>Masuk</th>
                  <th style={{ padding: "16px 20px" }}>Keluar</th>
                  <th style={{ padding: "16px 20px" }}>Status (Ubah)</th>
                </tr>
              </thead>
              <tbody>
                {guestLogs.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: "48px 16px", color: "#8e8e93", fontSize: "13.5px" }}>
                      Belum ada catatan buku tamu tercatat hari ini.
                    </td>
                  </tr>
                ) : (
                  guestLogs.map((row, index) => (
                    <tr
                      key={row.id}
                      style={{
                        borderBottom: index === guestLogs.length - 1 ? "none" : "1px solid #f2f2f7",
                        transition: "background-color 0.1s ease"
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f9f9fb")}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                    >
                      <td style={{ padding: "14px 20px" }}>
                        <span style={{ fontWeight: "600", color: "#007aff", backgroundColor: "rgba(0, 122, 255, 0.08)", padding: "3px 8px", borderRadius: "6px", fontSize: "12px" }}>
                          {row.code}
                        </span>
                      </td>
                      <td style={{ padding: "14px 20px", fontWeight: "600", color: "#1c1c1e" }}>
                        {row.guestName}
                      </td>
                      <td style={{ padding: "14px 20px", color: "#8e8e93" }}>
                        {row.relation}
                      </td>
                      <td style={{ padding: "14px 20px", color: "#1c1c1e", fontWeight: "500" }}>
                        {row.residentName}
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <div style={{ fontSize: "12.5px", fontWeight: "600", color: "#1c1c1e" }}>
                          NIM: {row.nimMahasiswa || "-"}
                        </div>
                        <div style={{ fontSize: "11.5px", color: "#64748b" }}>
                          Kamar: {row.kamar || "-"}
                        </div>
                      </td>
                      <td style={{ padding: "14px 20px", color: "#8e8e93" }}>
                        {row.timeIn}
                      </td>
                      <td style={{ padding: "14px 20px", color: "#8e8e93" }}>
                        {row.timeOut}
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <select
                          value={row.status}
                          onChange={(e) => handleUpdateGuestStatus(row.id, e.target.value)}
                          style={{
                            backgroundColor:
                              row.status === "Sedang berkunjung"
                                ? "rgba(0, 122, 255, 0.1)"
                                : row.status === "Selesai berkunjung"
                                ? "rgba(52, 199, 89, 0.12)"
                                : "rgba(255, 59, 48, 0.1)",
                            color:
                              row.status === "Sedang berkunjung"
                                ? "#007aff"
                                : row.status === "Selesai berkunjung"
                                ? "#15803d"
                                : "#dc2626",
                            fontSize: "12px",
                            fontWeight: "600",
                            padding: "6px 10px",
                            borderRadius: "10px",
                            border: "1px solid rgba(0,0,0,0.08)",
                            cursor: "pointer",
                            outline: "none",
                            fontFamily: fontStack
                          }}
                        >
                          <option value="Sedang berkunjung">Sedang berkunjung</option>
                          <option value="Selesai berkunjung">Selesai berkunjung</option>
                          <option value="Dibatalkan">Dibatalkan</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Guest Modal */}
      {guestModalOpen && (
        <div
          className="mynava-modal-overlay"
          onClick={() => setGuestModalOpen(false)}
        >
          <div
            className="mynava-modal-card"
            style={{
              maxWidth: "480px",
              padding: "26px",
              fontFamily: fontStack
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: "700", color: "#1c1c1e", margin: 0 }}>
                Catat Tamu Masuk
              </h2>
              <button
                type="button"
                className="mynava-modal-close-btn"
                onClick={() => setGuestModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleAddGuest} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                  Nama Lengkap Tamu
                </label>
                <input
                  type="text"
                  required
                  value={newGuest.guestName}
                  onChange={(e) => setNewGuest({ ...newGuest, guestName: e.target.value })}
                  placeholder="Contoh: Hendra Kurniawan"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "12px",
                    border: "1px solid #e5e5ea",
                    fontSize: "13.5px",
                    fontFamily: fontStack,
                    outline: "none",
                    backgroundColor: "#f2f2f7",
                    color: "#1c1c1e",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                  Hubungan
                </label>
                <input
                  type="text"
                  value={newGuest.relation}
                  onChange={(e) => setNewGuest({ ...newGuest, relation: e.target.value })}
                  placeholder="Contoh: Orang Tua / Teman Kuliah"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "12px",
                    border: "1px solid #e5e5ea",
                    fontSize: "13.5px",
                    fontFamily: fontStack,
                    outline: "none",
                    backgroundColor: "#f2f2f7",
                    color: "#1c1c1e",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              {residentOptions.length > 0 && (
                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                    Pilih Mahasiswa yang Dikunjungi (Opsional)
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      const sel = residentOptions.find((r) => String(r.idUser) === e.target.value);
                      if (sel) {
                        setNewGuest((prev) => ({
                          ...prev,
                          residentName: sel.nama || "",
                          nimMahasiswa: sel.nim || "",
                          kamar: sel.nomorKamar || ""
                        }));
                      }
                    }}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: "12px",
                      border: "1px solid #e5e5ea",
                      fontSize: "13.5px",
                      fontFamily: fontStack,
                      outline: "none",
                      backgroundColor: "#f8fafc",
                      color: "#1c1c1e",
                      boxSizing: "border-box"
                    }}
                  >
                    <option value="">-- Pilih cepat dari daftar penghuni --</option>
                    {residentOptions.map((r) => (
                      <option key={r.idUser} value={r.idUser}>
                        {r.nama} ({r.nim}) — Kamar {r.nomorKamar || "-"}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="mobile-stack-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                    NIM Mahasiswa
                  </label>
                  <input
                    type="text"
                    value={newGuest.nimMahasiswa}
                    onChange={(e) => setNewGuest({ ...newGuest, nimMahasiswa: e.target.value })}
                    placeholder="Contoh: 2311523005"
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: "12px",
                      border: "1px solid #e5e5ea",
                      fontSize: "13.5px",
                      fontFamily: fontStack,
                      outline: "none",
                      backgroundColor: "#f2f2f7",
                      color: "#1c1c1e",
                      boxSizing: "border-box"
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                    No. Kamar
                  </label>
                  <input
                    type="text"
                    value={newGuest.kamar}
                    onChange={(e) => setNewGuest({ ...newGuest, kamar: e.target.value })}
                    placeholder="Contoh: HJ-302"
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: "12px",
                      border: "1px solid #e5e5ea",
                      fontSize: "13.5px",
                      fontFamily: fontStack,
                      outline: "none",
                      backgroundColor: "#f2f2f7",
                      color: "#1c1c1e",
                      boxSizing: "border-box"
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                  Nama Mahasiswa yang Dikunjungi
                </label>
                <input
                  type="text"
                  required
                  value={newGuest.residentName}
                  onChange={(e) => setNewGuest({ ...newGuest, residentName: e.target.value })}
                  placeholder="Contoh: Alya Ananta"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "12px",
                    border: "1px solid #e5e5ea",
                    fontSize: "13.5px",
                    fontFamily: fontStack,
                    outline: "none",
                    backgroundColor: "#f2f2f7",
                    color: "#1c1c1e",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                  Keperluan / Catatan
                </label>
                <textarea
                  value={newGuest.notes}
                  onChange={(e) => setNewGuest({ ...newGuest, notes: e.target.value })}
                  placeholder="Keterangan keperluan kunjungan..."
                  rows={2}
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
                  onClick={() => setGuestModalOpen(false)}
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
                  Simpan Data
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Night Exit Modal */}
      {nightModalOpen && (
        <div
          className="mynava-modal-overlay"
          onClick={() => setNightModalOpen(false)}
        >
          <div
            className="mynava-modal-card"
            style={{
              padding: "28px",
              maxWidth: "460px",
              fontFamily: fontStack
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Moon size={18} color="#007aff" />
                <h3 style={{ margin: 0, fontSize: "17px", fontWeight: "700", color: "#1c1c1e" }}>
                  Catat Keluar-Masuk Malam
                </h3>
              </div>
              <button
                type="button"
                className="mynava-modal-close-btn"
                onClick={() => setNightModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleAddNightLog} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {residentOptions.length > 0 && (
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                    Pilih Mahasiswa (Otomatis Isi NIM & Kamar)
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      const sel = residentOptions.find((r) => String(r.idUser) === e.target.value);
                      if (sel) {
                        setNewNightLog((prev) => ({
                          ...prev,
                          namaSantri: sel.nama || "",
                          nim: sel.nim || "",
                          kamar: sel.nomorKamar || ""
                        }));
                      }
                    }}
                    style={{
                      width: "100%",
                      height: "42px",
                      padding: "0 12px",
                      borderRadius: "12px",
                      border: "1px solid #e5e5ea",
                      fontSize: "13px",
                      fontFamily: fontStack,
                      outline: "none",
                      backgroundColor: "#f8fafc",
                      color: "#1c1c1e",
                      boxSizing: "border-box"
                    }}
                  >
                    <option value="">-- Pilih dari daftar mahasiswa --</option>
                    {residentOptions.map((r) => (
                      <option key={r.idUser} value={r.idUser}>
                        {r.nama} ({r.nim}) — Kamar {r.nomorKamar || "-"}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                  Nama Mahasiswa *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Nama lengkap mahasiswa"
                  value={newNightLog.namaSantri}
                  onChange={(e) => setNewNightLog({ ...newNightLog, namaSantri: e.target.value })}
                  style={{
                    width: "100%",
                    height: "42px",
                    padding: "0 14px",
                    borderRadius: "12px",
                    border: "1px solid #e5e5ea",
                    fontSize: "13.5px",
                    fontFamily: fontStack,
                    outline: "none",
                    backgroundColor: "#f2f2f7",
                    color: "#1c1c1e",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div className="mobile-stack-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                    NIM *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: 2311523005"
                    value={newNightLog.nim}
                    onChange={(e) => setNewNightLog({ ...newNightLog, nim: e.target.value })}
                    style={{
                      width: "100%",
                      height: "42px",
                      padding: "0 14px",
                      borderRadius: "12px",
                      border: "1px solid #e5e5ea",
                      fontSize: "13.5px",
                      fontFamily: fontStack,
                      outline: "none",
                      backgroundColor: "#f2f2f7",
                      color: "#1c1c1e",
                      boxSizing: "border-box"
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                    No. Kamar *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: HJ-302"
                    value={newNightLog.kamar}
                    onChange={(e) => setNewNightLog({ ...newNightLog, kamar: e.target.value })}
                    style={{
                      width: "100%",
                      height: "42px",
                      padding: "0 14px",
                      borderRadius: "12px",
                      border: "1px solid #e5e5ea",
                      fontSize: "13.5px",
                      fontFamily: fontStack,
                      outline: "none",
                      backgroundColor: "#f2f2f7",
                      color: "#1c1c1e",
                      boxSizing: "border-box"
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                  Jam Keluar (WIB)
                </label>
                <input
                  type="time"
                  min={getCurrentTimeLocalHHMM()}
                  value={newNightLog.jamKeluar}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val && isPastTimeForDate(getTodayLocalISO(), val)) {
                      showToast("Jam keluar tidak boleh waktu yang sudah berlalu.", "warning");
                      return;
                    }
                    setNewNightLog({ ...newNightLog, jamKeluar: val });
                  }}
                  style={{
                    width: "100%",
                    height: "42px",
                    padding: "0 14px",
                    borderRadius: "12px",
                    border: "1px solid #e5e5ea",
                    fontSize: "13.5px",
                    fontFamily: fontStack,
                    outline: "none",
                    backgroundColor: "#f2f2f7",
                    color: "#1c1c1e",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#1c1c1e", marginBottom: "6px" }}>
                  Alasan / Keperluan Keluar
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Contoh: Beli obat ke apotek / Tugas kelompok"
                  value={newNightLog.alasan}
                  onChange={(e) => setNewNightLog({ ...newNightLog, alasan: e.target.value })}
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
                  onClick={() => setNightModalOpen(false)}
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
                  Simpan Catatan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
