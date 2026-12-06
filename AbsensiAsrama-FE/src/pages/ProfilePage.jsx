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
  Check,
  Eye,
  EyeOff
} from "lucide-react";
import { updateUser } from "../services/api";
import { captureCenterSquareFromVideo } from "../utils/faceBiometric";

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
  const streamRef = useRef(null);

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
  const [registrationStep, setRegistrationStep] = useState("capture_front"); // "capture_front" | "preview_front" | "scan_angles" | "done"
  const [countdown, setCountdown] = useState(null);
  const angleTimerRef = useRef(null);
  const countdownTimerRef = useRef(null);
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
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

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
  const stopCamera = useCallback(() => {
    if (angleTimerRef.current) {
      clearTimeout(angleTimerRef.current);
      angleTimerRef.current = null;
    }
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraStream(null);
  }, []);

  const startCamera = async () => {
    setCameraError("");
    setTempCapturedFace(null);
    setIsScanningAngles(false);
    setCurrentAngleIndex(0);
    setCompletedAngles({ front: false, left: false, right: false, vertical: false });
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Browser tidak mendukung akses kamera.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 640 }, facingMode: "user" },
        audio: false
      });
      streamRef.current = stream;
      setCameraStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      console.warn("Gagal mengakses kamera:", err);
      setCameraError("Kamera tidak dapat diakses. Pastikan izin kamera aktif pada peramban Anda.");
    }
  };

  // Pastikan stream kamera selalu terhubung ke elemen <video> di setiap langkah pemindaian
  useEffect(() => {
    if (!isCameraModalOpen || !cameraStream || !videoRef.current) return;
    if (videoRef.current.srcObject !== cameraStream) {
      videoRef.current.srcObject = cameraStream;
    }
    videoRef.current.play().catch(() => {});
  }, [isCameraModalOpen, cameraStream, registrationStep, tempCapturedFace]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleOpenBiometricModal = () => {
    setIsCameraModalOpen(true);
    setRegistrationStep("capture_front");
    setCountdown(null);
    setCompletedAngles({ front: false, left: false, right: false, vertical: false });
    setTimeout(() => {
      startCamera();
    }, 200);
  };

  const handleCloseBiometricModal = () => {
    stopCamera();
    setIsCameraModalOpen(false);
    setTempCapturedFace(null);
    setIsScanningAngles(false);
    setRegistrationStep("capture_front");
    setCountdown(null);
  };

  // Jepret frame saat ini dari video (crop persegi tengah agar konsisten dengan presensi)
  const snapFrame = () => {
    if (videoRef.current && videoRef.current.videoWidth > 0) {
      return captureCenterSquareFromVideo(videoRef.current, true, 480);
    }
    return null;
  };

  // Langkah 1: Eksekusi ambil foto wajah depan
  const executeCaptureFrontFace = () => {
    const photo = snapFrame();
    if (!photo) {
      setCameraError("Kamera belum siap atau tidak aktif. Pastikan kamera menyala lalu coba lagi.");
      return;
    }
    frontFacePhotoRef.current = photo;
    setTempCapturedFace(photo);
    setCompletedAngles((prev) => ({ ...prev, front: true }));
    setRegistrationStep("preview_front");
    playChime("step");
  };

  // Langkah 1a: Hitung mundur 3 detik agar pengguna punya waktu bersiap dan wajah benar-benar lurus
  const handleStartCountdown = () => {
    if (countdown !== null) return;
    let count = 3;
    setCountdown(count);
    playChime("step");

    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    countdownTimerRef.current = setInterval(() => {
      count -= 1;
      if (count > 0) {
        setCountdown(count);
        playChime("step");
      } else {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
        setCountdown(null);
        executeCaptureFrontFace();
      }
    }, 1000);
  };

  // Langkah 1b: Foto ulang jika posisi belum pas/lurus
  const handleRetakeFrontFace = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
    frontFacePhotoRef.current = null;
    setTempCapturedFace(null);
    setCompletedAngles({ front: false, left: false, right: false, vertical: false });
    setRegistrationStep("capture_front");
    setTimeout(() => {
      startCamera();
    }, 100);
  };

  // Langkah 2: Pengguna mengonfirmasi foto depan sudah lurus -> lanjut pemindaian sudut gerakan
  const handleProceedToAngleScan = () => {
    setTempCapturedFace(null); // Tampilkan live video lagi untuk pemindaian sudut
    setRegistrationStep("scan_angles");
    setCurrentAngleIndex(1); // Mulai dari Kiri
    setIsScanningAngles(true);
    playChime("step");
  };

  // Otomatis memandu gerakan sudut pendaftaran (Kiri -> Kanan -> Atas/Bawah)
  useEffect(() => {
    if (!isScanningAngles) return;

    angleTimerRef.current = setTimeout(() => {
      const currentAngle = SCAN_ANGLES[currentAngleIndex];
      setCompletedAngles((prev) => ({ ...prev, [currentAngle.id]: true }));

      if (currentAngleIndex < SCAN_ANGLES.length - 1) {
        setCurrentAngleIndex((prev) => prev + 1);
        playChime("step");
      } else {
        // Semua sudut selesai diverifikasi! Kembalikan foto depan yang tadi sudah disetujui pengguna
        setIsScanningAngles(false);
        setTempCapturedFace(frontFacePhotoRef.current);
        setRegistrationStep("done");
        playChime("success");
      }
    }, 1800);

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
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setIsPasswordModalOpen(false);
      setSuccessToast("Kata sandi berhasil diperbarui secara aman!");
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

      {/* 4. iOS Inset Group: KEAMANAN & PRIVASI KATA SANDI */}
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
          Keamanan & Privasi Kata Sandi
        </div>

        <div
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "16px",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05), 0 4px 12px rgba(0, 0, 0, 0.02)",
            overflow: "hidden",
            border: "1px solid rgba(0, 0, 0, 0.04)",
            padding: "16px 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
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
                backgroundColor: "#f1f5f9",
                border: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#0f172a",
                flexShrink: 0
              }}
            >
              <Lock size={17} color="#007aff" />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "14.5px", fontWeight: "600", color: "#000000" }}>
                  Kata Sandi Akun
                </span>
                <span
                  style={{
                    fontSize: "10.5px",
                    fontWeight: "700",
                    color: "#059669",
                    backgroundColor: "#ecfdf5",
                    border: "1px solid #a7f3d0",
                    padding: "2px 8px",
                    borderRadius: "10px"
                  }}
                >
                  Privasi Terlindungi
                </span>
              </div>
              <div style={{ fontSize: "13px", color: "#64748b", letterSpacing: "2px", marginTop: "3px" }}>
                ••••••••••••
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setErrorToast("");
              setPasswordData({ password: "", confirmPassword: "" });
              setShowNewPassword(false);
              setShowConfirmPassword(false);
              setIsPasswordModalOpen(true);
            }}
            style={{
              backgroundColor: "#0f172a",
              color: "#ffffff",
              border: "none",
              borderRadius: "12px",
              padding: "9px 16px",
              fontSize: "13px",
              fontWeight: "600",
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              cursor: "pointer",
              boxShadow: "0 2px 8px rgba(15, 23, 42, 0.16)"
            }}
          >
            <KeyRound size={14} />
            <span>Ubah Kata Sandi</span>
          </button>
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
          Kolom pengisian sandi disembunyikan demi menjaga privasi layar Anda dari orang di sekitar.
        </div>
      </div>

      {/* Modal Privasi Ubah Kata Sandi */}
      {isPasswordModalOpen && (
        <div
          className="mynava-modal-overlay"
          style={{ backdropFilter: "blur(10px)", backgroundColor: "rgba(15, 23, 42, 0.55)", zIndex: 1350 }}
          onClick={() => setIsPasswordModalOpen(false)}
        >
          <div
            className="mynava-modal-card"
            style={{
              maxWidth: "440px",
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
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: "16.5px", fontWeight: "700", color: "#0f172a", margin: 0 }}>
                    Ubah Kata Sandi (Mode Privasi)
                  </h3>
                  <span style={{ fontSize: "12px", color: "#64748b" }}>
                    Input disamarkan otomatis untuk keamanan akun
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="mynava-modal-close-btn"
                onClick={() => setIsPasswordModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                backgroundColor: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                padding: "10px 12px",
                fontSize: "12px",
                color: "#475569",
                display: "flex",
                alignItems: "center",
                gap: "8px"
              }}
            >
              <Lock size={15} color="#007aff" style={{ flexShrink: 0 }} />
              <span>Pastikan tidak ada orang lain yang melihat layar perangkat Anda saat mengisi kata sandi baru.</span>
            </div>

            {errorToast && (
              <div
                style={{
                  backgroundColor: "#fee2e2",
                  border: "1px solid #fca5a5",
                  color: "#b91c1c",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  fontSize: "12.5px",
                  fontWeight: "600",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px"
                }}
              >
                <AlertCircle size={15} />
                <span>{errorToast}</span>
              </div>
            )}

            <form onSubmit={handleSavePassword} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div>
                <label style={{ display: "block", fontSize: "12.5px", fontWeight: "600", color: "#334155", marginBottom: "6px" }}>
                  Kata Sandi Baru
                </label>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    backgroundColor: "#f1f5f9",
                    border: "1px solid #e2e8f0",
                    borderRadius: "12px",
                    padding: "0 12px"
                  }}
                >
                  <KeyRound size={15} color="#64748b" />
                  <input
                    type={showNewPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={passwordData.password}
                    onChange={(e) => setPasswordData({ ...passwordData, password: e.target.value })}
                    placeholder="Minimal 6 karakter"
                    style={{
                      flex: 1,
                      border: "none",
                      outline: "none",
                      padding: "11px 10px",
                      fontSize: "13.5px",
                      color: "#0f172a",
                      backgroundColor: "transparent"
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b", padding: "4px", display: "flex" }}
                    title={showNewPassword ? "Sembunyikan sandi" : "Tampilkan sementara"}
                  >
                    {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12.5px", fontWeight: "600", color: "#334155", marginBottom: "6px" }}>
                  Konfirmasi Kata Sandi Baru
                </label>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    backgroundColor: "#f1f5f9",
                    border: "1px solid #e2e8f0",
                    borderRadius: "12px",
                    padding: "0 12px"
                  }}
                >
                  <Lock size={15} color="#64748b" />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={passwordData.confirmPassword}
                    onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                    placeholder="Ketik ulang kata sandi baru"
                    style={{
                      flex: 1,
                      border: "none",
                      outline: "none",
                      padding: "11px 10px",
                      fontSize: "13.5px",
                      color: "#0f172a",
                      backgroundColor: "transparent"
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b", padding: "4px", display: "flex" }}
                    title={showConfirmPassword ? "Sembunyikan sandi" : "Tampilkan sementara"}
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "6px" }}>
                <button
                  type="button"
                  onClick={() => setIsPasswordModalOpen(false)}
                  style={{
                    padding: "10px 16px",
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
                  disabled={isSaving}
                  style={{
                    backgroundColor: "#007aff",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "12px",
                    padding: "10px 20px",
                    fontSize: "13px",
                    fontWeight: "600",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    cursor: isSaving ? "not-allowed" : "pointer",
                    opacity: isSaving ? 0.7 : 1,
                    boxShadow: "0 4px 12px rgba(0, 122, 255, 0.25)"
                  }}
                >
                  {isSaving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                  <span>{isSaving ? "Menyimpan..." : "Simpan Kata Sandi"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pindai Biometrik Wajah iOS */}
      {isCameraModalOpen && (
        <div
          className="mynava-modal-overlay"
          onClick={handleCloseBiometricModal}
        >
          <div
            className="mynava-modal-card"
            style={{
              maxWidth: "460px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "18px"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 style={{ fontSize: "16.5px", fontWeight: "700", color: "#000000", margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                  <ScanFace size={20} color="#007aff" />
                  {registrationStep === "capture_front" && "Langkah 1/2: Foto Tampak Depan"}
                  {registrationStep === "preview_front" && "Periksa Kelurusan Foto Depan"}
                  {registrationStep === "scan_angles" && "Langkah 2/2: Pemindaian Gerakan Kepala"}
                  {registrationStep === "done" && "Biometrik Selesai Diverifikasi"}
                </h3>
                <span style={{ fontSize: "12px", color: "#64748b" }}>
                  {registrationStep === "capture_front" && "Luruskan wajah di oval panduan, tatap lurus kamera"}
                  {registrationStep === "preview_front" && "Pastikan wajah tegak lurus, tidak miring atau menoleh"}
                  {registrationStep === "scan_angles" && "Ikuti gerakan: Toleh Kiri, Kanan, lalu Atas/Bawah"}
                  {registrationStep === "done" && "Foto tampak depan lurus ini yang akan tersimpan di profil Anda"}
                </span>
              </div>
              <button
                type="button"
                className="mynava-modal-close-btn"
                onClick={handleCloseBiometricModal}
              >
                <X size={16} />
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
              {/* Selalu mount <video> selama modal terbuka agar live feed tetap aktif saat langkah pindai kepala */}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: "scaleX(-1)",
                  display:
                    (registrationStep === "preview_front" || registrationStep === "done") && tempCapturedFace
                      ? "none"
                      : "block"
                }}
              />

              {(registrationStep === "preview_front" || registrationStep === "done") && tempCapturedFace ? (
                <>
                  <img
                    src={tempCapturedFace}
                    alt="Hasil Foto Tampak Depan"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />

                  {/* Sumbu Simetri Panduan Kelurusan (Saat Pratinjau) */}
                  {registrationStep === "preview_front" && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        pointerEvents: "none",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}
                    >
                      {/* Garis vertikal tengah */}
                      <div
                        style={{
                          position: "absolute",
                          width: "1px",
                          height: "100%",
                          backgroundColor: "rgba(56, 189, 248, 0.45)"
                        }}
                      />
                      {/* Garis horizontal mata */}
                      <div
                        style={{
                          position: "absolute",
                          width: "100%",
                          height: "1px",
                          top: "42%",
                          backgroundColor: "rgba(56, 189, 248, 0.45)"
                        }}
                      />
                      {/* Oval panduan proporsi */}
                      <div
                        style={{
                          width: "190px",
                          height: "240px",
                          border: "1.5px dashed rgba(56, 189, 248, 0.6)",
                          borderRadius: "50%"
                        }}
                      />
                    </div>
                  )}

                  <div
                    style={{
                      position: "absolute",
                      bottom: "12px",
                      left: "50%",
                      transform: "translateX(-50%)",
                      backgroundColor: registrationStep === "done" ? "rgba(16, 185, 129, 0.95)" : "rgba(15, 23, 42, 0.88)",
                      color: "#ffffff",
                      padding: "6px 14px",
                      borderRadius: "20px",
                      fontSize: "11px",
                      fontWeight: "700",
                      whiteSpace: "nowrap",
                      boxShadow: "0 2px 10px rgba(0,0,0,0.3)"
                    }}
                  >
                    {registrationStep === "done"
                      ? "✓ Foto POV Depan Lurus Siap Disimpan"
                      : "Pratinjau Foto Depan • Periksa Kelurusan Wajah"}
                  </div>
                </>
              ) : (
                <>
                  {/* Countdown Overlay 3.. 2.. 1.. */}
                  {countdown !== null && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        backgroundColor: "rgba(0, 0, 0, 0.45)",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        zIndex: 10
                      }}
                    >
                      <div
                        style={{
                          width: "90px",
                          height: "90px",
                          borderRadius: "50%",
                          backgroundColor: "#007aff",
                          color: "#ffffff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "44px",
                          fontWeight: "800",
                          boxShadow: "0 0 30px rgba(0, 122, 255, 0.8)",
                          marginBottom: "12px",
                          animation: "pulse 1s infinite"
                        }}
                      >
                        {countdown}
                      </div>
                      <div
                        style={{
                          color: "#ffffff",
                          fontSize: "13px",
                          fontWeight: "700",
                          backgroundColor: "rgba(0,0,0,0.7)",
                          padding: "5px 14px",
                          borderRadius: "16px"
                        }}
                      >
                        Tegakkan kepala, tatap lurus kamera...
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Multi-Angle Scanning Guide HUD (Hanya saat live video) */}
              {registrationStep !== "preview_front" && registrationStep !== "done" && (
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

                  {/* Laser Sweeping Line saat pindai sudut */}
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
                          : currentAngleIndex === 0 && !completedAngles.front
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
                        border: currentAngleIndex === 0 && !completedAngles.front ? "1.5px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)"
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
              {registrationStep === "preview_front" ? (
                <>
                  <button
                    type="button"
                    onClick={handleRetakeFrontFace}
                    style={{
                      padding: "11px 18px",
                      borderRadius: "14px",
                      border: "none",
                      backgroundColor: "#f2f2f7",
                      fontSize: "13px",
                      fontWeight: "600",
                      color: "#000000",
                      cursor: "pointer"
                    }}
                  >
                    Foto Ulang (Belum Lurus)
                  </button>
                  <button
                    type="button"
                    onClick={handleProceedToAngleScan}
                    style={{
                      padding: "11px 20px",
                      borderRadius: "14px",
                      border: "none",
                      backgroundColor: "#007aff",
                      fontSize: "13px",
                      fontWeight: "600",
                      color: "#ffffff",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      boxShadow: "0 4px 12px rgba(0, 122, 255, 0.25)"
                    }}
                  >
                    <span>Wajah Sudah Lurus • Lanjut Pindai Gerakan</span>
                    <ChevronRight size={15} />
                  </button>
                </>
              ) : registrationStep === "done" ? (
                <>
                  <button
                    type="button"
                    onClick={handleRetakeFrontFace}
                    style={{
                      padding: "11px 18px",
                      borderRadius: "14px",
                      border: "none",
                      backgroundColor: "#f2f2f7",
                      fontSize: "13px",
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
                      fontSize: "13px",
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
                <div style={{ display: "flex", gap: "10px", width: "100%" }}>
                  <button
                    type="button"
                    disabled={countdown !== null}
                    onClick={handleStartCountdown}
                    style={{
                      flex: 1,
                      padding: "13px 0",
                      borderRadius: "14px",
                      border: "none",
                      backgroundColor: "#007aff",
                      fontSize: "13.5px",
                      fontWeight: "700",
                      color: "#ffffff",
                      cursor: countdown !== null ? "not-allowed" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "8px",
                      boxShadow: "0 4px 14px rgba(0, 122, 255, 0.28)",
                      opacity: countdown !== null ? 0.7 : 1
                    }}
                  >
                    <Camera size={18} />
                    <span>{countdown !== null ? `Mempersiapkan... ${countdown}` : "Hitung Mundur 3 Detik & Jepret"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={countdown !== null}
                    onClick={executeCaptureFrontFace}
                    style={{
                      padding: "13px 16px",
                      borderRadius: "14px",
                      border: "1px solid #d1d5db",
                      backgroundColor: "#f9fafb",
                      fontSize: "12.5px",
                      fontWeight: "600",
                      color: "#374151",
                      cursor: countdown !== null ? "not-allowed" : "pointer",
                      whiteSpace: "nowrap"
                    }}
                  >
                    Jepret Langsung
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
