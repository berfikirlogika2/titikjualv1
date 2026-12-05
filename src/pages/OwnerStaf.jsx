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
  Wallet,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';

const formatRupiah = (val) => {
  if (val === undefined || val === null || val === '') return '';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('id-ID');
};

const parseRupiah = (str) => {
  if (!str) return 0;
  const digits = String(str).replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
};

const getInitials = (name) => {
  if (!name) return 'ST';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

const getPeriodStartDate = (periodType) => {
  const now = new Date();
  const mode = (periodType || 'bulanan').toLowerCase();

  if (mode === 'harian') {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  }
  if (mode === 'mingguan') {
    const day = now.getDay(); // 0 = Minggu, 1 = Senin ...
    const diffToMonday = day === 0 ? 6 : day - 1;
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday, 0, 0, 0, 0);
  }
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
};

export default function OwnerStaf() {
  const navigate = useNavigate();
  const [staffList, setStaffList] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modal Tambah / Edit Staf & Aturan Komisi
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const [formName, setFormName] = useState('');
  const [formRole, setFormRole] = useState('kasir');
  const [formGajiPokok, setFormGajiPokok] = useState('3.000.000');
  const [formUangMakan, setFormUangMakan] = useState('0');
  const [formTunjangan, setFormTunjangan] = useState('0');
  const [formBerhakKomisi, setFormBerhakKomisi] = useState(true);
  const [formTipeKomisi, setFormTipeKomisi] = useState('harian');
  const [formTargetOmzet, setFormTargetOmzet] = useState('200.000');
  const [formKomisiPersen, setFormKomisiPersen] = useState('2');
  const [formWajibCapaiTarget, setFormWajibCapaiTarget] = useState(true);

  // Modal Bayar Komisi (Tercatat sebagai Pengeluaran & Mengurangi Akumulasi Komisi Staf)
  const [payModalData, setPayModalData] = useState(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payNotesInput, setPayNotesInput] = useState('');
  const [isPaying, setIsPaying] = useState(false);

  // Modal Detail Transaksi & Pembayaran Komisi Staf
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
      const now = new Date();
      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

      const [{ data: profilesData }, { data: txData }, { data: payoutData }] = await Promise.all([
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
        supabase
          .from('commission_payouts')
          .select('*')
          .eq('owner_id', currentOwnerId),
      ]);

      setStaffList(profilesData || []);
      setTransactions(txData || []);
      setPayouts(payoutData || []);
    } catch (err) {
      console.error('Gagal memuat data staf & komisi:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStaffAndSales();
  }, []);

  const computeStaffPerformance = (staff) => {
    const staffName = (staff.full_name || staff.username || staff.nama_lengkap || '').trim().toLowerCase();
    const role = (staff.role || 'kasir').toLowerCase();
    const periodType = (staff.tipe_komisi || 'bulanan').toLowerCase();
    const periodStart = getPeriodStartDate(periodType);

    const salesTx = transactions.filter((t) => {
      const tipe = (t.type || 'Masuk').toLowerCase();
      return tipe !== 'keluar' && tipe !== 'pengeluaran';
    });

    // Transaksi yang dilakukan staf/role bersangkutan
    const matchedAllSalesTx = salesTx.filter((t) => {
      const cName = (t.cashier_name || '').trim().toLowerCase();
      const helperName = (t.staff_helper || '').trim().toLowerCase();
      if (role === 'owner' || role === 'admin') {
        return cName === staffName || helperName === staffName || !cName;
      }
      return (staffName && cName === staffName) || (staffName && helperName === staffName);
    });

    // Transaksi pada periode komisi aktif (harian / mingguan / bulanan)
    const matchedPeriodTx = matchedAllSalesTx.filter((t) => {
      const txDate = t.created_at ? new Date(t.created_at) : new Date();
      return txDate >= periodStart;
    });

    const achievedRevenue = matchedPeriodTx.reduce(
      (sum, t) => sum + Number(t.total_amount ?? t.total_pay ?? 0),
      0
    );

    const berhakKomisi = staff.berhak_komisi !== false;
    const targetOmzet = Number(staff.target_omzet || 200000);
    const komisiPersen = Number(staff.komisi_persen ?? 2);
    const wajibCapaiTarget = staff.wajib_target !== false;

    const rawPercent = targetOmzet > 0 ? (achievedRevenue / targetOmzet) * 100 : 0;
    const progressPercent = Math.min(100, Math.round(rawPercent));
    const isTargetAchieved = achievedRevenue >= targetOmzet && targetOmzet > 0;

    // Komisi kotor terakumulasi dari transaksi milik staf/role ini
    const grossCommission =
      berhakKomisi && achievedRevenue > 0 && (!wajibCapaiTarget || isTargetAchieved)
        ? Math.round((achievedRevenue * komisiPersen) / 100)
        : 0;

    const potentialCommission = berhakKomisi
      ? Math.round((achievedRevenue * komisiPersen) / 100)
      : 0;

    // Total pembayaran komisi yang sudah dicatat sebagai pengeluaran untuk staf/role ini
    const paidFromPayouts = payouts
      .filter((p) => {
        const sameId = String(p.staff_id) === String(staff.id);
        const sameName = (p.staff_name || '').trim().toLowerCase() === staffName;
        return sameId || (staffName && sameName);
      })
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const paidFromExpenseTx = transactions
      .filter((t) => {
        const tipe = (t.type || '').toLowerCase();
        if (tipe !== 'keluar' && tipe !== 'pengeluaran') return false;
        const notes = (t.notes || '').toLowerCase();
        const category = (t.category || t.kategori || '').toLowerCase();
        const isCommissionNote = notes.includes('komisi') || category.includes('komisi');
        return isCommissionNote && staffName && notes.includes(staffName);
      })
      .reduce((sum, t) => sum + Number(t.total_amount ?? t.total_pay ?? 0), 0);

    const totalPaidCommission = paidFromPayouts + paidFromExpenseTx;
    const remainingCommission = Math.max(0, grossCommission - totalPaidCommission);

    const baseSalary =
      Number(staff.gaji_pokok || 0) + Number(staff.uang_makan || 0) + Number(staff.tunjangan || 0);

    const periodLabelMap = {
      harian: 'Harian',
      mingguan: 'Mingguan',
      bulanan: 'Bulanan',
    };

    return {
      periodType,
      periodLabel: periodLabelMap[periodType] || 'Bulanan',
      achievedRevenue,
      txCount: matchedPeriodTx.length,
      targetOmzet,
      komisiPersen,
      berhakKomisi,
      wajibCapaiTarget,
      rawPercent: Number(rawPercent.toFixed(1)),
      progressPercent,
      isTargetAchieved,
      grossCommission,
      potentialCommission,
      totalPaidCommission,
      remainingCommission,
      baseSalary,
      matchedTx: matchedPeriodTx,
    };
  };

  const handleOpenAddModal = () => {
    setEditingStaff(null);
    setFormName('');
    setFormRole('kasir');
    setFormGajiPokok('3.000.000');
    setFormUangMakan('0');
    setFormTunjangan('0');
    setFormBerhakKomisi(true);
    setFormTipeKomisi('harian');
    setFormTargetOmzet('200.000');
    setFormKomisiPersen('2');
    setFormWajibCapaiTarget(true);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (staff) => {
    setEditingStaff(staff);
    setFormName(staff.full_name || staff.username || '');
    setFormRole((staff.role || 'kasir').toLowerCase());
    setFormGajiPokok(formatRupiah(staff.gaji_pokok || 0));
    setFormUangMakan(formatRupiah(staff.uang_makan || 0));
    setFormTunjangan(formatRupiah(staff.tunjangan || 0));
    setFormBerhakKomisi(staff.berhak_komisi !== false);
    setFormTipeKomisi((staff.tipe_komisi || 'bulanan').toLowerCase());
    setFormTargetOmzet(formatRupiah(staff.target_omzet || 200000));
    setFormKomisiPersen(String(staff.komisi_persen ?? 2));
    setFormWajibCapaiTarget(staff.wajib_target !== false);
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
        berhak_komisi: formBerhakKomisi,
        tipe_komisi: formTipeKomisi,
        target_omzet: parseRupiah(formTargetOmzet) || 200000,
        komisi_persen: parseFloat(formKomisiPersen) || 0,
        wajib_target: formWajibCapaiTarget,
      };

      if (editingStaff) {
        const { error } = await supabase.from('profiles').update(payload).eq('id', editingStaff.id);
        if (error) throw error;
        alert('Skema gaji, target & komisi staf berhasil diperbarui!');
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

  const handleOpenPayModal = (staff, perf) => {
    setPayModalData({ staff, perf });
    setPayAmountInput(formatRupiah(perf.remainingCommission));
    setPayNotesInput(`Pembayaran komisi (${perf.periodLabel}) - ${staff.full_name || staff.username}`);
  };

  const handleConfirmPayCommission = async (e) => {
    e.preventDefault();
    if (!payModalData) return;

    const amountToPay = parseRupiah(payAmountInput);
    if (amountToPay <= 0) {
      alert('Masukkan nominal komisi yang dibayarkan!');
      return;
    }
    if (amountToPay > payModalData.perf.remainingCommission) {
      alert(
        `Nominal melebihi sisa komisi tersedia (Rp ${formatRupiah(payModalData.perf.remainingCommission)}).`
      );
      return;
    }

    setIsPaying(true);
    try {
      const ownerId = await getActiveOwnerId();
      const staffName = payModalData.staff.full_name || payModalData.staff.username || 'Staf';
      const staffRole = (payModalData.staff.role || 'kasir').toUpperCase();
      const nowIso = new Date().toISOString();

      // 1. Catat riwayat pembayaran komisi staf
      await supabase.from('commission_payouts').insert([
        {
          owner_id: ownerId,
          staff_id: payModalData.staff.id,
          staff_name: staffName,
          staff_role: staffRole,
          amount: amountToPay,
          notes: payNotesInput.trim() || `Pembayaran komisi ${staffName} (${staffRole})`,
          paid_at: nowIso,
        },
      ]);

      // 2. Catat sebagai pengeluaran ("Keluar") di transactions agar otomatis masuk pengeluaran & mengurangi saldo komisi
      const { error: txErr } = await supabase.from('transactions').insert([
        {
          owner_id: ownerId,
          cashier_name: staffName,
          type: 'Keluar',
          payment_method: 'Transfer',
          total_amount: amountToPay,
          total_pay: amountToPay,
          notes: `Komisi ${staffRole} - ${staffName}: ${payNotesInput.trim() || 'Dibayarkan'}`,
          created_at: nowIso,
        },
      ]);

      if (txErr) {
        await supabase.from('transactions').insert([
          {
            owner_id: ownerId,
            type: 'Keluar',
            total_amount: amountToPay,
            total_pay: amountToPay,
            created_at: nowIso,
          },
        ]);
      }

      alert(
        `Komisi Rp ${formatRupiah(amountToPay)} untuk ${staffName} berhasil dicatat sebagai pengeluaran & saldo komisi diperbarui!`
      );
      setPayModalData(null);
      await fetchStaffAndSales();
    } catch (err) {
      alert('Gagal mencatat pembayaran komisi: ' + err.message);
    } finally {
      setIsPaying(false);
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
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-5 lg:p-8 shadow-md flex flex-col gap-2">
          <span className="text-[10px] lg:text-xs font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
            <TrendingUp size={13} /> EVALUASI PENJUALAN &amp; KOMISI ROLE
          </span>
          <h2 className="text-base lg:text-2xl font-black tracking-tight">Skema Gaji, Target &amp; Komisi</h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Komisi diukur dari transaksi masing-masing staf/role (harian, mingguan, atau bulanan) dan otomatis berkurang saat dicatat sebagai pengeluaran pembayaran komisi.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAddModal}
          className="w-full py-3.5 rounded-2xl bg-[#01A684] hover:opacity-95 text-white font-bold text-xs uppercase tracking-wider shadow-sm border-0 cursor-pointer flex items-center justify-center gap-2"
        >
          <UserPlus size={16} />
          <span>Tambah Staff &amp; Karyawan</span>
        </button>

        {loading ? (
          <div className="bg-white rounded-2xl p-10 text-center text-xs text-gray-500">
            Menghitung capaian target &amp; akumulasi komisi...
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
                            <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-50 text-[#01A684]">
                              {role}
                            </span>
                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                              {perf.periodLabel}
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">
                            Gaji: Rp {formatRupiah(perf.baseSalary)} •{' '}
                            <span className={perf.berhakKomisi ? 'text-[#01A684] font-semibold' : 'text-gray-400'}>
                              {perf.berhakKomisi ? `Komisi ${perf.komisiPersen}% (Aktif)` : 'Non-Komisi'}
                            </span>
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

                    {/* CAPAIAN TRANSAKSI STAF & PERSENTASE TARGET */}
                    <div className="mt-4 bg-[#F7F8FA] rounded-xl p-3 border border-gray-100 space-y-2">
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-gray-500 font-medium">Transaksi ({perf.periodLabel})</span>
                        <span className="font-bold text-[#181b2b]">
                          Rp {formatRupiah(perf.achievedRevenue)}{' '}
                          <span className={perf.isTargetAchieved ? 'text-[#01A684]' : 'text-amber-600'}>
                            ({perf.rawPercent}%)
                          </span>
                        </span>
                      </div>

                      <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            perf.isTargetAchieved ? 'bg-[#01A684]' : 'bg-amber-500'
                          }`}
                          style={{ width: `${perf.progressPercent}%` }}
                        />
                      </div>

                      <div className="flex justify-between items-center text-[10px] text-gray-500">
                        <span>Target {perf.periodLabel}: Rp {formatRupiah(perf.targetOmzet)}</span>
                        <span>{perf.txCount} Transaksi</span>
                      </div>

                      <div className="pt-1">
                        {!perf.berhakKomisi ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-gray-500 bg-gray-200/70 px-2 py-0.5 rounded-md">
                            Tidak Berhak Komisi (Ceklis Nonaktif)
                          </span>
                        ) : perf.isTargetAchieved ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#01A684] bg-emerald-50 px-2 py-0.5 rounded-md">
                            <CheckCircle2 size={11} /> Target Tercapai • Komisi {perf.komisiPersen}% Aktif
                          </span>
                        ) : perf.achievedRevenue > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
                            <Clock size={11} /> Kurang Rp{' '}
                            {formatRupiah(Math.max(0, perf.targetOmzet - perf.achievedRevenue))} lagi ke target
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] text-gray-400">
                            Belum ada transaksi {perf.periodLabel.toLowerCase()} untuk staf ini
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* SALDO KOMISI TERAKUMULASI & TOMBOL BAYAR / DETAIL */}
                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-gray-400 block">
                        SISA KOMISI TERAKUMULASI:
                      </span>
                      <span className="text-sm font-black text-[#01A684]">
                        Rp {formatRupiah(perf.remainingCommission)}
                      </span>
                      {perf.totalPaidCommission > 0 && (
                        <span className="text-[10px] text-gray-400 block">
                          Terbayar: Rp {formatRupiah(perf.totalPaidCommission)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {perf.remainingCommission > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenPayModal(staff, perf)}
                          className="px-2.5 py-1.5 rounded-xl bg-[#01A684] hover:opacity-95 text-white font-bold text-[11px] border-0 cursor-pointer flex items-center gap-1"
                        >
                          <Wallet size={12} /> Bayar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDetailStaff({ staff, perf })}
                        className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#01A684] font-bold text-xs border-0 cursor-pointer"
                      >
                        Detail &gt;
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* MODAL ATUR CEKLIS KOMISI, PERIODE, TARGET & PERSENTASE */}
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
                    placeholder="Cth: Kasir A"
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
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formBerhakKomisi}
                    onChange={(e) => setFormBerhakKomisi(e.target.checked)}
                    className="accent-[#01A684] w-4 h-4"
                  />
                  <span className="text-xs font-extrabold text-emerald-950 flex items-center gap-1">
                    <Award size={14} className="text-[#01A684]" /> Berhak Mendapat Komisi
                  </span>
                </label>

                {formBerhakKomisi && (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-gray-700 mb-1">Tipe Komisi</label>
                        <select
                          value={formTipeKomisi}
                          onChange={(e) => setFormTipeKomisi(e.target.value)}
                          className="w-full bg-white border border-emerald-200 rounded-xl p-2 font-bold outline-none"
                        >
                          <option value="harian">Harian</option>
                          <option value="mingguan">Mingguan</option>
                          <option value="bulanan">Bulanan</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-700 mb-1">Target Omzet</label>
                        <input
                          type="text"
                          value={formTargetOmzet}
                          onChange={(e) => setFormTargetOmzet(formatRupiah(e.target.value))}
                          placeholder="200.000"
                          className="w-full bg-white border border-emerald-200 rounded-xl p-2 font-bold outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-700 mb-1">Komisi (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          value={formKomisiPersen}
                          onChange={(e) => setFormKomisiPersen(e.target.value)}
                          className="w-full bg-white border border-emerald-200 rounded-xl p-2 font-bold outline-none"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={formWajibCapaiTarget}
                        onChange={(e) => setFormWajibCapaiTarget(e.target.checked)}
                        className="accent-[#01A684] w-4 h-4"
                      />
                      <span className="text-[11px] text-gray-700 font-medium">
                        Komisi aktif setelah transaksi mencapai target {formTipeKomisi}
                      </span>
                    </label>
                  </>
                )}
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

      {/* MODAL BAYAR KOMISI STAF (MENGURANGI KOMISI & MENCATAT PENGELUARAN) */}
      {payModalData && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-[#181b2b]">Catat Pembayaran Komisi</h3>
              <button
                type="button"
                onClick={() => setPayModalData(null)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmPayCommission} className="space-y-3 text-xs">
              <div className="bg-gray-50 rounded-xl p-3">
                <span className="text-[10px] text-gray-500 block">Staf / Role</span>
                <strong className="text-sm text-[#181b2b]">
                  {payModalData.staff.full_name || payModalData.staff.username} (
                  {(payModalData.staff.role || 'kasir').toUpperCase()})
                </strong>
                <span className="text-[11px] text-[#01A684] font-bold block mt-1">
                  Sisa Komisi Tersedia: Rp {formatRupiah(payModalData.perf.remainingCommission)}
                </span>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Nominal Dibayarkan (Rp)
                </label>
                <input
                  type="text"
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(formatRupiah(e.target.value))}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-extrabold outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Keterangan Pengeluaran Komisi
                </label>
                <input
                  type="text"
                  value={payNotesInput}
                  onChange={(e) => setPayNotesInput(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayModalData(null)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 bg-white font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPaying}
                  className="flex-1 py-2.5 rounded-xl bg-[#01A684] text-white font-bold border-0 cursor-pointer"
                >
                  {isPaying ? 'Memproses...' : 'Bayar & Catat Keluar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DETAIL TRANSAKSI & KOMISI STAF */}
      {detailStaff && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-3 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center border-b border-gray-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-[#181b2b]">
                  Detail Komisi: {detailStaff.staff.full_name || detailStaff.staff.username}
                </h3>
                <p className="text-[11px] text-gray-500">
                  Periode {detailStaff.perf.periodLabel} • Pencapaian Target {detailStaff.perf.rawPercent}%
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
                <span className="text-[10px] text-gray-500 block">Omzet Diukur ({detailStaff.perf.periodLabel})</span>
                <strong className="text-sm text-[#181b2b]">
                  Rp {formatRupiah(detailStaff.perf.achievedRevenue)}
                </strong>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-gray-500 block">Sisa Komisi</span>
                <strong className="text-sm text-[#01A684]">
                  Rp {formatRupiah(detailStaff.perf.remainingCommission)}
                </strong>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {detailStaff.perf.matchedTx.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-6">
                  Belum ada transaksi pada periode {detailStaff.perf.periodLabel.toLowerCase()}.
                </p>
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