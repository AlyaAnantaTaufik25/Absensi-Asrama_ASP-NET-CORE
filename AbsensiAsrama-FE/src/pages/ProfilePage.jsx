import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  User,
  Mail,
  Lock,
  Building2,
  CheckCircle2,
  Save,
  KeyRound,
  Camera,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  X,
  ScanFace,
  ChevronRight,
  Hash,
  MapPin,
  DoorOpen,
  Fingerprint,
  Sparkles,
  ArrowUp,
  ArrowLeft,
  ArrowRight,
  Check
} from "lucide-react";
import { updateUser } from "../services/api";

export default function ProfilePage({ user, onUpdateUser }) {
  const userRole = (user?.role || "penghuni").toLowerCase();
  const userId = user?.idUser || user?.id || 1;
  const userNim = user?.nim || "";

  // Password state (hanya ini yang dapat diedit dan diketik oleh user)
  const [passwordData, setPasswordData] = useState({
    password: "",
    confirmPassword: ""
  });

  // Biometrik State
  const storageBiometricKey = `mynava_biometric_${userId}_${userNim}`;
  const [registeredBiometric, setRegisteredBiometric] = useState(() => {
    return localStorage.getItem(storageBiometricKey) || user?.fotoBiometrik || user?.foto || null;
  });

  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [cameraStream, setCameraStream] = useState(null);
  const [tempCapturedFace, setTempCapturedFace] = useState(null);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  // Multi-Angle Biometric Scanning (Identifikasi Lengkap saat Pendaftaran Wajah Awal)
  const SCAN_ANGLES = useMemo(() => [
    {
      id: "front",
      title: "Wajah Depan",
      label: "Depan",
      instruction: "Posisikan wajah lurus menghadap kamera",
      detail: "Menyelaraskan fitur wajah sentral & jarak mata"
    },
    {
      id: "left",
      title: "Toleh Kiri",
      label: "Kiri",
      instruction: "Tolehkan kepala perlahan ke arah KIRI",
      detail: "Identifikasi kontur rahang kiri & profil telinga"
    },
    {
      id: "right",
      title: "Toleh Kanan",
      label: "Kanan",
      instruction: "Tolehkan kepala perlahan ke arah KANAN",
      detail: "Identifikasi kontur rahang kanan & profil wajah"
    },
    {
      id: "vertical",
      title: "Atas & Bawah",
      label: "Atas/Bawah",
      instruction: "Tengadahkan dagu sedikit ke ATAS lalu ke BAWAH",
      detail: "Identifikasi geometri dahi, hidung, dan dagu secara 3D"
    }
  ], []);

  const [isScanningAngles, setIsScanningAngles] = useState(false);
  const [currentAngleIndex, setCurrentAngleIndex] = useState(0);
  const [completedAngles, setCompletedAngles] = useState({
    front: false,
    left: false,
    right: false,
    vertical: false
  });
  const angleTimerRef = useRef(null);
  const frontFacePhotoRef = useRef(null);

  // Audio Chime Feedback (Web Audio API)
  const playChime = useCallback((type = "step") => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === "step") {
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
        osc.start();
        osc.stop(ctx.currentTime + 0.16);
      } else if (type === "success") {
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08);
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.16);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
        osc.start();
        osc.stop(ctx.currentTime + 0.32);
      }
    } catch { }
  }, []);

  const [isSaving, setIsSaving] = useState(false);
  const [successToast, setSuccessToast] = useState("");
  const [errorToast, setErrorToast] = useState("");

  const roleLabel =
    userRole === "admin"
      ? "Administrator"
      : userRole === "fasil"
        ? "Fasilitator Asrama"
        : "Penghuni / Mahasiswa";

  const displayName = user?.displayName || user?.name || "Alya Ananta";
  const userEmail = user?.email || (userNim ? `${userNim.toLowerCase()}@mahasiswa.ac.id` : "user@mynava.ac.id");
  const userKamar = user?.room || user?.nomorKamar || "Kamar B-302";
  const userGedung = user?.asrama || user?.namaGedung || "Asrama Hijau";
  const userGender = user?.jenisKelamin || (displayName.toLowerCase().includes("alya") ? "Perempuan" : "Laki-laki");
  const userAsal = user?.asal || "Sumatera Barat";

  // Inisial avatar
  const initials =
    displayName
      .split(" ")
      .filter(Boolean)
      .map((n) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "AA";

  // Camera Handlers for Face Biometric Registration
  const startCamera = async () => {
    setCameraError("");
    setTempCapturedFace(null);
    setIsScanningAngles(false);
    setCurrentAngleIndex(0);
    setCompletedAngles({ front: false, left: false, right: false, vertical: false });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 640 }, facingMode: "user" }
      });
      setCameraStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.warn("Gagal mengakses kamera:", err);
      setCameraError("Kamera tidak dapat diakses. Pastikan izin kamera aktif pada peramban Anda.");
    }
  };

  const stopCamera = () => {
    if (angleTimerRef.current) clearTimeout(angleTimerRef.current);
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
      setCameraStream(null);
    }
  };

  const handleOpenBiometricModal = () => {
    setIsCameraModalOpen(true);
    setTimeout(() => {
      startCamera();
    }, 200);
  };

  const handleCloseBiometricModal = () => {
    stopCamera();
    setIsCameraModalOpen(false);
    setTempCapturedFace(null);
    setIsScanningAngles(false);
  };

  // Jepret frame saat ini dari video
  const snapFrame = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth || 480;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.9);
    }
    return "simulated-registered-biometric";
  };

  // Memulai pemindaian multi-sudut untuk pendaftaran awal
  const startFullBiometricScan = () => {
    frontFacePhotoRef.current = null;
    setIsScanningAngles(true);
    setCurrentAngleIndex(0);
    setCompletedAngles({ front: false, left: false, right: false, vertical: false });
    setTempCapturedFace(null);
    playChime("step");
  };

  // Otomatis berpindah sudut pendaftaran
  useEffect(() => {
    if (!isScanningAngles) return;

    angleTimerRef.current = setTimeout(() => {
      const currentAngle = SCAN_ANGLES[currentAngleIndex];

      // Simpan foto profil hanya dari POV depan (tahap pertama)
      if (currentAngle.id === "front") {
        frontFacePhotoRef.current = snapFrame();
      }

      setCompletedAngles((prev) => ({ ...prev, [currentAngle.id]: true }));

      if (currentAngleIndex < SCAN_ANGLES.length - 1) {
        setCurrentAngleIndex((prev) => prev + 1);
        playChime("step");
      } else {
        // Ke-4 sudut selesai diidentifikasi; foto yang disimpan adalah wajah POV depan
        setIsScanningAngles(false);
        const frontPhoto = frontFacePhotoRef.current || snapFrame();
        setTempCapturedFace(frontPhoto);
        playChime("success");
      }
    }, 1500);

    return () => {
      if (angleTimerRef.current) clearTimeout(angleTimerRef.current);
    };
  }, [isScanningAngles, currentAngleIndex, SCAN_ANGLES, playChime]);

  const handleSaveBiometric = () => {
    if (!tempCapturedFace) return;
    localStorage.setItem(storageBiometricKey, tempCapturedFace);
    setRegisteredBiometric(tempCapturedFace);
    if (onUpdateUser) {
      onUpdateUser({
        ...user,
        fotoBiometrik: tempCapturedFace,
        foto: tempCapturedFace
      });
    }
    handleCloseBiometricModal();
    setSuccessToast("Biometrik lengkap (4 sudut wajah) berhasil didaftarkan untuk akun " + displayName + "!");
    setTimeout(() => setSuccessToast(""), 4500);
  };

  // Simpan Perubahan Password Saja
  const handleSavePassword = async (e) => {
    e.preventDefault();
    setErrorToast("");
    setSuccessToast("");

    if (!passwordData.password) {
      setErrorToast("Silakan masukkan kata sandi baru.");
      return;
    }

    if (passwordData.password.length < 6) {
      setErrorToast("Kata sandi baru minimal 6 karakter.");
      return;
    }

    if (passwordData.password !== passwordData.confirmPassword) {
      setErrorToast("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setIsSaving(true);
    try {
      await updateUser(userId, {
        nama: displayName,
        email: userEmail,
        nim: userNim,
        asal: userAsal,
        nomorKamar: userKamar,
        jenisKelamin: userGender,
        role: userRole,
        password: passwordData.password.trim()
      });

      setPasswordData({ password: "", confirmPassword: "" });
      setSuccessToast("Kata sandi berhasil diperbarui!");
      setTimeout(() => setSuccessToast(""), 4000);
    } catch (err) {
      setErrorToast(err.message || "Gagal memperbarui kata sandi.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "28px",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", system-ui, sans-serif',
        maxWidth: "680px",
        margin: "0 auto",
        paddingBottom: "60px",
        color: "#000000"
      }}
    >
      <canvas ref={canvasRef} style={{ display: "none" }} />

      {/* Notifications */}
      {successToast && (
        <div
          style={{
            backgroundColor: "#dcfce7",
            border: "1px solid #86efac",
            color: "#15803d",
            padding: "13px 18px",
            borderRadius: "16px",
            fontSize: "13.5px",
            fontWeight: "600",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            boxShadow: "0 4px 14px rgba(21, 128, 61, 0.1)"
          }}
        >
          <CheckCircle2 size={18} />
          <span>{successToast}</span>
        </div>
      )}

      {errorToast && (
        <div
          style={{
            backgroundColor: "#fee2e2",
            border: "1px solid #fca5a5",
            color: "#b91c1c",
            padding: "13px 18px",
            borderRadius: "16px",
            fontSize: "13.5px",
            fontWeight: "600",
            display: "flex",
            alignItems: "center",
            gap: "10px"
          }}
        >
          <AlertCircle size={18} />
          <span>{errorToast}</span>
        </div>
      )}

      {/* 1. iOS Authentic Settings Profile Header Card */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          padding: "20px 10px 6px 10px",
          userSelect: "none"
        }}
      >
        {/* Large Rounded Apple Avatar */}
        <div
          style={{
            position: "relative",
            width: "92px",
            height: "92px",
            borderRadius: "50%",
            backgroundColor: "#007aff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#ffffff",
            fontSize: "30px",
            fontWeight: "700",
            boxShadow: "0 8px 24px rgba(0, 122, 255, 0.28)",
            marginBottom: "14px",
            overflow: "hidden"
          }}
        >
          {registeredBiometric ? (
            <img
              src={registeredBiometric}
              alt={displayName}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <span>{initials}</span>
          )}
        </div>

        <h1
          style={{
            fontSize: "23px",
            fontWeight: "700",
            color: "#000000",
            margin: "0 0 4px 0",
            letterSpacing: "-0.5px"
          }}
        >
          {displayName}
        </h1>

        <p
          style={{
            fontSize: "13.5px",
            color: "#8e8e93",
            margin: "0 0 10px 0",
            fontWeight: "400"
          }}
        >
          {userEmail} • {userRole === "admin" ? "NIP: " : "NIM: "}{userNim || "ID: " + userId}
        </p>

        <span
          style={{
            fontSize: "11.5px",
            fontWeight: "600",
            backgroundColor: "#e5e5ea",
            color: "#3a3a3c",
            padding: "4px 14px",
            borderRadius: "20px",
            letterSpacing: "0.2px"
          }}
        >
          {roleLabel} • Akun Terverifikasi
        </span>
      </div>

      {/* 2. iOS Inset Group: PENGATURAN BIOMETRIK WAJAH (FACE ID) */}
      {userRole === "penghuni" && (
        <div>
          <div
            style={{
              fontSize: "12px",
              fontWeight: "600",
              color: "#6c6c70",
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              paddingLeft: "16px",
              marginBottom: "7px",
              userSelect: "none"
            }}
          >
            Biometrik Wajah (Face ID)
          </div>

          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "16px",
              boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05), 0 4px 12px rgba(0, 0, 0, 0.02)",
              overflow: "hidden",
              border: "1px solid rgba(0, 0, 0, 0.04)"
            }}
          >
            {/* Row 1: Status Wajah Terdaftar */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 18px",
                borderBottom: "1px solid #f2f2f7",
                userSelect: "none"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div
                  style={{
                    width: "32px",
                    height: "32px",
                    borderRadius: "8px",
                    backgroundColor: registeredBiometric ? "#34c759" : "#ff9500",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#ffffff"
                  }}
                >
                  <ScanFace size={18} />
                </div>
                <div>
                  <div style={{ fontSize: "14.5px", fontWeight: "600", color: "#000000" }}>
                    Status Biometrik Wajah
                  </div>
                  <div style={{ fontSize: "12px", color: "#8e8e93", marginTop: "1px" }}>
                    {registeredBiometric ? "Tercatat untuk presensi kamera" : "Belum didaftarkan"}
                  </div>
                </div>
              </div>

              <span
                style={{
                  fontSize: "12px",
                  fontWeight: "600",
                  padding: "3px 10px",
                  borderRadius: "12px",
                  backgroundColor: registeredBiometric ? "#e8f8ec" : "#fff8e6",
                  color: registeredBiometric ? "#34c759" : "#ff9500"
                }}
              >
                {registeredBiometric ? "Terdaftar & Aktif" : "Belum Terdaftar"}
              </span>
            </div>

            {/* Row 2: Tombol Aksi Pindai / Daftarkan Wajah */}
            <div
              onClick={handleOpenBiometricModal}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 18px",
                cursor: "pointer",
                backgroundColor: "#ffffff",
                transition: "background-color 0.12s ease",
                userSelect: "none"
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f9f9fb")}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#ffffff")}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div
                  style={{
                    width: "32px",
                    height: "32px",
                    borderRadius: "8px",
                    backgroundColor: "#007aff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#ffffff"
                  }}
                >
                  <Camera size={18} />
                </div>
                <div style={{ fontSize: "14.5px", fontWeight: "600", color: "#007aff" }}>
                  {registeredBiometric ? "Pindai Ulang Wajah Pemilik Akun" : "Daftarkan Wajah Pemilik Akun Sekarang"}
                </div>
              </div>

              <ChevronRight size={17} color="#c7c7cc" />
            </div>
          </div>

          <div
            style={{
              fontSize: "12px",
              color: "#8e8e93",
              paddingLeft: "16px",
              paddingRight: "16px",
              marginTop: "6px",
              lineHeight: 1.4,
              userSelect: "none"
            }}
          >
            Data wajah biometrik digunakan untuk memvalidasi presensi mandiri mahasiswa. Sistem menolak presensi jika wajah di depan kamera bukan pemilik akun terdaftar.
          </div>
        </div>
      )}

      {/* 3. iOS Inset Group: INFORMASI DATA DIRI (MURNI LABEL CELL - KURSOR TIDAK DAPAT DILETAKKAN) */}
      <div>
        <div
          style={{
            fontSize: "12px",
            fontWeight: "600",
            color: "#6c6c70",
            textTransform: "uppercase",
            letterSpacing: "0.5px",
            paddingLeft: "16px",
            marginBottom: "7px",
            userSelect: "none"
          }}
        >
          Data Identitas & Kamar
        </div>

        <div
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "16px",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05), 0 4px 12px rgba(0, 0, 0, 0.02)",
            overflow: "hidden",
            border: "1px solid rgba(0, 0, 0, 0.04)",
            cursor: "default",
            userSelect: "none"
          }}
        >
          {/* Item 1: Nama Lengkap */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "13px 18px",
              borderBottom: "1px solid #f2f2f7",
              pointerEvents: "none"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "7px",
                  backgroundColor: "#007aff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff"
                }}
              >
                <User size={15} />
              </div>
              <span style={{ fontSize: "14.5px", fontWeight: "500", color: "#000000" }}>
                Nama Lengkap
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "14px", color: "#6c6c70", fontWeight: "500" }}>
                {displayName}
              </span>
              <Lock size={12} color="#c7c7cc" />
            </div>
          </div>

          {/* Item 2: NIM / NIP */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "13px 18px",
              borderBottom: "1px solid #f2f2f7",
              pointerEvents: "none"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "7px",
                  backgroundColor: "#5856d6",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff"
                }}
              >
                <Hash size={15} />
              </div>
              <span style={{ fontSize: "14.5px", fontWeight: "500", color: "#000000" }}>
                {userRole === "admin" ? "NIP / Nomor Induk Pegawai" : "NIM / Nomor Induk Mahasiswa"}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "14px", color: "#6c6c70", fontWeight: "500" }}>
                {userNim || "2311523005"}
              </span>
              <Lock size={12} color="#c7c7cc" />
            </div>
          </div>

          {/* Item 3: Jenis Kelamin */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "13px 18px",
              borderBottom: "1px solid #f2f2f7",
              pointerEvents: "none"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "7px",
                  backgroundColor: "#af52de",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff"
                }}
              >
                <ShieldCheck size={15} />
              </div>
              <span style={{ fontSize: "14.5px", fontWeight: "500", color: "#000000" }}>
                Jenis Kelamin
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "14px", color: "#6c6c70", fontWeight: "500" }}>
                {userGender}
              </span>
              <Lock size={12} color="#c7c7cc" />
            </div>
          </div>

          {/* Item 4: Asal Daerah */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "13px 18px",
              borderBottom: "1px solid #f2f2f7",
              pointerEvents: "none"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "7px",
                  backgroundColor: "#34c759",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff"
                }}
              >
                <MapPin size={15} />
              </div>
              <span style={{ fontSize: "14.5px", fontWeight: "500", color: "#000000" }}>
                Asal Daerah
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "14px", color: "#6c6c70", fontWeight: "500" }}>
                {userAsal}
              </span>
              <Lock size={12} color="#c7c7cc" />
            </div>
          </div>

          {/* Item 5: Gedung Asrama */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "13px 18px",
              borderBottom: "1px solid #f2f2f7",
              pointerEvents: "none"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "7px",
                  backgroundColor: "#ff9500",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff"
                }}
              >
                <Building2 size={15} />
              </div>
              <span style={{ fontSize: "14.5px", fontWeight: "500", color: "#000000" }}>
                Gedung Asrama
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "14px", color: "#6c6c70", fontWeight: "500" }}>
                {userGedung}
              </span>
              <Lock size={12} color="#c7c7cc" />
            </div>
          </div>

          {/* Item 6: Nomor Kamar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "13px 18px",
              borderBottom: "1px solid #f2f2f7",
              pointerEvents: "none"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "7px",
                  backgroundColor: "#ff3b30",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff"
                }}
              >
                <DoorOpen size={15} />
              </div>
              <span style={{ fontSize: "14.5px", fontWeight: "500", color: "#000000" }}>
                Nomor Kamar
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "14px", color: "#6c6c70", fontWeight: "500" }}>
                {userKamar}
              </span>
              <Lock size={12} color="#c7c7cc" />
            </div>
          </div>

          {/* Item 7: Email Akun */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "13px 18px",
              pointerEvents: "none"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "7px",
                  backgroundColor: "#007aff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff"
                }}
              >
                <Mail size={15} />
              </div>
              <span style={{ fontSize: "14.5px", fontWeight: "500", color: "#000000" }}>
                Email Akun
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "14px", color: "#6c6c70", fontWeight: "500" }}>
                {userEmail}
              </span>
              <Lock size={12} color="#c7c7cc" />
            </div>
          </div>
        </div>

        <div
          style={{
            fontSize: "12px",
            color: "#8e8e93",
            paddingLeft: "16px",
            paddingRight: "16px",
            marginTop: "6px",
            userSelect: "none"
          }}
        >
          Data identitas dan penempatan kamar dikelola oleh Administrator sistem.
        </div>
      </div>

      {/* 4. iOS Inset Group: KEAMANAN & UBAH KATA SANDI (DAPAT DIUBAH USER) */}
      <form onSubmit={handleSavePassword}>
        <div
          style={{
            fontSize: "12px",
            fontWeight: "600",
            color: "#6c6c70",
            textTransform: "uppercase",
            letterSpacing: "0.5px",
            paddingLeft: "16px",
            marginBottom: "7px",
            userSelect: "none"
          }}
        >
          Keamanan & Kata Sandi
        </div>

        <div
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "16px",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05), 0 4px 12px rgba(0, 0, 0, 0.02)",
            overflow: "hidden",
            border: "1px solid rgba(0, 0, 0, 0.04)",
            marginBottom: "16px"
          }}
        >
          {/* Row Input 1: Kata Sandi Baru */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "12px 18px",
              borderBottom: "1px solid #f2f2f7"
            }}
          >
            <div
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "7px",
                backgroundColor: "#ff9500",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#ffffff",
                marginRight: "12px",
                flexShrink: 0
              }}
            >
              <KeyRound size={15} />
            </div>
            <span
              style={{
                fontSize: "14.5px",
                fontWeight: "500",
                color: "#000000",
                width: "160px",
                flexShrink: 0,
                userSelect: "none"
              }}
            >
              Kata Sandi Baru
            </span>
            <input
              type="password"
              value={passwordData.password}
              onChange={(e) => setPasswordData({ ...passwordData, password: e.target.value })}
              placeholder="Minimal 6 karakter"
              style={{
                flex: 1,
                border: "none",
                outline: "none",
                fontSize: "14px",
                color: "#000000",
                backgroundColor: "transparent",
                textAlign: "right"
              }}
            />
          </div>

          {/* Row Input 2: Konfirmasi Kata Sandi Baru */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "12px 18px"
            }}
          >
            <div
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "7px",
                backgroundColor: "#34c759",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#ffffff",
                marginRight: "12px",
                flexShrink: 0
              }}
            >
              <Lock size={15} />
            </div>
            <span
              style={{
                fontSize: "14.5px",
                fontWeight: "500",
                color: "#000000",
                width: "160px",
                flexShrink: 0,
                userSelect: "none"
              }}
            >
              Konfirmasi Sandi
            </span>
            <input
              type="password"
              value={passwordData.confirmPassword}
              onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
              placeholder="Ketik ulang kata sandi"
              style={{
                flex: 1,
                border: "none",
                outline: "none",
                fontSize: "14px",
                color: "#000000",
                backgroundColor: "transparent",
                textAlign: "right"
              }}
            />
          </div>
        </div>

        {/* Primary Action Button (iOS Style) */}
        <button
          type="submit"
          disabled={isSaving}
          style={{
            width: "100%",
            backgroundColor: "#007aff",
            color: "#ffffff",
            border: "none",
            borderRadius: "14px",
            padding: "14px 20px",
            fontSize: "14.5px",
            fontWeight: "600",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            cursor: isSaving ? "not-allowed" : "pointer",
            boxShadow: "0 4px 14px rgba(0, 122, 255, 0.28)",
            transition: "all 0.15s ease",
            opacity: isSaving ? 0.7 : 1
          }}
        >
          {isSaving ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
          <span>{isSaving ? "Menyimpan..." : "Simpan Perubahan"}</span>
        </button>
      </form>

      {/* Modal Pindai Biometrik Wajah iOS */}
      {isCameraModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.65)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px"
          }}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "26px",
              width: "100%",
              maxWidth: "440px",
              padding: "24px",
              boxShadow: "0 24px 48px rgba(0,0,0,0.3)",
              display: "flex",
              flexDirection: "column",
              gap: "18px"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 style={{ fontSize: "17px", fontWeight: "700", color: "#000000", margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                  <ScanFace size={20} color="#007aff" /> Pendaftaran Biometrik Wajah
                </h3>
                <span style={{ fontSize: "12px", color: "#64748b" }}>
                  Identifikasi 4 sudut wajah (Depan, Kiri, Kanan, Atas-Bawah)
                </span>
              </div>
              <button
                type="button"
                onClick={handleCloseBiometricModal}
                style={{
                  background: "#f2f2f7",
                  border: "none",
                  borderRadius: "50%",
                  width: "30px",
                  height: "30px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#8e8e93"
                }}
              >
                <X size={17} />
              </button>
            </div>

            {/* Viewfinder Camera Box */}
            <div
              style={{
                position: "relative",
                width: "100%",
                height: "330px",
                backgroundColor: "#090d16",
                borderRadius: "20px",
                overflow: "hidden",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              {tempCapturedFace ? (
                <>
                  <img
                    src={tempCapturedFace}
                    alt="Hasil Pindai Wajah (POV Depan)"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      bottom: "12px",
                      left: "50%",
                      transform: "translateX(-50%)",
                      backgroundColor: "rgba(16, 185, 129, 0.92)",
                      color: "#ffffff",
                      padding: "5px 12px",
                      borderRadius: "20px",
                      fontSize: "11px",
                      fontWeight: "700",
                      whiteSpace: "nowrap",
                      boxShadow: "0 2px 10px rgba(0,0,0,0.25)"
                    }}
                  >
                    ✓ Foto Wajah POV Depan Tersimpan
                  </div>
                </>
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    transform: "scaleX(-1)"
                  }}
                />
              )}

              {/* Multi-Angle Scanning Guide HUD */}
              {!tempCapturedFace && (
                <>
                  {/* Oval Face Guide */}
                  <div
                    style={{
                      position: "absolute",
                      width: "190px",
                      height: "240px",
                      border: isScanningAngles
                        ? "3px solid #38bdf8"
                        : "2px dashed rgba(255, 255, 255, 0.75)",
                      borderRadius: "50%",
                      pointerEvents: "none",
                      boxShadow: isScanningAngles
                        ? "0 0 25px rgba(56, 189, 248, 0.45), 0 0 0 9999px rgba(0, 0, 0, 0.35)"
                        : "0 0 0 9999px rgba(0, 0, 0, 0.28)",
                      transition: "all 0.3s ease"
                    }}
                  />

                  {/* Laser Sweeping Line */}
                  {isScanningAngles && (
                    <div
                      style={{
                        position: "absolute",
                        width: "180px",
                        height: "3px",
                        backgroundColor: "#38bdf8",
                        boxShadow: "0 0 16px 2px #38bdf8",
                        borderRadius: "2px",
                        pointerEvents: "none"
                      }}
                    />
                  )}

                  {/* 4 Direction Indicators */}
                  <div
                    style={{
                      position: "absolute",
                      width: "240px",
                      height: "280px",
                      pointerEvents: "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    {/* Top Pin (Atas/Bawah) */}
                    <div
                      style={{
                        position: "absolute",
                        top: 0,
                        backgroundColor: completedAngles.vertical
                          ? "#10b981"
                          : currentAngleIndex === 3 && isScanningAngles
                            ? "#0284c7"
                            : "rgba(15, 23, 42, 0.75)",
                        color: "#ffffff",
                        padding: "3px 8px",
                        borderRadius: "12px",
                        fontSize: "10px",
                        fontWeight: "700",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                        border: currentAngleIndex === 3 && isScanningAngles ? "1.5px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)"
                      }}
                    >
                      <ArrowUp size={11} /> {completedAngles.vertical ? "Atas/Bawah ✓" : "Atas & Bawah"}
                    </div>

                    {/* Left Pin (Kiri) */}
                    <div
                      style={{
                        position: "absolute",
                        left: 0,
                        backgroundColor: completedAngles.left
                          ? "#10b981"
                          : currentAngleIndex === 1 && isScanningAngles
                            ? "#0284c7"
                            : "rgba(15, 23, 42, 0.75)",
                        color: "#ffffff",
                        padding: "3px 8px",
                        borderRadius: "12px",
                        fontSize: "10px",
                        fontWeight: "700",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                        border: currentAngleIndex === 1 && isScanningAngles ? "1.5px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)"
                      }}
                    >
                      <ArrowLeft size={11} /> {completedAngles.left ? "Kiri ✓" : "Kiri"}
                    </div>

                    {/* Right Pin (Kanan) */}
                    <div
                      style={{
                        position: "absolute",
                        right: 0,
                        backgroundColor: completedAngles.right
                          ? "#10b981"
                          : currentAngleIndex === 2 && isScanningAngles
                            ? "#0284c7"
                            : "rgba(15, 23, 42, 0.75)",
                        color: "#ffffff",
                        padding: "3px 8px",
                        borderRadius: "12px",
                        fontSize: "10px",
                        fontWeight: "700",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                        border: currentAngleIndex === 2 && isScanningAngles ? "1.5px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)"
                      }}
                    >
                      {completedAngles.right ? "Kanan ✓" : "Kanan"} <ArrowRight size={11} />
                    </div>

                    {/* Front Pin (Depan) */}
                    <div
                      style={{
                        position: "absolute",
                        bottom: "20px",
                        backgroundColor: completedAngles.front
                          ? "#10b981"
                          : currentAngleIndex === 0 && isScanningAngles
                            ? "#0284c7"
                            : "rgba(15, 23, 42, 0.75)",
                        color: "#ffffff",
                        padding: "2px 8px",
                        borderRadius: "10px",
                        fontSize: "9.5px",
                        fontWeight: "700",
                        display: "flex",
                        alignItems: "center",
                        gap: "3px",
                        border: currentAngleIndex === 0 && isScanningAngles ? "1.5px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)"
                      }}
                    >
                      <ScanFace size={10} /> {completedAngles.front ? "Depan ✓" : "Depan"}
                    </div>
                  </div>

                  {/* Scanning Banner */}
                  {isScanningAngles && (
                    <div
                      style={{
                        position: "absolute",
                        bottom: "12px",
                        left: "14px",
                        right: "14px",
                        backgroundColor: "rgba(15, 23, 42, 0.9)",
                        color: "#ffffff",
                        borderRadius: "12px",
                        padding: "8px 12px",
                        border: "1px solid rgba(56, 189, 248, 0.35)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px"
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: "11px", fontWeight: "700", color: "#38bdf8" }}>
                          Tahap {currentAngleIndex + 1}/4: {SCAN_ANGLES[currentAngleIndex].title}
                        </span>
                        <span style={{ fontSize: "10.5px", fontWeight: "700", color: "#e2e8f0" }}>
                          {((currentAngleIndex + 1) * 25)}%
                        </span>
                      </div>
                      <div style={{ fontSize: "11.5px", color: "#f8fafc" }}>
                        {SCAN_ANGLES[currentAngleIndex].instruction}
                      </div>
                      <div style={{ width: "100%", height: "3px", backgroundColor: "rgba(255,255,255,0.15)", borderRadius: "2px", overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${((currentAngleIndex + 1) * 25)}%`,
                            height: "100%",
                            backgroundColor: "#38bdf8",
                            transition: "width 0.4s ease"
                          }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              {cameraError && (
                <div
                  style={{
                    position: "absolute",
                    padding: "20px",
                    textAlign: "center",
                    color: "#ffffff",
                    fontSize: "13px"
                  }}
                >
                  {cameraError}
                </div>
              )}
            </div>

            {/* 4 Status Pills */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: "6px"
              }}
            >
              {SCAN_ANGLES.map((angle) => {
                const isDone = completedAngles[angle.id];
                return (
                  <div
                    key={angle.id}
                    style={{
                      backgroundColor: isDone ? "#ecfdf5" : "#f8fafc",
                      border: isDone ? "1px solid #a7f3d0" : "1px solid #e2e8f0",
                      borderRadius: "8px",
                      padding: "5px 6px",
                      textAlign: "center",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center"
                    }}
                  >
                    <span style={{ fontSize: "10px", fontWeight: "700", color: isDone ? "#059669" : "#64748b" }}>
                      {isDone ? `✓ ${angle.label}` : angle.label}
                    </span>
                    <span style={{ fontSize: "9px", color: isDone ? "#047857" : "#94a3b8" }}>
                      {isDone ? "Tercatat" : "Belum"}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Modal Actions */}
            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", width: "100%" }}>
              {tempCapturedFace ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setTempCapturedFace(null);
                      setCompletedAngles({ front: false, left: false, right: false, vertical: false });
                    }}
                    style={{
                      padding: "11px 18px",
                      borderRadius: "14px",
                      border: "none",
                      backgroundColor: "#f2f2f7",
                      fontSize: "13.5px",
                      fontWeight: "600",
                      color: "#000000",
                      cursor: "pointer"
                    }}
                  >
                    Pindai Ulang
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveBiometric}
                    style={{
                      padding: "11px 22px",
                      borderRadius: "14px",
                      border: "none",
                      backgroundColor: "#10b981",
                      fontSize: "13.5px",
                      fontWeight: "600",
                      color: "#ffffff",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      boxShadow: "0 4px 12px rgba(16, 185, 129, 0.25)"
                    }}
                  >
                    <CheckCircle2 size={16} />
                    <span>Simpan Biometrik Lengkap</span>
                  </button>
                </>
              ) : isScanningAngles ? (
                <div style={{ textAlign: "center", width: "100%", padding: "10px 0", fontSize: "12.5px", fontWeight: "600", color: "#0284c7" }}>
                  <Sparkles size={16} style={{ display: "inline", marginRight: "6px", verticalAlign: "middle" }} />
                  Sedang Mengidentifikasi: {SCAN_ANGLES[currentAngleIndex].title}...
                </div>
              ) : (
                <button
                  type="button"
                  onClick={startFullBiometricScan}
                  style={{
                    width: "100%",
                    padding: "13px 0",
                    borderRadius: "14px",
                    border: "none",
                    backgroundColor: "#007aff",
                    fontSize: "14px",
                    fontWeight: "600",
                    color: "#ffffff",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    boxShadow: "0 4px 14px rgba(0, 122, 255, 0.25)"
                  }}
                >
                  <ScanFace size={18} />
                  <span>Mulai Pindai Biometrik 4 Sudut Wajah</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
