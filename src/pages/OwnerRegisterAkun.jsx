import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, KeyRound, Copy, CheckCircle2 } from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';

// Fungsi helper hash password aman
async function hashPassword(plainPassword) {
  const encoder = new TextEncoder();
  const data = encoder.encode(plainPassword);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

const generateCredentialsFromName = (name) => {
  const cleanName = name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 8);
  return cleanName
    ? { username: `${cleanName}${Math.floor(10 + Math.random() * 90)}`, password: `${cleanName}123` }
    : { username: '', password: '' };
};

export default function OwnerRegisterAkun() {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state || { jabatan: 'kasir' };
  const accountRole = String(routeState.jabatan || 'kasir').trim().toLowerCase();
  const staffData = routeState.staffData || {};

  const [nama, setNama] = useState(staffData.full_name || '');
  const [email, setEmail] = useState(staffData.email || staffData.email_gmail || '');
  const [telepon, setTelepon] = useState(staffData.phone || staffData.no_wa || '');
  const [initialCredentials] = useState(() => generateCredentialsFromName(staffData.full_name || ''));
  const [username, setUsername] = useState(initialCredentials.username);
  const [password, setPassword] = useState(initialCredentials.password);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState(null);
  const [toast, setToast] = useState(null);

  const getOwnerId = () => {
    const activeOwner = location.state?.ownerId || localStorage.getItem('owner_id');
    if (!activeOwner) throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
    return activeOwner;
  };

  const handleNameChange = (val) => {
    setNama(val);
    const credentials = generateCredentialsFromName(val);
    setUsername(credentials.username);
    setPassword(credentials.password);
  };

  const handleCreateAccount = async () => {
    const cleanNama = nama.trim();
    const cleanEmail = email.trim();
    const cleanTelepon = telepon.trim();
    const cleanUsername = username.trim();

    if (!cleanNama || !cleanEmail || !cleanTelepon || !cleanUsername || !password) {
      alert('Mohon lengkapi semua data formulir!');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      alert('Mohon masukkan alamat email yang valid.');
      return;
    }
    if (!['kasir', 'admin', 'owner'].includes(accountRole)) {
      alert('Role akun tidak valid.');
      return;
    }

    setIsSubmitting(true);
    try {
      const currentOwnerId = getOwnerId();
      
      // Ubah password buatan user menjadi bentuk hash aman di database
      const securePassword = await hashPassword(password);
      let ownerSubscription = {};
      if (accountRole === 'owner') {
        const currentOwnerUserId =
          localStorage.getItem('user_id') || localStorage.getItem('active_user_id');
        if (!currentOwnerUserId) {
          throw new Error('Identitas akun owner saat ini tidak ditemukan.');
        }
        const { data: currentOwnerProfile, error: ownerProfileError } = await supabase
          .from('profiles')
          .select('subscription_plan, subscription_status, trial_ends_at, billing_cycle')
          .eq('id', currentOwnerUserId)
          .maybeSingle();
        if (ownerProfileError) throw ownerProfileError;
        if (!currentOwnerProfile) throw new Error('Profil owner saat ini tidak ditemukan.');
        ownerSubscription = {
          subscription_plan: currentOwnerProfile.subscription_plan,
          subscription_status: currentOwnerProfile.subscription_status,
          trial_ends_at: currentOwnerProfile.trial_ends_at,
          billing_cycle: currentOwnerProfile.billing_cycle || 'monthly',
        };
      }

      const commissionSettings = {
        berhakKomisi: Boolean(staffData.berhakKomisi),
        tipeKomisi: staffData.tipeKomisi || 'harian',
        targetOmzet: Number(staffData.targetOmzet) || 200000,
        komisiPersen: Number(staffData.komisiPersen) || 0,
        wajibCapaiTarget: Boolean(staffData.wajibCapaiTarget),
      };

      const corePayload = {
        id: crypto.randomUUID(), // Menggunakan UUID valid sesuai tipe data kolom id di Supabase
        owner_id: currentOwnerId, // Format teks: owner_id konsisten milik toko aktif
        full_name: cleanNama,
        username: cleanUsername,
        email: cleanEmail,
        phone: cleanTelepon,
        role: accountRole,
        password: securePassword, // Tersimpan ter-hash tidak terbaca di database
        ...ownerSubscription,
        subscription_plan: ownerSubscription.subscription_plan || 'free_trial',
        billing_cycle: ownerSubscription.billing_cycle || 'monthly',
        gaji_pokok: Number(staffData.gaji_pokok) || 0,
      };
      const payload = {
        ...corePayload,
        berhak_komisi: commissionSettings.berhakKomisi,
        tipe_komisi: commissionSettings.tipeKomisi,
        target_omzet: commissionSettings.targetOmzet,
        komisi_persen: commissionSettings.komisiPersen,
        wajib_target: commissionSettings.wajibCapaiTarget,
        posisi_kerja: staffData.posisi_kerja || accountRole.toUpperCase(),
        punya_akun_app: true,
        nik_ktp: staffData.nik_ktp || '',
        no_wa: staffData.no_wa || cleanTelepon,
        email_gmail: staffData.email_gmail || cleanEmail,
        alamat_rumah: staffData.alamat_rumah || '',
        kontak_darurat: staffData.kontak_darurat || '',
      };

      const { error } = await supabase.from('profiles').insert([payload]);

      if (error) {
        console.warn('Profil akun dibuat tanpa kolom biodata staf tambahan:', error);
        const { error: coreError } = await supabase.from('profiles').insert([corePayload]);
        if (coreError) throw coreError;
      }

      if (routeState.staffData) {
        try {
          const overrides = JSON.parse(
            localStorage.getItem('owner_staff_commission_overrides') || '{}'
          );
          const override = {
            ...commissionSettings,
            gajiPokok: Number(staffData.gaji_pokok) || 0,
          };
          overrides[corePayload.id] = {
            ...(overrides[corePayload.id] || {}),
            ...override,
          };
          overrides[nama.trim().toLowerCase()] = {
            ...(overrides[nama.trim().toLowerCase()] || {}),
            ...override,
          };
          localStorage.setItem('owner_staff_commission_overrides', JSON.stringify(overrides));
        } catch (storageError) {
          console.warn('Gagal menyimpan pengaturan komisi staf lokal:', storageError);
        }
      }

      // Simpan password asli untuk ditampilkan sekali ke user agar bisa disalin
      setCreatedCredentials({ username: cleanUsername, password });
    } catch (err) {
      console.error('Gagal membuat akun:', err.message);
      alert('Terjadi kesalahan saat mendaftarkan akun: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinish = async () => {
    const credentialsText =
      `Username: ${createdCredentials.username}\nPassword: ${createdCredentials.password}`;
    try {
      await navigator.clipboard.writeText(credentialsText);
      setToast({ message: 'Kredensial berhasil disalin.', success: true });
      window.setTimeout(() => navigate('/owner/staf', { replace: true }), 900);
    } catch (error) {
      console.warn('Gagal menyalin kredensial ke clipboard:', error);
      setToast({
        message: 'Gagal menyalin otomatis. Salin kredensial yang tampil secara manual.',
        success: false,
      });
      window.setTimeout(() => navigate('/owner/staf', { replace: true }), 1800);
    }
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased relative">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-4 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-14 lg:h-16 flex items-center justify-between relative max-w-md lg:max-w-4xl mx-auto">
          <button 
            onClick={() => navigate(-1)} 
            className="w-9 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-200/60 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b] absolute left-1/2 -translate-x-1/2 truncate">
            Buat Akun {accountRole.toUpperCase()}
          </h1>
          <div className="w-9 h-9" />
        </div>
      </header>

      <main className="p-5 max-w-md lg:max-w-4xl mx-auto flex flex-col gap-5">
        <div className="bg-white/70 backdrop-blur-md rounded-3xl border border-white/90 p-6 shadow-sm flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-[#01a684] flex items-center justify-center shrink-0">
              <KeyRound size={20} />
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">Identitas & Kredensial Login</h3>
              <p className="text-[10px] text-[#86899B]">Akun terikat otomatis dengan ID Tenant Toko Anda</p>
            </div>
          </div>

          <div className="flex flex-col gap-3 text-xs">
            <div>
              <label className="font-bold text-[#181b2b] mb-1 block">Nama Lengkap {accountRole.toUpperCase()}</label>
              <input 
                type="text" 
                value={nama}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="w-full bg-[#F1F2F6] border border-[#E9EBED] rounded-xl p-3 font-bold outline-none focus:ring-2 focus:ring-[#01a684]"
              />
            </div>

            <div>
              <label className="font-bold text-[#181b2b] mb-1 block">Alamat Gmail / Email</label>
              <input 
                type="email" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Contoh: budi@gmail.com"
                className="w-full bg-[#F1F2F6] border border-[#E9EBED] rounded-xl p-3 font-bold outline-none focus:ring-2 focus:ring-[#01a684]"
              />
            </div>

            <div>
              <label className="font-bold text-[#181b2b] mb-1 block">Nomor Telepon / WhatsApp</label>
              <input 
                type="text" 
                value={telepon}
                onChange={(e) => setTelepon(e.target.value)}
                placeholder="Contoh: 081234567890"
                className="w-full bg-[#F1F2F6] border border-[#E9EBED] rounded-xl p-3 font-bold outline-none focus:ring-2 focus:ring-[#01a684]"
              />
            </div>

            <div>
              <label className="font-bold text-[#181b2b] mb-1 block">Username Login</label>
              <input 
                type="text" 
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username otomatis..."
                className="w-full bg-slate-100 border border-[#E9EBED] rounded-xl p-3 font-bold outline-none"
              />
            </div>

            <div>
              <label className="font-bold text-[#181b2b] mb-1 block">Password (Bisa disesuaikan)</label>
              <input 
                type="text" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password..."
                className="w-full bg-slate-100 border border-[#E9EBED] rounded-xl p-3 font-bold outline-none"
              />
            </div>
          </div>

          <button 
            onClick={handleCreateAccount}
            disabled={isSubmitting}
            className="w-full mt-2 bg-[#01a684] text-white font-bold py-3.5 rounded-2xl shadow-sm hover:opacity-90 transition-all cursor-pointer border-0 text-xs"
          >
            {isSubmitting ? 'Memproses...' : 'Ajukan Pendaftaran & Buat Akun'}
          </button>
        </div>
      </main>

      {createdCredentials && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl flex flex-col gap-4 border border-emerald-100 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-[#01a684] flex items-center justify-center mx-auto">
              <CheckCircle2 size={36} />
            </div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#181b2b]">Pendaftaran Akun Berhasil!</h3>
            <p className="text-xs text-amber-700 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
              ⚠️ Salin informasi ini sekarang. <b>Data ini hanya dapat dilihat sekali ini saja</b>!
            </p>

            <div className="bg-[#F1F2F6] p-4 rounded-2xl flex flex-col gap-2 text-left text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-slate-500">Username:</span>
                <span className="font-bold text-black">{createdCredentials.username}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Password:</span>
                <span className="font-bold text-black">{createdCredentials.password}</span>
              </div>
            </div>

            <button 
              onClick={handleFinish}
              className="w-full py-3 bg-[#01a684] text-white text-xs font-bold rounded-xl cursor-pointer border-0 flex items-center justify-center gap-2 shadow-sm"
            >
              <Copy size={16} /> Salin & Selesai
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed top-4 left-1/2 z-[70] -translate-x-1/2 flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-bold shadow-xl ${
            toast.success ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
          }`}
          role="status"
        >
          {toast.success && <CheckCircle2 size={16} />}
          {toast.message}
        </div>
      )}

      <OwnerBottomNav />
    </div>
  );
}