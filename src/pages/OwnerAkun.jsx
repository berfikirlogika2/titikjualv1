import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  UserCog,
  Phone,
  Mail,
  MapPin,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';

const getInitials = (name) => {
  if (!name) return 'OW';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

const getActiveOwnerId = async () => {
  const localId = localStorage.getItem('owner_id');
  if (localId && localId.trim() !== '') return localId;

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session?.user) {
    const metaOwner = session.user.user_metadata?.owner_id;
    if (metaOwner) {
      localStorage.setItem('owner_id', metaOwner);
      return metaOwner;
    }

    const { data: prof } = await supabase
      .from('profiles')
      .select('owner_id')
      .eq('id', session.user.id)
      .maybeSingle();

    if (prof?.owner_id) {
      localStorage.setItem('owner_id', prof.owner_id);
      return prof.owner_id;
    }
  }

  throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
};

export default function OwnerAkun() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [ownerId, setOwnerId] = useState('');
  const [authUserId, setAuthUserId] = useState(null);
  const [profileRowId, setProfileRowId] = useState(null);

  // Data diri Owner
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState(null);

  // Ganti kata sandi langsung
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState(null);

  // Lupa password (kirim tautan reset ke email)
  const [resetEmail, setResetEmail] = useState('');
  const [sendingReset, setSendingReset] = useState(false);
  const [resetMsg, setResetMsg] = useState(null);

  useEffect(() => {
    const loadAccountData = async () => {
      setLoading(true);
      try {
        const activeOwner = await getActiveOwnerId();
        setOwnerId(activeOwner);

        const {
          data: { session },
        } = await supabase.auth.getSession();

        const user = session?.user || null;
        if (user) {
          setAuthUserId(user.id);
        }

        const { data: prof } = await supabase
          .from('profiles')
          .select('*')
          .eq('owner_id', activeOwner)
          .ilike('role', 'owner')
          .limit(1)
          .maybeSingle();

        let fallbackProf = prof;
        if (!fallbackProf && user?.id) {
          const { data: byAuth } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();
          fallbackProf = byAuth;
        }

        const localDraft = (() => {
          try {
            return JSON.parse(localStorage.getItem(`owner_account_${activeOwner}`) || '{}');
          } catch {
            return {};
          }
        })();

        const resolvedName =
          fallbackProf?.full_name ||
          fallbackProf?.username ||
          user?.user_metadata?.full_name ||
          localDraft.fullName ||
          localStorage.getItem('nama_lengkap') ||
          'Owner Toko';

        const resolvedEmail =
          user?.email ||
          fallbackProf?.email_gmail ||
          fallbackProf?.email ||
          localDraft.email ||
          '';

        const resolvedPhone =
          fallbackProf?.no_wa ||
          user?.user_metadata?.phone ||
          localDraft.phone ||
          '';

        const resolvedAddress =
          fallbackProf?.alamat_rumah ||
          user?.user_metadata?.address ||
          localDraft.address ||
          '';

        if (fallbackProf?.id) {
          setProfileRowId(fallbackProf.id);
        }

        setFullName(resolvedName);
        setEmail(resolvedEmail);
        setResetEmail(resolvedEmail);
        setPhone(resolvedPhone);
        setAddress(resolvedAddress);
      } catch (err) {
        console.error('Gagal memuat data akun owner:', err.message);
      } finally {
        setLoading(false);
      }
    };

    loadAccountData();
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileMsg(null);

    if (!fullName.trim()) {
      setProfileMsg({ type: 'error', text: 'Nama lengkap Owner wajib diisi.' });
      return;
    }

    setSavingProfile(true);
    try {
      const cleanName = fullName.trim();
      const cleanEmail = email.trim();
      const cleanPhone = phone.trim();
      const cleanAddress = address.trim();

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.user) {
        const authUpdate = {
          data: {
            ...(session.user.user_metadata || {}),
            full_name: cleanName,
            phone: cleanPhone,
            address: cleanAddress,
            owner_id: ownerId,
          },
        };
        if (cleanEmail && cleanEmail !== session.user.email) {
          authUpdate.email = cleanEmail;
        }
        const { error: authErr } = await supabase.auth.updateUser(authUpdate);
        if (authErr) throw authErr;
      }

      const targetId = profileRowId || authUserId;
      if (targetId) {
        const { error: profErr } = await supabase
          .from('profiles')
          .update({
            full_name: cleanName,
            email_gmail: cleanEmail,
            no_wa: cleanPhone,
            alamat_rumah: cleanAddress,
          })
          .eq('id', targetId);

        if (profErr) {
          const { error: fallbackError } = await supabase
            .from('profiles')
            .update({ full_name: cleanName })
            .eq('id', targetId);
          if (fallbackError) throw fallbackError;
        }
      }

      localStorage.setItem('nama_lengkap', cleanName);
      localStorage.setItem(
        `owner_account_${ownerId}`,
        JSON.stringify({
          fullName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          address: cleanAddress,
        })
      );

      if (!resetEmail.trim() && cleanEmail) {
        setResetEmail(cleanEmail);
      }

      setProfileMsg({
        type: 'success',
        text:
          cleanEmail && session?.user?.email && cleanEmail !== session.user.email
            ? 'Data diri disimpan. Jika email diubah, cek kotak masuk email lama & baru untuk konfirmasi.'
            : 'Informasi data diri Owner berhasil diperbarui.',
      });
    } catch (err) {
      setProfileMsg({ type: 'error', text: 'Gagal menyimpan data diri: ' + err.message });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordMsg(null);

    if (newPassword.length < 6) {
      setPasswordMsg({ type: 'error', text: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'error', text: 'Konfirmasi kata sandi tidak cocok.' });
      return;
    }

    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      const { error: legacyCredentialError } = await supabase.rpc('clear_legacy_login_credential');
      if (legacyCredentialError) throw legacyCredentialError;

      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg({
        type: 'success',
        text: 'Kata sandi akun berhasil diperbarui.',
      });
    } catch (err) {
      setPasswordMsg({
        type: 'error',
        text: 'Gagal mengganti kata sandi: ' + err.message,
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSendResetPassword = async (e) => {
    e.preventDefault();
    setResetMsg(null);

    const targetMail = (resetEmail || email).trim();
    if (!targetMail) {
      setResetMsg({ type: 'error', text: 'Masukkan alamat email terlebih dahulu.' });
      return;
    }

    setSendingReset(true);
    try {
      const redirectUrl = `${window.location.origin}/login`;
      const { error } = await supabase.auth.resetPasswordForEmail(targetMail, {
        redirectTo: redirectUrl,
      });
      if (error) throw error;

      setResetMsg({
        type: 'success',
        text: `Tautan lupa password / reset kata sandi telah dikirim ke ${targetMail}. Periksa kotak masuk atau folder spam.`,
      });
    } catch (err) {
      setResetMsg({
        type: 'error',
        text: 'Gagal mengirim tautan reset password: ' + err.message,
      });
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="bg-[#F1F2F6] min-h-dvh text-[#181b2b] pb-[calc(env(safe-area-inset-bottom)+112px)] lg:pb-12 font-sans antialiased">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-5xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Pengaturan Akun Owner
          </h1>
          <div className="w-9" />
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-5xl mx-auto flex flex-col gap-4 lg:gap-6">
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-5 lg:p-7 shadow-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#01A684] text-white font-black text-base flex items-center justify-center shrink-0 shadow-md">
              {getInitials(fullName)}
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1">
                <UserCog size={12} /> PROFIL &amp; KEAMANAN AKUN
              </span>
              <h2 className="text-base lg:text-xl font-black truncate mt-0.5">
                {loading ? 'Memuat...' : fullName || 'Owner Toko'}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                {email || 'Email belum terdaftar'} • ID Toko: {ownerId}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
          {/* FORM DATA DIRI OWNER */}
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 bg-white rounded-2xl lg:rounded-3xl p-5 lg:p-6 border border-gray-100 shadow-xs space-y-4 text-xs"
          >
            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
              <ShieldCheck size={17} className="text-[#01A684]" />
              <div>
                <h3 className="text-sm font-bold text-[#181b2b]">Informasi Data Diri</h3>
                <p className="text-[11px] text-gray-500">
                  Perbarui nama lengkap, email akun, nomor telepon/WA, dan alamat Owner
                </p>
              </div>
            </div>

            {profileMsg && (
              <div
                className={`p-3 rounded-xl flex items-start gap-2 text-xs font-medium ${
                  profileMsg.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {profileMsg.type === 'success' ? (
                  <CheckCircle2 size={16} className="text-[#01A684] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                )}
                <span>{profileMsg.text}</span>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                Nama Lengkap Owner
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nama lengkap Anda"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none focus:border-[#01A684]"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1 flex items-center gap-1">
                  <Mail size={11} /> Email Akun
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@email.com"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-[#01A684]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1 flex items-center gap-1">
                  <Phone size={11} /> No. Telepon / WhatsApp
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-semibold outline-none focus:border-[#01A684]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1 flex items-center gap-1">
                <MapPin size={11} /> Alamat Lengkap
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Alamat domisili / kantor"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-[#01A684]"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full py-3 rounded-xl bg-[#01A684] hover:opacity-95 text-white font-bold text-xs uppercase tracking-wider border-0 cursor-pointer"
            >
              {savingProfile ? 'Menyimpan Data Diri...' : 'Simpan Perubahan Data Diri'}
            </button>
          </form>

          {/* GANTI KATA SANDI & LUPA PASSWORD */}
          <div className="lg:col-span-5 flex flex-col gap-4 lg:gap-6">
            <form
              onSubmit={handleChangePassword}
              className="bg-white rounded-2xl lg:rounded-3xl p-5 lg:p-6 border border-gray-100 shadow-xs space-y-3.5 text-xs"
            >
              <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                <Lock size={17} className="text-[#181b2b]" />
                <div>
                  <h3 className="text-sm font-bold text-[#181b2b]">Ubah Kata Sandi</h3>
                  <p className="text-[11px] text-gray-500">
                    Atur kata sandi baru untuk akun yang sedang login
                  </p>
                </div>
              </div>

              {passwordMsg && (
                <div
                  className={`p-3 rounded-xl flex items-start gap-2 text-xs font-medium ${
                    passwordMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  {passwordMsg.type === 'success' ? (
                    <CheckCircle2 size={16} className="text-[#01A684] shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span>{passwordMsg.text}</span>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Kata Sandi Baru
                </label>
                <div className="relative">
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 pr-10 outline-none focus:border-[#01A684]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-transparent border-0 text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Konfirmasi Kata Sandi Baru
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPw ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 pr-10 outline-none focus:border-[#01A684]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPw((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-transparent border-0 text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    {showConfirmPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingPassword}
                className="w-full py-3 rounded-xl bg-[#181b2b] hover:opacity-95 text-white font-bold text-xs uppercase tracking-wider border-0 cursor-pointer"
              >
                {savingPassword ? 'Memperbarui Sandi...' : 'Perbarui Kata Sandi'}
              </button>
            </form>

            <form
              onSubmit={handleSendResetPassword}
              className="bg-white rounded-2xl lg:rounded-3xl p-5 lg:p-6 border border-gray-100 shadow-xs space-y-3.5 text-xs"
            >
              <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                <KeyRound size={17} className="text-amber-600" />
                <div>
                  <h3 className="text-sm font-bold text-[#181b2b]">Lupa Password</h3>
                  <p className="text-[11px] text-gray-500">
                    Kirim tautan reset kata sandi ke alamat email terdaftar
                  </p>
                </div>
              </div>

              {resetMsg && (
                <div
                  className={`p-3 rounded-xl flex items-start gap-2 text-xs font-medium ${
                    resetMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  {resetMsg.type === 'success' ? (
                    <CheckCircle2 size={16} className="text-[#01A684] shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span>{resetMsg.text}</span>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Email Tujuan Reset Password
                </label>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none focus:border-[#01A684]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={sendingReset}
                className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs uppercase tracking-wider border-0 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Send size={13} />
                <span>{sendingReset ? 'Mengirim Tautan...' : 'Kirim Tautan Lupa Password'}</span>
              </button>
            </form>
          </div>
        </div>
      </main>

      <OwnerBottomNav />
    </div>
  );
}