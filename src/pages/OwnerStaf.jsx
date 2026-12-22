import { confirmDialog, notify } from '../notifications';
import { useState, useEffect, useRef, useCallback } from 'react';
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
  Banknote,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  HeartHandshake,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';
import { isExpenseTransaction, isIncomeTransaction } from '../transactionUtils';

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
    const day = now.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday, 0, 0, 0, 0);
  }
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
};

const getLocalStaffOverrides = () => {
  try {
    return JSON.parse(localStorage.getItem('owner_staff_commission_overrides') || '{}');
  } catch {
    return {};
  }
};

const saveLocalStaffOverride = (staffKey, data) => {
  if (!staffKey) return;
  try {
    const current = getLocalStaffOverrides();
    current[String(staffKey)] = { ...(current[String(staffKey)] || {}), ...data };
    localStorage.setItem('owner_staff_commission_overrides', JSON.stringify(current));
  } catch (err) {
    console.warn('Gagal menyimpan perubahan komisi lokal:', err);
  }
};

const parseCommissionMeta = (staff) => {
  let meta = {};
  if (staff.commission_meta) {
    try {
      meta =
        typeof staff.commission_meta === 'string'
          ? JSON.parse(staff.commission_meta)
          : staff.commission_meta;
    } catch {
      meta = {};
    }
  }

  const overrides = getLocalStaffOverrides();
  const localOver =
    overrides[String(staff.id)] ||
    overrides[String((staff.full_name || staff.username || '').trim().toLowerCase())] ||
    {};

  const rawBerhak =
    staff.berhak_komisi !== undefined
      ? staff.berhak_komisi
      : localOver.berhakKomisi !== undefined
      ? localOver.berhakKomisi
      : meta.berhakKomisi;

  const berhakKomisi =
    rawBerhak === false || rawBerhak === 'false' || rawBerhak === 0 ? false : true;

  return {
    berhakKomisi,
    tipeKomisi: String(
      staff.tipe_komisi || localOver.tipeKomisi || meta.tipeKomisi || 'bulanan'
    ).toLowerCase(),
    targetOmzet: Number(
      staff.target_omzet ?? localOver.targetOmzet ?? meta.targetOmzet ?? 200000
    ),
    komisiPersen: Number(
      staff.komisi_persen ?? localOver.komisiPersen ?? meta.komisiPersen ?? 2
    ),
    wajibCapaiTarget:
      staff.wajib_target !== undefined
        ? Boolean(staff.wajib_target)
        : localOver.wajibCapaiTarget !== undefined
        ? Boolean(localOver.wajibCapaiTarget)
        : meta.wajibCapaiTarget !== undefined
        ? Boolean(meta.wajibCapaiTarget)
        : true,
  };
};

