import { notify } from '../notifications';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  TrendingUp,
  ArrowUpRight,
  ArrowDownLeft,
  PieChart,
  Bell,
  Menu,
  Wallet,
  Coffee,
  Package,
  Tag,
  Users,
  ChevronRight,
  Sparkles,
  RefreshCw,
  Calculator,
  X,
  ArrowLeftRight,
  GitBranch,
  WalletCards,
  Info,
  Clock,
  CheckCircle2,
  Building2,
  Smartphone,
  FileCheck2,
  Mail,
  LogOut,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';
import { isExpenseTransaction, isIncomeTransaction } from '../transactionUtils';

const getActiveOwnerId = async () => {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;

  if (session?.user) {
    const { data: prof, error: profileError } = await supabase
      .from('profiles')
      .select('owner_id')
      .eq('id', session.user.id)
      .maybeSingle();
    if (profileError) throw profileError;

    const profileOwnerId = prof?.owner_id;
    if (profileOwnerId && profileOwnerId.trim() !== '') {
      localStorage.setItem('owner_id', profileOwnerId);
      return profileOwnerId;
    }

    const metaOwner = session.user.user_metadata?.owner_id;
    if (metaOwner && metaOwner.trim() !== '') {
      localStorage.setItem('owner_id', metaOwner);
      return metaOwner;
    }
  } else {
    const localId = localStorage.getItem('owner_id');
    if (localId && localId.trim() !== '') return localId;
  }

  throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
};

