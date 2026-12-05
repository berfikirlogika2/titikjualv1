import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  UserPlus,
  Settings2,
  X,
  TrendingUp,
  Award,
  CheckCircle2,
  Clock,
  Trash2,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';

const formatRupiah = (val) => {
  if (val === undefined || val === null || val === '') return '';
  const num = Math.round(Number(val));
  if (isNaN(num)) return '';
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const parseRupiah = (str) => {
  if (!str) return 0;
  return parseInt(str.toString().replace(/\./g, ''), 10) || 0;
};

const getInitials = (name) => {
  if (!name) return 'ST';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

export default function OwnerStaf() {
  const navigate = useNavigate();
  const [staffList, setStaffList] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modal Tambah / Edit Staf & Skema Target Komisi
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const [formName, setFormName] = useState('');
  const [formRole, setFormRole] = useState('kasir');
  const [formGajiPokok, setFormGajiPokok] = useState('');
  const [formUangMakan, setFormUangMakan] = useState('');
  const [formTunjangan, setFormTunjangan] = useState('');
  const [formTargetOmzet, setFormTargetOmzet] = useState('5.000.000');
  const [formKomisiPersen, setFormKomisiPersen] = useState('2');
  const [formSyaratTarget, setFormSyaratTarget] = useState(true);

  // Modal Detail Performa Staf
  const [detailStaff, setDetailStaff] = useState(null);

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
    return 'toko_123';
  };

  const fetchStaffAndSales = async () => {
    setLoading(true);
    try {
      const currentOwnerId = await getActiveOwnerId();

      // Awal bulan berjalan
      const now = new Date();
      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

      const [{ data: profilesData }, { data: txData }] = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('created_at', { ascending: true }),
        supabase
          .from('transactions')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .gte('created_at', firstDayOfMonth),
      ]);

      setStaffList(profilesData || []);
      setTransactions(txData || []);
    } catch (err) {
      console.error('Gagal memuat data staf & capaian omzet:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStaffAndSales();
  }, []);

  // Hitung capaian omzet, % target, dan komisi untuk tiap anggota tim
  const computeStaffPerformance = (staff) => {
    const staffName = (staff.full_name || staff.username || staff.nama_lengkap || '').trim().toLowerCase();
    const role = (staff.role || 'kasir').toLowerCase();

    const validSalesTx = transactions.filter((t) => {
      const tipe = (t.type || 'Masuk').toLowerCase();
      return tipe !== 'keluar' && tipe !== 'pengeluaran';
    });

    const totalStoreRevenue = validSalesTx.reduce(
      (sum, t) => sum + Number(t.total_amount ?? t.total_pay ?? 0),
      0
    );

    // Kasir dihitung dari transaksi yang ia tangani (atau dibantu sebagai staff_helper).
    // Jika transaksi kasir tidak mencantumkan nama atau untuk role Owner/Admin, dihitung kontribusi outlet.
    const matchedTx = validSalesTx.filter((t) => {
      const cName = (t.cashier_name || '').trim().toLowerCase();
      const helperName = (t.staff_helper || '').trim().toLowerCase();
      if (role === 'owner' || role === 'admin') return true;
      return (staffName && cName === staffName) || (staffName && helperName === staffName);
    });

    const achievedRevenue = matchedTx.reduce(
      (sum, t) => sum + Number(t.total_amount ?? t.total_pay ?? 0),
      0
    );

    const targetOmzet = Number(staff.target_omzet || 5000000);
    const komisiPersen = Number(staff.komisi_persen ?? 2);
    const wajibCapaiTarget = staff.wajib_target !== false;

    const rawPercent = targetOmzet > 0 ? (achievedRevenue / targetOmzet) * 100 : 0;
    const targetPercent = Math.min(100, Math.round(rawPercent));
    const isTargetAchieved = achievedRevenue >= targetOmzet && targetOmzet > 0;

    // Komisi cair jika syarat target terpenuhi (atau langsung dihitung jika mode tanpa syarat minimal)
    const earnedCommission =
      achievedRevenue > 0 && (!wajibCapaiTarget || isTargetAchieved)
        ? Math.round((achievedRevenue * komisiPersen) / 100)
        : 0;

    const potentialCommission = Math.round((achievedRevenue * komisiPersen) / 100);

    const baseSalary =
      Number(staff.gaji_pokok || 0) + Number(staff.uang_makan || 0) + Number(staff.tunjangan || 0);

    return {
      achievedRevenue,
      totalStoreRevenue,
      txCount: matchedTx.length,
      targetOmzet,
      komisiPersen,
      wajibCapaiTarget,
      rawPercent: Number(rawPercent.toFixed(1)),
      targetPercent,
      isTargetAchieved,
      earnedCommission,
      potentialCommission,
      baseSalary,
      matchedTx,
    };
  };

  const handleOpenAddModal = () => {
    setEditingStaff(null);
    setFormName('');
    setFormRole('kasir');
    setFormGajiPokok('3.000.000');
    setFormUangMakan('0');
    setFormTunjangan('0');
    setFormTargetOmzet('5.000.000');
    setFormKomisiPersen('2');
    setFormSyaratTarget(true);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (staff) => {
    setEditingStaff(staff);
    setFormName(staff.full_name || staff.username || '');
    setFormRole((staff.role || 'kasir').toLowerCase());
    setFormGajiPokok(formatRupiah(staff.gaji_pokok || 0));
    setFormUangMakan(formatRupiah(staff.uang_makan || 0));
    setFormTunjangan(formatRupiah(staff.tunjangan || 0));
    setFormTargetOmzet(formatRupiah(staff.target_omzet || 5000000));
    setFormKomisiPersen(String(staff.komisi_persen ?? 2));
    setFormSyaratTarget(staff.wajib_target !== false);
    setIsModalOpen(true);
  };

  const handleSaveStaff = async (e) => {
    e.preventDefault();
    if (!formName.trim()) {
      alert('Nama anggota staf wajib diisi!');
      return;
    }

    setIsSaving(true);
    try {
      const currentOwnerId = await getActiveOwnerId();
      const payload = {
        owner_id: currentOwnerId,
        full_name: formName.trim(),
        role: formRole,
        gaji_pokok: parseRupiah(formGajiPokok),
        uang_makan: parseRupiah(formUangMakan),
        tunjangan: parseRupiah(formTunjangan),
        target_omzet: parseRupiah(formTargetOmzet) || 5000000,
        komisi_persen: parseFloat(formKomisiPersen) || 0,
        wajib_target: formSyaratTarget,
      };

      if (editingStaff) {
        const { error } = await supabase.from('profiles').update(payload).eq('id', editingStaff.id);
        if (error) throw error;
        alert('Skema gaji & target komisi staf berhasil diperbarui!');
      } else {
        const { error } = await supabase.from('profiles').insert([
          {
            id: crypto.randomUUID(),
            ...payload,
          },
        ]);
        if (error) throw error;
        alert('Anggota staf baru berhasil ditambahkan!');
      }

      setIsModalOpen(false);
      await fetchStaffAndSales();
    } catch (err) {
      alert('Gagal menyimpan data staf: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteStaff = async (id) => {
    if (!window.confirm('Hapus anggota staf ini dari daftar?')) return;
    try {
      const { error } = await supabase.from('profiles').delete().eq('id', id);
      if (error) throw error;
      setStaffList((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      alert('Gagal menghapus staf: ' + err.message);
    }
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased">
      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-7xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Pengaturan Staf &amp; Insentif
          </h1>
          <div className="w-9" />
        </div>
      </header>

      {/* MAIN */}
      <main className="p-3 lg:p-8 max-w-7xl mx-auto flex flex-col gap-4 lg:gap-6">
        {/* HERO BANNER */}
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-5 lg:p-8 shadow-md flex flex-col gap-2">
          <span className="text-[10px] lg:text-xs font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
            <TrendingUp size={13} /> EVALUASI PENJUALAN TIM
          </span>
          <h2 className="text-base lg:text-2xl font-black tracking-tight">Skema Gaji &amp; Komisi Insentif</h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Persentase capaian target dan komisi penjualan otomatis dihitung dari transaksi bulan berjalan setiap role.
          </p>
        </div>

        {/* TOMBOL TAMBAH STAF */}
        <button
          type="button"
          onClick={handleOpenAddModal}
          className="w-full py-3.5 rounded-2xl bg-[#01A684] hover:opacity-95 text-white font-bold text-xs uppercase tracking-wider shadow-sm border-0 cursor-pointer flex items-center justify-center gap-2"
        >
          <UserPlus size={16} />
          <span>Tambah Staff &amp; Karyawan</span>
        </button>

        {/* GRID KARTU STAF */}
        {loading ? (
          <div className="bg-white rounded-2xl p-10 text-center text-xs text-gray-500">
            Menghitung capaian omzet &amp; komisi tim...
          </div>
        ) : staffList.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center text-xs text-gray-500">
            Belum ada data staf terdaftar.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {staffList.map((staff) => {
              const name = staff.full_name || staff.username || 'Anggota Tim';
              const role = (staff.role || 'kasir').toUpperCase();
              const perf = computeStaffPerformance(staff);

              return (
                <div
                  key={staff.id}
                  className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs flex flex-col justify-between gap-4"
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
                              className={`text-[9px] font-extrabold px-2 py-0.5 rounded-md ${
                                role === 'OWNER'
                                  ? 'bg-emerald-50 text-[#01A684]'
                                  : role === 'ADMIN'
                                  ? 'bg-indigo-50 text-indigo-600'
                                  : 'bg-teal-50 text-teal-700'
                              }`}
                            >
                              {role}
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">
                            Gaji: Rp {formatRupiah(perf.baseSalary)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(staff)}
                          className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-emerald-50 text-gray-500 hover:text-[#01A684] flex items-center justify-center border-0 cursor-pointer"
                          title="Atur Target & Komisi"
                        >
                          <Settings2 size={14} />
                        </button>
                        {role !== 'OWNER' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteStaff(staff.id)}
                            className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-rose-50 text-rose-400 hover:text-rose-600 flex items-center justify-center border-0 cursor-pointer"
                            title="Hapus Staf"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* KOTAK CAPAIAN OMZET & PERSENTASE KEBERHASILAN TARGET */}
                    <div className="mt-4 bg-[#F7F8FA] rounded-xl p-3 border border-gray-100 space-y-2">
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-gray-500 font-medium">Capaian Omzet</span>
                        <span className="font-bold text-[#181b2b]">
                          Rp {formatRupiah(perf.achievedRevenue)}{' '}
                          <span
                            className={
                              perf.isTargetAchieved ? 'text-[#01A684]' : 'text-amber-600'
                            }
                          >
                            ({perf.rawPercent}%)
                          </span>
                        </span>
                      </div>

                      {/* PROGRESS BAR */}
                      <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            perf.isTargetAchieved ? 'bg-[#01A684]' : 'bg-amber-500'
                          }`}
                          style={{ width: `${perf.targetPercent}%` }}
                        />
                      </div>

                      <div className="flex justify-between items-center text-[10px] text-gray-500">
                        <span>Target: Rp {formatRupiah(perf.targetOmzet)}</span>
                        <span>Rate Komisi: {perf.komisiPersen}%</span>
                      </div>

                      {/* BADGE STATUS KOMISI */}
                      <div className="pt-1">
                        {perf.isTargetAchieved ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#01A684] bg-emerald-50 px-2 py-0.5 rounded-md">
                            <CheckCircle2 size={11} /> Target Tercapai! Komisi Aktif
                          </span>
                        ) : perf.achievedRevenue > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
                            <Clock size={11} /> Kurang Rp{' '}
                            {formatRupiah(Math.max(0, perf.targetOmzet - perf.achievedRevenue))} lagi u/ komisi
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] text-gray-400">
                            Belum ada transaksi tercatat bulan ini
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* FOOTER KARTU: KOMISI CAIR & DETAIL */}
                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-gray-400 block">
                        KOMISI CAIR:
                      </span>
                      <span className="text-sm font-black text-[#01A684]">
                        Rp {formatRupiah(perf.earnedCommission)}
                      </span>
                      {!perf.isTargetAchieved && perf.potentialCommission > 0 && (
                        <span className="text-[10px] text-gray-400 block">
                          (Potensi: Rp {formatRupiah(perf.potentialCommission)})
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setDetailStaff({ staff, perf })}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#01A684] font-bold text-xs border-0 cursor-pointer"
                    >
                      Detail &gt;
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* MODAL ATUR GAJI, TARGET OMZET & PERSENTASE KOMISI */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-[#181b2b]">
                {editingStaff ? 'Atur Target & Komisi Staf' : 'Tambah Anggota Staf'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveStaff} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Nama Staf</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Nama kasir/staf"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Role</label>
                  <select
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  >
                    <option value="kasir">KASIR</option>
                    <option value="admin">ADMIN</option>
                    <option value="owner">OWNER</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Gaji Pokok</label>
                  <input
                    type="text"
                    value={formGajiPokok}
                    onChange={(e) => setFormGajiPokok(formatRupiah(e.target.value))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Uang Makan</label>
                  <input
                    type="text"
                    value={formUangMakan}
                    onChange={(e) => setFormUangMakan(formatRupiah(e.target.value))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Tunjangan</label>
                  <input
                    type="text"
                    value={formTunjangan}
                    onChange={(e) => setFormTunjangan(formatRupiah(e.target.value))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  />
                </div>
              </div>

              <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3 space-y-2.5">
                <span className="text-[10px] font-extrabold uppercase text-[#01A684] flex items-center gap-1">
                  <Award size={13} /> Aturan Target &amp; Bonus Komisi
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-700 mb-1">
                      Target Omzet / Bulan (Rp)
                    </label>
                    <input
                      type="text"
                      value={formTargetOmzet}
                      onChange={(e) => setFormTargetOmzet(formatRupiah(e.target.value))}
                      className="w-full bg-white border border-emerald-200 rounded-xl p-2.5 font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-700 mb-1">
                      Persentase Komisi (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={formKomisiPersen}
                      onChange={(e) => setFormKomisiPersen(e.target.value)}
                      className="w-full bg-white border border-emerald-200 rounded-xl p-2.5 font-bold outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={formSyaratTarget}
                    onChange={(e) => setFormSyaratTarget(e.target.checked)}
                    className="accent-[#01A684] w-4 h-4"
                  />
                  <span className="text-[11px] text-gray-700 font-medium">
                    Komisi cair hanya jika omzet mencapai target 100%
                  </span>
                </label>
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
                  {isSaving ? 'Menyimpan...' : 'Simpan Skema'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DETAIL PERFORMA & RIWAYAT TRANSAKSI STAF */}
      {detailStaff && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-3 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center border-b border-gray-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-[#181b2b]">
                  Detail Performa: {detailStaff.staff.full_name || detailStaff.staff.username}
                </h3>
                <p className="text-[11px] text-gray-500">
                  {detailStaff.perf.txCount} Transaksi Bulan Ini • Keberhasilan Target {detailStaff.perf.rawPercent}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailStaff(null)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-gray-50 p-3 rounded-2xl text-xs">
              <div>
                <span className="text-[10px] text-gray-500 block">Omzet Tercapai</span>
                <strong className="text-sm text-[#181b2b]">
                  Rp {formatRupiah(detailStaff.perf.achievedRevenue)}
                </strong>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-gray-500 block">Komisi Didapat</span>
                <strong className="text-sm text-[#01A684]">
                  Rp {formatRupiah(detailStaff.perf.earnedCommission)}
                </strong>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              <span className="text-[10px] font-bold uppercase text-gray-400 block">
                Kontribusi Transaksi Bulan Ini
              </span>
              {detailStaff.perf.matchedTx.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-6">Belum ada transaksi tercatat.</p>
              ) : (
                detailStaff.perf.matchedTx.map((t, idx) => (
                  <div
                    key={t.id || idx}
                    className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 flex justify-between items-center text-xs"
                  >
                    <div>
                      <span className="font-bold text-gray-800 block">
                        {t.invoice_no || t.transaction_code || `TRX-${idx + 1}`}
                      </span>
                      <span className="text-[10px] text-gray-500">
                        {new Date(t.created_at).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <span className="font-bold text-[#01A684]">
                      Rp {formatRupiah(t.total_amount ?? t.total_pay ?? 0)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <OwnerBottomNav />
    </div>
  );
}