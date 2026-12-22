import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import RequireRole from './RequireRole';
import AppNotifications from './AppNotifications';

// Halaman Autentikasi & Registrasi
const Login = lazy(() => import('./pages/Login.jsx'));
const LoginForm = lazy(() => import('./pages/LoginForm.jsx'));
const Register = lazy(() => import('./pages/Register.jsx'));
const RegisterOTP = lazy(() => import('./pages/RegisterOTP.jsx'));
const RegisterPlan = lazy(() => import('./pages/RegisterPlan.jsx'));
const RegisterPayment = lazy(() => import('./pages/RegisterPayment.jsx'));
const RegisterSuccess = lazy(() => import('./pages/RegisterSuccess.jsx'));
const ResetPassword = lazy(() => import('./pages/ResetPassword.jsx'));

// Halaman Owner
const OwnerDashboardPage = lazy(() => import('./pages/OwnerDashboardPage.jsx'));
const OwnerLaporan = lazy(() => import('./pages/OwnerLaporan.jsx'));
const OwnerPajak = lazy(() => import('./pages/OwnerPajak.jsx'));
const OwnerStaf = lazy(() => import('./pages/OwnerStaf.jsx'));
const OwnerStafDetail = lazy(() => import('./pages/OwnerStafDetail.jsx'));
const OwnerRegisterStaff = lazy(() => import('./pages/OwnerRegisterStaff.jsx'));
const OwnerRegisterAkun = lazy(() => import('./pages/OwnerRegisterAkun.jsx'));
const OwnerDiskon = lazy(() => import('./pages/OwnerDiskon.jsx'));
const OwnerBahan = lazy(() => import('./pages/OwnerBahan.jsx'));
const OwnerProduk = lazy(() => import('./pages/OwnerProduk.jsx'));
const OwnerPengaturan = lazy(() => import('./pages/OwnerPengaturan.jsx'));
const OwnerAkun = lazy(() => import('./pages/OwnerAkun.jsx'));
const OwnerSemuaTransaksi = lazy(() => import('./pages/OwnerSemuaTransaksi.jsx'));
const OwnerEstimasiPengeluaran = lazy(() => import('./pages/OwnerEstimasiPengeluaran.jsx'));

// Halaman Admin (Terpisah Per Modul)
const AdminDashboard = lazy(() => import('./pages/AdminDashboard.jsx'));
const AdminProduk = lazy(() => import('./pages/AdminProduk.jsx'));
const AdminBahan = lazy(() => import('./pages/AdminBahan.jsx'));
const AdminDiskon = lazy(() => import('./pages/AdminDiskon.jsx'));
const AdminTransaksi = lazy(() => import('./pages/AdminTransaksi.jsx'));
const AdminStaf = lazy(() => import('./pages/AdminStaf.jsx'));
const AdminAkun = lazy(() => import('./pages/AdminAkun.jsx'));

// Halaman Kasir
const CashierDashboard = lazy(() => import('./pages/CashierDashboard.jsx'));
const CashierPesanan = lazy(() => import('./pages/CashierPesanan.jsx'));
const CashierStok = lazy(() => import('./pages/CashierStok.jsx'));
const CashierTransaksi = lazy(() => import('./pages/CashierTransaksi.jsx'));
const CashierDiskon = lazy(() => import('./pages/CashierDiskon.jsx'));
const CashierPengaturan = lazy(() => import('./pages/CashierPengaturan.jsx'));

export default function App() {
  return (
    <BrowserRouter>
      <AppNotifications />
      <Suspense
        fallback={
          <div className="min-h-dvh flex items-center justify-center text-[#01a684]" role="status" aria-label="Memuat">
            <LoaderCircle size={20} className="animate-spin" />
          </div>
        }
      >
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
      </Suspense>
    </BrowserRouter>
  );
}