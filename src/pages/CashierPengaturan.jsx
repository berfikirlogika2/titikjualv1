import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, User, LogOut, Lock, Save } from 'lucide-react';
import { supabase } from '../supabaseClient';
import CashierBottomNav from './CashierBottomNav';

async function hashPassword(plainPassword) {
  const encoder = new TextEncoder();
  const data = encoder.encode(plainPassword);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default function CashierPengaturan() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profileId, setProfileId] = useState(() => localStorage.getItem('user_id') || '');

  const [profile, setProfile] = useState({
    name: localStorage.getItem('nama_lengkap') || 'Kasir Outlet',
    username: localStorage.getItem('username') || 'kasir',
    phone: localStorage.getItem('user_phone') || '',
    email: localStorage.getItem('user_email') || '-',
    role: localStorage.getItem('user_role') || 'Kasir',
  });

  const [passwords, setPasswords] = useState({
    newPass: '',
    confirmPass: '',
  });

  const [notifSystem, setNotifSystem] = useState(true);

  useEffect(() => {
    const fetchProfile = async () => {
      setLoading(true);
      try {
        const storedUserId = localStorage.getItem('user_id');
        const storedUsername = localStorage.getItem('username');
        let dbProfile = null;

        // 1. Cari di tabel profiles berdasarkan user_id dari LoginForm
        if (storedUserId) {
          const { data } = await supabase.from('profiles').select('*').eq('id', storedUserId).maybeSingle();
          if (data) dbProfile = data;
        }

        // 2. Fallback berdasarkan username
        if (!dbProfile && storedUsername) {
          const { data } = await supabase.from('profiles').select('*').eq('username', storedUsername).maybeSingle();
          if (data) dbProfile = data;
        }

        // 3. Fallback ke sesi Supabase Auth jika ada
        if (!dbProfile) {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.user) {
            const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
            if (data) dbProfile = data;
          }
        }

        if (dbProfile) {
          setProfileId(dbProfile.id);
          localStorage.setItem('user_id', dbProfile.id);
          localStorage.setItem('nama_lengkap', dbProfile.full_name || dbProfile.username || 'Kasir Outlet');
          localStorage.setItem('username', dbProfile.username || storedUsername || 'kasir');
          if (dbProfile.phone) localStorage.setItem('user_phone', dbProfile.phone);
          if (dbProfile.email) localStorage.setItem('user_email', dbProfile.email);

          setProfile({
            name: dbProfile.full_name || dbProfile.username || 'Kasir Outlet',
            username: dbProfile.username || 'kasir',
            phone: dbProfile.phone || '',
            email: dbProfile.email || '-',
            role: dbProfile.role ? dbProfile.role.toUpperCase() : 'KASIR',
          });
          setNotifSystem(dbProfile.notif_system ?? true);
        }
      } catch (err) {
        console.error('Gagal mengambil profil kasir:', err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, []);

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const targetId = profileId || localStorage.getItem('user_id');
      const targetUsername = localStorage.getItem('username');

      const updatePayload = {
        full_name: profile.name.trim(),
        username: profile.username.trim(),
        phone: profile.phone.trim(),
      };

      if (targetId) {
        const { error } = await supabase.from('profiles').update(updatePayload).eq('id', targetId);
        if (error) throw error;
      } else if (targetUsername) {
        const { error } = await supabase.from('profiles').update(updatePayload).eq('username', targetUsername);
        if (error) throw error;
      }

      // Perbarui localStorage agar header di seluruh modul kasir langsung berubah
      localStorage.setItem('nama_lengkap', updatePayload.full_name);
      localStorage.setItem('username', updatePayload.username);
      localStorage.setItem('user_phone', updatePayload.phone);

      alert('Profil berhasil diperbarui dan disinkronkan!');
    } catch (err) {
      alert('Gagal memperbarui profil: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    if (!passwords.newPass || passwords.newPass.length < 6) {
      alert('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (passwords.newPass !== passwords.confirmPass) {
      alert('Konfirmasi kata sandi baru tidak cocok!');
      return;
    }

    try {
      const hashedNewPassword = await hashPassword(passwords.newPass);
      const targetId = profileId || localStorage.getItem('user_id');
      const targetUsername = localStorage.getItem('username');

      if (targetId) {
        const { error } = await supabase
          .from('profiles')
          .update({ password: hashedNewPassword })
          .eq('id', targetId);
        if (error) throw error;
      } else if (targetUsername) {
        const { error } = await supabase
          .from('profiles')
          .update({ password: hashedNewPassword })
          .eq('username', targetUsername);
        if (error) throw error;
      }

      // Jika ada sesi Supabase Auth aktif, ikut perbarui
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user) {
        await supabase.auth.updateUser({ password: passwords.newPass });
      }

      alert('Kata sandi berhasil diperbarui! Gunakan sandi baru saat login berikutnya.');
      setPasswords({ newPass: '', confirmPass: '' });
    } catch (err) {
      alert('Gagal memperbarui kata sandi: ' + err.message);
    }
  };

  const handleLogout = async () => {
    if (window.confirm('Apakah Anda yakin ingin keluar dari aplikasi?')) {
      await supabase.auth.signOut();
      localStorage.clear();
      navigate('/login');
    }
  };

  const getInitials = (name) => {
    if (!name) return 'KS';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  return (
    <div className="bg-[#F1F2F6] text-[#1A1A1A] font-sans min-h-screen flex flex-col relative pb-[120px] lg:pb-12">
      {/* MainHeader */}
      <header className="sticky pt-6 pb-4 px-4 md:px-8 lg:px-12 top-0 backdrop-blur-md z-40 flex items-center justify-between bg-[#F1F2F6]/90 border-b border-gray-200/50">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-[#1A1A1A] hover:bg-gray-50 transition-colors cursor-pointer border-0 shrink-0"
        >
          <ArrowLeft size={18} />
        </button>

        <h1 className="text-sm md:text-base font-semibold flex-1 px-4 truncate text-center">Pengaturan Profil</h1>

        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1.5 bg-gray-100 text-gray-600 px-3 py-1.5 rounded-full text-xs font-medium">
            <User size={14} />
            <span>{profile.role}</span>
          </div>

          <div className="w-10 h-10 rounded-full overflow-hidden shadow-sm border border-gray-100 bg-[#01A684]/10 flex items-center justify-center font-bold text-[#01A684] shrink-0">
            {getInitials(profile.name)}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-4xl lg:max-w-6xl mx-auto px-4 md:px-8 flex flex-col gap-4 mt-4">
        {loading ? (
          <div className="bg-white rounded-[20px] p-10 text-center text-xs text-gray-500">Memuat profil kasir...</div>
        ) : (
          <div className="space-y-4">
            {/* Profile Card Section */}
            <div className="bg-white rounded-[20px] p-6 border border-gray-100 shadow-xs flex flex-col items-center text-center">
              <div className="relative mb-3">
                <div className="w-24 h-24 rounded-full bg-[#E6F6F3] text-[#01A684] flex items-center justify-center text-3xl font-extrabold border-4 border-[#01A684]/20 shadow-inner">
                  {getInitials(profile.name)}
                </div>
              </div>
              <h2 className="text-xl font-bold text-[#1A1A1A]">{profile.name}</h2>
              <p className="text-sm text-gray-500">
                @{profile.username} • {profile.role}
              </p>
            </div>

            {/* Account Information Form */}
            <form
              onSubmit={handleUpdateProfile}
              className="bg-white rounded-[20px] p-6 border border-gray-100 shadow-xs space-y-4"
            >
              <h3 className="text-sm font-semibold text-[#1A1A1A] mb-2 flex items-center gap-2">
                <User size={16} className="text-[#01A684]" /> Informasi Akun
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-gray-500 block mb-1">Nama Lengkap</label>
                  <input
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm focus:ring-[#01A684] focus:border-[#01A684] outline-none"
                    type="text"
                    value={profile.name}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 block mb-1">Username Login</label>
                  <input
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm focus:ring-[#01A684] focus:border-[#01A684] outline-none"
                    type="text"
                    value={profile.username}
                    onChange={(e) => setProfile({ ...profile, username: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 block mb-1">Nomor Telepon</label>
                  <input
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm focus:ring-[#01A684] focus:border-[#01A684] outline-none"
                    type="tel"
                    value={profile.phone}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 block mb-1">Email</label>
                  <input
                    className="w-full px-4 py-2.5 bg-gray-100 border border-gray-100 rounded-xl text-sm text-gray-500 cursor-not-allowed outline-none"
                    type="text"
                    value={profile.email}
                    disabled
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-[#01A684] text-white py-3 rounded-xl text-sm font-semibold hover:opacity-90 transition-colors mt-4 cursor-pointer border-0 shadow-xs flex items-center justify-center gap-2"
              >
                <Save size={16} />
                {saving ? 'Menyimpan...' : 'Simpan Perubahan Profil'}
              </button>
            </form>

            {/* Security Section */}
            <form
              onSubmit={handleUpdatePassword}
              className="bg-white rounded-[20px] p-6 border border-gray-100 shadow-xs space-y-4"
            >
              <h3 className="text-sm font-semibold text-[#1A1A1A] flex items-center gap-2">
                <Lock size={16} className="text-[#01A684]" /> Perbarui Kata Sandi
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-gray-500 block mb-1">Kata Sandi Baru</label>
                  <input
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm focus:ring-[#01A684] focus:border-[#01A684] outline-none"
                    placeholder="Minimal 6 karakter"
                    type="password"
                    value={passwords.newPass}
                    onChange={(e) => setPasswords({ ...passwords, newPass: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 block mb-1">Konfirmasi Kata Sandi Baru</label>
                  <input
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm focus:ring-[#01A684] focus:border-[#01A684] outline-none"
                    placeholder="Ulangi kata sandi baru"
                    type="password"
                    value={passwords.confirmPass}
                    onChange={(e) => setPasswords({ ...passwords, confirmPass: e.target.value })}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full bg-[#01A684] text-white py-3 rounded-xl text-sm font-semibold hover:opacity-90 transition-colors mt-4 cursor-pointer border-0 shadow-xs"
              >
                Ubah Kata Sandi
              </button>
            </form>

            {/* App Preferences */}
            <div className="bg-white rounded-[20px] p-6 border border-gray-100 shadow-xs">
              <h3 className="text-sm font-semibold text-[#1A1A1A] mb-4">Preferensi Aplikasi</h3>
              <div className="flex items-center justify-between">
                <span className="text-sm text-[#1A1A1A]">Notifikasi Sistem</span>
                <button
                  type="button"
                  onClick={() => setNotifSystem(!notifSystem)}
                  className={`w-12 h-7 rounded-full relative transition-colors cursor-pointer border-0 ${
                    notifSystem ? 'bg-[#01A684]' : 'bg-gray-300'
                  }`}
                >
                  <span
                    className={`absolute top-1 w-5 h-5 bg-white rounded-full transition-transform ${
                      notifSystem ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Tombol Logout */}
            <div className="pt-2 pb-6">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full bg-red-50 text-red-600 border border-red-200 py-3 rounded-[20px] text-sm font-semibold hover:bg-red-100 transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-xs"
              >
                <LogOut size={18} />
                Keluar Akun (Log Out)
              </button>
            </div>
          </div>
        )}
      </main>

      <CashierBottomNav />
    </div>
  );
}