const getInitials = (name) => {
  if (!name || name === 'Memuat...') return 'OW';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

const formatRp = (val) => {
  if (val === undefined || val === null || val === '') return '0';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '0';
  return Number(digits).toLocaleString('id-ID');
};

const formatRupiahInput = (val) => {
  if (val === undefined || val === null || val === '') return '';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('id-ID');
};

const parseRupiahInput = (val) => {
  if (!val) return 0;
  const digits = String(val).replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
};

export default function OwnerDashboard() {
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState('Bulan');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notificationStatus, setNotificationStatus] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default'
  );

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activeToolModal, setActiveToolModal] = useState(null);

  const [cfForm, setCfForm] = useState({
    type: 'Masuk',
    category: 'Operasional',
    amount: '',
    hppAmount: '',
    paymentMethod: 'Tunai',
    txDate: new Date().toISOString().split('T')[0],
    notes: '',
  });
  const [savingCf, setSavingCf] = useState(false);
  const [cfMessage, setCfMessage] = useState('');

  const [branches, setBranches] = useState([
    {
      id: 'outlet-utama',
      name: 'Outlet Utama',
      address: 'Lokasi outlet aktif saat ini',
      manager: 'Penanggung Jawab Outlet',
      status: 'Tahap Pengembangan',
    },
  ]);
  const [newBranch, setNewBranch] = useState({ name: '', address: '', manager: '' });
  const [savingBranch, setSavingBranch] = useState(false);
  const [branchNotice, setBranchNotice] = useState('');

  const [ewallets, setEwallets] = useState([
    { id: 'dana', name: 'DANA', accountId: '', connected: false, autoQris: true, autoSettlement: true },
    { id: 'gopay', name: 'GoPay', accountId: '', connected: false, autoQris: true, autoSettlement: true },
    { id: 'qris', name: 'QRIS', accountId: '', connected: false, autoQris: true, autoSettlement: true },
  ]);
  const [ewalletNotice, setEwalletNotice] = useState('');

  const [ownerProfile, setOwnerProfile] = useState({
    name: 'Owner Outlet',
    initials: 'OW',
  });

  const [monthlyEstimate, setMonthlyEstimate] = useState({
    total: 0,
    gajiDanKomisi: 0,
    operasionalTetap: 0,
  });

  const [dashboardData, setDashboardData] = useState({
    omzet: 0,
    pemasukan: 0,
    pengeluaran: 0,
    komisiTerbayar: 0,
    gajiTerbayar: 0,
    saldo: 0,
    totalProduk: 0,
    totalBahan: 0,
    totalDiskon: 0,
    totalStaf: 0,
    totalTransaksi: 0,
    breakdown: [
      { label: 'Komisi Staf', pct: '0%', color: 'bg-[#01a684]', textCol: 'text-[#01a684]' },
      { label: 'Bahan & Modal', pct: '0%', color: 'bg-amber-600', textCol: 'text-amber-600' },
      { label: 'Operasional', pct: '0%', color: 'bg-teal-500', textCol: 'text-teal-600' },
      { label: 'Lainnya', pct: '0%', color: 'bg-slate-300', textCol: 'text-slate-500' },
    ],
  });

  const handleRequestNotificationPermission = async () => {
    if (!('Notification' in window)) return;
    try {
      const permission = await Notification.requestPermission();
      setNotificationStatus(permission);
      if (permission === 'granted') {
        new Notification('Notifikasi Outlet Diaktifkan', {
          body: 'Notifikasi transaksi real-time aktif.',
          icon: '/favicon.ico',
        });
      }
    } catch (err) {
      console.error('Gagal meminta izin notifikasi:', err);
    }
  };

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error('Gagal keluar dari akun owner:', error.message);
      notify('Gagal keluar dari akun: ' + error.message);
      return;
    }
    localStorage.clear();
    navigate('/login', { replace: true });
  };

  const loadExtraDrawerData = useCallback(async (ownerId) => {
    const localBranchRaw = localStorage.getItem(`owner_branches_${ownerId}`);
    if (localBranchRaw) {
      try {
        const parsed = JSON.parse(localBranchRaw);
        if (Array.isArray(parsed) && parsed.length > 0) setBranches(parsed);
      } catch (err) {
        console.warn('Gagal membaca cabang lokal:', err);
      }
    }

    const localEwRaw = localStorage.getItem(`owner_ewallets_${ownerId}`);
    if (localEwRaw) {
      try {
        const parsedEw = JSON.parse(localEwRaw);
        if (Array.isArray(parsedEw) && parsedEw.length > 0) setEwallets(parsedEw);
      } catch (err) {
        console.warn('Gagal membaca e-wallet lokal:', err);
      }
    }
  }, []);

  const resolveOwnerIdentity = useCallback(async (currentOwnerId) => {
    const { data: ownerProf, error: ownerProfileError } = await supabase
      .from('profiles')
      .select('full_name, username, role')
      .eq('owner_id', currentOwnerId)
      .ilike('role', 'owner')
      .limit(1)
      .maybeSingle();
    if (ownerProfileError) throw ownerProfileError;

    if (ownerProf?.full_name || ownerProf?.username) {
      return ownerProf.full_name || ownerProf.username;
    }

    const storedRole = String(localStorage.getItem('user_role') || '').toLowerCase();
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;

    if (session?.user) {
      const { data: userProf, error: userProfileError } = await supabase
        .from('profiles')
        .select('full_name, role')
        .eq('id', session.user.id)
        .maybeSingle();
      if (userProfileError) throw userProfileError;

      if (String(userProf?.role || '').toLowerCase() === 'owner' && userProf?.full_name) {
        return userProf.full_name;
      }
    }

    if (storedRole === 'owner' && localStorage.getItem('nama_lengkap')) {
      return localStorage.getItem('nama_lengkap');
    }

    return localStorage.getItem(`owner_name_${currentOwnerId}`) || 'Owner Outlet';
  }, []);

  const loadDashboardAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const currentOwnerId = await getActiveOwnerId();
      await loadExtraDrawerData(currentOwnerId);

      const resolvedOwnerName = await resolveOwnerIdentity(currentOwnerId);
      localStorage.setItem(`owner_name_${currentOwnerId}`, resolvedOwnerName);

      setOwnerProfile({
        name: resolvedOwnerName,
        initials: getInitials(resolvedOwnerName),
      });

      const now = new Date();
      let txQuery = supabase
        .from('transactions')
        .select('total_pay, type, cashier_name, staff_helper, notes, created_at')
        .eq('owner_id', currentOwnerId);

      let payoutQuery = supabase
        .from('commission_payouts')
        .select('amount, paid_at')
        .eq('owner_id', currentOwnerId);

      if (activeFilter === 'Minggu') {
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
        txQuery = txQuery.gte('created_at', weekAgo);
        payoutQuery = payoutQuery.gte('paid_at', weekAgo);
      } else if (activeFilter === 'Bulan') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        txQuery = txQuery.gte('created_at', startOfMonth);
        payoutQuery = payoutQuery.gte('paid_at', startOfMonth);
      } else if (activeFilter === 'Tahun') {
        const startOfYear = new Date(now.getFullYear(), 0, 1).toISOString();
        txQuery = txQuery.gte('created_at', startOfYear);
        payoutQuery = payoutQuery.gte('paid_at', startOfYear);
      }

      const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

      const dashboardResults = await Promise.all([
        txQuery,
        payoutQuery,
        supabase
          .from('transactions')
          .select('total_pay, type, cashier_name, staff_helper, notes, created_at')
          .eq('owner_id', currentOwnerId)
          .gte('created_at', startOfCurrentMonth),
        supabase.from('profiles').select('*').eq('owner_id', currentOwnerId),
        supabase.from('monthly_expense_estimates').select('*').eq('owner_id', currentOwnerId).maybeSingle(),
        supabase.from('products').select('*', { count: 'exact', head: true }).eq('owner_id', currentOwnerId),
        supabase.from('ingredients').select('*', { count: 'exact', head: true }).eq('owner_id', currentOwnerId),
        supabase.from('discounts').select('*', { count: 'exact', head: true }).eq('owner_id', currentOwnerId),
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('owner_id', currentOwnerId),
        supabase.from('products').select('*').eq('owner_id', currentOwnerId),
      ]);
      const queryError = dashboardResults.find((result) => result.error)?.error;
      if (queryError) throw queryError;

      const [
        { data: txs },
        { data: payoutsInPeriod },
        { data: monthlyTxs },
        { data: staffData },
        { data: estData },
        { count: prodCount },
        { count: bahanCount },
        { count: diskonCount },
        { count: stafCount },
        { data: productData },
      ] = dashboardResults;

      let totalOmzet = 0;
      let totalKeluarDariTx = 0;
      let komisiDariTx = 0;
      let gajiDariTx = 0;
      let bahanDariTx = 0;
      let opsDariTx = 0;
      let lainnyaDariTx = 0;
      let countTrx = 0;
      let totalHppProdukTerjual = 0;

      const productHppByName = new Map();
      (productData || []).forEach((product) => {
        const hpp = Number(product?.hpp ?? product?.modal ?? 0) || 0;
        const name = String(product?.nama || product?.name || '').trim().toLowerCase();
        if (name && hpp > 0) productHppByName.set(name, hpp);
      });

      const calcSoldItemsHpp = (transaction) => {
        const text = String(transaction?.notes || transaction?.description || transaction?.keterangan || '').trim();
        if (!text) return 0;
        const segment = text.includes('|') ? text.split('|').slice(1).join('|') : text;
        let hpp = 0;
        const regex = /(\d+)\s*[xX]\s*([^,;\n]+)/g;
        let match;
        while ((match = regex.exec(segment)) !== null) {
          const qty = Number(match[1]) || 1;
          const name = String(match[2] || '').trim().toLowerCase();
          if (!name) continue;
          const exactHpp = productHppByName.get(name);
          if (exactHpp !== undefined) {
            hpp += exactHpp * qty;
            continue;
          }
          for (const [productName, productHpp] of productHppByName.entries()) {
            if (name.includes(productName) || productName.includes(name)) {
              hpp += productHpp * qty;
              break;
            }
          }
        }
        return hpp;
      };

      (txs || []).forEach((curr) => {
        const amount = Number(curr.total_pay ?? 0);
        const notesLower = String(curr.notes || '').toLowerCase();

        if (isIncomeTransaction(curr)) {
          totalOmzet += amount;
          totalHppProdukTerjual += calcSoldItemsHpp(curr);
          countTrx++;
        } else if (isExpenseTransaction(curr)) {
          totalKeluarDariTx += amount;
          if (notesLower.includes('komisi')) {
            komisiDariTx += amount;
          } else if (notesLower.includes('gaji')) {
            gajiDariTx += amount;
            lainnyaDariTx += amount;
          } else if (notesLower.includes('bahan') || notesLower.includes('modal')) {
            bahanDariTx += amount;
          } else if (
            notesLower.includes('operasional') ||
            notesLower.includes('listrik') ||
            notesLower.includes('sewa')
          ) {
            opsDariTx += amount;
          } else {
            lainnyaDariTx += amount;
          }
        }
      });

      const komisiDariPayouts = (payoutsInPeriod || []).reduce(
        (sum, p) => sum + Number(p.amount || 0),
        0
      );
      const extraPayoutNotInTx = Math.max(0, komisiDariPayouts - komisiDariTx);
      const totalKomisiTerbayar = komisiDariTx + extraPayoutNotInTx;
      const effectiveKeluar = totalKeluarDariTx + extraPayoutNotInTx;

      if (extraPayoutNotInTx > 0) {
        lainnyaDariTx += extraPayoutNotInTx;
      }

      const denomBreakdown = Math.max(1, effectiveKeluar);
      const pctKomisi = Math.round((totalKomisiTerbayar / denomBreakdown) * 100);
      const pctBahan = Math.round((bahanDariTx / denomBreakdown) * 100);
      const pctOps = Math.round((opsDariTx / denomBreakdown) * 100);
      const pctLain = Math.max(0, 100 - (pctKomisi + pctBahan + pctOps));

      const validMonthlySales = (monthlyTxs || []).filter(
        (transaction) => isIncomeTransaction(transaction)
      );

      let sumGajiKomisi = 0;
      (staffData || []).forEach((st) => {
        const gaji =
          Number(st.gaji_pokok || 0) + Number(st.uang_makan || 0) + Number(st.tunjangan || 0);
        const sName = (st.full_name || st.username || '').trim().toLowerCase();
        const role = (st.role || 'kasir').toLowerCase();

        const achieved = validMonthlySales
          .filter((t) => {
            if (role === 'owner' || role === 'admin') return true;
            return (
              (t.cashier_name || '').trim().toLowerCase() === sName ||
              (t.staff_helper || '').trim().toLowerCase() === sName
            );
          })
          .reduce((s, t) => s + Number(t.total_pay ?? 0), 0);

        const target = Number(st.target_omzet || 5000000);
        const rate = Number(st.komisi_persen ?? 2);
        const wajibTarget = st.wajib_target !== false;
        const komisi =
          achieved > 0 && (!wajibTarget || achieved >= target)
            ? Math.round((achieved * rate) / 100)
            : 0;

        sumGajiKomisi += gaji + komisi;
      });

      const operasionalTetap = estData
        ? Number(estData.listrik_air || 0) +
          Number(estData.sewa_tempat || 0) +
          Number(estData.internet_wifi || 0) +
          Number(estData.maintenance || 0) +
          Number(estData.lainnya || 0)
        : 0;

      setMonthlyEstimate({
        total: sumGajiKomisi + operasionalTetap,
        gajiDanKomisi: sumGajiKomisi,
        operasionalTetap,
      });

      setDashboardData({
        omzet: totalOmzet,
        pemasukan: totalOmzet,
        pengeluaran: effectiveKeluar,
        komisiTerbayar: totalKomisiTerbayar,
        gajiTerbayar: gajiDariTx,
        saldo: totalOmzet - totalHppProdukTerjual - effectiveKeluar,
        totalProduk: prodCount || 0,
        totalBahan: bahanCount || 0,
        totalDiskon: diskonCount || 0,
        totalStaf: stafCount || 0,
        totalTransaksi: countTrx,
        breakdown: [
          {
            label: `Komisi Staf (Rp ${formatRp(totalKomisiTerbayar)})`,
            pct: `${pctKomisi}%`,
            color: 'bg-[#01a684]',
            textCol: 'text-[#01a684]',
          },
          {
            label: `Bahan & Modal (Rp ${formatRp(bahanDariTx)})`,
            pct: `${pctBahan}%`,
            color: 'bg-amber-600',
            textCol: 'text-amber-600',
          },
          {
            label: `Operasional (Rp ${formatRp(opsDariTx)})`,
            pct: `${pctOps}%`,
            color: 'bg-teal-500',
            textCol: 'text-teal-600',
          },
          {
            label: `Gaji & Lainnya (Rp ${formatRp(lainnyaDariTx)})`,
            pct: `${pctLain}%`,
            color: 'bg-slate-400',
            textCol: 'text-slate-600',
          },
        ],
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Gagal mengambil data dashboard owner:', message);
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, [activeFilter, loadExtraDrawerData, resolveOwnerIdentity]);

  useEffect(() => {
    // Supabase fetches update view state after the network request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDashboardAll();
  }, [loadDashboardAll]);

  const openMenuTool = (toolKey) => {
    setIsDrawerOpen(false);
    setCfMessage('');
    setBranchNotice('');
    setEwalletNotice('');
    setActiveToolModal(toolKey);
  };

  const handleSaveCashflow = async (e) => {
    e.preventDefault();
    const numericAmount = parseRupiahInput(cfForm.amount);
    if (!numericAmount || numericAmount <= 0) {
      setCfMessage('Masukkan nominal transaksi yang valid.');
      return;
    }

    setSavingCf(true);
    setCfMessage('');
    try {
      const ownerId = await getActiveOwnerId();
      const numericHpp = parseRupiahInput(cfForm.hppAmount);
      const isoDate = cfForm.txDate
        ? new Date(`${cfForm.txDate}T${new Date().toTimeString().slice(0, 8)}`).toISOString()
        : new Date().toISOString();

      const invoiceCode = `TRX-${Date.now().toString().slice(-8)}`;

      const { error } = await supabase.from('transactions').insert([
        {
          owner_id: ownerId,
          invoice_no: invoiceCode,
          type: cfForm.type,
          subtotal: numericAmount,
          tax: 0,
          discount: 0,
          total_pay: numericAmount,
          amount_paid: numericAmount,
          change_amount: 0,
          payment_method: cfForm.paymentMethod,
          cashier_name: ownerProfile.name || 'Owner',
          notes: `[${cfForm.category}] ${cfForm.notes?.trim() || `${cfForm.type} Manual Owner`}${
            numericHpp > 0 ? ` | HPP/Modal: ${numericHpp}` : ''
          }`,
          created_at: isoDate,
        },
      ]);

      if (error) throw error;

      setCfMessage(
        `Transaksi ${cfForm.type === 'Masuk' ? 'Pemasukan' : 'Pengeluaran'} Rp ${formatRp(
          numericAmount
        )} (${invoiceCode}) tersimpan.`
      );
      setCfForm((prev) => ({ ...prev, amount: '', hppAmount: '', notes: '' }));
      await loadDashboardAll();
    } catch (err) {
      setCfMessage(`Gagal menyimpan transaksi: ${err?.message || 'Terjadi kesalahan'}`);
    } finally {
      setSavingCf(false);
    }
  };

  const handleAddBranch = async (e) => {
    e.preventDefault();
    if (!newBranch.name.trim()) {
      setBranchNotice('Nama cabang wajib diisi.');
      return;
    }
    setSavingBranch(true);
    setBranchNotice('');
    try {
      const ownerId = await getActiveOwnerId();
      const draftItem = {
        id: `branch-${Date.now()}`,
        name: newBranch.name.trim(),
        address: newBranch.address.trim() || 'Alamat belum dilengkapi',
        manager: newBranch.manager.trim() || 'Belum ditugaskan',
        status: 'Tahap Pengembangan',
      };
      const updated = [draftItem, ...branches];
      setBranches(updated);
      localStorage.setItem(`owner_branches_${ownerId}`, JSON.stringify(updated));
      setNewBranch({ name: '', address: '', manager: '' });
      setBranchNotice(`Draf cabang "${draftItem.name}" tersimpan lokal (Tahap Pengembangan).`);
    } finally {
      setSavingBranch(false);
    }
  };

  const persistEwallets = async (nextList) => {
    const ownerId = await getActiveOwnerId();
    setEwallets(nextList);
    localStorage.setItem(`owner_ewallets_${ownerId}`, JSON.stringify(nextList));
  };

  const handleToggleEwallet = async (id, field) => {
    const nextList = ewallets.map((item) =>
      item.id === id ? { ...item, [field]: !item[field] } : item
    );
    await persistEwallets(nextList);
    setEwalletNotice(
      'Izin konektivitas dompet digital tersimpan. Integrasi transaksi kasir QRIS & tagihan keluar masih dalam proses pengembangan.'
    );
  };

  const handleEwalletAccountChange = async (id, value) => {
    const nextList = ewallets.map((item) =>
      item.id === id ? { ...item, accountId: value } : item
    );
    await persistEwallets(nextList);
  };

  return (
    <div className="bg-[#F1F2F6] min-h-dvh text-[#181b2b] pb-[calc(env(safe-area-inset-bottom)+144px)] lg:pb-12 font-sans antialiased relative">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-12 lg:h-16 flex items-center justify-between relative max-w-md md:max-w-3xl lg:max-w-7xl mx-auto">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Buka Menu Tambahan"
              className="w-8 h-8 lg:w-9 lg:h-9 flex items-center justify-center text-[#181b2b] hover:bg-slate-200/60 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-emerald-100 border border-emerald-200 text-[#01a684] font-bold flex items-center justify-center text-xs shadow-2xs">
                {ownerProfile.initials}
              </div>
              <div>
                <h1 className="text-[11px] lg:text-xs font-bold text-[#181b2b] leading-tight">
                  Halo, {ownerProfile.name}
                </h1>
                <p className="text-[8px] lg:text-[9px] text-[#86899B] font-medium">Owner Outlet</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadDashboardAll}
              className="w-9 h-9 flex items-center justify-center rounded-full bg-white hover:bg-slate-100 text-[#01a684] transition-colors cursor-pointer border-0"
              title="Refresh Data"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={handleRequestNotificationPermission}
              className={`w-9 h-9 flex items-center justify-center rounded-full transition-colors cursor-pointer relative border-0 ${
                notificationStatus === 'granted'
                  ? 'bg-emerald-50 text-[#01a684]'
                  : 'bg-white hover:bg-slate-100 text-[#181b2b]'
              }`}
              title="Aktifkan Notifikasi Perangkat"
            >
              <Bell size={16} />
              {notificationStatus !== 'granted' && (
                <span className="w-2 h-2 rounded-full bg-amber-500 absolute top-1.5 right-1.5 border-2 border-[#F1F2F6]" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-md md:max-w-3xl lg:max-w-7xl mx-auto flex flex-col lg:grid lg:grid-cols-12 gap-3 lg:gap-6 items-start">
        {loadError && (
          <p className="lg:col-span-12 w-full rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            Gagal memuat data dashboard: {loadError}
          </p>
        )}
        <div className="lg:col-span-7 flex flex-col gap-3 lg:gap-5 w-full">
          <div className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl p-4 lg:p-6 border border-white/90 shadow-xs relative overflow-hidden">
            <div className="flex justify-between items-start mb-1">
              <div>
                <span className="text-[9px] lg:text-[10px] font-bold text-[#86899B] uppercase tracking-wider flex items-center gap-1">
                  <Sparkles size={11} className="text-[#01a684]" /> TOTAL OMZET BISNIS • {activeFilter.toUpperCase()}
                </span>
                <div className="flex items-baseline gap-2 mt-1">
                  <h2 className="text-xl lg:text-3xl font-black text-[#181b2b] tracking-tight tabular-nums">
                    {loading ? 'Memuat...' : `Rp ${formatRp(dashboardData.omzet)}`}
                  </h2>
                  <span className="text-[9px] lg:text-[10px] font-extrabold text-[#01a684] bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-0.5">
                    <TrendingUp size={10} /> Aktif
                  </span>
                </div>
              </div>
            </div>

            <div className="relative h-24 lg:h-32 w-full mt-3">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 300 100" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#01a684" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#01a684" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path
                  d="M 0 70 Q 50 50, 100 80 T 200 30 T 300 10 L 300 100 L 0 100 Z"
                  fill="url(#chartGradient)"
                />
                <path
                  d="M 0 70 Q 50 50, 100 80 T 200 30 T 300 10"
                  fill="none"
                  stroke="#01a684"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          <div className="bg-white/60 backdrop-blur-md p-1.5 rounded-2xl border border-white/80 flex shadow-2xs">
            {['Minggu', 'Bulan', 'Tahun'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveFilter(tab)}
                className={`flex-1 py-2 rounded-xl text-[11px] lg:text-xs transition-all duration-200 cursor-pointer text-center border-0 ${
                  activeFilter === tab
                    ? 'bg-[#181b2b] text-white font-bold shadow-xs scale-[1.01]'
                    : 'text-[#86899B] font-medium hover:text-[#181b2b] bg-transparent'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:gap-3">
            <div className="bg-emerald-50/55 backdrop-blur-md rounded-2xl border border-emerald-200/70 p-3.5 shadow-2xs flex flex-col justify-between">
              <div className="flex justify-between items-center mb-1.5">
                <span className="text-[9px] lg:text-[10px] font-bold text-[#01a684] uppercase tracking-wider">PEMASUKAN</span>
                <div className="w-5 h-5 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center">
                  <ArrowDownLeft size={12} />
                </div>
              </div>
              <div>
                <div className="text-base lg:text-xl font-black text-[#181b2b] tabular-nums">
                  {loading ? '...' : `Rp ${formatRp(dashboardData.pemasukan)}`}
                </div>
                <span className="text-[9px] text-[#01a684] font-semibold block mt-1">
                  {dashboardData.totalTransaksi} Transaksi Berhasil
                </span>
              </div>
            </div>

            <div className="bg-amber-50/75 backdrop-blur-md rounded-2xl border border-amber-200/80 p-3.5 shadow-2xs flex flex-col justify-between">
              <div className="flex justify-between items-center mb-1.5">
                <span className="text-[9px] lg:text-[10px] font-bold text-amber-800 uppercase tracking-wider">PENGELUARAN</span>
                <div className="w-5 h-5 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                  <ArrowUpRight size={12} />
                </div>
              </div>
              <div>
                <div className="text-base lg:text-xl font-black text-[#181b2b] tabular-nums">
                  {loading ? '...' : `Rp ${formatRp(dashboardData.pengeluaran)}`}
                </div>
                <span className="text-[9px] text-amber-800 font-semibold block mt-1">
                  Gaji: Rp {formatRp(dashboardData.gajiTerbayar)} • Komisi: Rp {formatRp(dashboardData.komisiTerbayar)}
                </span>
              </div>
            </div>
          </div>

          <div
            onClick={() => navigate('/owner/estimasi-pengeluaran')}
            className="bg-white/85 backdrop-blur-md rounded-2xl lg:rounded-3xl p-4 lg:p-5 border border-white/90 shadow-xs cursor-pointer hover:border-[#01a684] transition-all flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[9px] lg:text-[10px] font-bold uppercase tracking-wider text-[#86899B] flex items-center gap-1.5">
                  <Calculator size={12} className="text-amber-600" /> ESTIMASI PENGELUARAN BULANAN
                </span>
                <h3 className="text-lg lg:text-2xl font-black text-[#181b2b] tabular-nums mt-0.5">
                  {loading ? '...' : `Rp ${formatRp(monthlyEstimate.total)}`}
                </h3>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200/80 text-[11px] font-bold flex items-center gap-1 shrink-0">
                Detail &amp; Atur <ChevronRight size={13} />
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E9EBED] text-xs">
              <div className="bg-[#F1F2F6] rounded-xl p-2.5">
                <span className="text-[9px] font-bold uppercase text-[#86899B] block">Gaji &amp; Komisi Tim</span>
                <strong className="text-xs text-[#181b2b] tabular-nums">
                  Rp {formatRp(monthlyEstimate.gajiDanKomisi)}
                </strong>
              </div>
              <div className="bg-[#F1F2F6] rounded-xl p-2.5">
                <span className="text-[9px] font-bold uppercase text-[#86899B] block">Listrik, Sewa &amp; Maintenance</span>
                <strong className="text-xs text-[#181b2b] tabular-nums">
                  Rp {formatRp(monthlyEstimate.operasionalTetap)}
                </strong>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-3 lg:gap-5 w-full">
          <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-4 lg:p-6 shadow-md relative overflow-hidden flex items-center">
            <div className="relative z-10 w-full flex justify-between items-start">
              <div>
                <span className="text-[9px] lg:text-[10px] font-bold text-slate-300 uppercase tracking-widest flex items-center gap-1.5">
                  <Wallet size={12} className="text-[#01a684]" /> SALDO KAS BERSIH • SESUAI LABA BERSIH
                </span>
                <div className="flex items-baseline gap-2 mt-1">
                  <h3 className="text-xl lg:text-2xl font-black tabular-nums tracking-tight">
                    {loading ? '...' : `Rp ${formatRp(dashboardData.saldo)}`}
                  </h3>
                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                    dashboardData.saldo >= 0
                      ? 'text-emerald-300 bg-emerald-500/20 border-emerald-400/30'
                      : 'text-rose-300 bg-rose-500/20 border-rose-400/30'
                  }`}>
                    {dashboardData.saldo >= 0 ? 'Aman' : 'Defisit'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white/90 p-4 lg:p-5 shadow-xs flex flex-col gap-2.5">
            <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b] flex items-center gap-1.5">
              <PieChart size={14} className="text-[#01a684]" /> Highlight Modul Outlet
            </h3>

            <div className="grid grid-cols-2 gap-2">
              <div
                onClick={() => navigate('/owner/produk')}
                className="bg-[#F1F2F6] hover:bg-emerald-50 p-2.5 rounded-xl border border-[#E9EBED] cursor-pointer transition-all flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center">
                    <Coffee size={14} />
                  </div>
                  <div>
                    <span className="text-[8px] text-[#86899B] font-bold block uppercase">Produk</span>
                    <strong className="text-xs text-[#181b2b]">{dashboardData.totalProduk} Menu</strong>
                  </div>
                </div>
                <ChevronRight size={14} className="text-slate-400" />
              </div>

              <div
                onClick={() => navigate('/owner/bahan')}
                className="bg-[#F1F2F6] hover:bg-emerald-50 p-2.5 rounded-xl border border-[#E9EBED] cursor-pointer transition-all flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center">
                    <Package size={14} />
                  </div>
                  <div>
                    <span className="text-[8px] text-[#86899B] font-bold block uppercase">Bahan</span>
                    <strong className="text-xs text-[#181b2b]">{dashboardData.totalBahan} Item</strong>
                  </div>
                </div>
                <ChevronRight size={14} className="text-slate-400" />
              </div>

              <div
                onClick={() => navigate('/owner/diskon')}
                className="bg-[#F1F2F6] hover:bg-emerald-50 p-2.5 rounded-xl border border-[#E9EBED] cursor-pointer transition-all flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center">
                    <Tag size={14} />
                  </div>
                  <div>
                    <span className="text-[8px] text-[#86899B] font-bold block uppercase">Diskon</span>
                    <strong className="text-xs text-[#181b2b]">{dashboardData.totalDiskon} Promo</strong>
                  </div>
                </div>
                <ChevronRight size={14} className="text-slate-400" />
              </div>

              <div
                onClick={() => navigate('/owner/staf')}
                className="bg-[#F1F2F6] hover:bg-emerald-50 p-2.5 rounded-xl border border-[#E9EBED] cursor-pointer transition-all flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center">
                    <Users size={14} />
                  </div>
                  <div>
                    <span className="text-[8px] text-[#86899B] font-bold block uppercase">Staf</span>
                    <strong className="text-xs text-[#181b2b]">{dashboardData.totalStaf} Anggota</strong>
                  </div>
                </div>
                <ChevronRight size={14} className="text-slate-400" />
              </div>
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white/90 p-4 lg:p-5 shadow-xs">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b] flex items-center gap-1.5">
                <PieChart size={14} className="text-amber-600" /> Rincian Pengeluaran
              </h3>
              <span className="text-[9px] font-extrabold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                {activeFilter}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative w-24 h-24 lg:w-28 lg:h-28 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-slate-100"
                    strokeWidth="4.5"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-[#01a684]"
                    strokeDasharray={`${parseInt(dashboardData.breakdown[0]?.pct || '0', 10)}, 100`}
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-amber-600"
                    strokeDasharray={`${parseInt(dashboardData.breakdown[1]?.pct || '0', 10)}, 100`}
                    strokeDashoffset={`-${parseInt(dashboardData.breakdown[0]?.pct || '0', 10)}`}
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-teal-500"
                    strokeDasharray={`${parseInt(dashboardData.breakdown[2]?.pct || '0', 10)}, 100`}
                    strokeDashoffset={`-${
                      parseInt(dashboardData.breakdown[0]?.pct || '0', 10) +
                      parseInt(dashboardData.breakdown[1]?.pct || '0', 10)
                    }`}
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-1">
                  <span className="text-[7px] font-bold text-[#86899B] uppercase">Total</span>
                  <span className="text-[9px] font-black text-[#181b2b] leading-tight">
                    Rp {formatRp(dashboardData.pengeluaran)}
                  </span>
                </div>
              </div>

              <div className="flex-1 flex flex-col gap-1.5">
                {dashboardData.breakdown.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${item.color}`} />
                      <span className="font-bold text-[#181b2b] text-[10px] truncate">{item.label}</span>
                    </div>
                    <span className={`font-black text-[10px] shrink-0 ${item.textCol}`}>{item.pct}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex">
          <div className="w-80 max-w-[85vw] bg-white h-dvh shadow-2xl flex flex-col justify-between p-4 pb-[calc(env(safe-area-inset-bottom)+20px)] overflow-y-auto text-xs">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#01A684] block">
                    MENU OWNER
                  </span>
                  <h2 className="text-sm font-black text-[#181b2b]">{ownerProfile.name}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="w-8 h-8 rounded-full bg-gray-100 text-gray-700 flex items-center justify-center border-0 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => openMenuTool('cashflow')}
                  className="w-full p-3 rounded-2xl bg-[#F8F9FB] hover:bg-emerald-50/70 border border-gray-100 text-left cursor-pointer transition-all flex items-start gap-3"
                >
                  <div className="w-9 h-9 rounded-xl bg-white text-[#01A684] flex items-center justify-center shadow-2xs shrink-0 mt-0.5">
                    <ArrowLeftRight size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <strong className="text-xs font-extrabold text-[#181b2b] block">
                      Pemasukan / Pengeluaran
                    </strong>
                    <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                      Catat uang masuk/keluar manual &amp; sinkron dengan transaksi.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openMenuTool('branches')}
                  className="w-full p-3 rounded-2xl bg-[#F8F9FB] hover:bg-emerald-50/70 border border-gray-100 text-left cursor-pointer transition-all flex items-start gap-3"
                >
                  <div className="w-9 h-9 rounded-xl bg-white text-[#01A684] flex items-center justify-center shadow-2xs shrink-0 mt-0.5">
                    <GitBranch size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <strong className="text-xs font-extrabold text-[#181b2b] block">
                      Informasi Cabang
                    </strong>
                    <span className="text-[9px] font-bold text-amber-600 block mt-0.5">
                      Tahap Pengembangan
                    </span>
                    <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                      Buka cabang baru &amp; kelola daftar cabang outlet.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openMenuTool('ewallet')}
                  className="w-full p-3 rounded-2xl bg-[#F8F9FB] hover:bg-emerald-50/70 border border-gray-100 text-left cursor-pointer transition-all flex items-start gap-3"
                >
                  <div className="w-9 h-9 rounded-xl bg-white text-[#01A684] flex items-center justify-center shadow-2xs shrink-0 mt-0.5">
                    <WalletCards size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <strong className="text-xs font-extrabold text-[#181b2b] block">
                      Dompet Digital
                    </strong>
                    <span className="text-[9px] font-bold text-amber-600 block mt-0.5">
                      Dalam Proses Pengembangan
                    </span>
                    <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                      Izin konektivitas DANA, GoPay &amp; QRIS kasir.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openMenuTool('about')}
                  className="w-full p-3 rounded-2xl bg-[#F8F9FB] hover:bg-emerald-50/70 border border-gray-100 text-left cursor-pointer transition-all flex items-start gap-3"
                >
                  <div className="w-9 h-9 rounded-xl bg-white text-[#01A684] flex items-center justify-center shadow-2xs shrink-0 mt-0.5">
                    <Info size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <strong className="text-xs font-extrabold text-[#181b2b] block">
                      Tentang
                    </strong>
                    <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                      Tujuan aplikasi, syarat &amp; ketentuan, serta kontak developer.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <div className="mt-4 shrink-0 space-y-2">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-3 rounded-xl bg-rose-50 text-rose-700 font-bold text-xs border border-rose-200 cursor-pointer flex items-center justify-center gap-2"
              >
                <LogOut size={15} /> Keluar Akun
              </button>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                className="w-full py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs border-0 cursor-pointer"
              >
                Tutup Menu
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setIsDrawerOpen(false)} />
        </div>
      )}

      {activeToolModal === 'cashflow' && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl border border-gray-100 space-y-4 my-auto max-h-[90dvh] overflow-y-auto pb-8 text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase text-[#01A684] block">
                  INTEGRASI TABEL TRANSACTIONS
                </span>
                <h3 className="text-sm font-black text-[#181b2b]">
                  Pemasukan / Pengeluaran Manual
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveToolModal(null)}
                className="w-8 h-8 rounded-full bg-gray-100 text-gray-700 flex items-center justify-center border-0 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {cfMessage && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-xs">
                {cfMessage}
              </div>
            )}

            <form onSubmit={handleSaveCashflow} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {['Masuk', 'Keluar'].map((tipe) => (
                  <button
                    key={tipe}
                    type="button"
                    onClick={() => setCfForm((prev) => ({ ...prev, type: tipe }))}
                    className={`py-2.5 rounded-xl font-bold text-xs cursor-pointer border transition-all ${
                      cfForm.type === tipe
                        ? tipe === 'Masuk'
                          ? 'bg-[#01A684] text-white border-[#01A684]'
                          : 'bg-amber-700 text-white border-amber-700'
                        : 'bg-[#F8F9FB] text-gray-600 border-gray-200'
                    }`}
                  >
                    {tipe === 'Masuk' ? 'Masuk (Pemasukan)' : 'Keluar (Pengeluaran)'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Kategori
                  </label>
                  <select
                    value={cfForm.category}
                    onChange={(e) => setCfForm((prev) => ({ ...prev, category: e.target.value }))}
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                  >
                    <option value="Operasional">Operasional</option>
                    <option value="Belanja Bahan / Modal">Belanja Bahan / Modal</option>
                    <option value="Penyesuaian Kas">Penyesuaian Kas</option>
                    <option value="Modal Tambahan">Modal Tambahan</option>
                    <option value="Lain-lain">Lain-lain</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Metode / Akun
                  </label>
                  <select
                    value={cfForm.paymentMethod}
                    onChange={(e) =>
                      setCfForm((prev) => ({ ...prev, paymentMethod: e.target.value }))
                    }
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                  >
                    <option value="Tunai">Tunai</option>
                    <option value="Bank">Bank</option>
                    <option value="QRIS">QRIS</option>
                    <option value="E-Wallet">E-Wallet</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    NOMINAL (RP) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={cfForm.amount}
                    onChange={(e) =>
                      setCfForm((prev) => ({ ...prev, amount: formatRupiahInput(e.target.value) }))
                    }
                    placeholder="Contoh: 100.000"
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none tabular-nums"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    TANGGAL
                  </label>
                  <input
                    type="date"
                    value={cfForm.txDate}
                    onChange={(e) => setCfForm((prev) => ({ ...prev, txDate: e.target.value }))}
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  HPP / MODAL (OPSIONAL)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cfForm.hppAmount}
                  onChange={(e) =>
                    setCfForm((prev) => ({ ...prev, hppAmount: formatRupiahInput(e.target.value) }))
                  }
                  placeholder="Opsional (default mengikuti nominal bila Keluar)"
                  className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  CATATAN
                </label>
                <input
                  type="text"
                  value={cfForm.notes}
                  onChange={(e) => setCfForm((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Keterangan penyesuaian / transaksi"
                  className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2 sticky bottom-0 bg-white py-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setActiveToolModal(null)}
                  className="flex-1 py-3 rounded-xl border border-gray-200 text-gray-700 font-bold cursor-pointer bg-white"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={savingCf}
                  className="flex-1 py-3 rounded-xl bg-[#01A684] hover:bg-[#019274] text-white font-bold border-0 cursor-pointer disabled:opacity-60"
                >
                  {savingCf ? 'Menyimpan...' : 'Simpan Transaksi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeToolModal === 'branches' && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl border border-gray-100 space-y-4 my-auto max-h-[90dvh] overflow-y-auto pb-8 text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Building2 size={18} className="text-[#01A684]" />
                <div>
                  <h3 className="text-sm font-black text-[#181b2b]">Informasi Cabang</h3>
                  <span className="text-[10px] font-bold text-amber-600">
                    Tahap Pengembangan
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveToolModal(null)}
                className="w-8 h-8 rounded-full bg-gray-100 text-gray-700 flex items-center justify-center border-0 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-start gap-2.5">
              <Clock size={16} className="shrink-0 mt-0.5 text-amber-600" />
              <p className="leading-relaxed">
                Fitur pembukaan &amp; pengelolaan cabang saat ini masih dalam{' '}
                <strong>Tahap Pengembangan</strong>.
              </p>
            </div>

            {branchNotice && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
                {branchNotice}
              </div>
            )}

            <form
              onSubmit={handleAddBranch}
              className="space-y-2.5 bg-[#F8F9FB] p-3.5 rounded-2xl border border-gray-100"
            >
              <strong className="text-xs font-extrabold text-[#181b2b] block">
                Buka Cabang Baru
              </strong>
              <input
                type="text"
                value={newBranch.name}
                onChange={(e) => setNewBranch((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Nama cabang baru"
                className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                required
              />
              <input
                type="text"
                value={newBranch.address}
                onChange={(e) => setNewBranch((prev) => ({ ...prev, address: e.target.value }))}
                placeholder="Alamat cabang"
                className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
              />
              <input
                type="text"
                value={newBranch.manager}
                onChange={(e) => setNewBranch((prev) => ({ ...prev, manager: e.target.value }))}
                placeholder="Penanggung jawab cabang (opsional)"
                className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
              />
              <button
                type="submit"
                disabled={savingBranch}
                className="w-full py-3 rounded-xl bg-[#181b2b] text-white font-bold border-0 cursor-pointer disabled:opacity-60"
              >
                {savingBranch ? 'Menyimpan...' : '+ Simpan Cabang'}
              </button>
            </form>

            <div className="space-y-2">
              <span className="text-[10px] font-bold uppercase text-gray-500 block">
                Daftar Cabang ({branches.length})
              </span>
              {branches.map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-2xl bg-white border border-gray-200/80 flex items-start justify-between gap-2"
                >
                  <div>
                    <strong className="text-xs font-extrabold text-[#181b2b] block">{b.name}</strong>
                    <p className="text-[11px] text-gray-500">{b.address}</p>
                    {b.manager && (
                      <span className="text-[10px] text-gray-400 block mt-0.5">
                        PIC: {b.manager}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                    Tahap Pengembangan
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeToolModal === 'ewallet' && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl border border-gray-100 space-y-4 my-auto max-h-[90dvh] overflow-y-auto pb-8 text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone size={18} className="text-[#01A684]" />
                <div>
                  <h3 className="text-sm font-black text-[#181b2b]">Dompet Digital</h3>
                  <span className="text-[10px] font-bold text-amber-600">
                    Dalam Proses Pengembangan
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveToolModal(null)}
                className="w-8 h-8 rounded-full bg-gray-100 text-gray-700 flex items-center justify-center border-0 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 leading-relaxed">
              Atur izin konektivitas untuk <strong>DANA</strong>, <strong>GoPay</strong>, dan{' '}
              <strong>QRIS</strong> agar transaksi kasir QRIS maupun tagihan keluar terhubung ke
              dompet digital. Fitur ini masih <strong>Dalam Proses Pengembangan</strong>.
            </div>

            {ewalletNotice && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                {ewalletNotice}
              </div>
            )}

            <div className="space-y-3">
              {ewallets.map((ew) => (
                <div
                  key={ew.id}
                  className="p-3.5 rounded-2xl bg-[#F8F9FB] border border-gray-200/80 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <strong className="text-xs font-black text-[#181b2b]">{ew.name}</strong>
                      <span className="text-[10px] text-amber-600 font-bold block">
                        Dalam Proses Pengembangan
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleEwallet(ew.id, 'connected')}
                      className={`px-3 py-2 rounded-xl text-[11px] font-bold border-0 cursor-pointer transition-colors ${
                        ew.connected
                          ? 'bg-[#01A684] text-white'
                          : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                      }`}
                    >
                      {ew.connected ? 'Izin Konektivitas Aktif' : 'Beri Izin Konektivitas'}
                    </button>
                  </div>

                  <input
                    type="text"
                    value={ew.accountId}
                    onChange={(e) => handleEwalletAccountChange(ew.id, e.target.value)}
                    placeholder={`ID / No. Akun / Merchant ${ew.name} (opsional)`}
                    className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#181b2b] outline-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-gray-600">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ew.autoQris}
                        onChange={() => handleToggleEwallet(ew.id, 'autoQris')}
                      />
                      <span>Kasir QRIS masuk ke dompet digital</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ew.autoSettlement}
                        onChange={() => handleToggleEwallet(ew.id, 'autoSettlement')}
                      />
                      <span>Tagihan keluar terhubung</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeToolModal === 'about' && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl border border-gray-100 space-y-4 my-auto max-h-[90dvh] overflow-y-auto pb-8 text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Info size={18} className="text-[#01A684]" />
                <h3 className="text-sm font-black text-[#181b2b]">Tentang Hisaba POS</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveToolModal(null)}
                className="w-8 h-8 rounded-full bg-gray-100 text-gray-700 flex items-center justify-center border-0 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 leading-relaxed text-gray-700">
              <div className="p-3.5 rounded-2xl bg-[#F8F9FB] border border-gray-100 space-y-1">
                <strong className="text-xs font-extrabold text-[#181b2b] flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-[#01A684]" /> Tujuan Aplikasi
                </strong>
                <p>
                  <strong>Hisaba POS</strong> dibuat untuk membantu pengelolaan operasional
                  usaha—mencakup transaksi penjualan/pengeluaran, stok produk &amp; bahan baku,
                  estimasi pengeluaran &amp; komisi staf, hingga pemantauan laporan keuangan.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F8F9FB] border border-gray-100 space-y-1">
                <strong className="text-xs font-extrabold text-[#181b2b] flex items-center gap-1.5">
                  <FileCheck2 size={14} className="text-indigo-600" /> Syarat &amp; Ketentuan
                </strong>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-gray-600">
                  <li>
                    Data keuangan dan stok mengikuti input transaksi serta pengaturan pada masing-masing
                    role pengguna.
                  </li>
                  <li>
                    Fitur dalam tahap/proses pengembangan dapat mengalami penyesuaian alur maupun
                    tampilan pada pembaruan berikutnya.
                  </li>
                  <li>
                    Pengguna menjaga keamanan kredensial akun serta ketepatan pencatatan operasional
                    outlet.
                  </li>
                </ul>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F8F9FB] border border-gray-100 space-y-1">
                <strong className="text-xs font-extrabold text-[#181b2b] flex items-center gap-1.5">
                  <Mail size={14} className="text-[#01A684]" /> Informasi Developer &amp; Kontak
                </strong>
                <p className="text-[11px] text-gray-600">
                  Developer: <strong>Tim Pengembang Hisaba POS</strong>
                  <br />
                  Kontak &amp; Dukungan: Hubungi administrator/pengembang aplikasi melalui kanal
                  resmi dukungan outlet.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveToolModal(null)}
              className="w-full py-3 rounded-xl bg-[#181b2b] text-white font-bold border-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      <OwnerBottomNav />
    </div>
  );
}
