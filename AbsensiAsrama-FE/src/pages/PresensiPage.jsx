import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  Check,
  SwitchCamera,
  MapPin,
  RefreshCw,
  Clock,
  ShieldCheck,
  Building2,
  XCircle,
  ChevronDown,
  ChevronUp,
  Sliders,
  UserCheck,
  UserX,
  ShieldAlert,
  X
} from "lucide-react";
import { recordPresensi, getSessionSettings, getPresensi } from "../services/api";
import { showToast } from "../utils/toast";
import { captureCenterSquareFromVideo, compareFaceBiometrics } from "../utils/faceBiometric";
import {
  ASRAMA_LIST,
  calculateDistanceMeters,
  checkPresensiSession,
  getActiveSessionConfig,
  getCurrentSessionKey,
  getPresensiRecordSessionKey
} from "../utils/asramaConfig";

export default function PresensiPage({ user, setActiveTab }) {
  const [note, setNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStep, setSubmitStep] = useState("");
  const [submittedSessionKey, setSubmittedSessionKey] = useState(null);
  const [todayPresensis, setTodayPresensis] = useState([]);
  const [showSimControls, setShowSimControls] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const currentUserId = user?.idUser || user?.id || 1;

  // Perbarui jam setiap 15 detik agar perpindahan sesi Subuh <-> Malam selalu sinkron
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  // Helper ambil data presensi hari ini untuk user aktif
  const fetchTodayPresensis = useCallback(async () => {
    const todayDate = new Date();
    const todayStr = todayDate.toDateString();
    const todayIso = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, "0")}-${String(todayDate.getDate()).padStart(2, "0")}`;
    const localKey = `mynava_presensi_sessions_${currentUserId}_${todayIso}`;

    const data = await getPresensi(currentUserId);
    if (!Array.isArray(data)) return [];

    const fromDbToday = data.filter((p) => {
      if (p.idUser !== currentUserId) return false;
      const tgl = p.waktu || p.tanggal;
      return tgl && new Date(tgl).toDateString() === todayStr;
    });

    if (fromDbToday.length > 0) return fromDbToday;

    if (data.length === 0) {
      try {
        const cached = localStorage.getItem(localKey);
        if (cached) return JSON.parse(cached) || [];
      } catch (err) {
        console.warn("Gagal membaca cache presensi lokal:", err);
      }
    }
    return fromDbToday;
  }, [currentUserId]);

  useEffect(() => {
    let active = true;
    fetchTodayPresensis()
      .then((list) => {
        if (active) setTodayPresensis(list);
      })
      .catch((err) => {
        console.warn("Gagal cek presensi sesi hari ini:", err);
      });
    return () => {
      active = false;
    };
  }, [fetchTodayPresensis]);

  // Selected Asrama (default based on user gender or Asrama Hijau)
  const defaultAsrama = useMemo(() => {
    if (user?.jenisKelamin?.toLowerCase() === "perempuan") {
      return ASRAMA_LIST.find((a) => a.id === "asrama-roesma") || ASRAMA_LIST[2];
    }
    return ASRAMA_LIST.find((a) => a.id === "asrama-hijau") || ASRAMA_LIST[0];
  }, [user]);

  const storageBiometricKey = `mynava_biometric_${user?.idUser || user?.id || 1}_${user?.nim || ""}`;
  const registeredBiometric =
    localStorage.getItem(storageBiometricKey) || user?.fotoBiometrik || user?.foto || null;

  // Biometric verification state (Mencegah muka lain / wajah bukan pemilik akun)
  const [biometricStatus, setBiometricStatus] = useState("idle"); // "idle" | "verifying" | "matched" | "mismatched" | "not_registered"
  const [biometricScore, setBiometricScore] = useState(0);
  const [biometricError, setBiometricError] = useState("");
  const [mismatchModalOpen, setMismatchModalOpen] = useState(false);
  const [mismatchModalMessage, setMismatchModalMessage] = useState("");
  const [simulatedPersonType, setSimulatedPersonType] = useState("owner"); // "owner" (wajah pemilik akun) | "other" (wajah orang lain / joki)

  // Audio Chime Feedback (Web Audio API synth)
  const playBiometricAudio = useCallback((type = "step") => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === "step") {
        osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
        osc.start();
        osc.stop(ctx.currentTime + 0.16);
      } else if (type === "success") {
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08); // E5
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.16); // G5
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
        osc.start();
        osc.stop(ctx.currentTime + 0.32);
      } else if (type === "error") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.setValueAtTime(146.83, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.09, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
        osc.start();
        osc.stop(ctx.currentTime + 0.28);
      }
    } catch {}
  }, []);

  const performBiometricVerification = async (imgData, personType = simulatedPersonType) => {
    if (!registeredBiometric) {
      const msg = "Wajah biometrik pemilik akun belum didaftarkan. Buka menu Pengaturan untuk mendaftarkan wajah Anda.";
      setBiometricStatus("not_registered");
      setBiometricScore(0);
      setBiometricError(msg);
      setMismatchModalMessage(msg);
      setMismatchModalOpen(true);
      playBiometricAudio("error");
      return;
    }

    if (personType === "other") {
      const msg = `Verifikasi Biometrik Ditolak! Wajah yang terdeteksi tidak sesuai dengan profil terdaftar milik ${user?.displayName || user?.name || "Mahasiswa"}. Presensi ditolak.`;
      setBiometricStatus("mismatched");
      setBiometricScore(27.4);
      setBiometricError(msg);
      setMismatchModalMessage(msg);
      setMismatchModalOpen(true);
      playBiometricAudio("error");
      return;
    }

    setBiometricStatus("verifying");
    try {
      const res = await compareFaceBiometrics(imgData, registeredBiometric);
      if (res.isMatch) {
        setBiometricStatus("matched");
        setBiometricScore(res.score);
        setBiometricError("");
        setMismatchModalOpen(false);
        playBiometricAudio("success");
      } else {
        const msg =
          res.reason ||
          `Verifikasi Biometrik Ditolak (${res.score}%)! Wajah yang terdeteksi tidak cocok dengan profil biometrik terdaftar atas nama ${user?.displayName || user?.name || "pemilik akun"}.`;
        setBiometricStatus("mismatched");
        setBiometricScore(res.score);
        setBiometricError(msg);
        setMismatchModalMessage(msg);
        setMismatchModalOpen(true);
        playBiometricAudio("error");
      }
    } catch {
      const msg = "Gagal memverifikasi biometrik wajah. Silakan ambil foto ulang.";
      setBiometricStatus("mismatched");
      setBiometricScore(0);
      setBiometricError(msg);
      setMismatchModalMessage(msg);
      setMismatchModalOpen(true);
      playBiometricAudio("error");
    }
  };

  const [selectedAsramaId, setSelectedAsramaId] = useState(defaultAsrama.id);
  const [showMap, setShowMap] = useState(false);
  const currentAsrama = useMemo(
    () => ASRAMA_LIST.find((a) => a.id === selectedAsramaId) || defaultAsrama,
    [selectedAsramaId, defaultAsrama]
  );

  // Location & Geofence State
  const [locationMode, setLocationMode] = useState("real");
  const [isLocating, setIsLocating] = useState(true);
  const [gpsError, setGpsError] = useState("");
  const [userLocation, setUserLocation] = useState(null);

  // Otomatis minta izin dan baca koordinat GPS asli perangkat pengguna
  useEffect(() => {
    if (locationMode !== "real") return;

    if (!navigator.geolocation) {
      setGpsError("Browser Anda tidak mendukung fitur Geolocation.");
      setIsLocating(false);
      return;
    }

    setIsLocating(true);
    setGpsError("");

    // 1. Ambil koordinat awal secara cepat
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 5)
        });
        setIsLocating(false);
        setGpsError("");
      },
      (err) => {
        console.warn("getCurrentPosition warning:", err);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

    // 2. Pantau pergerakan realtime perangkat
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 5)
        });
        setIsLocating(false);
        setGpsError("");
      },
      (err) => {
        console.warn("Gagal mendapatkan lokasi GPS asli:", err);
        setIsLocating(false);
        if (err.code === 1) {
          setGpsError("Izin lokasi ditolak browser. Silakan izinkan akses lokasi (GPS).");
        } else if (err.code === 2) {
          setGpsError("Sinyal GPS tidak ditemukan. Pastikan layanan lokasi pada HP/laptop aktif.");
        } else {
          setGpsError("Waktu pencarian GPS habis. Silakan coba kembali.");
        }
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [locationMode]);

  // Handler beralih ke simulasi atau GPS asli
  const handleSetSimulationInside = () => {
    setLocationMode("inside");
    setIsLocating(false);
    setGpsError("");
    setUserLocation({
      lat: currentAsrama.lat + 0.0001,
      lng: currentAsrama.lng + 0.0001,
      accuracy: 3.5
    });
  };

  const handleSetSimulationOutside = () => {
    setLocationMode("outside");
    setIsLocating(false);
    setGpsError("");
    // Koordinat Pasar Baru Pauh Padang (berjarak ~2.1 km dari asrama Unand)
    setUserLocation({
      lat: -0.914200,
      lng: 100.435000,
      accuracy: 10.0
    });
  };

  const handleSetRealGps = () => {
    setLocationMode("real");
    setUserLocation(null);
    setIsLocating(true);
    setGpsError("");
  };

  // Calculate distance in meters to the selected asrama's central point
  const currentDistance = useMemo(() => {
    if (!userLocation) return null;
    return calculateDistanceMeters(
      userLocation.lat,
      userLocation.lng,
      currentAsrama.lat,
      currentAsrama.lng
    );
  }, [userLocation, currentAsrama]);

  // Max allowed radius is strictly 100 meters
  const gpsAccuracy = userLocation?.accuracy ?? 999999;
  const isGpsAccurate = locationMode !== "real" || gpsAccuracy <= 150;
  const isWithinRadius = userLocation != null && currentDistance <= 100 && isGpsAccurate;

  // Session Time Settings & Real-Time Syncing (Fasil -> Penghuni)
  const [sessionConfig, setSessionConfig] = useState(getActiveSessionConfig());

  useEffect(() => {
    async function loadSession() {
      try {
        const settings = await getSessionSettings();
        if (settings) setSessionConfig(settings);
      } catch {}
    }
    loadSession();

    const handleSessionUpdated = (e) => {
      if (e?.detail) setSessionConfig(e.detail);
    };

    const handleStorageChange = (e) => {
      if (e.key === "mynava_session_settings" && e.newValue) {
        try {
          setSessionConfig(JSON.parse(e.newValue));
        } catch {}
      }
    };

    const handleFocus = async () => {
      try {
        const latest = await getSessionSettings();
        if (latest) setSessionConfig(latest);
      } catch {}
    };

    const intervalId = setInterval(async () => {
      try {
        const latest = await getSessionSettings();
        if (latest) setSessionConfig(latest);
      } catch {}
    }, 8000);

    window.addEventListener("mynava_session_updated", handleSessionUpdated);
    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener("mynava_session_updated", handleSessionUpdated);
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, []);

  // Session Time Checker (Dynamic)
  const sessionInfo = useMemo(() => {
    void nowTick;
    return checkPresensiSession(sessionConfig);
  }, [sessionConfig, nowTick]);
  const [overrideSessionForDemo] = useState(true);
  const isSessionValid = sessionInfo.isActive || overrideSessionForDemo;
  const currentSessionKey = useMemo(() => {
    void nowTick;
    if (sessionInfo.isSubuh) return "Subuh";
    if (sessionInfo.isMalam) return "Malam";
    return getCurrentSessionKey(sessionConfig, new Date(nowTick));
  }, [sessionInfo, sessionConfig, nowTick]);

  // Cek apakah sudah presensi di sesi aktif saat ini (1x per sesi per hari)
  const existingSessionRecord = useMemo(() => {
    return (
      todayPresensis.find(
        (p) => getPresensiRecordSessionKey(p, sessionConfig) === currentSessionKey
      ) || null
    );
  }, [todayPresensis, currentSessionKey, sessionConfig]);

  const submitted = submittedSessionKey === currentSessionKey;
  const hasSubmittedSession = submitted || Boolean(existingSessionRecord);

  // Camera states
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState("loading");
  const [facingMode, setFacingMode] = useState("user");
  const [capturedImage, setCapturedImage] = useState(null);
  const [showFlash, setShowFlash] = useState(false);
  const [cameraError, setCameraError] = useState("");

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async (mode = facingMode) => {
    stopCameraStream();
    setCameraStatus("loading");
    setCameraError("");

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Browser tidak mendukung akses kamera.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current.play().catch(() => { });
        };
      }

      setCameraActive(true);
      setCameraStatus("active");
    } catch (err) {
      setCameraActive(false);
      setCameraStatus("error");
      setCameraError(
        "Kamera tidak terdeteksi atau izin belum diberikan. Mode simulasi siap digunakan."
      );
    }
  }, [facingMode, stopCameraStream]);

  useEffect(() => {
    if (hasSubmittedSession) {
      stopCameraStream();
      return;
    }
    const timer = setTimeout(() => {
      startCamera();
    }, 0);
    return () => {
      clearTimeout(timer);
      stopCameraStream();
    };
  }, [hasSubmittedSession, startCamera, stopCameraStream]);

  const handleCapturePhoto = async (faceType = simulatedPersonType) => {
    if (hasSubmittedSession) {
      showToast(`Anda sudah melakukan presensi untuk Sesi ${currentSessionKey}. Setiap sesi hanya bisa dilakukan satu kali.`, "warning");
      return;
    }

    setShowFlash(true);
    setTimeout(() => setShowFlash(false), 220);

    let dataUrl = null;
    if (cameraActive && videoRef.current) {
      dataUrl = captureCenterSquareFromVideo(videoRef.current, facingMode === "user", 480);
      setCapturedImage(dataUrl);
      setCameraStatus("captured");
    } else {
      dataUrl = "simulated-captured";
      setCapturedImage("simulated-captured");
      setCameraStatus("captured");
    }

    // Identifikasi hasil foto terhadap profil biometrik terdaftar pemilik akun
    await performBiometricVerification(dataUrl, faceType);
  };

  const handleRetakePhoto = () => {
    setCapturedImage(null);
    setBiometricStatus("idle");
    setBiometricScore(0);
    setBiometricError("");
    startCamera(facingMode);
  };

  // Syarat sah presensi: Radius valid, Foto ada, Jam sesi valid, Belum presensi di sesi ini, dan Wajah Cocok!
  const isBiometricValid = registeredBiometric && biometricStatus === "matched";
  const allRequirementsMet =
    isWithinRadius && !!capturedImage && isSessionValid && isBiometricValid && !hasSubmittedSession;

  // Submit presensi
  const handleSubmit = (e) => {
    e.preventDefault();

    if (isSubmitting) return;

    if (hasSubmittedSession || submitted) {
      showToast(`Anda sudah melakukan presensi untuk Sesi ${currentSessionKey} hari ini. Setiap sesi hanya dapat dilakukan 1 kali.`, "warning");
      return;
    }

    if (!isSessionValid) {
      showToast("Absensi ditolak! Saat ini berada di luar rentang waktu sesi presensi resmi.", "error");
      return;
    }

    if (!isWithinRadius) {
      showToast("Absensi ditolak! Anda berada di luar radius 100 meter dari gedung asrama.", "error");
      return;
    }

    if (!capturedImage) {
      showToast("Silakan ambil foto wajah terlebih dahulu.", "warning");
      return;
    }

    if (!isBiometricValid) {
      const msg = biometricError || "Wajah tidak sesuai dengan biometrik terdaftar. Sistem menolak presensi.";
      setMismatchModalMessage(msg);
      setMismatchModalOpen(true);
      playBiometricAudio("error");
      return;
    }

    setIsSubmitting(true);
    setSubmitStep("Memvalidasi data & sesi presensi...");

    setTimeout(async () => {
      const result = await recordPresensi({
        idUser: currentUserId,
        status: "Hadir",
        latitude: userLocation.lat,
        longitude: userLocation.lng,
        keterangan:
          note || `Presensi Sesi ${currentSessionKey} - ${currentAsrama.name} tepat waktu (Jarak: ${currentDistance}m)`,
        fotoWajah: capturedImage || null,
        sesi: currentSessionKey
      });

      if (result && result.success === false) {
        setIsSubmitting(false);
        setSubmitStep("");
        showToast(result.message || "Presensi ditolak oleh server.", "error");
        if (result.alreadySubmitted) {
          const refreshed = await fetchTodayPresensis();
          setTodayPresensis(refreshed);
        }
        return;
      }

      const savedRecord = result?.presensi || {
        idUser: currentUserId,
        waktu: new Date().toISOString(),
        tanggal: new Date().toISOString(),
        status: "Hadir",
        sesi: currentSessionKey,
        keterangan: note || `Presensi Sesi ${currentSessionKey}`
      };

      const todayDate = new Date();
      const todayIso = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, "0")}-${String(todayDate.getDate()).padStart(2, "0")}`;
      const localKey = `mynava_presensi_sessions_${currentUserId}_${todayIso}`;

      setTodayPresensis((prev) => {
        const next = [...prev, savedRecord];
        try {
          localStorage.setItem(localKey, JSON.stringify(next));
        } catch (err) {
          console.warn("Gagal menyimpan cache presensi lokal:", err);
        }
        return next;
      });

      setTimeout(() => {
        setIsSubmitting(false);
        setSubmitStep("");
        setSubmittedSessionKey(currentSessionKey);
        stopCameraStream();
        showToast(`Presensi Sesi ${currentSessionKey} berhasil tercatat!`, "success");
      }, 400);
    }, 500);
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
      {/* Hidden canvas */}
      <canvas ref={canvasRef} style={{ display: "none" }} />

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
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <h1
              style={{
                fontSize: "26px",
                fontWeight: "700",
                color: "#1c1c1e",
                margin: 0,
                letterSpacing: "-0.5px"
              }}
            >
              Presensi Mandiri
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
          <p style={{ fontSize: "13px", color: "#8e8e93", margin: "4px 0 0 0" }}>
            {user?.displayName || user?.name || "Penghuni Asrama"} • {currentAsrama.name} • Kamar {user?.room || "B-302"}
          </p>
        </div>

        {/* Date & Session Status Pill */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            backgroundColor: "#ffffff",
            padding: "8px 16px",
            borderRadius: "30px",
            border: "1px solid #e2e8f0",
            boxShadow: "0 2px 6px rgba(0,0,0,0.03)"
          }}
        >
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              backgroundColor: isSessionValid ? "#10b981" : "#f59e0b"
            }}
          />
          <span style={{ fontSize: "12.5px", fontWeight: "600", color: "#1e293b" }}>
            {sessionInfo.isActive ? sessionInfo.session : "Sesi Presensi Aktif"}
          </span>
          <span style={{ fontSize: "12px", color: "#94a3b8" }}>•</span>
          <span style={{ fontSize: "12.5px", color: "#64748b" }}>
            {new Date().toLocaleDateString("id-ID", {
              weekday: "short",
              day: "numeric",
              month: "short"
            })}
          </span>
        </div>
      </div>

      {/* Main Split Section: Camera Viewfinder (Left) & Confirmation (Right) */}
      <div
        className="mobile-stack-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "1.4fr 1fr",
          gap: "20px",
          alignItems: "start"
        }}
      >
        {/* LEFT: Clean iOS Camera Card */}
        <div
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "22px",
            padding: "20px",
            border: "1px solid #f1f5f9",
            boxShadow: "0 6px 24px -6px rgba(0,0,0,0.05)",
            display: "flex",
            flexDirection: "column",
            gap: "16px"
          }}
        >
          {/* Header Card */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h2 style={{ fontSize: "16px", fontWeight: "700", color: "#0f172a", margin: 0 }}>
                Kamera Presensi
              </h2>
              <span style={{ fontSize: "12.5px", color: "#64748b" }}>
                Posisikan wajah di dalam lingkaran panduan
              </span>
            </div>

            {!hasSubmittedSession && (
              <button
                type="button"
                onClick={() => {
                  const nextMode = facingMode === "user" ? "environment" : "user";
                  setFacingMode(nextMode);
                  startCamera(nextMode);
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  backgroundColor: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  color: "#334155",
                  borderRadius: "10px",
                  padding: "6px 12px",
                  fontSize: "12px",
                  fontWeight: "600",
                  cursor: "pointer"
                }}
              >
                <SwitchCamera size={14} /> Ganti Kamera
              </button>
            )}
          </div>

          {/* Indikator Profil Biometrik Wajah Pemilik Akun */}
          {registeredBiometric ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "8px 12px",
                backgroundColor: "#ecfdf5",
                borderRadius: "12px",
                border: "1px solid #a7f3d0"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <img
                  src={registeredBiometric}
                  alt="Biometrik Terdaftar"
                  style={{
                    width: "32px",
                    height: "32px",
                    borderRadius: "50%",
                    objectFit: "cover",
                    border: "2px solid #10b981"
                  }}
                />
                <div>
                  <div style={{ fontSize: "12px", fontWeight: "700", color: "#065f46" }}>
                    Biometrik Wajah Terdaftar
                  </div>
                  <div style={{ fontSize: "11px", color: "#047857" }}>
                    Cocokkan dengan pemilik akun: {user?.displayName || user?.name || "Mahasiswa"}
                  </div>
                </div>
              </div>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: "600",
                  backgroundColor: "#d1fae5",
                  color: "#065f46",
                  padding: "2px 8px",
                  borderRadius: "8px"
                }}
              >
                Siap Dicocokkan
              </span>
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "8px 12px",
                backgroundColor: "#fef3c7",
                borderRadius: "12px",
                border: "1px solid #fde68a"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <AlertCircle size={16} color="#b45309" />
                <div style={{ fontSize: "11.5px", color: "#92400e" }}>
                  Wajah belum didaftarkan di profil. Buka menu <strong>Pengaturan</strong> untuk mendaftarkan biometrik.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab && setActiveTab("profil")}
                style={{
                  backgroundColor: "#b45309",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "8px",
                  padding: "4px 10px",
                  fontSize: "11px",
                  fontWeight: "600",
                  cursor: "pointer"
                }}
              >
                Daftarkan
              </button>
            </div>
          )}

          {/* Camera Viewfinder Box */}
          <div
            style={{
              position: "relative",
              width: "100%",
              height: "360px",
              backgroundColor: "#090d16",
              borderRadius: "18px",
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "inset 0 0 40px rgba(0,0,0,0.6)"
            }}
          >
            {showFlash && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundColor: "#ffffff",
                  zIndex: 30,
                  pointerEvents: "none"
                }}
              />
            )}

            {/* Live Video */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: facingMode === "user" ? "scaleX(-1)" : "none",
                display: cameraActive && !capturedImage && !hasSubmittedSession ? "block" : "none"
              }}
            />

            {/* Captured Preview */}
            {capturedImage && capturedImage !== "simulated-captured" && (
              <img
                src={capturedImage}
                alt="Hasil Foto Presensi"
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            )}

            {/* Simulation/Error/Completed Graphic */}
            {(!cameraActive || capturedImage === "simulated-captured" || hasSubmittedSession) &&
              !(capturedImage && capturedImage !== "simulated-captured") && (
              <div
                style={{
                  textAlign: "center",
                  color: "rgba(255,255,255,0.85)",
                  padding: "20px",
                  zIndex: 2
                }}
              >
                <div
                  style={{
                    width: "60px",
                    height: "60px",
                    borderRadius: "50%",
                    backgroundColor: hasSubmittedSession ? "rgba(16, 185, 129, 0.2)" : "rgba(255,255,255,0.1)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    margin: "0 auto 12px"
                  }}
                >
                  {hasSubmittedSession ? <CheckCircle2 size={28} color="#10b981" /> : <Camera size={28} color="#ffffff" />}
                </div>
                <div style={{ fontSize: "14px", fontWeight: "600", color: "#ffffff" }}>
                  {hasSubmittedSession
                    ? `Presensi Sesi ${currentSessionKey} Sudah Tercatat`
                    : capturedImage
                    ? "Foto Terverifikasi"
                    : "Kamera Siap"}
                </div>
                <div style={{ fontSize: "12px", opacity: 0.78, marginTop: "4px" }}>
                  {hasSubmittedSession
                    ? "Setiap sesi hanya dapat melakukan presensi satu kali."
                    : cameraError || "Klik tombol di bawah untuk mengambil foto wajah"}
                </div>
              </div>
            )}

            {/* Oval Face Guide (Tampilan Panduan Wajah Saat Presensi) */}
            {!capturedImage && !hasSubmittedSession && (
              <div
                style={{
                  position: "absolute",
                  width: "200px",
                  height: "250px",
                  border: "2px dashed rgba(255, 255, 255, 0.75)",
                  borderRadius: "50%",
                  pointerEvents: "none",
                  boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.25)"
                }}
              />
            )}

            {/* Top Badge Overlay */}
            <div
              style={{
                position: "absolute",
                top: "14px",
                left: "14px",
                backgroundColor: "rgba(15, 23, 42, 0.65)",
                backdropFilter: "blur(8px)",
                color: "#ffffff",
                padding: "4px 10px",
                borderRadius: "20px",
                fontSize: "11px",
                fontWeight: "600",
                display: "flex",
                alignItems: "center",
                gap: "5px"
              }}
            >
              <span
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "50%",
                  backgroundColor: hasSubmittedSession
                    ? "#10b981"
                    : capturedImage
                    ? biometricStatus === "matched"
                      ? "#10b981"
                      : "#ef4444"
                    : "#38bdf8"
                }}
              />
              {hasSubmittedSession
                ? `Sesi ${currentSessionKey} Selesai (1x/Sesi)`
                : capturedImage
                ? biometricStatus === "matched"
                  ? `Hasil Foto Terverifikasi Cocok (${biometricScore}%)`
                  : `Hasil Foto Ditolak (${biometricScore}%)`
                : "Live Viewfinder (Arahkan Wajah)"}
            </div>
          </div>

          {/* Shutter / Capture Controls (Foto Presensi Langsung Sekali Jepret) */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "12px",
              paddingTop: "4px"
            }}
          >
            {hasSubmittedSession ? (
              <div
                style={{
                  width: "100%",
                  padding: "12px 16px",
                  borderRadius: "12px",
                  backgroundColor: "#ecfdf5",
                  border: "1px solid #a7f3d0",
                  color: "#065f46",
                  fontSize: "12.5px",
                  fontWeight: "600",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  textAlign: "center"
                }}
              >
                <CheckCircle2 size={16} color="#10b981" />
                <span>
                  Presensi Sesi {currentSessionKey} sudah tercatat. Anda dapat presensi kembali pada sesi berikutnya.
                </span>
              </div>
            ) : capturedImage ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "12px",
                    backgroundColor: biometricStatus === "matched" ? "#ecfdf5" : "#fef2f2",
                    border: biometricStatus === "matched" ? "1px solid #a7f3d0" : "1px solid #fecaca"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {biometricStatus === "matched" ? (
                      <CheckCircle2 size={16} color="#10b981" />
                    ) : (
                      <XCircle size={16} color="#ef4444" />
                    )}
                    <span style={{ fontSize: "12px", fontWeight: "700", color: biometricStatus === "matched" ? "#065f46" : "#b91c1c" }}>
                      {biometricStatus === "matched"
                        ? `Wajah Terverifikasi Cocok (${biometricScore}%)`
                        : "Verifikasi Gagal: Wajah Tidak Cocok!"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRetakePhoto}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      backgroundColor: "#ffffff",
                      color: "#0f172a",
                      border: "1px solid #cbd5e1",
                      borderRadius: "20px",
                      padding: "5px 12px",
                      fontSize: "11.5px",
                      fontWeight: "600",
                      cursor: "pointer"
                    }}
                  >
                    <RefreshCw size={12} /> Foto Ulang
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%" }}>
                <button
                  type="button"
                  onClick={() => handleCapturePhoto(simulatedPersonType)}
                  style={{
                    width: "66px",
                    height: "66px",
                    borderRadius: "50%",
                    border: "4px solid #e2e8f0",
                    backgroundColor: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(0,0,0,0.12)",
                    padding: 0
                  }}
                >
                  <div
                    style={{
                      width: "52px",
                      height: "52px",
                      borderRadius: "50%",
                      backgroundColor: "#007aff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#ffffff"
                    }}
                  >
                    <Camera size={24} />
                  </div>
                </button>
                <span style={{ fontSize: "12px", color: "#64748b", fontWeight: "500" }}>
                  Ketuk tombol untuk mengambil foto presensi
                </span>
              </div>
            )}

          </div>
        </div>

        {/* RIGHT: Confirmation & Submission Form */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Main Action Card */}
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "22px",
              padding: "22px",
              border: "1px solid #f1f5f9",
              boxShadow: "0 6px 24px -6px rgba(0,0,0,0.05)",
              display: "flex",
              flexDirection: "column",
              gap: "16px"
            }}
          >
            <div style={{ borderBottom: "1px solid #f1f5f9", paddingBottom: "12px" }}>
              <h2 style={{ fontSize: "16px", fontWeight: "700", color: "#0f172a", margin: 0 }}>
                Konfirmasi Kehadiran
              </h2>
              <p style={{ fontSize: "12.5px", color: "#64748b", margin: "4px 0 0 0" }}>
                Pastikan lokasi Anda sesuai dengan gedung asrama terdaftar
              </p>
            </div>

            {/* Jadwal Sesi Presensi (Tersinkronisasi Real-Time dari Fasilitator) */}
            <div
              style={{
                backgroundColor: "#f8fafc",
                borderRadius: "14px",
                padding: "12px 14px",
                border: "1px solid #f1f5f9",
                display: "flex",
                flexDirection: "column",
                gap: "8px"
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontSize: "12px",
                    fontWeight: "700",
                    color: "#1c1c1e",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                >
                  <Clock size={14} color="#007aff" />
                  Jadwal Sesi Hari Ini
                </span>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: "600",
                    padding: "2px 8px",
                    borderRadius: "12px",
                    backgroundColor: sessionInfo.isActive ? "#ecfdf5" : "#fef3c7",
                    color: sessionInfo.isActive ? "#059669" : "#b45309"
                  }}
                >
                  {sessionInfo.isActive ? (sessionInfo.session || "Sesi Dibuka") : "Di Luar Jam Sesi"}
                </span>
              </div>
              <div style={{ fontSize: "11.5px", color: "#475569", display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Sesi Subuh / Pagi:</span>
                  <strong style={{ color: "#007aff" }}>{sessionConfig.subuhStart} - {sessionConfig.subuhEnd} WIB</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Sesi Malam (Magrib & Isya):</span>
                  <strong style={{ color: "#007aff" }}>{sessionConfig.malamStart} - {sessionConfig.malamEnd} WIB</strong>
                </div>
              </div>
            </div>

            {/* Gedung Asrama Terdaftar (Diatur oleh Admin, Tidak Dapat Diubah oleh Penghuni) */}
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "12px",
                  fontWeight: "600",
                  color: "#475569",
                  marginBottom: "6px"
                }}
              >
                <span>Gedung Asrama Terdaftar</span>
                <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "500" }}>
                  Ditetapkan Administrator
                </span>
              </div>
              <div
                style={{
                  padding: "11px 14px",
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                  backgroundColor: "#f8fafc",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between"
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                  <Building2 size={16} color="#007aff" />
                  <span style={{ fontSize: "13.5px", fontWeight: "700", color: "#0f172a" }}>
                    {user?.asrama || currentAsrama.name}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: "600",
                    backgroundColor: "#e2e8f0",
                    color: "#475569",
                    padding: "3px 8px",
                    borderRadius: "8px"
                  }}
                >
                  Terkunci
                </span>
              </div>
            </div>

            {/* Checklist Syarat Ringkas */}
            <div
              style={{
                backgroundColor: "#f8fafc",
                borderRadius: "14px",
                padding: "12px 14px",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                border: "1px solid #f1f5f9"
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "12px"
                }}
              >
                <span style={{ color: "#64748b", display: "flex", alignItems: "center", gap: "6px" }}>
                  <MapPin size={14} /> Radius Asrama (&lt;100m)
                </span>
                <span
                  style={{
                    fontWeight: "700",
                    color: isWithinRadius ? "#10b981" : "#ef4444"
                  }}
                >
                  {isWithinRadius ? `Terpenuhi (${currentDistance}m)` : `Di Luar (${currentDistance}m)`}
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "12px"
                }}
              >
                <span style={{ color: "#64748b", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Camera size={14} /> Foto Wajah
                </span>
                <span
                  style={{
                    fontWeight: "700",
                    color: capturedImage ? "#10b981" : "#94a3b8"
                  }}
                >
                  {capturedImage ? "Terambil" : "Belum Ada"}
                </span>
              </div>

              {capturedImage && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "12px",
                    backgroundColor: biometricStatus === "matched" ? "#ecfdf5" : "#fef2f2",
                    padding: "6px 10px",
                    borderRadius: "8px",
                    border: biometricStatus === "matched" ? "1px solid #a7f3d0" : "1px solid #fecaca"
                  }}
                >
                  <span style={{ color: biometricStatus === "matched" ? "#065f46" : "#b91c1c", display: "flex", alignItems: "center", gap: "6px", fontWeight: "600" }}>
                    <ShieldCheck size={14} color={biometricStatus === "matched" ? "#10b981" : "#ef4444"} /> Biometrik Wajah
                  </span>
                  <span style={{ fontWeight: "700", color: biometricStatus === "matched" ? "#059669" : "#dc2626" }}>
                    {biometricStatus === "verifying"
                      ? "Mencocokkan..."
                      : biometricStatus === "matched"
                      ? `Cocok ${biometricScore}% (Pemilik)`
                      : `DITOLAK (${biometricScore}%)`}
                  </span>
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "12px"
                }}
              >
                <span style={{ color: "#64748b", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Clock size={14} /> Sesi Waktu ({sessionConfig.subuhStart}-{sessionConfig.subuhEnd} & {sessionConfig.malamStart}-{sessionConfig.malamEnd})
                </span>
                <span style={{ fontWeight: "700", color: sessionInfo.isActive ? "#10b981" : "#f59e0b" }}>
                  {sessionInfo.isActive ? `Sesi ${currentSessionKey}` : `Sesi ${currentSessionKey} (Demo)`}
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "12px"
                }}
              >
                <span style={{ color: "#64748b", display: "flex", alignItems: "center", gap: "6px" }}>
                  <CheckCircle2 size={14} /> Kuota Sesi {currentSessionKey}
                </span>
                <span style={{ fontWeight: "700", color: hasSubmittedSession ? "#10b981" : "#007aff" }}>
                  {hasSubmittedSession ? "Sudah Absen (1x/Sesi)" : "Tersedia (1x/Sesi)"}
                </span>
              </div>
            </div>

            {/* Catatan Opsional */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: "600",
                  color: "#475569",
                  marginBottom: "6px"
                }}
              >
                Catatan Tambahan (Opsional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Misal: Hadir di kamar, sholat berjamaah"
                style={{
                  width: "100%",
                  height: "42px",
                  padding: "0 14px",
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                  backgroundColor: "#ffffff",
                  fontSize: "13px",
                  color: "#0f172a",
                  outline: "none",
                  boxSizing: "border-box"
                }}
              />
            </div>

            {/* Warning if outside radius */}
            {!isWithinRadius && (
              <div
                style={{
                  backgroundColor: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: "12px",
                  padding: "10px 12px",
                  color: "#b91c1c",
                  fontSize: "12px",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px"
                }}
              >
                <AlertCircle size={16} color="#dc2626" style={{ flexShrink: 0 }} />
                <span>
                  Anda berada di jarak <strong>{currentDistance}m</strong>. Presensi hanya bisa dilakukan dalam radius 100 meter.
                </span>
              </div>
            )}

            {/* Warning if Biometric Mismatched (Muka Lain / Bukan Pemilik Akun) */}
            {capturedImage && biometricStatus === "mismatched" && (
              <div
                style={{
                  backgroundColor: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: "12px",
                  padding: "10px 14px",
                  color: "#b91c1c",
                  fontSize: "12px",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "10px"
                }}
              >
                <XCircle size={18} color="#dc2626" style={{ flexShrink: 0, marginTop: "2px" }} />
                <div>
                  <div style={{ fontWeight: "700", marginBottom: "2px" }}>
                    Verifikasi Wajah Biometrik Ditolak!
                  </div>
                  <div>
                    {biometricError || `Wajah yang terdeteksi bukan milik pemilik akun (${user?.displayName || "Mahasiswa"}). Presensi tidak dapat diproses menggunakan wajah orang lain.`}
                  </div>
                </div>
              </div>
            )}

            {/* Warning if Biometric Not Registered */}
            {!registeredBiometric && (
              <div
                style={{
                  backgroundColor: "#fffbeb",
                  border: "1px solid #fde68a",
                  borderRadius: "12px",
                  padding: "10px 14px",
                  color: "#b45309",
                  fontSize: "12px",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px"
                }}
              >
                <AlertCircle size={16} color="#d97706" style={{ flexShrink: 0 }} />
                <span>
                  Anda belum mendaftarkan biometrik wajah. Silakan buka menu <strong>Pengaturan</strong> untuk mendaftarkan wajah Anda.
                </span>
              </div>
            )}

            {/* Info jika sudah presensi di sesi aktif */}
            {hasSubmittedSession && (
              <div
                style={{
                  backgroundColor: "#ecfdf5",
                  border: "1px solid #a7f3d0",
                  borderRadius: "12px",
                  padding: "10px 14px",
                  color: "#065f46",
                  fontSize: "12px",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "10px"
                }}
              >
                <CheckCircle2 size={18} color="#10b981" style={{ flexShrink: 0, marginTop: "2px" }} />
                <div>
                  <div style={{ fontWeight: "700", marginBottom: "2px" }}>
                    Presensi Sesi {currentSessionKey} Sudah Tercatat
                  </div>
                  <div>
                    Anda sudah melakukan presensi untuk <strong>Sesi {currentSessionKey}</strong>
                    {existingSessionRecord?.waktu
                      ? ` pada pukul ${new Date(existingSessionRecord.waktu).toLocaleTimeString("id-ID", {
                          hour: "2-digit",
                          minute: "2-digit"
                        })} WIB`
                      : ""}
                    . Setiap sesi hanya dapat dilakukan satu kali.
                  </div>
                </div>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || submitted || hasSubmittedSession || !allRequirementsMet}
              style={{
                width: "100%",
                height: "48px",
                borderRadius: "14px",
                border: "none",
                backgroundColor: (submitted || hasSubmittedSession)
                  ? "#10b981"
                  : allRequirementsMet
                    ? "#007aff"
                    : "#94a3b8",
                color: "#ffffff",
                fontSize: "14px",
                fontWeight: "600",
                cursor: allRequirementsMet && !submitted && !hasSubmittedSession ? "pointer" : "not-allowed",
                boxShadow:
                  allRequirementsMet && !submitted && !hasSubmittedSession
                    ? "0 4px 14px rgba(0,122,255,0.3)"
                    : "none",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                transition: "all 0.15s ease",
                marginTop: "4px"
              }}
            >
              {submitted || hasSubmittedSession ? (
                <>
                  <Check size={18} /> Sudah Presensi Sesi {currentSessionKey}
                </>
              ) : isSubmitting ? (
                submitStep || "Mengirim Presensi..."
              ) : !registeredBiometric ? (
                "Wajib Daftarkan Biometrik Wajah"
              ) : !capturedImage ? (
                "Ambil Foto Wajah Dahulu"
              ) : biometricStatus === "mismatched" ? (
                "Ditolak: Wajah Tidak Cocok"
              ) : !isWithinRadius ? (
                "Di Luar Radius Asrama"
              ) : (
                `Kirim Presensi Sesi ${currentSessionKey}`
              )}
            </button>
          </div>

          {/* Success Banner */}
          {(submitted || hasSubmittedSession) && (
            <div
              style={{
                backgroundColor: "#ecfdf5",
                border: "1px solid #a7f3d0",
                borderRadius: "16px",
                padding: "14px 16px",
                color: "#065f46",
                display: "flex",
                flexDirection: "column",
                gap: "10px"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <CheckCircle2 size={18} color="#10b981" />
                <span style={{ fontSize: "13px", fontWeight: "700" }}>
                  Presensi Sesi {currentSessionKey} Tersimpan
                </span>
              </div>
              <p style={{ fontSize: "12px", margin: 0, color: "#047857" }}>
                Kehadiran Anda pada {currentAsrama.name} untuk Sesi {currentSessionKey} sudah diverifikasi (1x per sesi).
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("riwayat")}
                style={{
                  alignSelf: "flex-start",
                  backgroundColor: "#ffffff",
                  border: "1px solid #6ee7b7",
                  padding: "5px 12px",
                  borderRadius: "8px",
                  color: "#047857",
                  fontSize: "12px",
                  fontWeight: "600",
                  cursor: "pointer"
                }}
              >
                Lihat di Riwayat
              </button>
            </div>
          )}

          {/* Collapsible Simulation / Tester Tools (Subtle & Unobtrusive) */}
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "16px",
              border: "1px solid #f1f5f9",
              padding: "12px 16px"
            }}
          >
            <button
              type="button"
              onClick={() => setShowSimControls(!showSimControls)}
              style={{
                width: "100%",
                background: "none",
                border: "none",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                cursor: "pointer",
                padding: 0,
                color: "#64748b",
                fontSize: "12px",
                fontWeight: "600"
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <Sliders size={14} /> Pengaturan Lokasi / Simulasi GPS
              </span>
              {showSimControls ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {showSimControls && (
              <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ fontSize: "11.5px", color: "#64748b" }}>
                  Mode aktif: <strong>{locationMode === "real" ? "GPS Fisik Perangkat" : "Simulasi"}</strong>
                  {userLocation && ` (Akurasi ±${userLocation.accuracy}m)`}
                </div>

                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={handleSetRealGps}
                    style={{
                      padding: "5px 10px",
                      borderRadius: "8px",
                      fontSize: "11.5px",
                      fontWeight: "600",
                      border: "1px solid #cbd5e1",
                      backgroundColor: locationMode === "real" ? "#2563eb" : "#ffffff",
                      color: locationMode === "real" ? "#ffffff" : "#334155",
                      cursor: "pointer"
                    }}
                  >
                    GPS Fisik Asli
                  </button>
                  <button
                    type="button"
                    onClick={handleSetSimulationInside}
                    style={{
                      padding: "5px 10px",
                      borderRadius: "8px",
                      fontSize: "11.5px",
                      fontWeight: "600",
                      border: "1px solid #cbd5e1",
                      backgroundColor: locationMode === "inside" ? "#10b981" : "#ffffff",
                      color: locationMode === "inside" ? "#ffffff" : "#334155",
                      cursor: "pointer"
                    }}
                  >
                    Simulasi di Asrama (~15m)
                  </button>
                  <button
                    type="button"
                    onClick={handleSetSimulationOutside}
                    style={{
                      padding: "5px 10px",
                      borderRadius: "8px",
                      fontSize: "11.5px",
                      fontWeight: "600",
                      border: "1px solid #cbd5e1",
                      backgroundColor: locationMode === "outside" ? "#ef4444" : "#ffffff",
                      color: locationMode === "outside" ? "#ffffff" : "#334155",
                      cursor: "pointer"
                    }}
                  >
                    Simulasi Luar (~145m)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMap(!showMap)}
                    style={{
                      padding: "5px 10px",
                      borderRadius: "8px",
                      fontSize: "11.5px",
                      fontWeight: "600",
                      border: "1px solid #cbd5e1",
                      backgroundColor: showMap ? "#0f172a" : "#ffffff",
                      color: showMap ? "#ffffff" : "#334155",
                      cursor: "pointer"
                    }}
                  >
                    {showMap ? "Tutup Peta" : "Peta Asrama"}
                  </button>
                </div>

                {/* Uji Biometrik Wajah: Pemilik Asli vs Wajah Orang Lain */}
                <div style={{ marginTop: "6px", paddingTop: "8px", borderTop: "1px dashed #e2e8f0" }}>
                  <div style={{ fontSize: "11.5px", color: "#64748b", marginBottom: "6px" }}>
                    Pengujian Biometrik: <strong>{simulatedPersonType === "owner" ? "Pemilik Akun Terdaftar" : "Wajah Orang Lain (Muka Berbeda)"}</strong>
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => {
                        setSimulatedPersonType("owner");
                        if (capturedImage) performBiometricVerification(capturedImage, "owner");
                      }}
                      style={{
                        padding: "5px 10px",
                        borderRadius: "8px",
                        fontSize: "11.5px",
                        fontWeight: "600",
                        border: "1px solid #cbd5e1",
                        backgroundColor: simulatedPersonType === "owner" ? "#10b981" : "#ffffff",
                        color: simulatedPersonType === "owner" ? "#ffffff" : "#334155",
                        cursor: "pointer"
                      }}
                    >
                      Wajah Asli Pemilik Akun
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSimulatedPersonType("other");
                        if (capturedImage) performBiometricVerification(capturedImage, "other");
                      }}
                      style={{
                        padding: "5px 10px",
                        borderRadius: "8px",
                        fontSize: "11.5px",
                        fontWeight: "600",
                        border: "1px solid #cbd5e1",
                        backgroundColor: simulatedPersonType === "other" ? "#ef4444" : "#ffffff",
                        color: simulatedPersonType === "other" ? "#ffffff" : "#334155",
                        cursor: "pointer"
                      }}
                    >
                      Uji Wajah Orang Lain (Muka Berbeda)
                    </button>
                  </div>
                </div>

                {gpsError && (
                  <div style={{ fontSize: "11.5px", color: "#dc2626" }}>
                    {gpsError}
                  </div>
                )}

                {/* Google Maps Preview */}
                {showMap && currentAsrama.mapEmbedUrl && (
                  <div
                    style={{
                      borderRadius: "12px",
                      overflow: "hidden",
                      border: "1px solid #e2e8f0",
                      marginTop: "4px"
                    }}
                  >
                    <iframe
                      src={currentAsrama.mapEmbedUrl}
                      width="100%"
                      height="200"
                      style={{ border: 0, display: "block" }}
                      allowFullScreen=""
                      loading="lazy"
                      referrerPolicy="strict-origin-when-cross-origin"
                      title={`Google Maps ${currentAsrama.name}`}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pop-Up Modal Penolakan Biometrik Wajah Tidak Sesuai */}
      {mismatchModalOpen && (
        <div
          className="mynava-modal-overlay"
          style={{ zIndex: 1400 }}
          onClick={() => setMismatchModalOpen(false)}
        >
          <div
            className="mynava-modal-card"
            style={{
              maxWidth: "430px",
              padding: "26px",
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "14px"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: "60px",
                height: "60px",
                borderRadius: "50%",
                backgroundColor: "#fee2e2",
                color: "#dc2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <ShieldAlert size={32} />
            </div>

            <div>
              <h3 style={{ fontSize: "18px", fontWeight: "700", color: "#991b1b", margin: "0 0 6px 0" }}>
                Presensi Ditolak: Wajah Tidak Sesuai
              </h3>
              <p style={{ fontSize: "13px", color: "#475569", margin: 0, lineHeight: 1.55 }}>
                {mismatchModalMessage ||
                  "Wajah yang dipindai tidak cocok dengan data biometrik pemilik akun yang terdaftar."}
              </p>
            </div>

            {biometricStatus === "mismatched" && (
              <div
                style={{
                  width: "100%",
                  backgroundColor: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: "12px",
                  padding: "10px 14px",
                  fontSize: "12px",
                  color: "#b91c1c",
                  fontWeight: "600"
                }}
              >
                Tingkat Kecocokan: {biometricScore}% • Wajib gunakan wajah pemilik akun ({user?.displayName || user?.name || "Mahasiswa"})
              </div>
            )}

            <div style={{ display: "flex", gap: "10px", width: "100%", marginTop: "6px" }}>
              <button
                type="button"
                onClick={() => setMismatchModalOpen(false)}
                style={{
                  flex: 1,
                  padding: "11px 14px",
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                  backgroundColor: "#f8fafc",
                  color: "#334155",
                  fontSize: "13px",
                  fontWeight: "600",
                  cursor: "pointer"
                }}
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  setMismatchModalOpen(false);
                  handleRetakePhoto();
                }}
                style={{
                  flex: 1.3,
                  padding: "11px 14px",
                  borderRadius: "12px",
                  border: "none",
                  backgroundColor: "#dc2626",
                  color: "#ffffff",
                  fontSize: "13px",
                  fontWeight: "600",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  boxShadow: "0 4px 12px rgba(220, 38, 38, 0.25)"
                }}
              >
                <RefreshCw size={14} />
                Ambil Foto Ulang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
