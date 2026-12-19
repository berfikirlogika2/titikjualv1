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
  Wrench,
  ReceiptText,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import AdminBottomNav from './AdminBottomNav';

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

const getInitials = (name) => {
  if (!name) return 'AD';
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

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState('Bulan');
  const [loading, setLoading] = useState(true);
  const [maintenanceEstimate, setMaintenanceEstimate] = useState(0);

  const [adminProfile, setAdminProfile] = useState({
    name: 'Admin Outlet',
    initials: 'AD',
  });

  const [dashboardData, setDashboardData] = useState({
    omzet: 0,
    pemasukan: 0,
    pengeluaran: 0,
    saldo: 0,
    totalProduk: 0,
    totalBahan: 0,
    totalDiskon: 0,
    totalStaf: 0,
    totalTransaksi: 0,
  });

  const resolveAdminIdentity = async (currentOwnerId) => {
    const storedRole = String(localStorage.getItem('user_role') || '').toLowerCase();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.user) {
      const { data: currentProf } = await supabase
        .from('profiles')
        .select('full_name, username, role')
        .eq('id', session.user.id)
        .maybeSingle();

      if (String(currentProf?.role || '').toLowerCase() === 'admin') {
        return currentProf.full_name || currentProf.username || 'Admin Outlet';
      }
    }

    if (storedRole === 'admin' && localStorage.getItem('nama_lengkap')) {
      return localStorage.getItem('nama_lengkap');
    }

    const { data: adminProf } = await supabase
      .from('profiles')
      .select('full_name, username')
      .eq('owner_id', currentOwnerId)
      .ilike('role', 'admin')
      .limit(1)
      .maybeSingle();

    if (adminProf?.full_name || adminProf?.username) {
      return adminProf.full_name || adminProf.username;
    }

    return localStorage.getItem(`admin_name_${currentOwnerId}`) || 'Admin Outlet';
  };

  const loadDashboardAll = useCallback(async () => {
    setLoading(true);
    try {
      const currentOwnerId = await getActiveOwnerId();
      const resolvedAdminName = await resolveAdminIdentity(currentOwnerId);
      localStorage.setItem(`admin_name_${currentOwnerId}`, resolvedAdminName);

      setAdminProfile({
        name: resolvedAdminName,
        initials: getInitials(resolvedAdminName),
      });

      const now = new Date();
      let txQuery = supabase
        .from('transactions')
        .select('total_amount, total_pay, type, notes, created_at')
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

      const [
        { data: txs },
        { data: payoutsInPeriod },
        { data: estData },
        { count: prodCount },
        { count: bahanCount },
        { count: diskonCount },
        { count: stafCount },
      ] = await Promise.all([
        txQuery,
        payoutQuery,
        supabase
          .from('monthly_expense_estimates')
          .select('maintenance')
          .eq('owner_id', currentOwnerId)
          .maybeSingle(),
        supabase.from('products').select('*', { count: 'exact', head: true }).eq('owner_id', currentOwnerId),
        supabase.from('ingredients').select('*', { count: 'exact', head: true }).eq('owner_id', currentOwnerId),
        supabase.from('discounts').select('*', { count: 'exact', head: true }).eq('owner_id', currentOwnerId),
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('owner_id', currentOwnerId),
      ]);

      let totalOmzet = 0;
      let totalKeluarDariTx = 0;
      let komisiDariTx = 0;
      let countTrx = 0;

      (txs || []).forEach((curr) => {
        const amount = Number(curr.total_pay ?? curr.total_amount ?? 0);
        const type = String(curr.type || 'Masuk').toLowerCase();
        const notesLower = String(curr.notes || '').toLowerCase();

        if (type === 'masuk') {
          totalOmzet += amount;
          countTrx++;
        } else if (type === 'keluar' || type === 'pengeluaran' || type === 'expense') {
          totalKeluarDariTx += amount;
          if (notesLower.includes('komisi')) {
            komisiDariTx += amount;
          }
        }
      });

      const komisiDariPayouts = (payoutsInPeriod || []).reduce(
        (sum, p) => sum + Number(p.amount || 0),
        0
      );
      const extraPayoutNotInTx = Math.max(0, komisiDariPayouts - komisiDariTx);
      const effectiveKeluar = totalKeluarDariTx + extraPayoutNotInTx;

      setMaintenanceEstimate(Number(estData?.maintenance || 0));

      setDashboardData({
        omzet: totalOmzet,
        pemasukan: totalOmzet,
        pengeluaran: effectiveKeluar,
        saldo: totalOmzet - effectiveKeluar,
        totalProduk: prodCount || 0,
        totalBahan: bahanCount || 0,
        totalDiskon: diskonCount || 0,
        totalStaf: stafCount || 0,
        totalTransaksi: countTrx,
      });
    } catch (err) {
      console.error('Gagal memuat dashboard admin:', err.message);
    } finally {
      setLoading(false);
    }
  }, [activeFilter]);

  useEffect(() => {
    // Supabase fetches update view state after the network requests complete.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDashboardAll();
  }, [loadDashboardAll]);

  return (
    <div className="bg-[#F1F2F6] min-h-dvh text-[#181b2b] pb-[calc(env(safe-area-inset-bottom)+144px)] lg:pb-12 font-sans antialiased relative">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-12 lg:h-16 flex items-center justify-between relative max-w-md md:max-w-3xl lg:max-w-7xl mx-auto">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              className="w-8 h-8 lg:w-9 lg:h-9 flex items-center justify-center text-[#181b2b] hover:bg-slate-200/60 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-indigo-100 border border-indigo-200 text-indigo-700 font-bold flex items-center justify-center text-xs shadow-2xs">
                {adminProfile.initials}
              </div>
              <div>
                <h1 className="text-[11px] lg:text-xs font-bold text-[#181b2b] leading-tight">
                  Halo, {adminProfile.name}
                </h1>
                <p className="text-[8px] lg:text-[9px] text-[#86899B] font-medium">Admin Operasional</p>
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
              className="w-9 h-9 flex items-center justify-center rounded-full bg-white text-[#181b2b] border-0"
            >
              <Bell size={16} />
            </button>
          </div>
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-md md:max-w-3xl lg:max-w-7xl mx-auto flex flex-col lg:grid lg:grid-cols-12 gap-3 lg:gap-6 items-start">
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
                  <linearGradient id="adminChartGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#01a684" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#01a684" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path
                  d="M 0 70 Q 50 50, 100 80 T 200 30 T 300 10 L 300 100 L 0 100 Z"
                  fill="url(#adminChartGradient)"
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
                <span className="text-[9px] lg:text-[10px] font-bold text-[#01a684] uppercase tracking-wider">
                  PEMASUKAN
                </span>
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
                <span className="text-[9px] lg:text-[10px] font-bold text-amber-800 uppercase tracking-wider">
                  PENGELUARAN
                </span>
                <div className="w-5 h-5 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                  <ArrowUpRight size={12} />
                </div>
              </div>
              <div>
                <div className="text-base lg:text-xl font-black text-[#181b2b] tabular-nums">
                  {loading ? '...' : `Rp ${formatRp(dashboardData.pengeluaran)}`}
                </div>
                <span className="text-[9px] text-amber-800 font-semibold block mt-1">
                  Pengeluaran Tercatat
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white/85 backdrop-blur-md rounded-2xl lg:rounded-3xl p-4 lg:p-5 border border-white/90 shadow-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Wrench size={20} />
              </div>
              <div>
                <span className="text-[9px] lg:text-[10px] font-bold uppercase tracking-wider text-[#86899B] block">
                  ESTIMASI PENGELUARAN MAINTENANCE (BULANAN)
                </span>
                <h3 className="text-lg lg:text-2xl font-black text-[#181b2b] tabular-nums mt-0.5">
                  {loading ? '...' : `Rp ${formatRp(maintenanceEstimate)}`}
                </h3>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Alokasi anggaran perawatan &amp; servis peralatan outlet
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-3 lg:gap-5 w-full">
          <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-4 lg:p-6 shadow-md relative overflow-hidden flex items-center">
            <div className="relative z-10 w-full flex justify-between items-start">
              <div>
                <span className="text-[9px] lg:text-[10px] font-bold text-slate-300 uppercase tracking-widest flex items-center gap-1.5">
                  <Wallet size={12} className="text-[#01a684]" /> SALDO KAS OPERASIONAL
                </span>
                <div className="flex items-baseline gap-2 mt-1">
                  <h3 className="text-xl lg:text-2xl font-black tabular-nums tracking-tight">
                    {loading ? '...' : `Rp ${formatRp(dashboardData.saldo)}`}
                  </h3>
                  <span className="text-[9px] font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-400/30">
                    Terpantau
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
                onClick={() => navigate('/admin/produk')}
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
                onClick={() => navigate('/admin/bahan')}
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
                onClick={() => navigate('/admin/diskon')}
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
                onClick={() => navigate('/admin/staf')}
                className="bg-[#F1F2F6] hover:bg-emerald-50 p-2.5 rounded-xl border border-[#E9EBED] cursor-pointer transition-all flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center">
                    <Users size={14} />
                  </div>
                  <div>
                    <span className="text-[8px] text-[#86899B] font-bold block uppercase">Karyawan</span>
                    <strong className="text-xs text-[#181b2b]">{dashboardData.totalStaf} Orang</strong>
                  </div>
                </div>
                <ChevronRight size={14} className="text-slate-400" />
              </div>
            </div>
          </div>

          <div
            onClick={() => navigate('/admin/transaksi')}
            className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white/90 p-4 lg:p-5 shadow-xs cursor-pointer hover:border-[#01a684] transition-all flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#01a684] flex items-center justify-center">
                <ReceiptText size={18} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-[#181b2b]">Monitor Transaksi Per Role</h4>
                <p className="text-[11px] text-gray-500">
                  Pantau arus masuk &amp; keluar dari Kasir, Admin, dan Owner
                </p>
              </div>
            </div>
            <ChevronRight size={16} className="text-gray-400" />
          </div>
        </div>
      </main>

      <AdminBottomNav />
    </div>
  );
}