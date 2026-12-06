import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  X,
  ArrowLeftRight,
  GitBranch,
  WalletCards,
  Info,
  TrendingUp,
  Coins,
  Plus,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Building2,
  Smartphone,
  Mail,
  FileCheck2,
  LogOut,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import OwnerBottomNav from './OwnerBottomNav';
import { supabase } from '../supabaseClient';

const formatRupiah = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return Math.round(num).toLocaleString('id-ID');
};

export default function OwnerDashboardPage() {
  const navigate = useNavigate();

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activeToolModal, setActiveToolModal] = useState(null); // 'cashflow' | 'branches' | 'ewallet' | 'about' | null

  const [ownerName, setOwnerName] = useState(localStorage.getItem('nama_lengkap') || 'Owner');
  const [storeName, setStoreName] = useState('Titik Jual POS');
  const [loadingStats, setLoadingStats] = useState(true);

  const [stats, setStats] = useState({
    omzetHariIni: 0,
    pengeluaranHariIni: 0,
    totalTransaksi: 0,
  });

  // State Pemasukan / Pengeluaran Manual Owner
  const [cfForm, setCfForm] = useState({
    type: 'Masuk', // 'Masuk' | 'Keluar'
    category: 'Operasional',
    amount: '',
    hppAmount: '',
    paymentMethod: 'Tunai',
    txDate: new Date().toISOString().split('T')[0],
    notes: '',
  });
  const [recentCashflow, setRecentCashflow] = useState([]);
  const [savingCf, setSavingCf] = useState(false);
  const [cfMessage, setCfMessage] = useState('');

  // State Informasi Cabang (Tahap Pengembangan)
  const [branches, setBranches] = useState([
    {
      id: 'cabang-utama',
      name: 'Outlet Pusat',
      address: 'Jl. Utama No. 1',
      status: 'Aktif',
      devNote: 'Outlet utama aktif',
    },
  ]);
  const [newBranch, setNewBranch] = useState({
    name: '',
    address: '',
    manager: '',
  });
  const [branchNotice, setBranchNotice] = useState('');

  // State Dompet Digital (DANA, GoPay, QRIS - Dalam Proses Pengembangan)
  const [ewallets, setEwallets] = useState([
    {
      id: 'dana',
      name: 'DANA',
      accountId: '',
      connected: false,
      autoQris: true,
      autoSettlement: true,
    },
    {
      id: 'gopay',
      name: 'GoPay',
      accountId: '',
      connected: false,
      autoQris: true,
      autoSettlement: true,
    },
    {
      id: 'qris',
      name: 'QRIS Merchant',
      accountId: '',
      connected: false,
      autoQris: true,
      autoSettlement: true,
    },
  ]);
  const [ewalletNotice, setEwalletNotice] = useState('');

  const getActiveOwnerId = async () => {
    const localId = localStorage.getItem('owner_id');
    if (localId && localId.trim() !== '') return localId.trim();

    try {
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
        if (prof?.full_name) setOwnerName(prof.full_name);
        if (prof?.owner_id) {
          localStorage.setItem('owner_id', prof.owner_id);
          return prof.owner_id;
        }
      }
    } catch {
      // Fallback aman
    }
    return 'toko_123';
  };

  const loadDashboardSummary = useCallback(async () => {
    setLoadingStats(true);
    try {
      const ownerId = await getActiveOwnerId();
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).toISOString();

      const [{ data: storeData }, { data: txAll }] = await Promise.all([
        supabase.from('store_settings').select('*').eq('owner_id', ownerId).maybeSingle(),
        supabase
          .from('transactions')
          .select('*')
          .eq('owner_id', ownerId)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      if (storeData?.store_name || storeData?.nama_toko) {
        setStoreName(storeData.store_name || storeData.nama_toko);
      }

      const list = Array.isArray(txAll) ? txAll : [];
      let omzetToday = 0;
      let keluarToday = 0;

      list.forEach((tx) => {
        const created = tx?.created_at ? new Date(tx.created_at).toISOString() : '';
        const isToday = created >= todayStart;
        const amt = Number(tx?.total_amount ?? tx?.total_pay ?? 0) || 0;
        const tipe = String(tx?.type || 'Masuk').toLowerCase();
        const isOut = tipe === 'keluar' || tipe === 'pengeluaran' || tipe === 'expense';

        if (isToday) {
          if (isOut) keluarToday += amt;
          else omzetToday += amt;
        }
      });

      setStats({
        omzetHariIni: omzetToday,
        pengeluaranHariIni: keluarToday,
        totalTransaksi: list.length,
      });

      setRecentCashflow(list.slice(0, 6));

      // Muat draf cabang & dompet digital dari localStorage jika ada
      const savedBranches = localStorage.getItem(`branches_${ownerId}`);
      if (savedBranches) {
        const parsed = JSON.parse(savedBranches);
        if (Array.isArray(parsed) && parsed.length > 0) setBranches(parsed);
      }

      const savedEwallets = localStorage.getItem(`ewallets_${ownerId}`);
      if (savedEwallets) {
        const parsedEw = JSON.parse(savedEwallets);
        if (Array.isArray(parsedEw) && parsedEw.length > 0) setEwallets(parsedEw);
      }
    } catch (err) {
      console.error('Gagal memuat ringkasan owner dashboard:', err?.message);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardSummary();
  }, [loadDashboardSummary]);

  const openMenuTool = (toolKey) => {
    setIsDrawerOpen(false);
    setCfMessage('');
    setBranchNotice('');
    setEwalletNotice('');
    setActiveToolModal(toolKey);
  };

  // Simpan Pemasukan / Pengeluaran terintegrasi ke tabel transactions
  const handleSaveCashflow = async (e) => {
    e.preventDefault();
    const numericAmount = Number(String(cfForm.amount).replace(/[^0-9]/g, ''));
    if (!numericAmount || numericAmount <= 0) {
      setCfMessage('Masukkan nominal transaksi yang valid.');
      return;
    }

    setSavingCf(true);
    setCfMessage('');
    try {
      const ownerId = await getActiveOwnerId();
      const numericHpp = Number(String(cfForm.hppAmount).replace(/[^0-9]/g, '')) || 0;
      const isoDate = cfForm.txDate
        ? new Date(`${cfForm.txDate}T${new Date().toTimeString().slice(0, 8)}`).toISOString()
        : new Date().toISOString();

      const payload = {
        owner_id: ownerId,
        type: cfForm.type, // 'Masuk' | 'Keluar'
        category: cfForm.category,
        total_amount: numericAmount,
        total_pay: numericAmount,
        hpp: cfForm.type === 'Keluar' ? (numericHpp > 0 ? numericHpp : numericAmount) : numericHpp,
        payment_method: cfForm.paymentMethod,
        cashier_name: ownerName,
        actor_name: ownerName,
        actor_role: 'OWNER',
        notes: cfForm.notes?.trim() || `${cfForm.type} Manual (${cfForm.category})`,
        created_at: isoDate,
      };

      const { error } = await supabase.from('transactions').insert([payload]);
      if (error) {
        // Fallback jika kolom hpp / category / actor_role belum ada di skema tabel transactions
        const { error: fallbackError } = await supabase.from('transactions').insert([
          {
            owner_id: ownerId,
            type: cfForm.type,
            total_amount: numericAmount,
            total_pay: numericAmount,
            payment_method: cfForm.paymentMethod,
            cashier_name: ownerName,
            notes: `[${cfForm.category}] ${cfForm.notes?.trim() || `${cfForm.type} Manual Owner`}${
              numericHpp > 0 ? ` | HPP: ${numericHpp}` : ''
            }`,
            created_at: isoDate,
          },
        ]);
        if (fallbackError) throw fallbackError;
      }

      setCfMessage(
        `Transaksi ${cfForm.type === 'Masuk' ? 'Pemasukan' : 'Pengeluaran'} sebesar Rp ${formatRupiah(
          numericAmount
        )} berhasil dicatat dan disinkronkan.`
      );
      setCfForm((prev) => ({
        ...prev,
        amount: '',
        hppAmount: '',
        notes: '',
      }));
      await loadDashboardSummary();
    } catch (err) {
      setCfMessage(`Gagal menyimpan transaksi: ${err?.message || 'Terjadi kesalahan'}`);
    } finally {
      setSavingCf(false);
    }
  };

  // Tambah cabang (status tahap pengembangan)
  const handleAddBranch = async (e) => {
    e.preventDefault();
    if (!newBranch.name.trim()) {
      setBranchNotice('Nama cabang wajib diisi.');
      return;
    }

    const ownerId = await getActiveOwnerId();
    const item = {
      id: `branch-${Date.now()}`,
      name: newBranch.name.trim(),
      address: newBranch.address.trim() || 'Alamat belum dilengkapi',
      manager: newBranch.manager.trim() || 'Belum ditugaskan',
      status: 'Tahap Pengembangan',
      devNote: 'Fitur manajemen cabang multi-outlet sedang dalam tahap pengembangan.',
    };

    const updated = [...branches, item];
    setBranches(updated);
    localStorage.setItem(`branches_${ownerId}`, JSON.stringify(updated));
    setNewBranch({ name: '', address: '', manager: '' });
    setBranchNotice(
      `Draf cabang "${item.name}" ditambahkan dengan status Tahap Pengembangan.`
    );
  };

  // Toggle konektivitas Dompet Digital (Dalam Proses Pengembangan)
  const handleToggleEwallet = async (id, field) => {
    const ownerId = await getActiveOwnerId();
    const updated = ewallets.map((item) => {
      if (item.id !== id) return item;
      return {
        ...item,
        [field]: !item[field],
      };
    });
    setEwallets(updated);
    localStorage.setItem(`ewallets_${ownerId}`, JSON.stringify(updated));
    setEwalletNotice(
      'Pengaturan konektivitas dompet digital tersimpan. Integrasi live QRIS & penarikan dana otomatis sedang dalam proses pengembangan.'
    );
  };

  const handleEwalletAccountChange = async (id, value) => {
    const ownerId = await getActiveOwnerId();
    const updated = ewallets.map((item) =>
      item.id === id ? { ...item, accountId: value } : item
    );
    setEwallets(updated);
    localStorage.setItem(`ewallets_${ownerId}`, JSON.stringify(updated));
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Abaikan
    }
    navigate('/login');
  };

  const quickNavCards = [
    { label: 'Laporan Keuangan', desc: 'Omzet, HPP, grafik & aset', path: '/owner/laporan' },
    { label: 'Manajemen Staf', desc: 'Komisi role, target & biodata', path: '/owner/staf' },
    { label: 'Produk & Resep', desc: 'Katalog, stok & HPP produk', path: '/owner/produk' },
    { label: 'Bahan Baku', desc: 'Stok gudang & harga beli', path: '/owner/bahan' },
    { label: 'Diskon & Promo', desc: 'Voucher & kuota kasir', path: '/owner/diskon' },
    { label: 'Pengaturan Toko', desc: 'Profil toko, pajak & sistem', path: '/owner/pengaturan' },
  ];

  const drawerExtraMenus = [
    {
      key: 'cashflow',
      label: 'Pemasukan / Pengeluaran',
      badge: 'Terintegrasi',
      desc: 'Catat uang masuk/keluar manual & sinkron ke laporan',
      icon: ArrowLeftRight,
    },
    {
      key: 'branches',
      label: 'Informasi Cabang',
      badge: 'Tahap Pengembangan',
      desc: 'Buka cabang baru & kelola multi-outlet',
      icon: GitBranch,
    },
    {
      key: 'ewallet',
      label: 'Dompet Digital',
      badge: 'Proses Pengembangan',
      desc: 'Konektivitas DANA, GoPay & QRIS kasir',
      icon: WalletCards,
    },
    {
      key: 'about',
      label: 'Tentang',
      badge: 'Info & S&K',
      desc: 'Tujuan aplikasi, syarat & ketentuan, kontak',
      icon: Info,
    },
  ];

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased relative">
      {/* HEADER DENGAN GARIS 3 */}
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/60 px-3 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-md md:max-w-3xl lg:max-w-7xl mx-auto">
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            aria-label="Buka Menu Tambahan"
            className="w-9 h-9 rounded-xl bg-white hover:bg-slate-100 text-[#181b2b] flex items-center justify-center shadow-2xs border border-gray-200/70 cursor-pointer transition-colors"
          >
            <Menu size={18} />
          </button>

          <div className="text-center">
            <h1 className="text-xs lg:text-sm font-black uppercase tracking-wider text-[#181b2b]">
              Dashboard Owner
            </h1>
            <p className="text-[10px] text-gray-500 font-semibold truncate max-w-[200px]">
              {storeName} • {ownerName}
            </p>
          </div>

          <button
            type="button"
            onClick={loadDashboardSummary}
            aria-label="Refresh Ringkasan"
            className="w-9 h-9 rounded-xl bg-white hover:bg-emerald-50 text-[#01A684] flex items-center justify-center shadow-2xs border border-gray-200/70 cursor-pointer transition-colors"
          >
            <RefreshCw size={15} className={loadingStats ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>

      {/* KONTEN UTAMA OWNER DASHBOARD */}
      <main className="p-3 lg:p-8 max-w-md md:max-w-3xl lg:max-w-7xl mx-auto flex flex-col gap-4 lg:gap-6">
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-3xl p-5 lg:p-7 shadow-md flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                RINGKASAN OPERASIONAL HARI INI
              </span>
              <h2 className="text-2xl lg:text-3xl font-black mt-1 tabular-nums">
                {loadingStats ? 'Memuat...' : `Rp ${formatRupiah(stats.omzetHariIni)}`}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Omzet masuk hari ini • {stats.totalTransaksi} riwayat transaksi tercatat
              </p>
            </div>
            <button
              type="button"
              onClick={() => openMenuTool('cashflow')}
              className="px-3 py-2 rounded-xl bg-[#01A684] hover:bg-[#019274] text-white text-xs font-bold border-0 cursor-pointer flex items-center gap-1.5 shrink-0 shadow-sm"
            >
              <Plus size={14} /> Masuk / Keluar
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10 text-xs">
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-bold block">
                Pengeluaran Hari Ini
              </span>
              <strong className="text-sm font-extrabold text-rose-300 tabular-nums">
                Rp {formatRupiah(stats.pengeluaranHariIni)}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-bold block">
                Akses Menu Garis 3
              </span>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(true)}
                className="text-xs font-bold text-emerald-300 hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                Kas, Cabang, E-Wallet &amp; Tentang &gt;
              </button>
            </div>
          </div>
        </div>

        {/* SHORTCUT MENU TAMBAHAN (GARIS 3) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {drawerExtraMenus.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => openMenuTool(m.key)}
                className="bg-white hover:bg-emerald-50/40 rounded-2xl p-3.5 border border-gray-100 shadow-2xs text-left cursor-pointer transition-all flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#01A684] flex items-center justify-center shrink-0">
                    <Icon size={16} />
                  </div>
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 truncate">
                    {m.badge}
                  </span>
                </div>
                <div>
                  <strong className="text-xs font-extrabold text-[#181b2b] block">{m.label}</strong>
                  <span className="text-[10px] text-gray-500 line-clamp-1">{m.desc}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* MENU MODUL UTAMA */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {quickNavCards.map((card) => (
            <button
              key={card.path}
              type="button"
              onClick={() => navigate(card.path)}
              className="bg-white hover:bg-slate-50 rounded-2xl p-4 border border-gray-100 shadow-2xs flex items-center justify-between text-left cursor-pointer transition-all"
            >
              <div>
                <strong className="text-xs lg:text-sm font-extrabold text-[#181b2b] block">
                  {card.label}
                </strong>
                <span className="text-[11px] text-gray-500">{card.desc}</span>
              </div>
              <ChevronRight size={16} className="text-[#01A684] shrink-0" />
            </button>
          ))}
        </div>
      </main>

      {/* DRAWER MENU GARIS 3 */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex">
          <div className="w-80 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col justify-between p-4 overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#01A684] block">
                    MENU TAMBAHAN OWNER
                  </span>
                  <h2 className="text-sm font-black text-[#181b2b]">{storeName}</h2>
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
                {drawerExtraMenus.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => openMenuTool(item.key)}
                      className="w-full p-3 rounded-2xl bg-[#F8F9FB] hover:bg-emerald-50/70 border border-gray-100 text-left cursor-pointer transition-all flex items-start gap-3"
                    >
                      <div className="w-9 h-9 rounded-xl bg-white text-[#01A684] flex items-center justify-center shadow-2xs shrink-0 mt-0.5">
                        <Icon size={17} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <strong className="text-xs font-extrabold text-[#181b2b] truncate">
                            {item.label}
                          </strong>
                        </div>
                        <span className="text-[9px] font-bold text-[#01A684] block mt-0.5">
                          {item.badge}
                        </span>
                        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                          {item.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-gray-100 space-y-2">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold border-0 cursor-pointer flex items-center justify-center gap-2"
              >
                <LogOut size={14} /> Keluar Akun
              </button>
            </div>
          </div>

          <div className="flex-1" onClick={() => setIsDrawerOpen(false)} />
        </div>
      )}

      {/* MODAL 1: PEMASUKAN / PENGELUARAN */}
      {activeToolModal === 'cashflow' && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl border border-gray-100 space-y-4 my-auto max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase text-[#01A684] block">
                  INTEGRASI TRANSAKSI
                </span>
                <h3 className="text-sm font-black text-[#181b2b]">
                  Pemasukan / Pengeluaran Owner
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
                          : 'bg-rose-600 text-white border-rose-600'
                        : 'bg-[#F8F9FB] text-gray-600 border-gray-200'
                    }`}
                  >
                    {tipe === 'Masuk' ? 'Uang Masuk (Pemasukan)' : 'Uang Keluar (Pengeluaran)'}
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
                    <option value="Belanja Bahan / HPP">Belanja Bahan / HPP</option>
                    <option value="Modal Tambahan">Modal Tambahan</option>
                    <option value="Perawatan / Perbaikan">Perawatan / Perbaikan</option>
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
                    <option value="Bank">Bank / Transfer</option>
                    <option value="QRIS">QRIS</option>
                    <option value="E-Wallet">E-Wallet</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Nominal (Rp) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={cfForm.amount}
                    onChange={(e) => setCfForm((prev) => ({ ...prev, amount: e.target.value }))}
                    placeholder="Contoh: 150000"
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Tanggal Transaksi
                  </label>
                  <input
                    type="date"
                    value={cfForm.txDate}
                    onChange={(e) => setCfForm((prev) => ({ ...prev, txDate: e.target.value }))}
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                  />
                </div>
              </div>

              {cfForm.type === 'Keluar' && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Nilai Modal / HPP (Opsional, default mengikuti nominal keluar)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={cfForm.hppAmount}
                    onChange={(e) => setCfForm((prev) => ({ ...prev, hppAmount: e.target.value }))}
                    placeholder="Kosongkan jika sama dengan nominal keluar"
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Keterangan / Catatan Penyesuaian
                </label>
                <input
                  type="text"
                  value={cfForm.notes}
                  onChange={(e) => setCfForm((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Contoh: Penyesuaian kas / pembelian kemasan"
                  className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveToolModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 font-bold cursor-pointer bg-white"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={savingCf}
                  className="flex-1 py-2.5 rounded-xl bg-[#01A684] hover:bg-[#019274] text-white font-bold border-0 cursor-pointer disabled:opacity-60"
                >
                  {savingCf ? 'Menyimpan...' : 'Simpan & Sinkronkan'}
                </button>
              </div>
            </form>

            {/* Riwayat Terintegrasi Terbaru */}
            <div className="pt-3 border-t border-gray-100 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-gray-500">
                  Riwayat Transaksi Terintegrasi Terbaru
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveToolModal(null);
                    navigate('/owner/laporan');
                  }}
                  className="text-[11px] font-bold text-[#01A684] bg-transparent border-0 cursor-pointer hover:underline"
                >
                  Lihat Laporan &gt;
                </button>
              </div>

              {recentCashflow.length === 0 ? (
                <p className="text-xs text-gray-400 py-2">Belum ada transaksi tercatat.</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {recentCashflow.map((row, idx) => {
                    const isOut = ['keluar', 'pengeluaran', 'expense'].includes(
                      String(row?.type || 'Masuk').toLowerCase()
                    );
                    const amt = Number(row?.total_amount ?? row?.total_pay ?? 0) || 0;
                    return (
                      <div
                        key={row?.id || idx}
                        className="p-2.5 rounded-xl bg-[#F8F9FB] border border-gray-100 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <strong className="text-[#181b2b] block truncate">
                            {row?.notes || (isOut ? 'Pengeluaran' : 'Pemasukan')}
                          </strong>
                          <span className="text-[10px] text-gray-500">
                            {row?.payment_method || 'Tunai'} • {row?.cashier_name || ownerName}
                          </span>
                        </div>
                        <strong
                          className={`font-black tabular-nums shrink-0 ${
                            isOut ? 'text-rose-600' : 'text-[#01A684]'
                          }`}
                        >
                          {isOut ? '-' : '+'} Rp {formatRupiah(amt)}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: INFORMASI CABANG (TAHAP PENGEMBANGAN) */}
      {activeToolModal === 'branches' && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl border border-gray-100 space-y-4 my-auto max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Building2 size={18} className="text-[#01A684]" />
                <div>
                  <h3 className="text-sm font-black text-[#181b2b]">Informasi Cabang</h3>
                  <span className="text-[10px] font-bold text-amber-600">
                    Status: Masih Tahap Pengembangan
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
                Fitur pembukaan &amp; sinkronisasi multi-cabang saat ini masih dalam{' '}
                <strong>tahap pengembangan</strong>. Owner sudah dapat menyiapkan draf cabang baru di
                bawah ini.
              </p>
            </div>

            {branchNotice && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
                {branchNotice}
              </div>
            )}

            <form onSubmit={handleAddBranch} className="space-y-2.5 bg-[#F8F9FB] p-3.5 rounded-2xl border border-gray-100">
              <strong className="text-xs font-extrabold text-[#181b2b] block">
                Buka Draf Cabang Baru
              </strong>
              <input
                type="text"
                value={newBranch.name}
                onChange={(e) => setNewBranch((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Nama Cabang (contoh: Cabang Depok)"
                className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                required
              />
              <input
                type="text"
                value={newBranch.address}
                onChange={(e) => setNewBranch((prev) => ({ ...prev, address: e.target.value }))}
                placeholder="Alamat lengkap cabang"
                className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
              />
              <input
                type="text"
                value={newBranch.manager}
                onChange={(e) => setNewBranch((prev) => ({ ...prev, manager: e.target.value }))}
                placeholder="Penanggung jawab / PIC cabang (opsional)"
                className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#181b2b] text-white font-bold border-0 cursor-pointer"
              >
                + Tambah Draf Cabang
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
                    {b.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: DOMPET DIGITAL (DANA, GOPAY, QRIS - PROSES PENGEMBANGAN) */}
      {activeToolModal === 'ewallet' && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl border border-gray-100 space-y-4 my-auto max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone size={18} className="text-[#01A684]" />
                <div>
                  <h3 className="text-sm font-black text-[#181b2b]">Integrasi Dompet Digital</h3>
                  <span className="text-[10px] font-bold text-amber-600">
                    Status: Masih Dalam Proses Pengembangan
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
              Owner dapat menyiapkan izin konektivitas untuk <strong>DANA</strong>,{' '}
              <strong>GoPay</strong>, dan <strong>QRIS</strong> agar transaksi kasir QRIS maupun
              tagihan keluar terhubung ke dompet digital. Saat ini konektivitas otomatis masih{' '}
              <strong>dalam proses pengembangan</strong>.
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
                  <div className="flex items-center justify-between">
                    <div>
                      <strong className="text-xs font-black text-[#181b2b]">{ew.name}</strong>
                      <span className="text-[10px] text-amber-600 font-bold block">
                        Dalam Proses Pengembangan
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleEwallet(ew.id, 'connected')}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border-0 cursor-pointer transition-colors ${
                        ew.connected
                          ? 'bg-[#01A684] text-white'
                          : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                      }`}
                    >
                      {ew.connected ? 'Izin Aktif (Draf)' : 'Berikan Izin Konektivitas'}
                    </button>
                  </div>

                  <input
                    type="text"
                    value={ew.accountId}
                    onChange={(e) => handleEwalletAccountChange(ew.id, e.target.value)}
                    placeholder={`ID Akun / No. HP / Merchant ${ew.name} (opsional)`}
                    className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-[#181b2b] outline-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-gray-600">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ew.autoQris}
                        onChange={() => handleToggleEwallet(ew.id, 'autoQris')}
                      />
                      <span>Terima pembayaran kasir QRIS</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ew.autoSettlement}
                        onChange={() => handleToggleEwallet(ew.id, 'autoSettlement')}
                      />
                      <span>Sinkron tagihan keluar</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: TENTANG APLIKASI */}
      {activeToolModal === 'about' && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl border border-gray-100 space-y-4 my-auto max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Info size={18} className="text-[#01A684]" />
                <h3 className="text-sm font-black text-[#181b2b]">Tentang Aplikasi</h3>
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
                  <strong>Titik Jual POS</strong> dirancang untuk membantu pelaku usaha &amp; UMKM
                  mengelola transaksi kasir, stok bahan baku &amp; produk, perhitungan HPP/modal,
                  komisi staf per role, serta laporan keuangan secara terstruktur.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F8F9FB] border border-gray-100 space-y-1">
                <strong className="text-xs font-extrabold text-[#181b2b] flex items-center gap-1.5">
                  <FileCheck2 size={14} className="text-indigo-600" /> Syarat &amp; Ketentuan
                </strong>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-gray-600">
                  <li>
                    Akurasi laporan keuangan, HPP, dan pajak mengikuti pencatatan transaksi serta
                    pengaturan stok yang diinput oleh Owner, Admin, dan Kasir.
                  </li>
                  <li>
                    Fitur tertentu seperti multi-cabang dan integrasi langsung dompet digital masih
                    dalam tahap pengembangan dan dapat diperbarui secara berkala.
                  </li>
                  <li>
                    Pengguna bertanggung jawab menjaga kerahasiaan akun login serta hak akses tiap
                    role.
                  </li>
                </ul>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F8F9FB] border border-gray-100 space-y-1">
                <strong className="text-xs font-extrabold text-[#181b2b] flex items-center gap-1.5">
                  <Mail size={14} className="text-[#01A684]" /> Informasi Developer &amp; Kontak
                </strong>
                <p className="text-[11px] text-gray-600">
                  Pengembang: <strong>Tim Pengembang Titik Jual POS</strong>
                  <br />
                  Dukungan &amp; Bantuan: Silakan hubungi kanal resmi pengelola sistem atau periksa
                  menu Pengaturan Toko untuk konfigurasi outlet.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveToolModal(null)}
              className="w-full py-2.5 rounded-xl bg-[#181b2b] text-white font-bold border-0 cursor-pointer"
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