import React, { useState } from "react";
import AdminSidebar from "../../components/admin/AdminSidebar";
import AdminDashboardPage from "./AdminDashboardPage";
import MasterDataPage from "./MasterDataPage";
import DataPenghuniPage from "./DataPenghuniPage";
import AkunPenggunaPage from "./AkunPenggunaPage";
import RekapitulasiPresensiAdminPage from "./RekapitulasiPresensiAdminPage";
import ProfilePage from "../ProfilePage";
import RoleTopHeader from "../../components/RoleTopHeader";

export default function AdminContainer({ user, onLogout, onUpdateUser }) {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const tabLabels = {
    dashboard: "Dashboard Utama",
    "master-data": "Data Gedung & Kamar",
    "data-penghuni": "Data Mahasiswa",
    "data-fasil": "Akun Pengguna & Data Fasilitator",
    "akun-pengguna": "Akun Pengguna & Data Fasilitator",
    rekapitulasi: "Rekapitulasi Presensi",
    profil: "Pengaturan Profil"
  };

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        backgroundColor: "#f4f6fa",
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Inter', system-ui, sans-serif"
      }}
    >
      {/* 1. Left Sticky Sidebar */}
      <AdminSidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* 2. Main Content Area */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
          overflowY: "auto",
          minHeight: "100vh"
        }}
      >
        {/* Top Header */}
        <RoleTopHeader
          user={user}
          setActiveTab={setActiveTab}
          onLogout={onLogout}
          currentTabLabel={tabLabels[activeTab]}
          onToggleMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="role-main-content">
          {activeTab === "dashboard" && (
            <AdminDashboardPage setActiveTab={setActiveTab} user={user} />
          )}

          {(activeTab === "master-data" || activeTab === "data-gedung" || activeTab === "master") && (
            <MasterDataPage />
          )}

          {(activeTab === "data-penghuni" || activeTab === "penghuni") && (
            <DataPenghuniPage />
          )}

          {(activeTab === "data-fasil" ||
            activeTab === "fasil" ||
            activeTab === "akun-pengguna" ||
            activeTab === "akun" ||
            activeTab === "hak-akses" ||
            activeTab === "akses") && (
            <AkunPenggunaPage
              key={activeTab === "data-fasil" || activeTab === "fasil" ? "fasil" : "akun"}
              initialSubTab={activeTab === "data-fasil" || activeTab === "fasil" ? "fasil" : undefined}
            />
          )}

          {(activeTab === "rekapitulasi" || activeTab === "rekap") && (
            <RekapitulasiPresensiAdminPage />
          )}

          {activeTab === "profil" && (
            <ProfilePage user={user} onUpdateUser={onUpdateUser} />
          )}
        </main>
      </div>
    </div>
  );
}
