import { useState, useEffect, useCallback } from "react";
import {
  Search,
  KeyRound,
  Trash2,
  Edit2,
  X,
  UserCheck,
  ShieldCheck,
  CheckCircle2,
  Plus,
  Eye
} from "lucide-react";
import { getUsers, createUser, updateUser, deleteUser, getGedung } from "../../services/api";
import { showToast } from "../../utils/toast";

const DEFAULT_BUILDINGS = [
  "Asrama Hijau",
  "Asrama Orange",
  "Asrama Roesma M. Sjaaf",
  "Asrama Menpera",
  "Asrama PUPERA 1",
  "Asrama Rusunawa",
  "Asrama RPX"
];

export default function AkunPenggunaPage({ initialSubTab }) {
  const [subTab, setSubTab] = useState(initialSubTab || "akun"); // "akun" | "fasil" | "hak-akses"
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("Semua Role");
  const [gedungFilter, setGedungFilter] = useState("Semua Gedung");
  const [statusFilter, setStatusFilter] = useState("Semua Status");

  const [accounts, setAccounts] = useState([]);
  const [accessUsers, setAccessUsers] = useState([]);
  const [buildingsList, setBuildingsList] = useState(DEFAULT_BUILDINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState("");

  // Modal Tambah / Edit Akun & Fasil
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingUserId, setEditingUserId] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [userForm, setUserForm] = useState({
    nama: "",
    nim: "",
    email: "",
    role: "Fasil",
    gedung: "Asrama Hijau",
    jenisKelamin: "Laki-laki",
    asal: "Padang",
    password: ""
  });

  const loadBackendUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const [dbUsers, dbGedung] = await Promise.all([getUsers(), getGedung()]);
      if (Array.isArray(dbGedung) && dbGedung.length > 0) {
        const names = dbGedung.map((g) => g.namaGedung).filter(Boolean);
        if (names.length > 0) setBuildingsList(names);
      }

      if (Array.isArray(dbUsers)) {
        const mapped = dbUsers.map((u, idx) => {
          const rawRole = (u.role || "").trim().toLowerCase();
          let roleFormatted = "Mahasiswa";
          if (rawRole === "admin") roleFormatted = "Admin";
          else if (rawRole === "fasil") roleFormatted = "Fasil";

          return {
            id: u.idUser || idx + 1,
            nama: u.nama,
            nim: u.nim || (rawRole === "fasil" ? `FASIL-${idx + 1}` : "-"),
            email: u.email,
            role: roleFormatted,
            gedung: u.nomorKamar || (rawRole === "fasil" ? "Asrama Hijau" : "-"),
            jenisKelamin: u.jenisKelamin || "-",
            asal: u.asal || "-",
            status: "Aktif"
          };
        });
        setAccounts(mapped);

        setAccessUsers(
          mapped.map((u) => ({
            id: u.id,
            name: u.nama,
            email: u.email,
            currentRole: u.role,
            newRole: u.role,
            currentBuilding: u.role === "Fasil" ? (u.gedung !== "-" ? u.gedung : "Asrama Hijau") : "Tidak diperlukan",
            assignedBuilding: u.role === "Fasil" ? (u.gedung !== "-" ? u.gedung : "Asrama Hijau") : "Tidak diperlukan"
          }))
        );
      }
    } catch (err) {
      console.warn("Gagal mengambil data user:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadBackendUsers();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadBackendUsers]);

  const handleOpenTambah = (defaultRole = "Fasil") => {
    setEditingUserId(null);
    setUserForm({
      nama: "",
      nim: "",
      email: "",
      role: defaultRole,
      gedung: buildingsList[0] || "Asrama Hijau",
      jenisKelamin: "Laki-laki",
      asal: "Padang",
      password: ""
    });
    setShowFormModal(true);
  };

  const handleOpenEdit = (acc) => {
    setEditingUserId(acc.id);
    setUserForm({
      nama: acc.nama || "",
      nim: acc.nim && acc.nim !== "-" ? acc.nim : "",
      email: acc.email || "",
      role: acc.role || "Mahasiswa",
      gedung: acc.gedung && acc.gedung !== "-" ? acc.gedung : buildingsList[0] || "Asrama Hijau",
      jenisKelamin: acc.jenisKelamin && acc.jenisKelamin !== "-" ? acc.jenisKelamin : "Laki-laki",
      asal: acc.asal && acc.asal !== "-" ? acc.asal : "Padang",
      password: ""
    });
    setShowFormModal(true);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!userForm.nama.trim() || !userForm.email.trim()) {
      showToast("Nama dan email wajib diisi.", "warning");
      return;
    }

    const backendRole =
      userForm.role.toLowerCase() === "mahasiswa"
        ? "penghuni"
        : userForm.role.toLowerCase();

    const payload = {
      nama: userForm.nama.trim(),
      email: userForm.email.trim(),
      role: backendRole,
      jenisKelamin: userForm.jenisKelamin,
      asal: userForm.asal || "Padang"
    };

    if (backendRole === "fasil" || userForm.gedung) {
      payload.nomorKamar = userForm.gedung;
    }

    if (userForm.nim.trim()) {
      payload.nim = userForm.nim.trim();
    } else if (!editingUserId) {
      payload.nim =
        backendRole === "fasil"
          ? `FASIL-${Date.now().toString().slice(-4)}`
          : backendRole === "admin"
          ? `ADM-${Date.now().toString().slice(-4)}`
          : `MHS-${Date.now().toString().slice(-6)}`;
    }

    if (userForm.password.trim()) {
      if (userForm.password.trim().length < 6) {
        showToast("Kata sandi minimal 6 karakter.", "warning");
        return;
      }
      payload.password = userForm.password.trim();
    } else if (!editingUserId) {
      payload.password = "asrama123";
    }

    try {
      const res = editingUserId
        ? await updateUser(editingUserId, payload)
        : await createUser(payload);

      if (res.ok) {
        showToast(
          editingUserId
            ? "Data akun & pengguna berhasil diperbarui!"
            : "Akun baru berhasil ditambahkan!",
          "success"
        );
        setShowFormModal(false);
        setEditingUserId(null);
        await loadBackendUsers();
      } else {
        showToast(
          "Gagal menyimpan akun: " + (res.data?.message || "Terjadi kesalahan."),
          "error"
        );
      }
    } catch (err) {
      showToast("Error: " + err.message, "error");
    }
  };

  const handleDelete = async (id, nama) => {
    if (!window.confirm(`Yakin ingin menghapus akun ${nama || "pengguna ini"}?`)) return;
    try {
      const res = await deleteUser(id);
      if (res.ok) {
        showToast("Akun pengguna berhasil dihapus.", "success");
        await loadBackendUsers();
      } else {
        showToast("Gagal menghapus akun: " + (res.data?.message || "Terjadi kesalahan."), "error");
      }
    } catch (err) {
      showToast("Error: " + err.message, "error");
    }
  };

  // Hak Akses Handlers
  const handleRoleChange = (id, newRole) => {
    setAccessUsers((prev) =>
      prev.map((u) => {
        if (u.id === id) {
          return {
            ...u,
            newRole,
            assignedBuilding:
              newRole === "Fasil"
                ? u.assignedBuilding === "Tidak diperlukan"
                  ? buildingsList[0] || "Asrama Hijau"
                  : u.assignedBuilding
                : "Tidak diperlukan"
          };
        }
        return u;
      })
    );
  };

  const handleBuildingChange = (id, assignedBuilding) => {
    setAccessUsers((prev) =>
      prev.map((u) => (u.id === id ? { ...u, assignedBuilding } : u))
    );
  };

  const handleSaveAccess = async () => {
    try {
      const changed = accessUsers.filter(
        (u) => u.currentRole !== u.newRole || u.currentBuilding !== u.assignedBuilding
      );
      for (const u of changed) {
        const backendRole =
          u.newRole.toLowerCase() === "mahasiswa" ? "penghuni" : u.newRole.toLowerCase();
        const updatePayload = { role: backendRole };
        if (backendRole === "fasil") {
          updatePayload.nomorKamar = u.assignedBuilding;
        }
        await updateUser(u.id, updatePayload);
      }
      setToastMessage("Perubahan hak akses & penugasan fasil berhasil disimpan!");
      setTimeout(() => setToastMessage(""), 3500);
      await loadBackendUsers();
    } catch (err) {
      console.warn(err);
      setToastMessage("Gagal menyimpan perubahan hak akses.");
    }
  };

  const hasAccessChanges = accessUsers.some(
    (u) => u.currentRole !== u.newRole || u.currentBuilding !== u.assignedBuilding
  );

  const filteredAccounts = accounts.filter((acc) => {
    const q = searchQuery.toLowerCase();
    const matchSearch =
      acc.nama.toLowerCase().includes(q) ||
      acc.email.toLowerCase().includes(q) ||
      (acc.nim || "").toLowerCase().includes(q);
    const matchRole = roleFilter === "Semua Role" || acc.role === roleFilter;
    const matchStatus = statusFilter === "Semua Status" || acc.status === statusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  const fasilList = accounts.filter((acc) => {
    if (acc.role !== "Fasil") return false;
    const q = searchQuery.toLowerCase();
    const matchSearch =
      acc.nama.toLowerCase().includes(q) ||
      acc.email.toLowerCase().includes(q) ||
      (acc.nim || "").toLowerCase().includes(q);
    const matchGedung = gedungFilter === "Semua Gedung" || acc.gedung === gedungFilter;
    return matchSearch && matchGedung;
  });

  const filteredAccessUsers = accessUsers.filter(
    (u) =>
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const fontStack =
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", system-ui, sans-serif';

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px", fontFamily: fontStack }}>
      {/* 1. Header & Segmented Sub-Tab Switcher */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "14px"
        }}
      >
        <div>
          <h1
            style={{
              fontSize: "24px",
              fontWeight: "700",
              color: "#1c1c1e",
              letterSpacing: "-0.5px",
              margin: "0 0 4px 0"
            }}
          >
            Akun Pengguna & Data Fasilitator
          </h1>
          <p style={{ fontSize: "13.5px", color: "#8e8e93", margin: 0 }}>
            Kelola seluruh akun pengguna, data fasilitator binaan, dan hak akses dalam satu menu terpadu.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleOpenTambah(subTab === "fasil" ? "Fasil" : "Fasil")}
          style={{
            backgroundColor: "#007aff",
            border: "none",
            color: "#ffffff",
            fontWeight: "600",
            fontSize: "13px",
            padding: "10px 18px",
            borderRadius: "12px",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            cursor: "pointer",
            boxShadow: "0 2px 8px rgba(0, 122, 255, 0.28)",
            fontFamily: fontStack
          }}
        >
          <Plus size={15} />
          <span>Tambah Fasil / Akun</span>
        </button>
      </div>

      {/* Sub-tab Switcher */}
      <div
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          backgroundColor: "#e5e5ea",
          padding: "3px",
          borderRadius: "12px",
          gap: "4px",
          alignSelf: "flex-start",
          maxWidth: "100%"
        }}
      >
        <button
          type="button"
          onClick={() => setSubTab("akun")}
          style={{
            padding: "7px 16px",
            borderRadius: "10px",
            fontSize: "13px",
            fontWeight: "600",
            border: "none",
            cursor: "pointer",
            backgroundColor: subTab === "akun" ? "#ffffff" : "transparent",
            color: subTab === "akun" ? "#1c1c1e" : "#636366",
            boxShadow: subTab === "akun" ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
            transition: "all 0.15s ease",
            fontFamily: fontStack,
            display: "inline-flex",
            alignItems: "center",
            gap: "6px"
          }}
        >
          <KeyRound size={14} />
          <span>Semua Akun ({accounts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("fasil")}
          style={{
            padding: "7px 16px",
            borderRadius: "10px",
            fontSize: "13px",
            fontWeight: "600",
            border: "none",
            cursor: "pointer",
            backgroundColor: subTab === "fasil" ? "#ffffff" : "transparent",
            color: subTab === "fasil" ? "#1c1c1e" : "#636366",
            boxShadow: subTab === "fasil" ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
            transition: "all 0.15s ease",
            fontFamily: fontStack,
            display: "inline-flex",
            alignItems: "center",
            gap: "6px"
          }}
        >
          <UserCheck size={14} />
          <span>Data Fasilitator ({accounts.filter((a) => a.role === "Fasil").length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("hak-akses")}
          style={{
            padding: "7px 16px",
            borderRadius: "10px",
            fontSize: "13px",
            fontWeight: "600",
            border: "none",
            cursor: "pointer",
            backgroundColor: subTab === "hak-akses" ? "#ffffff" : "transparent",
            color: subTab === "hak-akses" ? "#1c1c1e" : "#636366",
            boxShadow: subTab === "hak-akses" ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
            transition: "all 0.15s ease",
            fontFamily: fontStack,
            display: "inline-flex",
            alignItems: "center",
            gap: "6px"
          }}
        >
          <ShieldCheck size={14} />
          <span>Hak Akses & Peran</span>
        </button>
      </div>

      {toastMessage && (
        <div
          style={{
            backgroundColor: "rgba(52, 199, 89, 0.12)",
            border: "1px solid rgba(52, 199, 89, 0.25)",
            color: "#15803d",
            padding: "12px 18px",
            borderRadius: "12px",
            fontSize: "13.5px",
            fontWeight: "600",
            display: "flex",
            alignItems: "center",
            gap: "8px"
          }}
        >
          <CheckCircle2 size={18} />
          {toastMessage}
        </div>
      )}

      {/* 2. Content Card */}
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: "18px",
          border: "1px solid rgba(0, 0, 0, 0.05)",
          boxShadow: "0 2px 10px rgba(0, 0, 0, 0.03)",
          overflow: "hidden"
        }}
      >
        {/* SUBTAB 1: SEMUA AKUN */}
        {subTab === "akun" && (
          <div>
            {/* Filters */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", padding: "18px 20px", borderBottom: "1px solid #f2f2f7" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  backgroundColor: "#f2f2f7",
                  borderRadius: "12px",
                  border: "1px solid #e5e5ea",
                  padding: "8px 14px",
                  flex: "1 1 220px"
                }}
              >
                <Search size={15} color="#8e8e93" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, NIM/ID, atau email..."
                  style={{
                    width: "100%",
                    border: "none",
                    background: "transparent",
                    fontSize: "13px",
                    outline: "none",
                    color: "#1c1c1e",
                    fontFamily: fontStack
                  }}
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                style={{
                  padding: "8px 12px",
                  borderRadius: "12px",
                  border: "1px solid #e5e5ea",
                  backgroundColor: "#f2f2f7",
                  fontSize: "13px",
                  color: "#1c1c1e",
                  outline: "none",
                  fontFamily: fontStack
                }}
              >
                <option value="Semua Role">Semua Role</option>
                <option value="Admin">Admin</option>
                <option value="Fasil">Fasilitator</option>
                <option value="Mahasiswa">Mahasiswa</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{
                  padding: "8px 12px",
                  borderRadius: "12px",
                  border: "1px solid #e5e5ea",
                  backgroundColor: "#f2f2f7",
                  fontSize: "13px",
                  color: "#1c1c1e",
                  outline: "none",
                  fontFamily: fontStack
                }}
              >
                <option value="Semua Status">Semua Status</option>
                <option value="Aktif">Aktif</option>
              </select>
            </div>

            {/* Table */}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13.5px" }}>
                <thead>
                  <tr style={{ backgroundColor: "#fafafc", borderBottom: "1px solid #e5e5ea", color: "#8e8e93", fontSize: "11.5px", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    <th style={{ padding: "16px 20px" }}>Nama & Email</th>
                    <th style={{ padding: "16px 20px" }}>NIM / NIP</th>
                    <th style={{ padding: "16px 20px" }}>Kamar / Binaan</th>
                    <th style={{ padding: "16px 20px" }}>Role</th>
                    <th style={{ padding: "16px 20px" }}>Status</th>
                    <th style={{ padding: "16px 20px", textAlign: "right" }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: "36px", color: "#8e8e93" }}>
                        Memuat data akun...
                      </td>
                    </tr>
                  ) : filteredAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: "36px", color: "#8e8e93" }}>
                        Tidak ada akun yang cocok dengan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredAccounts.map((acc, index) => {
                      let roleBg = "rgba(142, 142, 147, 0.12)";
                      let roleColor = "#8e8e93";
                      if (acc.role === "Admin") {
                        roleBg = "rgba(255, 149, 0, 0.12)";
                        roleColor = "#ff9500";
                      } else if (acc.role === "Fasil") {
                        roleBg = "rgba(0, 122, 255, 0.12)";
                        roleColor = "#007aff";
                      } else if (acc.role === "Mahasiswa") {
                        roleBg = "rgba(52, 199, 89, 0.12)";
                        roleColor = "#34c759";
                      }

                      return (
                        <tr
                          key={acc.id}
                          style={{
                            borderBottom: index === filteredAccounts.length - 1 ? "none" : "1px solid #f2f2f7",
                            transition: "background-color 0.1s ease"
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f9f9fb")}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                        >
                          <td style={{ padding: "14px 20px" }}>
                            <div style={{ fontWeight: "600", color: "#1c1c1e" }}>{acc.nama}</div>
                            <div style={{ fontSize: "12px", color: "#8e8e93" }}>{acc.email}</div>
                          </td>
                          <td style={{ padding: "14px 20px", color: "#475569", fontWeight: "500" }}>
                            {acc.nim}
                          </td>
                          <td style={{ padding: "14px 20px", color: "#1c1c1e", fontWeight: "500" }}>
                            {acc.gedung}
                          </td>
                          <td style={{ padding: "14px 20px" }}>
                            <span
                              style={{
                                backgroundColor: roleBg,
                                color: roleColor,
                                fontSize: "12px",
                                fontWeight: "600",
                                padding: "4px 10px",
                                borderRadius: "12px",
                                display: "inline-block"
                              }}
                            >
                              {acc.role}
                            </span>
                          </td>
                          <td style={{ padding: "14px 20px" }}>
                            <span
                              style={{
                                backgroundColor: "rgba(52, 199, 89, 0.12)",
                                color: "#34c759",
                                fontSize: "12px",
                                fontWeight: "600",
                                padding: "4px 10px",
                                borderRadius: "12px",
                                display: "inline-block"
                              }}
                            >
                              {acc.status}
                            </span>
                          </td>
                          <td style={{ padding: "14px 20px", textAlign: "right" }}>
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              <button
                                type="button"
                                style={{
                                  border: "1px solid #e5e5ea",
                                  backgroundColor: "#f2f2f7",
                                  color: "#1c1c1e",
                                  borderRadius: "8px",
                                  padding: "5px 10px",
                                  fontSize: "12px",
                                  fontWeight: "600",
                                  cursor: "pointer"
                                }}
                                onClick={() => setSelectedDetail(acc)}
                              >
                                Detail
                              </button>
                              <button
                                type="button"
                                style={{ border: "none", background: "none", color: "#007aff", cursor: "pointer", padding: "5px" }}
                                title="Edit Akun"
                                onClick={() => handleOpenEdit(acc)}
                              >
                                <Edit2 size={15} />
                              </button>
                              <button
                                type="button"
                                style={{ border: "none", background: "none", color: "#ff3b30", cursor: "pointer", padding: "5px" }}
                                title="Hapus Akun"
                                onClick={() => handleDelete(acc.id, acc.nama)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ padding: "14px 20px", borderTop: "1px solid #f2f2f7", fontSize: "13px", color: "#8e8e93" }}>
              Total <strong style={{ color: "#1c1c1e" }}>{filteredAccounts.length}</strong> akun terdaftar
            </div>
          </div>
        )}

        {/* SUBTAB 2: DATA FASILITATOR */}
        {subTab === "fasil" && (
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", padding: "18px 20px", borderBottom: "1px solid #f2f2f7" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  backgroundColor: "#f2f2f7",
                  borderRadius: "12px",
                  border: "1px solid #e5e5ea",
                  padding: "8px 14px",
                  flex: "1 1 220px"
                }}
              >
                <Search size={15} color="#8e8e93" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, kode NIP, atau email fasil..."
                  style={{
                    width: "100%",
                    border: "none",
                    background: "transparent",
                    fontSize: "13px",
                    outline: "none",
                    color: "#1c1c1e",
                    fontFamily: fontStack
                  }}
                />
              </div>

              <select
                value={gedungFilter}
                onChange={(e) => setGedungFilter(e.target.value)}
                style={{
                  padding: "8px 12px",
                  borderRadius: "12px",
                  border: "1px solid #e5e5ea",
                  backgroundColor: "#f2f2f7",
                  fontSize: "13px",
                  color: "#1c1c1e",
                  outline: "none",
                  fontFamily: fontStack
                }}
              >
                <option value="Semua Gedung">Semua Asrama Binaan</option>
                {buildingsList.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13.5px" }}>
                <thead>
                  <tr style={{ backgroundColor: "#fafafc", borderBottom: "1px solid #e5e5ea", color: "#8e8e93", fontSize: "11.5px", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    <th style={{ padding: "16px 20px" }}>Nama Fasilitator</th>
                    <th style={{ padding: "16px 20px" }}>ID / Kode</th>
                    <th style={{ padding: "16px 20px" }}>Gedung Binaan</th>
                    <th style={{ padding: "16px 20px" }}>Status</th>
                    <th style={{ padding: "16px 20px", textAlign: "right" }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {fasilList.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: "36px", color: "#8e8e93" }}>
                        Belum ada data fasilitator yang cocok.
                      </td>
                    </tr>
                  ) : (
                    fasilList.map((f, index) => (
                      <tr
                        key={f.id}
                        style={{
                          borderBottom: index === fasilList.length - 1 ? "none" : "1px solid #f2f2f7",
                          transition: "background-color 0.1s ease"
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f9f9fb")}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                      >
                        <td style={{ padding: "14px 20px" }}>
                          <div style={{ fontWeight: "600", color: "#1c1c1e" }}>{f.nama}</div>
                          <div style={{ fontSize: "12px", color: "#8e8e93" }}>{f.email}</div>
                        </td>
                        <td style={{ padding: "14px 20px" }}>
                          <span style={{ fontWeight: "600", color: "#007aff", backgroundColor: "rgba(0, 122, 255, 0.08)", padding: "3px 8px", borderRadius: "6px", fontSize: "12px" }}>
                            {f.nim}
                          </span>
                        </td>
                        <td style={{ padding: "14px 20px", color: "#1c1c1e", fontWeight: "500" }}>
                          {f.gedung}
                        </td>
                        <td style={{ padding: "14px 20px" }}>
                          <span style={{ backgroundColor: "rgba(52, 199, 89, 0.12)", color: "#34c759", fontSize: "12px", fontWeight: "600", padding: "4px 10px", borderRadius: "12px" }}>
                            Aktif
                          </span>
                        </td>
                        <td style={{ padding: "14px 20px", textAlign: "right" }}>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                            <button
                              type="button"
                              onClick={() => setSelectedDetail(f)}
                              style={{
                                backgroundColor: "#f2f2f7",
                                border: "1px solid #e5e5ea",
                                color: "#1c1c1e",
                                fontSize: "12px",
                                fontWeight: "600",
                                padding: "5px 10px",
                                borderRadius: "8px",
                                cursor: "pointer",
                                fontFamily: fontStack,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px"
                              }}
                            >
                              <Eye size={13} /> Detail
                            </button>
                            <button
                              type="button"
                              style={{ border: "none", background: "none", color: "#007aff", cursor: "pointer", padding: "5px" }}
                              title="Edit Fasilitator"
                              onClick={() => handleOpenEdit(f)}
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              type="button"
                              style={{ border: "none", background: "none", color: "#ff3b30", cursor: "pointer", padding: "5px" }}
                              title="Hapus Fasilitator"
                              onClick={() => handleDelete(f.id, f.nama)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ padding: "14px 20px", borderTop: "1px solid #f2f2f7", fontSize: "13px", color: "#8e8e93" }}>
              {fasilList.length} fasilitator terdaftar
            </div>
          </div>
        )}

        {/* SUBTAB 3: HAK AKSES & PERAN */}
        {subTab === "hak-akses" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 20px", borderBottom: "1px solid #f2f2f7", flexWrap: "wrap", gap: "12px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  backgroundColor: "#f2f2f7",
                  borderRadius: "12px",
                  border: "1px solid #e5e5ea",
                  padding: "8px 14px",
                  maxWidth: "320px",
                  flex: "1 1 200px"
                }}
              >
                <Search size={15} color="#8e8e93" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari pengguna..."
                  style={{
                    width: "100%",
                    border: "none",
                    background: "transparent",
                    fontSize: "13px",
                    outline: "none",
                    color: "#1c1c1e",
                    fontFamily: fontStack
                  }}
                />
              </div>

              {hasAccessChanges && (
                <button
                  type="button"
                  onClick={handleSaveAccess}
                  style={{
                    backgroundColor: "#007aff",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "10px",
                    padding: "9px 20px",
                    fontSize: "13px",
                    fontWeight: "600",
                    cursor: "pointer",
                    boxShadow: "0 2px 8px rgba(0, 122, 255, 0.3)",
                    fontFamily: fontStack
                  }}
                >
                  Simpan Perubahan
                </button>
              )}
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "13.5px" }}>
                <thead>
                  <tr style={{ backgroundColor: "#fafafc", borderBottom: "1px solid #e5e5ea", color: "#8e8e93", fontSize: "11.5px", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    <th style={{ padding: "16px 20px" }}>Pengguna</th>
                    <th style={{ padding: "16px 20px" }}>Peran Saat Ini</th>
                    <th style={{ padding: "16px 20px" }}>Ubah Peran</th>
                    <th style={{ padding: "16px 20px" }}>Penugasan Asrama</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAccessUsers.map((u, index) => (
                    <tr
                      key={u.id}
                      style={{
                        borderBottom: index === filteredAccessUsers.length - 1 ? "none" : "1px solid #f2f2f7",
                        transition: "background-color 0.1s ease"
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f9f9fb")}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                    >
                      <td style={{ padding: "14px 20px" }}>
                        <div style={{ fontWeight: "600", color: "#1c1c1e" }}>{u.name}</div>
                        <div style={{ fontSize: "12px", color: "#8e8e93" }}>{u.email}</div>
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <span
                          style={{
                            backgroundColor:
                              u.currentRole === "Admin"
                                ? "rgba(255, 149, 0, 0.12)"
                                : u.currentRole === "Fasil"
                                ? "rgba(0, 122, 255, 0.12)"
                                : "rgba(52, 199, 89, 0.12)",
                            color:
                              u.currentRole === "Admin"
                                ? "#ff9500"
                                : u.currentRole === "Fasil"
                                ? "#007aff"
                                : "#34c759",
                            fontSize: "12px",
                            fontWeight: "600",
                            padding: "4px 10px",
                            borderRadius: "12px"
                          }}
                        >
                          {u.currentRole}
                        </span>
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <select
                          value={u.newRole}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "10px",
                            border: "1px solid #e5e5ea",
                            backgroundColor: "#f2f2f7",
                            fontSize: "13px",
                            color: "#1c1c1e",
                            outline: "none",
                            fontFamily: fontStack,
                            cursor: "pointer"
                          }}
                        >
                          <option value="Admin">Admin</option>
                          <option value="Fasil">Fasilitator</option>
                          <option value="Mahasiswa">Mahasiswa</option>
                        </select>
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        {u.newRole === "Fasil" ? (
                          <select
                            value={u.assignedBuilding}
                            onChange={(e) => handleBuildingChange(u.id, e.target.value)}
                            style={{
                              padding: "6px 12px",
                              borderRadius: "10px",
                              border: "1px solid #e5e5ea",
                              backgroundColor: "#f2f2f7",
                              fontSize: "13px",
                              color: "#1c1c1e",
                              outline: "none",
                              fontFamily: fontStack,
                              cursor: "pointer"
                            }}
                          >
                            {buildingsList.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span style={{ color: "#8e8e93", fontSize: "12.5px" }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ padding: "14px 20px", borderTop: "1px solid #f2f2f7", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <div style={{ fontSize: "13px", color: "#8e8e93" }}>
                Total <strong style={{ color: "#1c1c1e" }}>{filteredAccessUsers.length}</strong> pengguna
              </div>
              {hasAccessChanges && (
                <button
                  type="button"
                  onClick={handleSaveAccess}
                  style={{
                    backgroundColor: "#007aff",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "10px",
                    padding: "7px 18px",
                    fontSize: "12.5px",
                    fontWeight: "600",
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(0, 122, 255, 0.25)"
                  }}
                >
                  Simpan Perubahan
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal Tambah / Edit Akun & Fasilitator */}
      {showFormModal && (
        <div
          className="mynava-modal-overlay"
          onClick={() => setShowFormModal(false)}
        >
          <div
            className="mynava-modal-card"
            style={{
              maxWidth: "500px",
              padding: "26px",
              fontFamily: fontStack
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
              <h3 style={{ fontSize: "18px", fontWeight: "700", color: "#1c1c1e", margin: 0 }}>
                {editingUserId ? "Edit Akun & Fasilitator" : "Tambah Akun / Fasilitator"}
              </h3>
              <button
                type="button"
                className="mynava-modal-close-btn"
                onClick={() => setShowFormModal(false)}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveUser} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div className="mobile-stack-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12.5px", fontWeight: "600", color: "#1c1c1e", marginBottom: "4px" }}>
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    value={userForm.nama}
                    onChange={(e) => setUserForm({ ...userForm, nama: e.target.value })}
                    placeholder="Contoh: Kak Alif Rahman"
                    style={{ width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #e5e5ea", backgroundColor: "#ffffff", fontSize: "13px", outline: "none", color: "#1c1c1e", boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "12.5px", fontWeight: "600", color: "#1c1c1e", marginBottom: "4px" }}>
                    NIM / Kode NIP
                  </label>
                  <input
                    type="text"
                    value={userForm.nim}
                    onChange={(e) => setUserForm({ ...userForm, nim: e.target.value })}
                    placeholder="Otomatis jika kosong"
                    style={{ width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #e5e5ea", backgroundColor: "#ffffff", fontSize: "13px", outline: "none", color: "#1c1c1e", boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12.5px", fontWeight: "600", color: "#1c1c1e", marginBottom: "4px" }}>
                  Email Akun *
                </label>
                <input
                  type="email"
                  required
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  placeholder="fasil@demo.com"
                  style={{ width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #e5e5ea", backgroundColor: "#ffffff", fontSize: "13px", outline: "none", color: "#1c1c1e", boxSizing: "border-box" }}
                />
              </div>

              <div className="mobile-stack-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12.5px", fontWeight: "600", color: "#1c1c1e", marginBottom: "4px" }}>
                    Role / Peran *
                  </label>
                  <select
                    value={userForm.role}
                    onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #e5e5ea", backgroundColor: "#ffffff", fontSize: "13px", outline: "none", color: "#1c1c1e", boxSizing: "border-box", cursor: "pointer" }}
                  >
                    <option value="Fasil">Fasilitator</option>
                    <option value="Mahasiswa">Mahasiswa</option>
                    <option value="Admin">Administrator</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12.5px", fontWeight: "600", color: "#1c1c1e", marginBottom: "4px" }}>
                    {userForm.role === "Fasil" ? "Gedung Binaan" : "Kamar / Unit"}
                  </label>
                  {userForm.role === "Fasil" ? (
                    <select
                      value={userForm.gedung}
                      onChange={(e) => setUserForm({ ...userForm, gedung: e.target.value })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #e5e5ea", backgroundColor: "#ffffff", fontSize: "13px", outline: "none", color: "#1c1c1e", boxSizing: "border-box", cursor: "pointer" }}
                    >
                      {buildingsList.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={userForm.gedung}
                      onChange={(e) => setUserForm({ ...userForm, gedung: e.target.value })}
                      placeholder="Contoh: HJ-302"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #e5e5ea", backgroundColor: "#ffffff", fontSize: "13px", outline: "none", color: "#1c1c1e", boxSizing: "border-box" }}
                    />
                  )}
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12.5px", fontWeight: "600", color: "#1c1c1e", marginBottom: "4px" }}>
                  {editingUserId ? "Reset Kata Sandi (Opsional)" : "Kata Sandi *"}
                </label>
                <input
                  type="password"
                  placeholder={editingUserId ? "Kosongkan jika tidak ingin mengubah kata sandi" : "Default 'asrama123' jika kosong"}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #e5e5ea", backgroundColor: "#ffffff", fontSize: "13px", outline: "none", color: "#1c1c1e", boxSizing: "border-box" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  style={{ padding: "9px 18px", borderRadius: "10px", border: "none", backgroundColor: "#f2f2f7", color: "#8e8e93", cursor: "pointer", fontSize: "13px", fontWeight: "600", fontFamily: fontStack }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  style={{ padding: "9px 22px", borderRadius: "10px", border: "none", backgroundColor: "#007aff", color: "#ffffff", cursor: "pointer", fontSize: "13px", fontWeight: "600", fontFamily: fontStack, boxShadow: "0 2px 8px rgba(0, 122, 255, 0.3)" }}
                >
                  {editingUserId ? "Simpan Perubahan" : "Tambahkan Akun"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detail Akun / Fasilitator */}
      {selectedDetail && (
        <div
          className="mynava-modal-overlay"
          onClick={() => setSelectedDetail(null)}
        >
          <div
            className="mynava-modal-card"
            style={{
              maxWidth: "420px",
              padding: "26px",
              fontFamily: fontStack
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
              <div style={{ fontSize: "17px", fontWeight: "700", color: "#1c1c1e" }}>
                Detail {selectedDetail.role}
              </div>
              <button
                type="button"
                className="mynava-modal-close-btn"
                onClick={() => setSelectedDetail(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "13.5px" }}>
              <div style={{ backgroundColor: "#f2f2f7", padding: "12px 14px", borderRadius: "12px" }}>
                <div style={{ fontSize: "11px", color: "#8e8e93", fontWeight: "600", textTransform: "uppercase" }}>Nama Lengkap</div>
                <div style={{ fontWeight: "700", color: "#1c1c1e", marginTop: "2px" }}>{selectedDetail.nama}</div>
              </div>
              <div className="mobile-stack-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div style={{ backgroundColor: "#f2f2f7", padding: "10px 12px", borderRadius: "10px" }}>
                  <div style={{ fontSize: "11px", color: "#8e8e93", fontWeight: "600" }}>NIM / ID</div>
                  <div style={{ fontWeight: "600", color: "#007aff", marginTop: "2px" }}>{selectedDetail.nim}</div>
                </div>
                <div style={{ backgroundColor: "#f2f2f7", padding: "10px 12px", borderRadius: "10px" }}>
                  <div style={{ fontSize: "11px", color: "#8e8e93", fontWeight: "600" }}>ROLE</div>
                  <div style={{ fontWeight: "600", color: "#34c759", marginTop: "2px" }}>{selectedDetail.role}</div>
                </div>
              </div>
              <div style={{ backgroundColor: "#f2f2f7", padding: "10px 12px", borderRadius: "10px" }}>
                <div style={{ fontSize: "11px", color: "#8e8e93", fontWeight: "600" }}>EMAIL</div>
                <div style={{ color: "#1c1c1e", marginTop: "2px" }}>{selectedDetail.email}</div>
              </div>
              <div style={{ backgroundColor: "#f2f2f7", padding: "10px 12px", borderRadius: "10px" }}>
                <div style={{ fontSize: "11px", color: "#8e8e93", fontWeight: "600" }}>GEDUNG / KAMAR</div>
                <div style={{ color: "#1c1c1e", fontWeight: "600", marginTop: "2px" }}>{selectedDetail.gedung}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
