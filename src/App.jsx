import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import RequireRole from './RequireRole';

// Halaman Autentikasi & Registrasi
import Login from './pages/Login';
import LoginForm from './pages/LoginForm';
import Register from './pages/Register';
import RegisterOTP from './pages/RegisterOTP';
import RegisterPlan from './pages/RegisterPlan';
import RegisterPayment from './pages/RegisterPayment';
import RegisterSuccess from './pages/RegisterSuccess';
import ResetPassword from './pages/ResetPassword';

// Halaman Owner
import OwnerDashboardPage from './pages/OwnerDashboardPage';
import OwnerLaporan from './pages/OwnerLaporan';
import OwnerPajak from './pages/OwnerPajak';
import OwnerStaf from './pages/OwnerStaf';
import OwnerStafDetail from './pages/OwnerStafDetail';
import OwnerRegisterStaff from './pages/OwnerRegisterStaff';
import OwnerRegisterAkun from './pages/OwnerRegisterAkun';
import OwnerDiskon from './pages/OwnerDiskon';
import OwnerBahan from './pages/OwnerBahan';
import OwnerProduk from './pages/OwnerProduk';
import OwnerPengaturan from './pages/OwnerPengaturan';
import OwnerAkun from './pages/OwnerAkun';
import OwnerSemuaTransaksi from './pages/OwnerSemuaTransaksi';
import OwnerEstimasiPengeluaran from './pages/OwnerEstimasiPengeluaran';

// Halaman Admin (Terpisah Per Modul)
import AdminDashboard from './pages/AdminDashboard';
import AdminProduk from './pages/AdminProduk';
import AdminBahan from './pages/AdminBahan';
import AdminDiskon from './pages/AdminDiskon';
import AdminTransaksi from './pages/AdminTransaksi';
import AdminStaf from './pages/AdminStaf';
import AdminAkun from './pages/AdminAkun';

// Halaman Kasir
import CashierDashboard from './pages/CashierDashboard';
import CashierPesanan from './pages/CashierPesanan';
import CashierStok from './pages/CashierStok';
import CashierTransaksi from './pages/CashierTransaksi';
import CashierDiskon from './pages/CashierDiskon';
import CashierPengaturan from './pages/CashierPengaturan';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Default & Auth Routes */}
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/login-form" element={<LoginForm />} />
        <Route path="/register" element={<Register />} />
        <Route path="/register-otp" element={<RegisterOTP />} />
        <Route path="/register-plan" element={<RegisterPlan />} />
        <Route path="/register-payment" element={<RegisterPayment />} />
        <Route path="/register-success" element={<RegisterSuccess />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* Owner Routes */}
        <Route element={<RequireRole role="owner" />}>
          <Route path="/owner-dashboard" element={<OwnerDashboardPage />} />
          <Route path="/owner/laporan" element={<OwnerLaporan />} />
          <Route path="/owner/pajak" element={<OwnerPajak />} />
          <Route path="/owner/staf" element={<OwnerStaf />} />
          <Route path="/owner/staf/detail/:id" element={<OwnerStafDetail />} />
          <Route path="/owner/register-staff" element={<OwnerRegisterStaff />} />
          <Route path="/owner/register-akun" element={<OwnerRegisterAkun />} />
          <Route path="/owner/diskon" element={<OwnerDiskon />} />
          <Route path="/owner/bahan" element={<OwnerBahan />} />
          <Route path="/owner/produk" element={<OwnerProduk />} />
          <Route path="/owner/pengaturan" element={<OwnerPengaturan />} />
          <Route path="/owner/akun" element={<OwnerAkun />} />
          <Route path="/owner/transaksi" element={<OwnerSemuaTransaksi />} />
          <Route path="/owner/estimasi-pengeluaran" element={<OwnerEstimasiPengeluaran />} />
        </Route>

        {/* Admin Routes */}
        <Route element={<RequireRole role="admin" />}>
          <Route path="/admin-dashboard" element={<AdminDashboard />} />
          <Route path="/admin/produk" element={<AdminProduk />} />
          <Route path="/admin/bahan" element={<AdminBahan />} />
          <Route path="/admin/diskon" element={<AdminDiskon />} />
          <Route path="/admin/transaksi" element={<AdminTransaksi />} />
          <Route path="/admin/staf" element={<AdminStaf />} />
          <Route path="/admin/pengaturan" element={<AdminAkun />} />
          <Route path="/admin/akun" element={<AdminAkun />} />
        </Route>

        {/* Cashier Routes */}
        <Route element={<RequireRole role="kasir" />}>
          <Route path="/kasir" element={<CashierDashboard />} />
          <Route path="/kasir/pesanan" element={<CashierPesanan />} />
          <Route path="/kasir/stok" element={<CashierStok />} />
          <Route path="/kasir/transaksi" element={<CashierTransaksi />} />
          <Route path="/kasir/diskon" element={<CashierDiskon />} />
          <Route path="/kasir/pengaturan" element={<CashierPengaturan />} />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}