export default function OwnerStaf() {
  const navigate = useNavigate();
  const [staffList, setStaffList] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const modalScrollRef = useRef(null);
  const formTopRef = useRef(null);
  const saveActionRef = useRef(null);

  const [formName, setFormName] = useState('');
  const [formRole, setFormRole] = useState('kasir');
  const [formGajiPokok, setFormGajiPokok] = useState('3.000.000');
  const [formBerhakKomisi, setFormBerhakKomisi] = useState(true);
  const [formTipeKomisi, setFormTipeKomisi] = useState('harian');
  const [formTargetOmzet, setFormTargetOmzet] = useState('200.000');
  const [formKomisiPersen, setFormKomisiPersen] = useState('2');
  const [formWajibCapaiTarget, setFormWajibCapaiTarget] = useState(true);

  const [formPosisi, setFormPosisi] = useState('Kasir / Barista');
  const [formPunyaAkun, setFormPunyaAkun] = useState(true);
  const [formNikKtp, setFormNikKtp] = useState('');
  const [formNoWa, setFormNoWa] = useState('');
  const [formGmail, setFormGmail] = useState('');
  const [formAlamat, setFormAlamat] = useState('');
  const [formKontakDarurat, setFormKontakDarurat] = useState('');

  const [payModalData, setPayModalData] = useState(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payNotesInput, setPayNotesInput] = useState('');
  const [isPaying, setIsPaying] = useState(false);

  const [paySalaryData, setPaySalaryData] = useState(null);
  const [salaryAmountInput, setSalaryAmountInput] = useState('');
  const [salaryMethodInput, setSalaryMethodInput] = useState('Transfer');
  const [salaryNotesInput, setSalaryNotesInput] = useState('');
  const [isPayingSalary, setIsPayingSalary] = useState(false);

  const [detailStaff, setDetailStaff] = useState(null);

  const scrollToFormArea = (target = 'top') => {
    requestAnimationFrame(() => {
      if (target === 'save' && saveActionRef.current) {
        saveActionRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (formTopRef.current) {
        formTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (modalScrollRef.current) {
        modalScrollRef.current.scrollTop = 0;
      }
    });
  };

  useEffect(() => {
    if (isModalOpen) {
      scrollToFormArea('top');
    }
  }, [isModalOpen, editingStaff]);

  const getActiveOwnerId = useCallback(async () => {
    const localId = localStorage.getItem('owner_id');
    if (localId && localId.trim() !== '') return localId;

    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();
    if (error) throw error;

    if (session?.user) {
      const metaOwner = session.user.user_metadata?.owner_id;
      if (metaOwner) {
        localStorage.setItem('owner_id', metaOwner);
        return metaOwner;
      }
      const { data: prof, error } = await supabase
        .from('profiles')
        .select('owner_id')
        .eq('id', session.user.id)
        .maybeSingle();

      if (error) throw error;
      if (prof?.owner_id) {
        localStorage.setItem('owner_id', prof.owner_id);
        return prof.owner_id;
      }
    }
    throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
  }, []);

  const fetchStaffAndSales = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const currentOwnerId = await getActiveOwnerId();
      const now = new Date();
      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const daysSinceMonday = now.getDay() === 0 ? 6 : now.getDay() - 1;
      const startOfWeek = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - daysSinceMonday
      );
      const transactionStart =
        startOfWeek < new Date(now.getFullYear(), now.getMonth(), 1)
          ? startOfWeek.toISOString()
          : firstDayOfMonth;

      const results = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('created_at', { ascending: true }),
        supabase
          .from('transactions')
          .select('id, invoice_no, total_pay, type, cashier_name, staff_helper, notes, created_at')
          .eq('owner_id', currentOwnerId)
          .gte('created_at', transactionStart),
        supabase.from('commission_payouts').select('*').eq('owner_id', currentOwnerId),
      ]);

      const queryError = results.find((result) => result.error)?.error;
      if (queryError) throw queryError;

      const [{ data: profilesData }, { data: txData }, { data: payoutData }] = results;
      setStaffList(profilesData || []);
      setTransactions(txData || []);
      setPayouts(payoutData || []);
    } catch (err) {
      const message = err?.message || String(err);
      setLoadError(message);
      console.error('Gagal memuat data staf & komisi:', message);
    } finally {
      setLoading(false);
    }
  }, [getActiveOwnerId]);

  useEffect(() => {
    // Supabase fetches update view state after the network requests complete.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchStaffAndSales();
  }, [fetchStaffAndSales]);

  const computeStaffPerformance = (staff) => {
    const staffName = (staff.full_name || staff.username || staff.nama_lengkap || '')
      .trim()
      .toLowerCase();
    const role = (staff.role || 'kasir').toLowerCase();
    const meta = parseCommissionMeta(staff);
    const periodType = meta.tipeKomisi;
    const periodStart = getPeriodStartDate(periodType);

    const salesTx = transactions.filter((t) => {
      return isIncomeTransaction(t.type);
    });

    const matchedAllSalesTx = salesTx.filter((t) => {
      const cName = (t.cashier_name || '').trim().toLowerCase();
      const helperName = (t.staff_helper || '').trim().toLowerCase();
      if (role === 'owner' || role === 'admin') {
        return cName === staffName || helperName === staffName || !cName;
      }
      return (staffName && cName === staffName) || (staffName && helperName === staffName);
    });

    const matchedPeriodTx = matchedAllSalesTx.filter((t) => {
      const txDate = t.created_at ? new Date(t.created_at) : new Date();
      return txDate >= periodStart;
    });

    const achievedRevenue = matchedPeriodTx.reduce(
      (sum, t) => sum + Number(t.total_pay ?? 0),
      0
    );

    const { berhakKomisi, targetOmzet, komisiPersen, wajibCapaiTarget } = meta;

    const rawPercent = targetOmzet > 0 ? (achievedRevenue / targetOmzet) * 100 : 0;
    const progressPercent = Math.min(100, Math.round(rawPercent));
    const isTargetAchieved = achievedRevenue >= targetOmzet && targetOmzet > 0;

    const grossCommission =
      berhakKomisi && achievedRevenue > 0 && (!wajibCapaiTarget || isTargetAchieved)
        ? Math.round((achievedRevenue * komisiPersen) / 100)
        : 0;

    const potentialCommission = berhakKomisi
      ? Math.round((achievedRevenue * komisiPersen) / 100)
      : 0;

    const paidFromPayouts = payouts
      .filter((p) => {
        const paidAt = p.paid_at ? new Date(p.paid_at) : null;
        const isCurrentPeriod =
          paidAt &&
          !Number.isNaN(paidAt.getTime()) &&
          paidAt >= periodStart &&
          paidAt <= new Date();
        const sameId = String(p.staff_id) === String(staff.id);
        const sameName = (p.staff_name || '').trim().toLowerCase() === staffName;
        return isCurrentPeriod && (sameId || (staffName && sameName));
      })
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const paidFromExpenseTx = transactions
      .filter((t) => {
        if (!isExpenseTransaction(t.type)) return false;
        const paidAt = t.created_at ? new Date(t.created_at) : null;
        if (!paidAt || Number.isNaN(paidAt.getTime()) || paidAt < periodStart) return false;
        const notes = (t.notes || '').toLowerCase();
        return notes.includes('komisi') && staffName && notes.includes(staffName);
      })
      .reduce((sum, t) => sum + Number(t.total_pay ?? 0), 0);

    const totalPaidCommission = Math.max(paidFromPayouts, paidFromExpenseTx);
    const remainingCommission = Math.max(0, grossCommission - totalPaidCommission);
    const baseSalary = Number(staff.gaji_pokok || 0);

    const totalPaidSalary = transactions
      .filter((t) => {
        if (!isExpenseTransaction(t.type)) return false;
        const notes = (t.notes || '').toLowerCase();
        return notes.includes('gaji') && staffName && notes.includes(staffName);
      })
      .reduce((sum, t) => sum + Number(t.total_pay ?? 0), 0);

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
      totalPaidSalary,
      matchedTx: matchedPeriodTx,
    };
  };

  const handleOpenAddModal = () => {
    setEditingStaff(null);
    setFormName('');
    setFormRole('kasir');
    setFormGajiPokok('3.000.000');
    setFormBerhakKomisi(true);
    setFormTipeKomisi('harian');
    setFormTargetOmzet('200.000');
    setFormKomisiPersen('2');
    setFormWajibCapaiTarget(true);
    setFormPosisi('Kasir / Barista');
    setFormPunyaAkun(true);
    setFormNikKtp('');
    setFormNoWa('');
    setFormGmail('');
    setFormAlamat('');
    setFormKontakDarurat('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (staff) => {
    const meta = parseCommissionMeta(staff);
    setEditingStaff(staff);
    setFormName(staff.full_name || staff.username || '');
    setFormRole((staff.role || 'kasir').toLowerCase());
    setFormGajiPokok(formatRupiah(staff.gaji_pokok || 0));
    setFormBerhakKomisi(meta.berhakKomisi);
    setFormTipeKomisi(meta.tipeKomisi);
    setFormTargetOmzet(formatRupiah(meta.targetOmzet || 200000));
    setFormKomisiPersen(String(meta.komisiPersen ?? 2));
    setFormWajibCapaiTarget(meta.wajibCapaiTarget);
    setFormPosisi(staff.posisi_kerja || (staff.role || 'kasir').toUpperCase());
    setFormPunyaAkun(staff.punya_akun_app !== false && staff.role !== 'non_akun');
    setFormNikKtp(staff.nik_ktp || '');
    setFormNoWa(staff.no_wa || '');
    setFormGmail(staff.email_gmail || staff.email || '');
    setFormAlamat(staff.alamat_rumah || '');
    setFormKontakDarurat(staff.kontak_darurat || '');
    setIsModalOpen(true);
  };

  const persistStaffWithFallback = async (fullPayload, corePayload, isUpdate, targetId, ownerId) => {
    if (isUpdate) {
      const { error } = await supabase
        .from('profiles')
        .update(fullPayload)
        .eq('id', targetId)
        .eq('owner_id', ownerId);
      if (!error) return;
      const { error: fallbackErr } = await supabase
        .from('profiles')
        .update(corePayload)
        .eq('id', targetId)
        .eq('owner_id', ownerId);
      if (fallbackErr) throw fallbackErr;
    } else {
      const { error } = await supabase.from('profiles').insert([fullPayload]);
      if (!error) return;
      const { error: fallbackErr } = await supabase.from('profiles').insert([corePayload]);
      if (fallbackErr) throw fallbackErr;
    }
  };

  const handleSaveStaff = async (e) => {
    e.preventDefault();
    if (!formName.trim()) {
      notify('Nama anggota staf wajib diisi!');
      return;
    }

    setIsSaving(true);
    try {
      const currentOwnerId = await getActiveOwnerId();
      const targetVal = parseRupiah(formTargetOmzet) || 200000;
      const persenVal = parseFloat(formKomisiPersen) || 0;
      const effectiveRole = formPunyaAkun ? formRole : 'non_akun';
      const gajiVal = parseRupiah(formGajiPokok);

      const commissionSettings = {
        berhakKomisi: Boolean(formBerhakKomisi),
        tipeKomisi: formTipeKomisi,
        targetOmzet: targetVal,
        komisiPersen: persenVal,
        wajibCapaiTarget: Boolean(formWajibCapaiTarget),
      };

      if (!editingStaff && formPunyaAkun) {
        navigate('/owner/register-akun', {
          state: {
            jabatan: effectiveRole,
            ownerId: currentOwnerId,
            staffData: {
              full_name: formName.trim(),
              email: formGmail.trim(),
              phone: formNoWa.trim(),
              gaji_pokok: gajiVal,
              ...commissionSettings,
              posisi_kerja: formPosisi.trim(),
              punya_akun_app: true,
              nik_ktp: formNikKtp.trim(),
              email_gmail: formGmail.trim(),
              alamat_rumah: formAlamat.trim(),
              kontak_darurat: formKontakDarurat.trim(),
            },
          },
        });
        setIsModalOpen(false);
        return;
      }

      const corePayload = {
        owner_id: currentOwnerId,
        full_name: formName.trim(),
        role: effectiveRole,
        gaji_pokok: gajiVal,
      };

      const fullPayload = {
        ...corePayload,
        berhak_komisi: Boolean(formBerhakKomisi),
        tipe_komisi: formTipeKomisi,
        target_omzet: targetVal,
        komisi_persen: persenVal,
        wajib_target: Boolean(formWajibCapaiTarget),
        posisi_kerja: formPosisi.trim(),
        punya_akun_app: formPunyaAkun,
        nik_ktp: formNikKtp.trim(),
        no_wa: formNoWa.trim(),
        email_gmail: formGmail.trim(),
        alamat_rumah: formAlamat.trim(),
        kontak_darurat: formKontakDarurat.trim(),
      };

      if (editingStaff) {
        await persistStaffWithFallback(fullPayload, corePayload, true, editingStaff.id, currentOwnerId);
        saveLocalStaffOverride(editingStaff.id, commissionSettings);
        saveLocalStaffOverride(formName.trim().toLowerCase(), commissionSettings);

        setStaffList((prev) =>
          prev.map((item) =>
            item.id === editingStaff.id
              ? {
                  ...item,
                  ...fullPayload,
                  commission_meta: commissionSettings,
                }
              : item
          )
        );
        notify('Gaji pokok, komisi & biodata staf berhasil disimpan!');
      } else {
        const newId = crypto.randomUUID();
        await persistStaffWithFallback(
          { id: newId, ...fullPayload },
          { id: newId, ...corePayload },
          false,
          null,
          currentOwnerId
        );
        saveLocalStaffOverride(newId, commissionSettings);
        saveLocalStaffOverride(formName.trim().toLowerCase(), commissionSettings);
        notify('Anggota staf / karyawan baru berhasil ditambahkan!');
        await fetchStaffAndSales();
      }

      setIsModalOpen(false);
    } catch (err) {
      notify('Gagal menyimpan data staf: ' + err.message);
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
      notify('Masukkan nominal komisi yang dibayarkan!');
      return;
    }
    if (amountToPay > payModalData.perf.remainingCommission) {
      notify(
        `Nominal melebihi sisa komisi tersedia (Rp ${formatRupiah(
          payModalData.perf.remainingCommission
        )}).`
      );
      return;
    }

    setIsPaying(true);
    try {
      const ownerId = await getActiveOwnerId();
      const staffName = payModalData.staff.full_name || payModalData.staff.username || 'Staf';
      const staffRole = (payModalData.staff.role || 'kasir').toUpperCase();
      const nowIso = new Date().toISOString();
      const invoiceCode = `KOM-${crypto.randomUUID().replace(/-/g, '')}`;
      const cleanNotes =
        payNotesInput.trim() || `Pembayaran komisi ${staffName} (${staffRole})`;

      const { error } = await supabase.rpc('record_owner_commission_payment', {
        p_owner_id: ownerId,
        p_staff_id: payModalData.staff.id,
        p_staff_name: staffName,
        p_staff_role: staffRole,
        p_amount: amountToPay,
        p_invoice_code: invoiceCode,
        p_notes: cleanNotes,
        p_paid_at: nowIso,
      });
      if (error) throw error;

      notify(
        `Komisi Rp ${formatRupiah(
          amountToPay
        )} (${invoiceCode}) untuk ${staffName} berhasil dicatat sebagai pengeluaran di Laporan & Transaksi!`
      );
      setPayModalData(null);
      await fetchStaffAndSales();
    } catch (err) {
      notify('Gagal mencatat pembayaran komisi: ' + err.message);
    } finally {
      setIsPaying(false);
    }
  };

  const handleOpenPaySalaryModal = (staff, perf) => {
    setPaySalaryData({ staff, perf });
    setSalaryAmountInput(formatRupiah(perf.baseSalary));
    setSalaryMethodInput('Transfer');
    setSalaryNotesInput(`Pembayaran gaji pokok ${staff.full_name || staff.username}`);
  };

  const handleConfirmPaySalary = async (e) => {
    e.preventDefault();
    if (!paySalaryData) return;

    const amountToPay = parseRupiah(salaryAmountInput);
    if (amountToPay <= 0) {
      notify('Masukkan nominal gaji yang dibayarkan!');
      return;
    }

    setIsPayingSalary(true);
    try {
      const ownerId = await getActiveOwnerId();
      const staffName = paySalaryData.staff.full_name || paySalaryData.staff.username || 'Staf';
      const staffRole = (paySalaryData.staff.role || 'kasir').toUpperCase();
      const nowIso = new Date().toISOString();
      const invoiceCode = `GJ-${Date.now().toString().slice(-8)}`;
      const cleanNotes =
        salaryNotesInput.trim() || `Pembayaran gaji pokok ${staffName} (${staffRole})`;

      const { error: txErr } = await supabase.from('transactions').insert([
        {
          owner_id: ownerId,
          invoice_no: invoiceCode,
          cashier_name: staffName,
          type: 'Keluar',
          subtotal: amountToPay,
          tax: 0,
          discount: 0,
          total_pay: amountToPay,
          amount_paid: amountToPay,
          change_amount: 0,
          payment_method: salaryMethodInput || 'Transfer',
          notes: `[Gaji] ${staffRole} - ${staffName}: ${cleanNotes}`,
          created_at: nowIso,
        },
      ]);

      if (txErr) throw txErr;

      notify(
        `Gaji Rp ${formatRupiah(
          amountToPay
        )} (${invoiceCode}) untuk ${staffName} berhasil dicatat sebagai pengeluaran di Rekap Transaksi & Laporan!`
      );
      setPaySalaryData(null);
      await fetchStaffAndSales();
    } catch (err) {
      notify('Gagal mencatat pembayaran gaji: ' + err.message);
    } finally {
      setIsPayingSalary(false);
    }
  };

  const handleDeleteStaff = async (id) => {
    if (!(await confirmDialog('Hapus anggota staf ini dari daftar?'))) return;
    try {
      const ownerId = await getActiveOwnerId();
      const { error } = await supabase
        .from('profiles')
        .delete()
        .eq('id', id)
        .eq('owner_id', ownerId);
      if (error) throw error;
      setStaffList((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      notify('Gagal menghapus staf: ' + err.message);
    }
  };

  return (
    <div className="bg-[#F1F2F6] min-h-dvh text-[#181b2b] pb-[calc(env(safe-area-inset-bottom)+112px)] lg:pb-12 font-sans antialiased">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-7xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Pengaturan Staf, Gaji &amp; Komisi
          </h1>
          <div className="w-9" />
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-7xl mx-auto flex flex-col gap-4 lg:gap-6">
        {loadError && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
          >
            <p className="font-bold">Gagal memuat data staf dan komisi.</p>
            <p className="mt-1">{loadError}</p>
            <button
              type="button"
              onClick={fetchStaffAndSales}
              className="mt-2 font-bold underline"
            >
              Coba lagi
            </button>
          </div>
        )}
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-5 lg:p-8 shadow-md flex flex-col gap-2">
          <span className="text-[10px] lg:text-xs font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
            <TrendingUp size={13} /> GAJI POKOK &amp; KOMISI OPSIONAL PER ROLE
          </span>
          <h2 className="text-base lg:text-2xl font-black tracking-tight">
            Skema Gaji Pokok, Komisi Role &amp; Data Karyawan
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Atur gaji pokok, hak komisi per staf/role, target &amp; persentase komisi, serta pencatatan pembayaran gaji &amp; komisi yang otomatis masuk ke pengeluaran transaksi &amp; laporan.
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
                            {perf.berhakKomisi && (
                              <span className="text-[9px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                                {perf.periodLabel}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">
                            Gaji Pokok: Rp {formatRupiah(perf.baseSalary) || '0'} •{' '}
                            <span
                              className={
                                perf.berhakKomisi ? 'text-[#01A684] font-semibold' : 'text-gray-400'
                              }
                            >
                              {perf.berhakKomisi
                                ? `Komisi ${perf.komisiPersen}%`
                                : 'Tanpa Komisi'}
                            </span>
                          </p>
                          {perf.totalPaidSalary > 0 && (
                            <span className="text-[10px] text-emerald-700 font-semibold block mt-0.5">
                              Gaji Dibayar Bulan Ini: Rp {formatRupiah(perf.totalPaidSalary)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(staff)}
                          className="w-8 h-8 rounded-lg bg-gray-50 hover:bg-emerald-50 text-gray-500 hover:text-[#01A684] flex items-center justify-center border-0 cursor-pointer"
                          title="Atur Gaji, Komisi & Biodata"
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

                    {(staff.nik_ktp || staff.no_wa || staff.alamat_rumah || staff.kontak_darurat) && (
                      <div className="mt-3 bg-[#F9FAFB] rounded-xl p-2.5 border border-gray-100 space-y-1 text-[11px] text-gray-600">
                        {staff.posisi_kerja && (
                          <div>
                            Posisi: <strong className="text-gray-800">{staff.posisi_kerja}</strong>
                          </div>
                        )}
                        {staff.nik_ktp && (
                          <div className="flex items-center gap-1.5">
                            <CreditCard size={12} className="text-gray-400 shrink-0" />
                            <span>KTP: {staff.nik_ktp}</span>
                          </div>
                        )}
                        {staff.no_wa && (
                          <div className="flex items-center gap-1.5">
                            <Phone size={12} className="text-[#01A684] shrink-0" />
                            <span>WA: {staff.no_wa}</span>
                          </div>
                        )}
                        {(staff.email_gmail || staff.email) && (
                          <div className="flex items-center gap-1.5 truncate">
                            <Mail size={12} className="text-indigo-500 shrink-0" />
                            <span className="truncate">{staff.email_gmail || staff.email}</span>
                          </div>
                        )}
                        {staff.alamat_rumah && (
                          <div className="flex items-start gap-1.5">
                            <MapPin size={12} className="text-rose-500 shrink-0 mt-0.5" />
                            <span>{staff.alamat_rumah}</span>
                          </div>
                        )}
                        {staff.kontak_darurat && (
                          <div className="flex items-center gap-1.5">
                            <HeartHandshake size={12} className="text-amber-600 shrink-0" />
                            <span>Darurat: {staff.kontak_darurat}</span>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="mt-3 bg-[#F7F8FA] rounded-xl p-3 border border-gray-100 space-y-2">
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-gray-500 font-medium">
                          Transaksi ({perf.periodLabel})
                        </span>
                        <span className="font-bold text-[#181b2b]">
                          Rp {formatRupiah(perf.achievedRevenue) || '0'}{' '}
                          {perf.berhakKomisi && (
                            <span
                              className={perf.isTargetAchieved ? 'text-[#01A684]' : 'text-amber-600'}
                            >
                              ({perf.rawPercent}%)
                            </span>
                          )}
                        </span>
                      </div>

                      {perf.berhakKomisi ? (
                        <>
                          <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                perf.isTargetAchieved ? 'bg-[#01A684]' : 'bg-amber-500'
                              }`}
                              style={{ width: `${perf.progressPercent}%` }}
                            />
                          </div>

                          <div className="flex justify-between items-center text-[10px] text-gray-500">
                            <span>
                              Target {perf.periodLabel}: Rp {formatRupiah(perf.targetOmzet) || '0'}
                            </span>
                            <span>{perf.txCount} Transaksi</span>
                          </div>

                          <div className="pt-1">
                            {perf.isTargetAchieved ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#01A684] bg-emerald-50 px-2 py-0.5 rounded-md">
                                <CheckCircle2 size={11} /> Target Tercapai • Komisi {perf.komisiPersen}%
                                Aktif
                              </span>
                            ) : perf.achievedRevenue > 0 ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
                                <Clock size={11} /> Kurang Rp{' '}
                                {formatRupiah(Math.max(0, perf.targetOmzet - perf.achievedRevenue)) ||
                                  '0'}{' '}
                                lagi ke target
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] text-gray-400">
                                Belum ada transaksi {perf.periodLabel.toLowerCase()} untuk staf ini
                              </span>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="pt-0.5 flex items-center justify-between text-[10px]">
                          <span className="inline-flex items-center gap-1 font-semibold text-gray-500 bg-gray-200/70 px-2 py-0.5 rounded-md">
                            Tidak Berhak Komisi (Gaji Pokok Saja)
                          </span>
                          <span className="text-gray-400">{perf.txCount} Transaksi</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-gray-400 block">
                        SISA KOMISI TERAKUMULASI:
                      </span>
                      <span className="text-sm font-black text-[#01A684]">
                        Rp {formatRupiah(perf.remainingCommission) || '0'}
                      </span>
                      {perf.totalPaidCommission > 0 && (
                        <span className="text-[10px] text-gray-400 block">
                          Terbayar: Rp {formatRupiah(perf.totalPaidCommission)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {perf.baseSalary > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenPaySalaryModal(staff, perf)}
                          className="px-2.5 py-1.5 rounded-xl bg-[#181b2b] hover:opacity-95 text-white font-bold text-[11px] border-0 cursor-pointer flex items-center gap-1"
                        >
                          <Banknote size={12} /> Gaji
                        </button>
                      )}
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

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div
            ref={modalScrollRef}
            className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4 my-auto max-h-[90dvh] overflow-y-auto scroll-smooth pb-8"
          >
            <div
              ref={formTopRef}
              className="flex justify-between items-center border-b border-gray-100 pb-3 sticky top-0 bg-white z-10"
            >
              <h3 className="text-sm font-bold text-[#181b2b]">
                {editingStaff ? 'Atur Gaji, Komisi & Biodata' : 'Tambah Anggota Staf / Karyawan'}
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
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Nama Lengkap
                  </label>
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
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Akses / Role
                  </label>
                  <select
                    value={formPunyaAkun ? formRole : 'non_akun'}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'non_akun') {
                        setFormPunyaAkun(false);
                        setFormBerhakKomisi(false);
                      } else {
                        setFormPunyaAkun(true);
                        setFormRole(val);
                      }
                      scrollToFormArea('save');
                    }}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  >
                    <option value="kasir">KASIR (Punya Akun)</option>
                    <option value="admin">ADMIN (Punya Akun)</option>
                    <option value="owner">OWNER (Punya Akun)</option>
                    <option value="non_akun">NON-AKUN (Tanpa Akun)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Gaji Pokok (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formGajiPokok}
                  onChange={(e) => setFormGajiPokok(formatRupiah(e.target.value))}
                  placeholder="3.000.000"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                />
              </div>

              <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3 space-y-2.5">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={formBerhakKomisi}
                      onChange={(e) => {
                        setFormBerhakKomisi(e.target.checked);
                        scrollToFormArea('save');
                      }}
                      className="accent-[#01A684] w-4 h-4"
                    />
                    <span className="text-xs font-extrabold text-emerald-950 flex items-center gap-1">
                      <Award size={14} className="text-[#01A684]" /> Berhak Mendapat Komisi
                    </span>
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-emerald-700 border border-emerald-200">
                    {formBerhakKomisi ? 'Berhak' : 'Tidak Berhak'}
                  </span>
                </label>

                {formBerhakKomisi && (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-gray-700 mb-1">
                          Tipe Komisi
                        </label>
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
                        <label className="block text-[10px] font-bold text-gray-700 mb-1">
                          Target Omzet
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formTargetOmzet}
                          onChange={(e) => setFormTargetOmzet(formatRupiah(e.target.value))}
                          placeholder="200.000"
                          className="w-full bg-white border border-emerald-200 rounded-xl p-2 font-bold outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-700 mb-1">
                          Komisi (%)
                        </label>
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

              <div className="bg-gray-50 border border-gray-200 rounded-2xl p-3 space-y-2.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-600 block">
                  Biodata Lengkap Karyawan
                </span>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 mb-1">
                      Posisi Kerja
                    </label>
                    <input
                      type="text"
                      value={formPosisi}
                      onChange={(e) => setFormPosisi(e.target.value)}
                      placeholder="Kasir / Dapur / Staf"
                      className="w-full bg-white border border-gray-200 rounded-xl p-2 font-semibold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 mb-1">
                      NIK KTP
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formNikKtp}
                      onChange={(e) => setFormNikKtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="16 digit NIK"
                      className="w-full bg-white border border-gray-200 rounded-xl p-2 font-semibold outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 mb-1">
                      No. Telp / WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={formNoWa}
                      onChange={(e) => setFormNoWa(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="w-full bg-white border border-gray-200 rounded-xl p-2 font-semibold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 mb-1">
                      Alamat Gmail
                    </label>
                    <input
                      type="email"
                      value={formGmail}
                      onChange={(e) => setFormGmail(e.target.value)}
                      placeholder="nama@gmail.com"
                      className="w-full bg-white border border-gray-200 rounded-xl p-2 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-gray-600 mb-1">
                    Alamat Rumah / Tempat Tinggal
                  </label>
                  <input
                    type="text"
                    value={formAlamat}
                    onChange={(e) => setFormAlamat(e.target.value)}
                    placeholder="Alamat domisili lengkap"
                    className="w-full bg-white border border-gray-200 rounded-xl p-2 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-gray-600 mb-1">
                    No. Keluarga yang Dapat Dihubungi
                  </label>
                  <input
                    type="text"
                    value={formKontakDarurat}
                    onChange={(e) => setFormKontakDarurat(e.target.value)}
                    placeholder="Cth: Ayah/Ibu/Saudara - 0813xxxxxxxx"
                    className="w-full bg-white border border-gray-200 rounded-xl p-2 outline-none"
                  />
                </div>
              </div>

              <div
                ref={saveActionRef}
                className="flex gap-2 pt-3 sticky bottom-0 bg-white py-2.5 border-t border-gray-100 z-10"
              >
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 rounded-xl border border-gray-200 bg-white font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 py-3 rounded-xl bg-[#01A684] text-white font-bold border-0 cursor-pointer"
                >
                  {isSaving
                    ? 'Memproses...'
                    : !editingStaff && formPunyaAkun
                      ? 'Lanjut ke Pembuatan Akun'
                      : 'Simpan Data'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {paySalaryData && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4 my-auto max-h-[90dvh] overflow-y-auto pb-8">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-[#181b2b]">Catat Pembayaran Gaji</h3>
              <button
                type="button"
                onClick={() => setPaySalaryData(null)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmPaySalary} className="space-y-3 text-xs">
              <div className="bg-gray-50 rounded-xl p-3">
                <span className="text-[10px] text-gray-500 block">Staf / Role</span>
                <strong className="text-sm text-[#181b2b]">
                  {paySalaryData.staff.full_name || paySalaryData.staff.username} (
                  {(paySalaryData.staff.role || 'kasir').toUpperCase()})
                </strong>
                <span className="text-[11px] text-gray-600 font-bold block mt-1">
                  Gaji Pokok Terdaftar: Rp {formatRupiah(paySalaryData.perf.baseSalary)}
                </span>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Nominal Gaji Dibayarkan (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={salaryAmountInput}
                  onChange={(e) => setSalaryAmountInput(formatRupiah(e.target.value))}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-extrabold outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Metode Pembayaran
                </label>
                <select
                  value={salaryMethodInput}
                  onChange={(e) => setSalaryMethodInput(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                >
                  <option value="Transfer">Transfer</option>
                  <option value="Tunai">Tunai</option>
                  <option value="E-Wallet">E-Wallet</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Keterangan Pengeluaran Gaji
                </label>
                <input
                  type="text"
                  value={salaryNotesInput}
                  onChange={(e) => setSalaryNotesInput(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaySalaryData(null)}
                  className="flex-1 py-3 rounded-xl border border-gray-200 bg-white font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPayingSalary}
                  className="flex-1 py-3 rounded-xl bg-[#181b2b] text-white font-bold border-0 cursor-pointer"
                >
                  {isPayingSalary ? 'Memproses...' : 'Bayar & Catat Keluar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {payModalData && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4 my-auto max-h-[90dvh] overflow-y-auto pb-8">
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
                  inputMode="numeric"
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
                  className="flex-1 py-3 rounded-xl border border-gray-200 bg-white font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPaying}
                  className="flex-1 py-3 rounded-xl bg-[#01A684] text-white font-bold border-0 cursor-pointer"
                >
                  {isPaying ? 'Memproses...' : 'Bayar & Catat Keluar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {detailStaff && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-3 max-h-[85dvh] flex flex-col">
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
                <span className="text-[10px] text-gray-500 block">
                  Omzet Diukur ({detailStaff.perf.periodLabel})
                </span>
                <strong className="text-sm text-[#181b2b]">
                  Rp {formatRupiah(detailStaff.perf.achievedRevenue) || '0'}
                </strong>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-gray-500 block">Sisa Komisi</span>
                <strong className="text-sm text-[#01A684]">
                  Rp {formatRupiah(detailStaff.perf.remainingCommission) || '0'}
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
                        {t.invoice_no || `TRX-${idx + 1}`}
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
                      Rp {formatRupiah(t.total_pay ?? 0)}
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