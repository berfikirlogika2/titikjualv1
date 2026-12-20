import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';

const RESEND_COOLDOWN_MS = 60_000;

// Fungsi helper hash password aman SHA-256
async function hashPassword(plainPassword) {
  const encoder = new TextEncoder();
  const data = encoder.encode(plainPassword);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function Register() {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const [formData, setFormData] = useState({
    namaToko: '',
    fullName: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!agreedToTerms) {
      alert('Anda harus menyetujui Syarat & Ketentuan terlebih dahulu.');
      return;
    }
    if (formData.password.length < 8) {
      alert('Password minimal 8 karakter.');
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      alert('Password dan Konfirmasi Password tidak cocok!');
      return;
    }

    setLoading(true);

    try {
      const cleanStoreName =
        formData.namaToko.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'toko';
      const randomThreeDigits = Math.floor(100 + Math.random() * 900);
      const customOwnerId = `${cleanStoreName}_${randomThreeDigits}`;
      const securePassword = await hashPassword(formData.password);

      const payload = {
        owner_id: customOwnerId,
        store_name: formData.namaToko.trim(),
        full_name: formData.fullName.trim(),
        username: formData.username.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        role: 'owner',
        password: securePassword,
        subscription_plan: 'pending',
        subscription_status: 'inactive',
      };

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: payload.email,
        password: formData.password,
        options: {
          data: { owner_id: customOwnerId },
        },
      });
      if (signUpError) throw signUpError;
      if (!signUpData.user?.id || signUpData.user.identities?.length === 0) {
        throw new Error('Email sudah terdaftar atau akun autentikasi gagal dibuat.');
      }

      sessionStorage.setItem('pendingRegistration', JSON.stringify(payload));
      sessionStorage.setItem('registrationOtpSent', 'true');
      sessionStorage.setItem('registrationOtpCooldownUntil', String(Date.now() + RESEND_COOLDOWN_MS));
      localStorage.setItem('regEmail', payload.email);
      alert('Kode verifikasi telah dikirim. Masukkan kode tersebut untuk melanjutkan pendaftaran.');

      navigate('/register-otp');
    } catch (error) {
      console.error('Gagal Mendaftar:', error.message);
      alert('Gagal Mendaftar: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="w-full min-h-screen flex flex-col antialiased"
      style={{ background: 'linear-gradient(180deg, #00A482 0%, #018c6f 100%)' }}
    >
      <header className="w-full flex justify-center pt-12 pb-8 z-10 px-6 shrink-0">
        <div className="w-full max-w-screen-md mx-auto flex items-center justify-between relative">
          <button
            onClick={() => navigate(-1)}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/25 hover:bg-white/35 text-white transition-colors cursor-pointer border-0"
            title="Kembali"
            type="button"
          >
            <span className="material-symbols-outlined text-xl">arrow_back</span>
          </button>

          <div className="flex flex-col items-center justify-center text-center">
            <div className="text-2xl font-black tracking-tight text-white flex items-center gap-0.5">
              <span className="text-gray-900">hi</span>
              <span className="text-white">saba.</span>
            </div>
          </div>

          <div className="w-10"></div>
        </div>
      </header>

      <main className="w-full bg-white flex-1 rounded-t-[32px] shadow-[0_-4px_20px_rgba(0,0,0,0.05)] flex flex-col px-6 pt-10 pb-8 z-20 relative max-w-screen-md mx-auto">
        <div className="w-full flex flex-col gap-2 mb-8">
          <h2 className="text-2xl font-bold text-gray-900 text-center mb-2">Buat Akun Owner</h2>
          <p className="text-sm text-gray-500 text-center max-w-md mx-auto">
            Mulai kelola bisnis dan outlet Anda dengan lebih mudah. Lengkapi data diri untuk memulai.
          </p>

          <div className="relative w-full max-w-sm mx-auto mt-8 mb-6">
            <div className="absolute top-1/2 left-0 w-full h-[2px] bg-gray-200 z-0 -translate-y-1/2"></div>
            <div
              className="absolute top-1/2 left-0 h-[2px] bg-[#01A684] z-10 -translate-y-1/2 transition-all duration-300"
              style={{ width: '25%' }}
            ></div>

            <div className="flex justify-between items-center relative z-20 w-full px-2">
              <div className="flex flex-col items-center gap-1">
                <div className="w-8 h-8 rounded-full flex items-center justify-center bg-[#01A684] border-2 border-[#01A684] text-white font-semibold text-sm">
                  1
                </div>
                <span className="text-xs font-medium text-[#01A684] absolute -bottom-6 whitespace-nowrap">
                  Isi Data
                </span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <div className="w-8 h-8 rounded-full flex items-center justify-center bg-white border-2 border-gray-200 text-gray-400 font-semibold text-sm">
                  2
                </div>
                <span className="text-xs font-medium text-gray-400 absolute -bottom-6 whitespace-nowrap">
                  Paket
                </span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <div className="w-8 h-8 rounded-full flex items-center justify-center bg-white border-2 border-gray-200 text-gray-400 font-semibold text-sm">
                  3
                </div>
                <span className="text-xs font-medium text-gray-400 absolute -bottom-6 whitespace-nowrap">
                  Detail
                </span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <div className="w-8 h-8 rounded-full flex items-center justify-center bg-white border-2 border-gray-200 text-gray-400 font-semibold text-sm">
                  4
                </div>
                <span className="text-xs font-medium text-gray-400 absolute -bottom-6 whitespace-nowrap">
                  Selesai
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-8 w-full max-w-lg mx-auto">
          <div className="flex flex-col gap-6 w-full">
            <div className="text-center md:text-left">
              <h3 className="text-lg font-semibold text-gray-900 mb-1">
                Informasi Pemilik Usaha &amp; Outlet
              </h3>
              <p className="text-sm text-gray-500">
                Data ini digunakan untuk akun admin utama/pemilik bisnis Hisaba Anda.
              </p>
            </div>

            <form className="flex flex-col gap-5 w-full" onSubmit={handleSubmit}>
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-1.5" htmlFor="namaToko">
                  Nama Toko / Outlet
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-4 text-gray-400 pointer-events-none">
                    storefront
                  </span>
                  <input
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-3.5 pl-12 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#01A684] focus:ring-1 focus:ring-[#01A684] transition-all duration-200"
                    id="namaToko"
                    name="namaToko"
                    value={formData.namaToko}
                    onChange={handleChange}
                    placeholder="Contoh: Toko Berkah Jaya"
                    required
                    type="text"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-1.5" htmlFor="fullName">
                  Nama Lengkap
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-4 text-gray-400 pointer-events-none">
                    person
                  </span>
                  <input
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-3.5 pl-12 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#01A684] focus:ring-1 focus:ring-[#01A684] transition-all duration-200"
                    id="fullName"
                    name="fullName"
                    value={formData.fullName}
                    onChange={handleChange}
                    placeholder="Masukkan nama sesuai KTP"
                    required
                    type="text"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-1.5" htmlFor="username">
                  Nama Pengguna (Username)
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-4 text-gray-400 pointer-events-none">
                    alternate_email
                  </span>
                  <input
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-3.5 pl-12 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#01A684] focus:ring-1 focus:ring-[#01A684] transition-all duration-200"
                    id="username"
                    name="username"
                    value={formData.username}
                    onChange={handleChange}
                    placeholder="Buat nama pengguna unik"
                    required
                    type="text"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-1.5" htmlFor="email">
                  Email Aktif
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-4 text-gray-400 pointer-events-none">
                    mail
                  </span>
                  <input
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-3.5 pl-12 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#01A684] focus:ring-1 focus:ring-[#01A684] transition-all duration-200"
                    id="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="contoh@email.com"
                    required
                    type="email"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-1.5" htmlFor="phone">
                  Nomor Handphone (WhatsApp)
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-4 text-gray-400 pointer-events-none">
                    smartphone
                  </span>
                  <input
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-3.5 pl-12 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#01A684] focus:ring-1 focus:ring-[#01A684] transition-all duration-200"
                    id="phone"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    placeholder="08xxxxxxxxxx"
                    required
                    type="tel"
                  />
                </div>
              </div>

              <div className="w-full border-t border-gray-100 my-2"></div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-1.5" htmlFor="password">
                  Password Baru
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-4 text-gray-400 pointer-events-none">
                    lock
                  </span>
                  <input
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-3.5 pl-12 pr-12 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#01A684] focus:ring-1 focus:ring-[#01A684] transition-all duration-200"
                    id="password"
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="Minimal 8 karakter"
                    required
                    type={showPassword ? 'text' : 'password'}
                  />
                  <button
                    className="absolute right-4 text-gray-400 hover:text-gray-600 focus:outline-none bg-transparent border-0 cursor-pointer flex items-center"
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    <span className="material-symbols-outlined text-xl">
                      {showPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <label
                  className="block text-sm font-medium text-gray-900 mb-1.5"
                  htmlFor="confirmPassword"
                >
                  Konfirmasi Password
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-4 text-gray-400 pointer-events-none">
                    lock_reset
                  </span>
                  <input
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-3.5 pl-12 pr-12 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#01A684] focus:ring-1 focus:ring-[#01A684] transition-all duration-200"
                    id="confirmPassword"
                    name="confirmPassword"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    placeholder="Ketik ulang password"
                    required
                    type={showConfirmPassword ? 'text' : 'password'}
                  />
                  <button
                    className="absolute right-4 text-gray-400 hover:text-gray-600 focus:outline-none bg-transparent border-0 cursor-pointer flex items-center"
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  >
                    <span className="material-symbols-outlined text-xl">
                      {showConfirmPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex items-start gap-3 mt-2">
                <input
                  type="checkbox"
                  id="terms"
                  checked={agreedToTerms}
                  onChange={(e) => setAgreedToTerms(e.target.checked)}
                  className="w-5 h-5 mt-0.5 accent-[#00A482] rounded border-gray-300 cursor-pointer"
                  required
                />
                <label htmlFor="terms" className="text-xs text-gray-600 leading-relaxed cursor-pointer">
                  Saya menyatakan bahwa data yang diisi benar dan saya menyetujui{' '}
                  <span
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/terms');
                    }}
                    className="text-[#01A684] font-semibold hover:underline"
                  >
                    Syarat &amp; Ketentuan
                  </span>{' '}
                  serta Kebijakan Privasi Penggunaan Aplikasi Hisaba.
                </label>
              </div>

              <div className="mt-4">
                <button
                  className="w-full bg-[#00A482] hover:opacity-90 text-white font-semibold rounded-full py-4 transition-all duration-200 shadow-sm flex items-center justify-center gap-2 cursor-pointer border-0 disabled:opacity-50"
                  type="submit"
                  disabled={loading}
                >
                  <span>{loading ? 'Memproses...' : 'Lanjutkan'}</span>
                  <span className="material-symbols-outlined text-xl">arrow_forward</span>
                </button>
              </div>
            </form>

            <div className="text-center mt-2">
              <p className="text-sm text-gray-600">
                Sudah punya akun?{' '}
                <a
                  className="font-semibold text-[#01A684] hover:underline cursor-pointer"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/login-form');
                  }}
                >
                  Masuk di sini
                </a>
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-6 mt-4">
            <div className="bg-gray-50 rounded-2xl p-6 flex flex-col items-center text-center">
              <div className="w-14 h-14 bg-white rounded-full flex items-center justify-center shadow-sm mb-4 text-[#01A684]">
                <span className="material-symbols-outlined text-3xl">shield_person</span>
              </div>
              <h4 className="text-base font-semibold text-gray-900 mb-2">Data Aman Tersimpan</h4>
              <p className="text-sm text-gray-500">
                Kami menggunakan enkripsi tingkat tinggi untuk memastikan data pribadi dan bisnis Anda aman bersama Hisaba.
              </p>
            </div>
            <div className="text-center pb-2">
              <p className="text-xs text-gray-400 font-medium">
                © 2026 Hisaba • Solusi Pintar Manajemen Transaksi
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default Register;