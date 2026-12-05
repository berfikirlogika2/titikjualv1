import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';

// Auth & Public Pages
import LandingPage from './pages/LandingPage';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';

// Owner Pages
import OwnerDashboard from './pages/OwnerDashboard';
import OwnerLaporan from './pages/OwnerLaporan';
import OwnerEstimasiPengeluaran from './pages/OwnerEstimasiPengeluaran';
import OwnerPajak from './pages/OwnerPajak';
import OwnerStaf from './pages/OwnerStaf';
import OwnerDiskon from './pages/OwnerDiskon';
import OwnerBahan from './pages/OwnerBahan';
import OwnerProduk from './pages/OwnerProduk';
import OwnerPengaturan from './pages/OwnerPengaturan';
import OwnerBantuan from './pages/OwnerBantuan';

// Admin Pages
import AdminDashboard from './pages/AdminDashboard';
import AdminTransaksi from './pages/AdminTransaksi';
import AdminStaf from './pages/AdminStaf';
import AdminDiskon from './pages/AdminDiskon';
import AdminBahan from './pages/AdminBahan';
import AdminProduk from './pages/AdminProduk';

// Cashier Pages
import CashierDashboard from './pages/CashierDashboard';
import CashierPesanan from './pages/CashierPesanan';
import CashierTransaksi from './pages/CashierTransaksi';
import CashierProfil from './pages/CashierProfil';

export default function App() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallBanner(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setShowInstallBanner(false);
    }
    setDeferredPrompt(null);
  };

  return (
    <Router>
      <Routes>
        {/* Public & Auth Routes */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* Owner Routes */}
        <Route path="/owner-dashboard" element={<OwnerDashboard />} />
        <Route path="/owner/laporan" element={<OwnerLaporan />} />
        <Route path="/owner/estimasi" element={<OwnerEstimasiPengeluaran />} />
        <Route path="/owner/pajak" element={<OwnerPajak />} />
        <Route path="/owner/staf" element={<OwnerStaf />} />
        <Route path="/owner/diskon" element={<OwnerDiskon />} />
        <Route path="/owner/bahan" element={<OwnerBahan />} />
        <Route path="/owner/produk" element={<OwnerProduk />} />
        <Route path="/owner/pengaturan" element={<OwnerPengaturan />} />
        <Route path="/owner/bantuan" element={<OwnerBantuan />} />

        {/* Admin Routes */}
        <Route path="/admin-dashboard" element={<AdminDashboard />} />
        <Route path="/admin/transaksi" element={<AdminTransaksi />} />
        <Route path="/admin/staf" element={<AdminStaf />} />
        <Route path="/admin/diskon" element={<AdminDiskon />} />
        <Route path="/admin/bahan" element={<AdminBahan />} />
        <Route path="/admin/produk" element={<AdminProduk />} />
        <Route path="/admin/pengaturan" element={<OwnerPengaturan />} />

        {/* Cashier Routes */}
        <Route path="/kasir" element={<CashierDashboard />} />
        <Route path="/kasir/pesanan" element={<CashierPesanan />} />
        <Route path="/kasir/transaksi" element={<CashierTransaksi />} />
        <Route path="/kasir/profil" element={<CashierProfil />} />

        {/* Fallback Route */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {showInstallBanner && (
        <div className="fixed bottom-20 md:bottom-5 right-4 z-50 bg-[#181b2b] text-white px-4 py-3 rounded-2xl shadow-xl border border-white/10 flex items-center gap-3 text-xs">
          <div>
            <strong className="font-bold block text-emerald-400">Install Aplikasi POS</strong>
            <span className="text-[11px] text-slate-300">Akses lebih cepat dari layar utama</span>
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            className="px-3 py-1.5 rounded-xl bg-[#01A684] text-white font-bold border-0 cursor-pointer"
          >
            Install
          </button>
          <button
            type="button"
            onClick={() => setShowInstallBanner(false)}
            className="text-slate-400 hover:text-white bg-transparent border-0 cursor-pointer font-bold px-1"
          >
            ×
          </button>
        </div>
      )}
    </Router>
  );
}