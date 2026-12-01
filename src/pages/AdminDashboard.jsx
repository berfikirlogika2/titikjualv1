import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  RefreshCw,
  LogOut,
  Coffee,
  Package,
  Tag,
  Receipt,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Unlock,
  Layers,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import AdminBottomNav from './AdminBottomNav';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [adminProfile, setAdminProfile] = useState({
    name: localStorage.getItem('nama_lengkap') || 'Admin Outlet',
    initials: 'AD',
    ownerId: localStorage.getItem('owner_id') || 'toko_123',
  });

  const [stats, setStats] = useState({
    totalProduk: 0,
    totalBahan: 0,
    totalDiskonAktif: 0,
    transaksiHariIni: 0,
    shiftAktifCount: 0,
    produkMenipis: [],
    bahanKritis: [],
    recentShifts: [],
  });

  const getInitials = (name) => {
    if (!name) return 'AD';
    const parts = name.trim().split(' ');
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
        .select('owner_id, full_name')
        .eq('id', session.user.id)
        .maybeSingle();

      if (prof?.owner_id) {
        localStorage.setItem('owner_id', prof.owner_id);
        return prof.owner_id;
      }
    }
    return 'toko_123';
  };

  const loadAdminOverview = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    try {
      const currentOwnerId = await getActiveOwnerId();
      const storedName = localStorage.getItem('nama_lengkap') || 'Admin Outlet';

      setAdminProfile({
        name: storedName,
        initials: getInitials(storedName),
        ownerId: currentOwnerId,
      });

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const [
        { data: prodData },
        { data: bahanData },
        { data: diskonData },
        { count: txTodayCount },
        { data: shiftData },
      ] = await Promise.all([
        supabase.from('products').select('id, nama, name, stok_manual, stok, stok_min, satuan, tipe_stok').eq('owner_id', currentOwnerId),
        supabase.from('ingredients').select('id, nama, stok, limit_min, satuan').eq('owner_id', currentOwnerId),
        supabase.from('discounts').select('id, status').eq('owner_id', currentOwnerId),
        supabase
          .from('transactions')
          .select('*', { count: 'exact', head: true })
          .eq('owner_id', currentOwnerId)
          .gte('created_at', todayStart.toISOString()),
        supabase
          .from('cashier_shifts')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('opened_at', { ascending: false })
          .limit(5),
      ]);

      const prods = prodData || [];
      const bahans = bahanData || [];
      const diskons = diskonData || [];
      const shifts = shiftData || [];

      const lowProds = prods.filter((p) => {
        if ((p.tipe_stok || 'manual') !== 'manual') return false;
        const stokVal = Number(p.stok_manual ?? p.stok ?? 0);
        const minVal = Number(p.stok_min ?? 5);
        return stokVal <= minVal;
      });

      const lowBahans = bahans.filter((b) => {
        const stokVal = Number(b.stok ?? 0);
        const minVal = b.limit_min !== null && b.limit_min !== undefined ? Number(b.limit_min) : 5;
        return stokVal <= minVal;
      });

      const activeDisc = diskons.filter((d) => d.status === 'aktif').length;
      const openShifts = shifts.filter((s) => s.status === 'OPEN').length;

      setStats({
        totalProduk: prods.length,
        totalBahan: bahans.length,
        totalDiskonAktif: activeDisc,
        transaksiHariIni: txTodayCount || 0,
        shiftAktifCount: openShifts,
        produkMenipis: lowProds,
        bahanKritis: lowBahans,
        recentShifts: shifts,
      });
    } catch (err) {
      console.error('Gagal memuat dashboard admin:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAdminOverview(false);
  }, []);

  const handleLogout = async () => {
    if (window.confirm('Yakin ingin keluar dari Panel Admin?')) {
      await supabase.auth.signOut();
      localStorage.clear();
      navigate('/login-form');
    }
  };

  const formatRp = (val) => Number(val || 0).toLocaleString('id-ID');

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased relative">
      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-12 lg:h-16 flex items-center justify-between relative max-w-md md:max-w-3xl lg:max-w-7xl mx-auto">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-emerald-100 border border-emerald-200 text-[#01a684] font-bold flex items-center justify-center text-xs shadow-2xs">
              {adminProfile.initials}
            </div>
            <div>
              <h1 className="text-[11px] lg:text-xs font-bold text-[#181b2b] leading-tight">
                Halo, {adminProfile.name}
              </h1>
              <p className="text-[8px] lg:text-[9px] text-[#86899B] font-medium">
                Admin Operasional • {adminProfile.ownerId}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadAdminOverview(true)}
              className="w-9 h-9 flex items-center justify-center rounded-full bg-white hover:bg-slate-100 text-[#01a684] transition-colors cursor-pointer border-0"
              title="Refresh Data"
            >
              <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="md:hidden w-9 h-9 flex items-center justify-center rounded-full bg-rose-50 text-rose-600 transition-colors cursor-pointer border-0"
              title="Keluar"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="p-3 lg:p-8 max-w-md md:max-w-3xl lg:max-w-7xl mx-auto flex flex-col lg:grid lg:grid-cols-12 gap-3 lg:gap-6 items-start">
        {/* KOLOM KIRI */}
        <div className="lg:col-span-7 flex flex-col gap-3 lg:gap-5 w-full">
          {/* HERO BANNER */}
          <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-4 lg:p-7 shadow-md relative overflow-hidden flex flex-col gap-2">
            <span className="text-[9px] lg:text-xs font-bold text-emerald-300 uppercase tracking-widest flex items-center gap-1.5">
              <ShieldCheck size={13} /> KENDALI OPERASIONAL HARIAN
            </span>
            <h2 className="text-base lg:text-2xl font-black tracking-tight">Ringkasan Operasional Outlet</h2>
            <p className="text-[10px] lg:text-xs text-slate-300 leading-relaxed max-w-xl">
              Pantau ketersediaan stok produk, bahan baku gudang, promo kasir aktif, dan status buka/tutup shift harian.
            </p>
          </div>

          {/* 4 KPI OPERASIONAL (TANPA GAJI / LABA SENSITIF) */}
          <div className="grid grid-cols-2 gap-2.5 lg:gap-3">
            <div
              onClick={() => navigate('/admin/produk')}
              className="bg-white/85 backdrop-blur-md rounded-2xl border border-white/90 p-3.5 shadow-2xs cursor-pointer hover:border-[#01a684] transition-all"
            >
              <span className="text-[9px] lg:text-[10px] font-bold text-[#86899B] uppercase tracking-wider">
                TRANSAKSI HARI INI
              </span>
              <div className="text-xl lg:text-2xl font-black text-[#01a684] mt-1 tabular-nums">
                {loading ? '...' : stats.transaksiHariIni}
              </div>
              <span className="text-[9px] text-slate-500 font-medium block mt-1">
                {stats.shiftAktifCount} Shift kasir sedang aktif
              </span>
            </div>

            <div
              onClick={() => navigate('/admin/bahan')}
              className="bg-white/85 backdrop-blur-md rounded-2xl border border-white/90 p-3.5 shadow-2xs cursor-pointer hover:border-rose-400 transition-all"
            >
              <span className="text-[9px] lg:text-[10px] font-bold text-rose-600 uppercase tracking-wider">
                PERINGATAN STOK
              </span>
              <div className="text-xl lg:text-2xl font-black text-rose-600 mt-1 tabular-nums">
                {loading ? '...' : stats.produkMenipis.length + stats.bahanKritis.length}
              </div>
              <span className="text-[9px] text-slate-500 font-medium block mt-1">
                {stats.produkMenipis.length} produk &amp; {stats.bahanKritis.length} bahan kritis
              </span>
            </div>
          </div>

          {/* DAFTAR PERINGATAN STOK KRITIS */}
          <div className="bg-white/85 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white/90 p-4 lg:p-5 shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b] flex items-center gap-1.5">
                <AlertTriangle size={14} className="text-amber-500" /> Item Perlu Restock Segera
              </h3>
              <button
                type="button"
                onClick={() => navigate('/admin/bahan')}
                className="text-[10px] font-bold text-[#01a684] bg-transparent border-0 cursor-pointer hover:underline"
              >
                Kelola Gudang
              </button>
            </div>

            {loading ? (
              <p className="text-xs text-[#86899B] py-4 text-center">Memeriksa stok...</p>
            ) : stats.produkMenipis.length === 0 && stats.bahanKritis.length === 0 ? (
              <div className="p-3.5 rounded-2xl bg-emerald-50 text-[#01a684] text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 size={16} /> Semua stok produk dan bahan baku dalam kondisi aman.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {stats.produkMenipis.slice(0, 4).map((p) => (
                  <div
                    key={p.id}
                    className="flex justify-between items-center p-2.5 rounded-xl bg-amber-50/80 border border-amber-100 text-xs"
                  >
                    <span className="font-bold text-[#181b2b]">[Produk] {p.nama || p.name}</span>
                    <span className="font-black text-amber-700">
                      Sisa {p.stok_manual ?? p.stok ?? 0} {p.satuan || 'Pcs'}
                    </span>
                  </div>
                ))}
                {stats.bahanKritis.slice(0, 4).map((b) => (
                  <div
                    key={b.id}
                    className="flex justify-between items-center p-2.5 rounded-xl bg-rose-50/80 border border-rose-100 text-xs"
                  >
                    <span className="font-bold text-[#181b2b]">[Bahan] {b.nama}</span>
                    <span className="font-black text-rose-600">
                      Sisa {b.stok} {b.satuan}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* KOLOM KANAN */}
        <div className="lg:col-span-5 flex flex-col gap-3 lg:gap-5 w-full">
          {/* HIGHLIGHT MODUL OPERASIONAL ADMIN */}
          <div className="bg-white/85 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white/90 p-4 lg:p-5 shadow-xs flex flex-col gap-2.5">
            <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b] flex items-center gap-1.5">
              <Layers size={14} className="text-[#01a684]" /> Pintasan Modul Admin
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
                    <strong className="text-xs text-[#181b2b]">{stats.totalProduk} Menu</strong>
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
                    <strong className="text-xs text-[#181b2b]">{stats.totalBahan} Item</strong>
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
                    <span className="text-[8px] text-[#86899B] font-bold block uppercase">Promo Aktif</span>
                    <strong className="text-xs text-[#181b2b]">{stats.totalDiskonAktif} Voucher</strong>
                  </div>
                </div>
                <ChevronRight size={14} className="text-slate-400" />
              </div>

              <div
                onClick={() => navigate('/admin/transaksi')}
                className="bg-[#F1F2F6] hover:bg-emerald-50 p-2.5 rounded-xl border border-[#E9EBED] cursor-pointer transition-all flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center">
                    <Receipt size={14} />
                  </div>
                  <div>
                    <span className="text-[8px] text-[#86899B] font-bold block uppercase">Transaksi</span>
                    <strong className="text-xs text-[#181b2b]">{stats.transaksiHariIni} Hari Ini</strong>
                  </div>
                </div>
                <ChevronRight size={14} className="text-slate-400" />
              </div>
            </div>
          </div>

          {/* STATUS SHIFT KASIR TERBARU */}
          <div className="bg-white/85 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white/90 p-4 lg:p-5 shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b] flex items-center gap-1.5">
                <Clock size={14} className="text-[#01a684]" /> Aktivitas Shift Kasir
              </h3>
              <button
                type="button"
                onClick={() => navigate('/admin/transaksi')}
                className="text-[10px] font-bold text-[#01a684] bg-transparent border-0 cursor-pointer hover:underline"
              >
                Semua
              </button>
            </div>

            {stats.recentShifts.length === 0 ? (
              <p className="text-xs text-[#86899B] py-4 text-center">Belum ada riwayat shift kasir.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {stats.recentShifts.map((s) => (
                  <div
                    key={s.id}
                    className="flex justify-between items-center p-2.5 rounded-xl bg-[#F1F2F6] border border-[#E9EBED] text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                          s.status === 'OPEN' ? 'bg-emerald-100 text-[#01a684]' : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {s.status === 'OPEN' ? <Unlock size={13} /> : <Lock size={13} />}
                      </div>
                      <div>
                        <p className="font-bold text-[#181b2b]">{s.cashier_name || 'Kasir'}</p>
                        <p className="text-[9px] text-[#86899B]">Modal Laci: Rp {formatRp(s.opening_balance)}</p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                        s.status === 'OPEN' ? 'bg-emerald-100 text-[#01a684]' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      <AdminBottomNav />
    </div>
  );
}