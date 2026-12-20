import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';

function RegisterOTP() {
  const navigate = useNavigate();
  const userEmail = localStorage.getItem('regEmail') || '';
  const [verificationCode, setVerificationCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [otpSent, setOtpSent] = useState(() => sessionStorage.getItem('registrationOtpSent') === 'true');
  const [otpVerified, setOtpVerified] = useState(false);
  const [errorMessage, setErrorMessage] = useState(() =>
    sessionStorage.getItem('pendingRegistration')
      ? ''
      : 'Data pendaftaran tidak ditemukan. Silakan mulai pendaftaran kembali.'
  );

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!active) return;
        if (error) {
          console.error('Gagal memeriksa sesi verifikasi OTP:', error);
          setErrorMessage(error.message);
        } else if (
          data.session?.user.email_confirmed_at &&
          data.session.user.email?.toLowerCase() === userEmail.toLowerCase()
        ) {
          setOtpVerified(true);
        }
      } catch (error) {
        if (!active) return;
        console.error('Gagal memeriksa sesi verifikasi OTP:', error);
        setErrorMessage(error?.message || 'Sesi verifikasi tidak dapat diperiksa.');
      }
    };
    checkSession();

    return () => {
      active = false;
    };
  }, [userEmail]);

  const getPendingRegistration = () => {
    const savedRegistration = sessionStorage.getItem('pendingRegistration');
    if (!savedRegistration) {
      throw new Error('Data pendaftaran tidak ditemukan. Silakan mulai pendaftaran kembali.');
    }
    return JSON.parse(savedRegistration);
  };

  const handleResendCode = async () => {
    setSending(true);
    setErrorMessage('');
    try {
      const registration = getPendingRegistration();
      const { error } = await supabase.auth.resend({ type: 'signup', email: registration.email });
      if (error) throw error;

      setOtpSent(true);
      sessionStorage.setItem('registrationOtpSent', 'true');
    } catch (err) {
      console.error('Gagal mengirim ulang OTP pendaftaran:', err);
      setErrorMessage(err?.message || 'Kode verifikasi gagal dikirim.');
    } finally {
      setSending(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage('');
    try {
      const registration = getPendingRegistration();
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;

      let verifiedUser = sessionData.session?.user;
      if (
        !verifiedUser?.email_confirmed_at ||
        verifiedUser.email?.toLowerCase() !== userEmail.toLowerCase()
      ) {
        const { data: verificationData, error: verificationError } = await supabase.auth.verifyOtp({
          email: userEmail,
          token: verificationCode.trim(),
          type: 'signup',
        });
        if (verificationError) throw verificationError;
        verifiedUser = verificationData.user;
      }
      if (!verifiedUser?.id || !verifiedUser.email_confirmed_at) {
        throw new Error('Verifikasi tidak mengembalikan identitas pengguna.');
      }
      setOtpVerified(true);

      const profilePayload = { ...registration, id: verifiedUser.id };
      const { error: profileError } = await supabase.from('profiles').insert([profilePayload]);
      if (profileError) {
        const { data: existingProfile, error: lookupError } = await supabase
          .from('profiles')
          .select('id')
          .eq('id', verifiedUser.id)
          .maybeSingle();
        if (lookupError) throw lookupError;
        if (!existingProfile) throw profileError;
      }

      localStorage.setItem('owner_id', registration.owner_id);
      localStorage.setItem('regProfileId', verifiedUser.id);
      localStorage.setItem('regEmail', registration.email);
      localStorage.setItem('active_user_id', verifiedUser.id);
      localStorage.setItem('active_role', registration.role);
      localStorage.setItem('active_name', registration.full_name);
      localStorage.setItem('active_username', registration.username);
      sessionStorage.removeItem('pendingRegistration');
      sessionStorage.removeItem('registrationOtpSent');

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

              <input
                aria-label="Kode verifikasi email"
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={8}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                placeholder="Masukkan kode OTP"
                required={!otpVerified}
                value={verificationCode}
                disabled={otpVerified}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-center text-lg tracking-[0.3em] outline-none focus:border-[#01A684]"
              />

              {errorMessage && (
                <p className="text-xs text-red-600 text-center" role="alert">
                  {errorMessage}
                </p>
              )}

              <button
                className="w-full mt-2 py-3.5 px-6 bg-[#01A684] hover:bg-[#018f71] text-white rounded-xl font-semibold flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all cursor-pointer border-0 disabled:opacity-50" 
                type="submit"
                disabled={loading || !userEmail || !sessionStorage.getItem('pendingRegistration')}
              >
                <span>
                  {loading ? 'Memproses...' : otpVerified ? 'Selesaikan Pendaftaran' : 'Verifikasi & Lanjutkan'}
                </span>
                <span className="material-symbols-outlined text-base">arrow_forward</span>
              </button>
            </form>

            <button
              type="button"
              onClick={handleResendCode}
              disabled={sending || otpVerified || !userEmail || !sessionStorage.getItem('pendingRegistration')}
              className="mt-3 text-xs font-semibold text-[#01A684] disabled:text-slate-400"
            >
              {sending ? 'Mengirim kode...' : otpSent ? 'Kirim ulang kode' : 'Kirim kode verifikasi'}
            </button>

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