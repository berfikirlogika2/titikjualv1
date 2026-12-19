import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  UserPlus,
  Users,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  HeartHandshake,
  Settings2,
  Trash2,
  X,
  Search,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import AdminBottomNav from './AdminBottomNav';

const getInitials = (name) => {
  if (!name) return 'KR';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

export default function AdminStaf() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const [formName, setFormName] = useState('');
  const [formPosisi, setFormPosisi] = useState('Kasir / Barista');
  const [formRole, setFormRole] = useState('kasir');
  const [formPunyaAkun, setFormPunyaAkun] = useState(true);
  const [formNikKtp, setFormNikKtp] = useState('');
  const [formAlamat, setFormAlamat] = useState('');
  const [formNoWa, setFormNoWa] = useState('');
  const [formGmail, setFormGmail] = useState('');
  const [formKontakDarurat, setFormKontakDarurat] = useState('');

  const getActiveOwnerId = useCallback(async () => {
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
  }, []);

  const fetchEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const ownerId = await getActiveOwnerId();
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setEmployees(data || []);
    } catch (err) {
      console.error('Gagal memuat data karyawan:', err.message);
    } finally {
      setLoading(false);
    }
  }, [getActiveOwnerId]);

  useEffect(() => {
    // Supabase fetches update view state after the network request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchEmployees();
  }, [fetchEmployees]);

  const handleOpenAddModal = () => {
    setEditingEmp(null);
    setFormName('');
    setFormPosisi('Kasir / Barista');
    setFormRole('kasir');
    setFormPunyaAkun(true);
    setFormNikKtp('');
    setFormAlamat('');
    setFormNoWa('');
    setFormGmail('');
    setFormKontakDarurat('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (emp) => {
    setEditingEmp(emp);
    setFormName(emp.full_name || emp.username || '');
    setFormPosisi(emp.posisi_kerja || (emp.role || 'kasir').toUpperCase());
    setFormRole((emp.role || 'kasir').toLowerCase());
    setFormPunyaAkun(emp.punya_akun_app !== false);
    setFormNikKtp(emp.nik_ktp || '');
    setFormAlamat(emp.alamat_rumah || '');
    setFormNoWa(emp.no_wa || '');
    setFormGmail(emp.email_gmail || emp.email || '');
    setFormKontakDarurat(emp.kontak_darurat || '');
    setIsModalOpen(true);
  };

  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    if (!formName.trim()) {
      alert('Nama lengkap karyawan wajib diisi!');
      return;
    }

    setIsSaving(true);
    try {
      const ownerId = await getActiveOwnerId();
      const payload = {
        owner_id: ownerId,
        full_name: formName.trim(),
        role: formPunyaAkun ? formRole : 'non_akun',
        posisi_kerja: formPosisi.trim(),
        punya_akun_app: formPunyaAkun,
        nik_ktp: formNikKtp.trim(),
        alamat_rumah: formAlamat.trim(),
        no_wa: formNoWa.trim(),
        email_gmail: formGmail.trim(),
        kontak_darurat: formKontakDarurat.trim(),
      };

      if (editingEmp) {
        const { error } = await supabase.from('profiles').update(payload).eq('id', editingEmp.id);
        if (error) throw error;
        alert('Biodata karyawan berhasil diperbarui!');
      } else {
        const { error } = await supabase.from('profiles').insert([
          {
            id: crypto.randomUUID(),
            ...payload,
          },
        ]);
        if (error) throw error;
        alert('Data karyawan baru berhasil ditambahkan!');
      }

      setIsModalOpen(false);
      await fetchEmployees();
    } catch (err) {
      alert('Gagal menyimpan data karyawan: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteEmployee = async (emp) => {
    if ((emp.role || '').toLowerCase() === 'owner') {
      alert('Akun Owner tidak dapat dihapus oleh Admin.');
      return;
    }
    if (!window.confirm(`Hapus data karyawan "${emp.full_name || emp.username}"?`)) return;
    try {
      const { error } = await supabase.from('profiles').delete().eq('id', emp.id);
      if (error) throw error;
      setEmployees((prev) => prev.filter((item) => item.id !== emp.id));
    } catch (err) {
      alert('Gagal menghapus data karyawan: ' + err.message);
    }
  };

  const filteredList = employees.filter((e) => {
    const q = searchQuery.toLowerCase();
    return (
      (e.full_name || e.username || '').toLowerCase().includes(q) ||
      (e.nik_ktp || '').toLowerCase().includes(q) ||
      (e.no_wa || '').toLowerCase().includes(q) ||
      (e.posisi_kerja || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-6xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/admin-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Database Staf &amp; Karyawan UMKM
          </h1>
          <div className="w-9" />
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-6xl mx-auto flex flex-col gap-4">
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-3xl p-5 lg:p-7 shadow-md flex flex-col gap-2">
          <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
            <Users size={13} /> ARSIP BIODATA TIM &amp; KARYAWAN
          </span>
          <h2 className="text-base lg:text-xl font-black">Data Lengkap Karyawan Outlet</h2>
          <p className="text-xs text-slate-300">
            Kelola identitas lengkap seluruh karyawan (baik yang memiliki akses aplikasi maupun staf non-akun) seperti KTP, alamat, WhatsApp, Gmail, dan kontak darurat keluarga.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, NIK KTP, posisi, atau nomor WA..."
              className="w-full bg-white border border-gray-100 rounded-xl pl-9 pr-3 py-2.5 text-xs outline-none focus:border-[#01A684]"
            />
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="px-4 py-2.5 rounded-xl bg-[#01A684] hover:opacity-95 text-white font-bold text-xs border-0 cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
          >
            <UserPlus size={15} /> Tambah Data Karyawan
          </button>
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl p-10 text-center text-xs text-gray-500">
            Memuat database karyawan...
          </div>
        ) : filteredList.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center text-xs text-gray-500">
            Belum ada data karyawan tercatat.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredList.map((emp) => {
              const name = emp.full_name || emp.username || 'Karyawan';
              const hasAccount = emp.punya_akun_app !== false && emp.role !== 'non_akun';

              return (
                <div
                  key={emp.id}
                  className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-full bg-[#01A684] text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                          {getInitials(name)}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-sm font-bold text-[#181b2b]">{name}</h3>
                            <span
                              className={`text-[9px] font-extrabold px-2 py-0.5 rounded ${
                                hasAccount
                                  ? 'bg-emerald-50 text-[#01A684]'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {hasAccount ? `Akun: ${(emp.role || 'KASIR').toUpperCase()}` : 'Non-Akun POS'}
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">
                            Posisi: <strong>{emp.posisi_kerja || (emp.role || 'Staf').toUpperCase()}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(emp)}
                          className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-emerald-50 text-gray-500 hover:text-[#01A684] flex items-center justify-center border-0 cursor-pointer"
                          title="Edit Biodata"
                        >
                          <Settings2 size={14} />
                        </button>
                        {(emp.role || '').toLowerCase() !== 'owner' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteEmployee(emp)}
                            className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-rose-50 text-rose-400 hover:text-rose-600 flex items-center justify-center border-0 cursor-pointer"
                            title="Hapus Data"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3.5 bg-[#F8F9FB] rounded-xl p-3 border border-gray-100 space-y-1.5 text-xs">
                      <div className="flex items-center gap-2 text-gray-700">
                        <CreditCard size={13} className="text-gray-400 shrink-0" />
                        <span>
                          NIK KTP: <strong>{emp.nik_ktp || '-'}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-gray-700">
                        <Phone size={13} className="text-[#01A684] shrink-0" />
                        <span>
                          No. WA / Telp: <strong>{emp.no_wa || '-'}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-gray-700">
                        <Mail size={13} className="text-indigo-500 shrink-0" />
                        <span className="truncate">
                          Gmail: <strong>{emp.email_gmail || emp.email || '-'}</strong>
                        </span>
                      </div>
                      <div className="flex items-start gap-2 text-gray-700">
                        <MapPin size={13} className="text-rose-500 shrink-0 mt-0.5" />
                        <span>
                          Alamat Domisili: <strong>{emp.alamat_rumah || '-'}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-gray-700 pt-1 border-t border-gray-200/60">
                        <HeartHandshake size={13} className="text-amber-600 shrink-0" />
                        <span>
                          Keluarga Darurat: <strong>{emp.kontak_darurat || '-'}</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4 my-auto">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-[#181b2b]">
                {editingEmp ? 'Edit Biodata Karyawan' : 'Tambah Data Karyawan Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="space-y-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Nama Lengkap Sesuai KTP
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Cth: Siti Rahmawati"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Posisi / Bagian Kerja
                  </label>
                  <input
                    type="text"
                    value={formPosisi}
                    onChange={(e) => setFormPosisi(e.target.value)}
                    placeholder="Kasir / Dapur / Kurir"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Status Akses Aplikasi
                  </label>
                  <select
                    value={formPunyaAkun ? formRole : 'non_akun'}
                    onChange={(e) => {
                      if (e.target.value === 'non_akun') {
                        setFormPunyaAkun(false);
                      } else {
                        setFormPunyaAkun(true);
                        setFormRole(e.target.value);
                      }
                    }}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  >
                    <option value="kasir">Punya Akun (Kasir)</option>
                    <option value="admin">Punya Akun (Admin)</option>
                    <option value="non_akun">Tidak Punya Akun POS</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">NIK KTP</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formNikKtp}
                    onChange={(e) => setFormNikKtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="16 digit NIK"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    No. Telp / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={formNoWa}
                    onChange={(e) => setFormNoWa(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-semibold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Alamat Gmail</label>
                <input
                  type="email"
                  value={formGmail}
                  onChange={(e) => setFormGmail(e.target.value)}
                  placeholder="karyawan@gmail.com"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Alamat Rumah / Tempat Tinggal
                </label>
                <textarea
                  rows={2}
                  value={formAlamat}
                  onChange={(e) => setFormAlamat(e.target.value)}
                  placeholder="Alamat lengkap domisili saat ini..."
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  No. Keluarga yang Dapat Dihubungi (Darurat)
                </label>
                <input
                  type="text"
                  value={formKontakDarurat}
                  onChange={(e) => setFormKontakDarurat(e.target.value)}
                  placeholder="Cth: Ibu Ani (Orang Tua) - 0813xxxxxxxx"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 bg-white font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 py-2.5 rounded-xl bg-[#01A684] text-white font-bold border-0 cursor-pointer"
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan Data'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AdminBottomNav />
    </div>
  );
}