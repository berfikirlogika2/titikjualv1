import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';

const RESEND_COOLDOWN_MS = 60_000;
const RESEND_COOLDOWN_KEY = 'registrationOtpCooldownUntil';

function RegisterOTP() {
  const location = useLocation();
  const navigate = useNavigate();
  const userEmail = location.state?.email || localStorage.getItem('regEmail') || '';
  const [otpDigits, setOtpDigits] = useState(() => Array(6).fill(''));
  const otpInputRefs = useRef([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [otpSent, setOtpSent] = useState(() => sessionStorage.getItem('registrationOtpSent') === 'true');
  const [cooldownUntil, setCooldownUntil] = useState(() => {
    const storedUntil = Number(sessionStorage.getItem(RESEND_COOLDOWN_KEY));
    return Number.isFinite(storedUntil) ? storedUntil : 0;
  });
  const [clock, setClock] = useState(0);
  const token = otpDigits.join('');
  const [successMessage, setSuccessMessage] = useState(() =>
    sessionStorage.getItem('registrationOtpSent') === 'true'
      ? 'Kode verifikasi telah dikirim ke email Anda.'
      : ''
  );
  const [errorMessage, setErrorMessage] = useState(() =>
    sessionStorage.getItem('pendingRegistration')
      ? ''
      : 'Data pendaftaran tidak ditemukan. Silakan mulai pendaftaran kembali.'
  );
  const hasPendingRegistration = Boolean(sessionStorage.getItem('pendingRegistration'));
  const cooldownChecking = Boolean(cooldownUntil && !clock);
  const cooldownSeconds = clock ? Math.max(0, Math.ceil((cooldownUntil - clock) / 1000)) : 0;

  useEffect(() => {
    if (!cooldownUntil) return undefined;

    const updateCooldown = () => {
      const currentTime = Date.now();
      setClock(currentTime);
      if (currentTime >= cooldownUntil) {
        sessionStorage.removeItem(RESEND_COOLDOWN_KEY);
        setCooldownUntil(0);
      }
    };
    const initialTimerId = setTimeout(updateCooldown, 0);
    const timerId = setInterval(updateCooldown, 1000);

    return () => {
      clearTimeout(initialTimerId);
      clearInterval(timerId);
    };
  }, [cooldownUntil]);

  const getPendingRegistration = () => {
    const savedRegistration = sessionStorage.getItem('pendingRegistration');
    if (!savedRegistration) {
      throw new Error('Data pendaftaran tidak ditemukan. Silakan mulai pendaftaran kembali.');
    }
    return JSON.parse(savedRegistration);
  };

  const handleOtpChange = (index, value) => {
    const digits = value.replace(/\D/g, '');
    if (digits.length > 1) {
      const nextDigits = Array(6).fill('');
      digits.slice(0, 6).split('').forEach((digit, digitIndex) => {
        nextDigits[digitIndex] = digit;
      });
      setOtpDigits(nextDigits);
      otpInputRefs.current[Math.min(digits.length, 5)]?.focus();
      return;
    }

    const nextDigits = [...otpDigits];
    nextDigits[index] = digits.slice(-1);
    setOtpDigits(nextDigits);
    if (digits && index < 5) otpInputRefs.current[index + 1]?.focus();
  };

  const handleOtpPaste = (event) => {
    const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!digits) return;

    event.preventDefault();
    const nextDigits = Array(6).fill('');
    digits.split('').forEach((digit, index) => {
      nextDigits[index] = digit;
    });
    setOtpDigits(nextDigits);
    otpInputRefs.current[Math.min(digits.length, 5)]?.focus();
  };

  const handleOtpKeyDown = (index, event) => {
    if (event.key === 'Backspace' && !otpDigits[index] && index > 0) {
      event.preventDefault();
      const nextDigits = [...otpDigits];
      nextDigits[index - 1] = '';
      setOtpDigits(nextDigits);
      otpInputRefs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleResendCode = async () => {
    if (
      sending ||
      loading ||
      cooldownChecking ||
      cooldownSeconds > 0 ||
      !userEmail ||
      !hasPendingRegistration
    ) {
      return;
    }

    setSending(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const registration = getPendingRegistration();
      const email = String(registration.email || '').trim();
      if (!email) throw new Error('Email pendaftaran tidak ditemukan.');

      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) throw error;

      const nextCooldownUntil = Date.now() + RESEND_COOLDOWN_MS;
      sessionStorage.setItem(RESEND_COOLDOWN_KEY, String(nextCooldownUntil));
      setCooldownUntil(nextCooldownUntil);
      setClock(Date.now());
      setOtpSent(true);
      sessionStorage.setItem('registrationOtpSent', 'true');
      setSuccessMessage(`Kode verifikasi baru telah dikirim ke ${email}.`);
    } catch (err) {
      console.error('Gagal mengirim ulang OTP pendaftaran:', err);
      setErrorMessage(err?.message || 'Kode verifikasi gagal dikirim.');
    } finally {
      setSending(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(token)) {
      setSuccessMessage('');
      setErrorMessage('Kode OTP harus terdiri dari 6 angka.');
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const registration = getPendingRegistration();
      const email = String(registration.email || userEmail).trim();
      if (!email) throw new Error('Email pendaftaran tidak ditemukan.');

      if (token.length !== 6 || !/^\d{6}$/.test(token)) {
        throw new Error('Kode OTP harus terdiri dari 6 angka.');
      }

      const { data: verificationData, error: verificationError } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'signup',
      });
      if (verificationError) throw verificationError;
      const verifiedUser = verificationData.user;
      if (!verifiedUser?.id || !verifiedUser.email_confirmed_at) {
        throw new Error('Verifikasi tidak mengembalikan identitas pengguna.');
      }
      const profileUserId = verifiedUser.id;

      const profilePayload = {
        id: profileUserId,
        auth_user_id: profileUserId,
        owner_id: registration.owner_id,
        full_name: registration.full_name,
        username: registration.username,
        email: registration.email,
        phone: registration.phone,
        role: registration.role,
        subscription_plan: registration.subscription_plan,
        subscription_status: registration.subscription_status,
      };
      const { error: profileError } = await supabase
        .from('profiles')
        .upsert(profilePayload, { onConflict: 'id' });
      if (profileError) {
        console.error('Gagal menyimpan profil pendaftaran:', {
          message: profileError.message,
          details: profileError.details,
          hint: profileError.hint,
          code: profileError.code,
        });
        throw profileError;
      }

      const { error: settingsError } = await supabase.from('store_settings').upsert(
        [
          {
            owner_id: registration.owner_id,
            nama_toko:
              registration.nama_toko ||
              verifiedUser.user_metadata?.nama_toko ||
              registration.full_name,
            alamat: verifiedUser.user_metadata?.alamat || '',
            telepon: registration.phone || verifiedUser.user_metadata?.phone || '',
            email: registration.email,
            kategori_bisnis:
              registration.kategori_bisnis || 'F&B (Kuliner / Cafe / Resto)',
            wajib_buka_tutup_shift: true,
            payment_methods: {
              tunai: true,
              qris: true,
              transfer: true,
              debitKredit: false,
              tempo: false,
            },
            business_mode: 'fnb',
            selected_template: '1',
            footer_struk: 'Terima kasih atas kunjungan Anda!',
            custom_texts: [],
          },
        ],
        { onConflict: 'owner_id' }
      );
      if (settingsError) throw settingsError;

      localStorage.setItem('owner_id', registration.owner_id);
      localStorage.setItem('regProfileId', profileUserId);
      localStorage.setItem('regEmail', registration.email);
      localStorage.setItem('active_user_id', profileUserId);
      localStorage.setItem('active_role', registration.role);
      localStorage.setItem('active_name', registration.full_name);
      localStorage.setItem('active_username', registration.username);
      sessionStorage.removeItem('pendingRegistration');
      sessionStorage.removeItem('registrationOtpSent');
      sessionStorage.removeItem(RESEND_COOLDOWN_KEY);

      navigate('/register-plan');
    } catch (err) {
      console.error('Gagal memverifikasi OTP pendaftaran:', err);
      setErrorMessage(err?.message || 'Kode verifikasi tidak valid atau sudah kedaluwarsa.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full min-h-screen flex flex-col antialiased" style={{ background: 'linear-gradient(180deg, #00A482 0%, #018c6f 100%)' }}>
      
      {/* Header */}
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

      {/* Main Content */}
      <main className="w-full bg-white flex-1 rounded-t-[32px] shadow-[0_-4px_20px_rgba(0,0,0,0.05)] flex flex-col px-6 pt-10 pb-8 z-20 relative max-w-screen-md mx-auto">
        <div className="flex flex-col w-full items-center">
          
          {/* Main Interactive Bento Box */}
          <div className="bg-[#fbf8ff] rounded-2xl p-6 shadow-sm flex flex-col items-center w-full max-w-md">
            
            {/* Delight Visual Badge */}
            <div className="relative mb-5 flex items-center justify-center">
              <div className="w-20 h-20 rounded-full bg-[#88f3d1]/40 flex items-center justify-center text-[#01A684] shadow-sm ring-4 ring-[#88f3d1]/20">
                <span className="material-symbols-outlined text-4xl" style={{ fontVariationSettings: "'FILL' 1" }}>verified</span>
              </div>
            </div>

            {/* Title & Description */}
            <div className="text-center space-y-1 mb-4">
              <h2 className="text-xl font-bold text-slate-900">Verifikasi Akun Owner</h2>
              <p className="text-sm text-slate-600 max-w-xs mx-auto">
                Masukkan kode verifikasi yang dikirim ke alamat email berikut:
              </p>
            </div>

            {/* Highlighted Target Email Pill */}
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#ececff] text-slate-900 text-sm font-medium mb-6 shadow-sm">
              <span className="material-symbols-outlined text-[#01A684] text-sm" style={{ fontVariationSettings: "'FILL' 1" }}>mail</span>
              <span className="truncate max-w-[200px]">{userEmail || 'email@domain.com'}</span>
            </div>

            {/* Action Form */}
            <form className="w-full flex flex-col items-center gap-4" onSubmit={handleVerify}>
              <p className="text-xs text-slate-500 text-center px-4">
                Kode hanya dapat diverifikasi melalui layanan email Supabase.
              </p>

              <div
                role="group"
                aria-label="Kode verifikasi 6 digit"
                className="flex w-full max-w-[360px] gap-1.5 sm:gap-2"
                onPaste={handleOtpPaste}
              >
                {otpDigits.map((digit, index) => (
                  <input
                    key={`otp-digit-${index + 1}`}
                    ref={(element) => {
                      otpInputRefs.current[index] = element;
                    }}
                    aria-label={`Digit ${index + 1} dari 6`}
                    id={`otp-digit-${index + 1}`}
                    name={`otp-digit-${index + 1}`}
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    inputMode="numeric"
                    maxLength={1}
                    pattern="[0-9]"
                    required
                    value={digit}
                    onChange={(event) => handleOtpChange(index, event.target.value)}
                    onKeyDown={(event) => handleOtpKeyDown(index, event)}
                    className="h-12 min-w-0 flex-1 rounded-xl border border-slate-200 text-center text-xl font-semibold outline-none focus:border-[#01A684] focus:ring-2 focus:ring-[#01A684]/20 disabled:bg-slate-100"
                  />
                ))}
              </div>

              {errorMessage && (
                <p className="text-xs text-red-600 text-center" role="alert">
                  {errorMessage}
                </p>
              )}
              {successMessage && (
                <p className="text-xs text-emerald-700 text-center" role="status" aria-live="polite">
                  {successMessage}
                </p>
              )}

              <button
                className="w-full mt-2 py-3.5 px-6 bg-[#01A684] hover:bg-[#018f71] text-white rounded-xl font-semibold flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all cursor-pointer border-0 disabled:opacity-50" 
                type="submit"
                disabled={
                  loading ||
                  !/^\d{6}$/.test(token) ||
                  !userEmail ||
                  !hasPendingRegistration
                }
              >
                <span>
                  {loading ? 'Memproses...' : 'Verifikasi & Selesaikan Pendaftaran'}
                </span>
                <span className="material-symbols-outlined text-base">arrow_forward</span>
              </button>
            </form>

            <button
              type="button"
              onClick={handleResendCode}
              disabled={
                sending ||
                loading ||
                cooldownChecking ||
                cooldownSeconds > 0 ||
                !userEmail ||
                !hasPendingRegistration
              }
              className="mt-3 text-xs font-semibold text-[#01A684] disabled:text-slate-400 disabled:cursor-not-allowed"
            >
              {sending
                ? 'Mengirim kode...'
                : cooldownChecking
                ? 'Memeriksa...'
                : cooldownSeconds > 0
                ? `Kirim ulang kode (${cooldownSeconds} dtk)`
                : otpSent
                ? 'Kirim ulang kode'
                : 'Kirim kode verifikasi'}
            </button>
            {(cooldownChecking || cooldownSeconds > 0) && (
              <p className="text-[11px] text-slate-500 text-center" role="status" aria-live="polite">
                {cooldownChecking
                  ? 'Memeriksa waktu tunggu kirim ulang...'
                  : `Anda dapat meminta kode baru dalam ${cooldownSeconds} detik.`}
              </p>
            )}

            <div className="mt-8 w-full bg-[#f3f2ff] rounded-xl p-4 flex items-start gap-3 shadow-sm">
              <div className="p-1 rounded-full bg-[#88f3d1] text-[#01A684] shrink-0 mt-0.5">
                <span className="material-symbols-outlined text-sm" style={{ fontVariationSettings: "'FILL' 1" }}>bolt</span>
              </div>
              <div className="flex flex-col text-left">
                <span className="text-xs font-bold text-slate-900">Verifikasi Email</span>
                <p className="text-xs text-slate-600 mt-0.5">
                  Pendaftaran dilanjutkan hanya setelah kode email berhasil diverifikasi.
                </p>
              </div>
            </div>

          </div>

          {/* Subtle Footer Signature */}
          <footer className="w-full text-center py-6">
            <p className="text-xs text-slate-400">
              © 2026 Hisaba • Solusi Pintar Manajemen Transaksi
            </p>
          </footer>

        </div>
      </main>
    </div>
  );
}

export default RegisterOTP;