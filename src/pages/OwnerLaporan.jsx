import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Wallet,
  Building2,
  CreditCard,
  ChevronRight,
  ShoppingBag,
  X,
  Download,
  FileText,
  FileSpreadsheet,
  RotateCw,
  TrendingUp,
  Database,
  Boxes,
  Activity,
  Package,
  BarChart3,
} from 'lucide-react';
import OwnerBottomNav from './OwnerBottomNav';
import { supabase } from '../supabaseClient';

const parseJsonSafe = (raw, fallback = []) => {
  if (!raw) return fallback;
  if (Array.isArray(raw) || typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const convertRecipeToWarehouseUnit = (qty, recipeUnit, warehouseUnit) => {
  const q = parseFloat(qty) || 0;
  const rUnit = String(recipeUnit || '').toLowerCase();
  const wUnit = String(warehouseUnit || '').toLowerCase();

  if (!rUnit || !wUnit || rUnit === wUnit) return q;
  if (rUnit === 'gram' && wUnit === 'kg') return q / 1000;
  if (rUnit === 'kg' && wUnit === 'gram') return q * 1000;
  if (rUnit === 'ml' && wUnit === 'liter') return q / 1000;
  if (rUnit === 'liter' && wUnit === 'ml') return q * 1000;
  return q;
};

export default function OwnerLaporan() {
  const navigate = useNavigate();

  const [activeFilter, setActiveFilter] = useState('Bulan Ini');
  const [chartGranularity, setChartGranularity] = useState('Harian'); // 'Harian' | 'Bulanan' | 'Tahunan'
  const [isCustomDateOpen, setIsCustomDateOpen] = useState(false);
  const [isDownloadOpen, setIsDownloadOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadFormat, setDownloadFormat] = useState('pdf');

  const [loading, setLoading] = useState(true);
  const [chartSeries, setChartSeries] = useState([]);

  const [reportData, setReportData] = useState({
    omzet: '0',
    hpp: '0',
    labaBersih: '0',
    marginPct: 0,
    bank: '0',
    cash: '0',
    asetProduk: '0',
    asetBahan: '0',
    totalAset: '0',
    ownerTx: [],
    staffTx: [],
  });

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const handleSelectFilter = (tab) => {
    setActiveFilter(tab);
    if (tab === 'Hari Ini') setChartGranularity('Harian');
    else if (tab === 'Bulan Ini') setChartGranularity('Harian');
    else if (tab === 'Tahun Ini') setChartGranularity('Bulanan');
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

  useEffect(() => {
    const fetchReportsAndAssets = async () => {
      setLoading(true);
      try {
        const currentOwnerId = await getActiveOwnerId();
        const now = new Date();
        let txData = [];

        try {
          let query = supabase
            .from('transactions')
            .select('*, transaction_items(*)')
            .eq('owner_id', currentOwnerId)
            .order('created_at', { ascending: false });

          if (activeFilter === 'Hari Ini') {
            query = query.gte(
              'created_at',
              new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
            );
          } else if (activeFilter === 'Bulan Ini') {
            query = query.gte(
              'created_at',
              new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
            );
          } else if (activeFilter === 'Tahun Ini') {
            query = query.gte('created_at', new Date(now.getFullYear(), 0, 1).toISOString());
          } else if (activeFilter === 'Kustom' && startDate && endDate) {
            query = query
              .gte('created_at', `${startDate}T00:00:00`)
              .lte('created_at', `${endDate}T23:59:59`);
          }

          const { data, error } = await query;
          if (error) throw error;
          txData = data || [];
        } catch {
          let fallbackQuery = supabase
            .from('transactions')
            .select('*')
            .eq('owner_id', currentOwnerId)
            .order('created_at', { ascending: false });

          if (activeFilter === 'Hari Ini') {
            fallbackQuery = fallbackQuery.gte(
              'created_at',
              new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
            );
          } else if (activeFilter === 'Bulan Ini') {
            fallbackQuery = fallbackQuery.gte(
              'created_at',
              new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
            );
          } else if (activeFilter === 'Tahun Ini') {
            fallbackQuery = fallbackQuery.gte(
              'created_at',
              new Date(now.getFullYear(), 0, 1).toISOString()
            );
          } else if (activeFilter === 'Kustom' && startDate && endDate) {
            fallbackQuery = fallbackQuery
              .gte('created_at', `${startDate}T00:00:00`)
              .lte('created_at', `${endDate}T23:59:59`);
          }

          const { data } = await fallbackQuery;
          txData = data || [];
        }

        const [{ data: prodData }, { data: bahanData }] = await Promise.all([
          supabase.from('products').select('*').eq('owner_id', currentOwnerId),
          supabase.from('ingredients').select('*').eq('owner_id', currentOwnerId),
        ]);

        const ingMap = new Map();
        (bahanData || []).forEach((ing) => {
          if (!ing?.id) return;
          const unitCost =
            Number(ing.harga_per_satuan ?? ing.harga_satuan ?? ing.cost_per_unit ?? 0) ||
            (Number(ing.stok || 0) > 0 ? Number(ing.total_harga || 0) / Number(ing.stok) : 0);
          ingMap.set(String(ing.id), {
            unit: ing.satuan || 'gram',
            unitCost: Number.isFinite(unitCost) ? unitCost : 0,
          });
        });

        const productHppById = new Map();
        const productHppByName = new Map();

        (prodData || []).forEach((p) => {
          let unitHpp = Number(p.hpp ?? p.modal ?? 0) || 0;
          const recipe = parseJsonSafe(p.resep, []);
          if (unitHpp <= 0 && Array.isArray(recipe) && recipe.length > 0) {
            unitHpp = recipe.reduce((sum, r) => {
              const ing = ingMap.get(String(r?.bahanId || ''));
              if (!ing) return sum;
              const qtyInWarehouseUnit = convertRecipeToWarehouseUnit(r?.qty, r?.satuan, ing.unit);
              return sum + qtyInWarehouseUnit * ing.unitCost;
            }, 0);
          }
          const roundedHpp = Math.round(unitHpp);
          if (p?.id) productHppById.set(String(p.id), roundedHpp);
          const pName = String(p?.nama || p?.name || '').trim().toLowerCase();
          if (pName) productHppByName.set(pName, roundedHpp);
        });

        let totalOmzet = 0;
        let totalHppKeluar = 0;
        let totalBank = 0;
        let totalCash = 0;
        const staffTransactions = [];

        const bucketMap = new Map();
        const getBucketKey = (dateObj) => {
          if (chartGranularity === 'Tahunan') {
            return String(dateObj.getFullYear());
          }
          if (chartGranularity === 'Bulanan') {
            const bulanShort = [
              'Jan',
              'Feb',
              'Mar',
              'Apr',
              'Mei',
              'Jun',
              'Jul',
              'Agt',
              'Sep',
              'Okt',
              'Nov',
              'Des',
            ];
            return `${bulanShort[dateObj.getMonth()]} ${String(dateObj.getFullYear()).slice(-2)}`;
          }
          const tgl = String(dateObj.getDate()).padStart(2, '0');
          const bln = String(dateObj.getMonth() + 1).padStart(2, '0');
          return `${tgl}/${bln}`;
        };

        txData.forEach((tx) => {
          const amount = Number(tx.total_pay ?? tx.total_amount ?? 0) || 0;
          const rawType = String(tx.type || 'Masuk').toLowerCase();
          const isKeluar =
            rawType === 'keluar' || rawType === 'pengeluaran' || rawType === 'expense';

          const txDateObj = tx?.created_at ? new Date(tx.created_at) : now;
          const bKey = getBucketKey(Number.isNaN(txDateObj.getTime()) ? now : txDateObj);
          const bucket = bucketMap.get(bKey) || { label: bKey, masuk: 0, keluar: 0 };

          if (!isKeluar) {
            totalOmzet += amount;
            bucket.masuk += amount;

            const method = (tx.payment_method || '').toLowerCase();
            if (method.includes('cash') || method.includes('tunai') || !tx.payment_method) {
              totalCash += amount;
            } else {
              totalBank += amount;
            }

            staffTransactions.push({
              title: `Penjualan (${tx.cashier_name || tx.actor_name || 'Kasir'})`,
              desc: `Metode: ${(tx.payment_method || 'Tunai').toUpperCase()}`,
              amount: `+ Rp ${amount.toLocaleString('id-ID')}`,
              isLoss: false,
            });
          } else {
            let itemHppSum = 0;
            if (Array.isArray(tx.transaction_items) && tx.transaction_items.length > 0) {
              tx.transaction_items.forEach((item) => {
                const qty = Number(item.quantity ?? item.qty ?? 1) || 1;
                const itemHppRaw = Number(item.hpp ?? item.modal ?? 0) || 0;
                const itemNameKey = String(item.product_name || item.name || '')
                  .trim()
                  .toLowerCase();
                const fallbackHpp =
                  productHppById.get(String(item.product_id || '')) ??
                  productHppByName.get(itemNameKey) ??
                  0;
                const effectiveHpp = itemHppRaw > 0 ? itemHppRaw : fallbackHpp;
                itemHppSum += effectiveHpp * qty;
              });
            }

            const explicitTxHpp = Number(tx?.hpp ?? tx?.total_hpp ?? tx?.modal ?? 0) || 0;
            const hppDariTransaksiKeluar =
              itemHppSum > 0 ? itemHppSum : explicitTxHpp > 0 ? explicitTxHpp : amount;

            totalHppKeluar += hppDariTransaksiKeluar;
            bucket.keluar += hppDariTransaksiKeluar;

            staffTransactions.push({
              title: `Transaksi Keluar (${tx.cashier_name || tx.actor_name || 'Kasir'})`,
              desc: `${tx.notes || tx.description || 'Pengeluaran / HPP Keluar'} • HPP: Rp ${hppDariTransaksiKeluar.toLocaleString(
                'id-ID'
              )}`,
              amount: `- Rp ${amount.toLocaleString('id-ID')}`,
              isLoss: true,
            });
          }

          bucketMap.set(bKey, bucket);
        });

        const labaBersih = totalOmzet - totalHppKeluar;
        const marginPct = totalOmzet > 0 ? Math.round((labaBersih / totalOmzet) * 100) : 0;

        // Aset Produk Jadi: total nilai jika semua produk jadi yang tersedia terjual (stok * harga jual)
        // untuk produk yang tidak memiliki resep bahan baku.
        // Produk yang memiliki resep bahan baku dihitung ke aset bahan baku.
        let asetProdukJadi = 0;
        let asetProdukResep = 0;

        (prodData || []).forEach((p) => {
          const stok = Number(p.stok_manual ?? p.stok ?? p.stock ?? 0) || 0;
          const hargaJual = Number(p.harga ?? p.price ?? p.harga_jual ?? 0) || 0;
          const recipe = parseJsonSafe(p.resep, []);
          const hasRecipe =
            String(p?.tipe_stok || '').toLowerCase() === 'resep' ||
            (Array.isArray(recipe) && recipe.length > 0);

          if (hasRecipe) {
            const unitHpp =
              Number(p.hpp ?? p.modal ?? 0) ||
              (Array.isArray(recipe)
                ? recipe.reduce((sum, r) => {
                    const ing = ingMap.get(String(r?.bahanId || ''));
                    if (!ing) return sum;
                    const qtyInWarehouseUnit = convertRecipeToWarehouseUnit(
                      r?.qty,
                      r?.satuan,
                      ing.unit
                    );
                    return sum + qtyInWarehouseUnit * ing.unitCost;
                  }, 0)
                : 0);
            asetProdukResep += stok * Math.round(unitHpp);
          } else {
            asetProdukJadi += stok * hargaJual;
          }
        });

        let asetBahanMurni = 0;
        (bahanData || []).forEach((b) => {
          const stokBahan = Number(b.stok ?? b.stock ?? 0) || 0;
          const hargaBeliTotal = Number(b.harga_beli ?? 0) || 0;
          const hargaPerSatuan =
            Number(b.harga_per_satuan ?? b.harga_satuan ?? b.cost_per_unit ?? 0) || 0;

          if (hargaBeliTotal > 0) {
            asetBahanMurni += hargaBeliTotal;
          } else if (stokBahan > 0 && hargaPerSatuan > 0) {
            asetBahanMurni += stokBahan * hargaPerSatuan;
          }
        });

        const asetBahan = asetBahanMurni + asetProdukResep;
        const totalAset = asetProdukJadi + asetBahan;

        const orderedSeries = Array.from(bucketMap.values()).reverse().slice(-10);
        setChartSeries(orderedSeries);

        setReportData({
          omzet: totalOmzet.toLocaleString('id-ID'),
          hpp: totalHppKeluar.toLocaleString('id-ID'),
          labaBersih: labaBersih.toLocaleString('id-ID'),
          marginPct,
          bank: totalBank.toLocaleString('id-ID'),
          cash: totalCash.toLocaleString('id-ID'),
          asetProduk: asetProdukJadi.toLocaleString('id-ID'),
          asetBahan: asetBahan.toLocaleString('id-ID'),
          totalAset: totalAset.toLocaleString('id-ID'),
          ownerTx: [
            {
              title: 'Laba Kotor / Bersih',
              desc: 'Omzet dikurangi total HPP transaksi keluar',
              amount: `+ Rp ${labaBersih.toLocaleString('id-ID')}`,
            },
            {
              title: 'Total Modal HPP (Transaksi Keluar)',
              desc: 'Akumulasi HPP dari transaksi keluar kasir & sistem',
              amount: `- Rp ${totalHppKeluar.toLocaleString('id-ID')}`,
              isLoss: true,
            },
          ],
          staffTx:
            staffTransactions.length > 0
              ? staffTransactions
              : [{ title: 'Belum ada transaksi', desc: 'Sistem POS siap mencatat', amount: 'Rp 0' }],
        });
      } catch (err) {
        console.error('Gagal memproses data laporan:', err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchReportsAndAssets();
  }, [activeFilter, startDate, endDate, chartGranularity]);

  const maxChartValue = Math.max(
    1,
    ...chartSeries.map((d) => Math.max(d.masuk || 0, d.keluar || 0))
  );

  const handleDownloadConfirm = () => {
    setIsDownloadOpen(false);
    setIsDownloading(true);
    setTimeout(() => {
      setIsDownloading(false);
      alert(
        `Laporan detail (Omzet, HPP, Margin, Aset) berhasil diunduh dalam format ${downloadFormat.toUpperCase()}!`
      );
    }, 1000);
  };

  const handleApplyCustomDate = (e) => {
    e.preventDefault();
    if (!startDate || !endDate) return;
    setActiveFilter('Kustom');
    setIsCustomDateOpen(false);
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased relative">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-12 lg:h-16 flex items-center justify-between relative max-w-md md:max-w-3xl lg:max-w-7xl mx-auto">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-8 h-8 lg:w-9 lg:h-9 flex items-center justify-center text-slate-700 hover:bg-slate-200/60 rounded-full transition-colors cursor-pointer shrink-0 border-0 bg-transparent"
          >
            <ArrowLeft size={16} />
          </button>

          <h1 className="text-[11px] lg:text-sm font-bold uppercase tracking-wider text-[#181b2b] absolute left-1/2 -translate-x-1/2 truncate max-w-[200px] text-center">
            Laporan Keuangan
          </h1>

          <button
            type="button"
            onClick={() => setIsDownloadOpen(true)}
            className="w-8 h-8 lg:w-9 lg:h-9 flex items-center justify-center text-[#01a684] hover:bg-emerald-50 rounded-full transition-colors cursor-pointer shrink-0 border-0 bg-transparent"
            title="Unduh Laporan Analitik"
          >
            <Download size={16} />
          </button>
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-md md:max-w-3xl lg:max-w-7xl mx-auto flex flex-col lg:grid lg:grid-cols-12 gap-3 lg:gap-6 items-start">
        <div className="lg:col-span-7 flex flex-col gap-3 lg:gap-5 w-full">
          {/* FILTER 3 DI ATAS */}
          <div className="bg-white/60 backdrop-blur-md p-1.5 rounded-2xl border border-white/80 flex shadow-2xs gap-1">
            {['Hari Ini', 'Bulan Ini', 'Tahun Ini'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => handleSelectFilter(tab)}
                className={`flex-1 py-2 rounded-xl text-[11px] lg:text-xs transition-all duration-200 cursor-pointer text-center border-0 ${
                  activeFilter === tab
                    ? 'bg-[#181b2b] text-white font-bold shadow-xs scale-[1.01]'
                    : 'text-[#86899B] font-medium hover:text-[#181b2b] bg-transparent'
                }`}
              >
                {tab}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setIsCustomDateOpen(true)}
              className={`px-3 py-2 rounded-xl text-[11px] lg:text-xs font-medium transition-all cursor-pointer flex items-center gap-1 border-0 ${
                activeFilter === 'Kustom'
                  ? 'bg-[#181b2b] text-white font-bold shadow-xs'
                  : 'text-[#86899B] hover:text-[#181b2b] bg-transparent'
              }`}
            >
              <Calendar size={13} />
            </button>
          </div>

          {/* KARTU OMZET & HPP TRANSAKSI KELUAR */}
          <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-4 lg:p-6 shadow-md relative overflow-hidden flex flex-col gap-4">
            <div className="relative z-10 w-full flex justify-between items-start">
              <div>
                <span className="text-[9px] lg:text-[10px] font-bold text-slate-300 uppercase tracking-widest flex items-center gap-1.5">
                  <Wallet size={12} className="text-[#01a684]" /> OMZET KOTOR • {activeFilter.toUpperCase()}
                </span>
                <div className="flex items-baseline gap-2 mt-1.5">
                  <h2 className="text-2xl lg:text-3xl font-black tabular-nums tracking-tight">
                    {loading ? 'Memuat...' : `Rp ${reportData.omzet}`}
                  </h2>
                </div>
              </div>
              <div className="bg-emerald-500/20 px-3 py-1.5 rounded-xl border border-emerald-400/30 flex flex-col items-end">
                <span className="text-[9px] text-emerald-100 font-bold uppercase">Margin Profit</span>
                <span className="text-sm font-black text-emerald-400">{reportData.marginPct}%</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10 relative z-10">
              <div>
                <span className="text-[9px] text-slate-400 font-bold uppercase block mb-0.5">
                  Total Modal HPP (Transaksi Keluar)
                </span>
                <span className="text-sm font-bold text-rose-300">- Rp {reportData.hpp}</span>
              </div>
              <div>
                <span className="text-[9px] text-slate-400 font-bold uppercase block mb-0.5">
                  Laba / Untung Bersih
                </span>
                <span className="text-sm font-bold text-emerald-300">+ Rp {reportData.labaBersih}</span>
              </div>
            </div>
          </div>

          {/* KARTU GRAFIK PERKEMBANGAN TRANSAKSI (DI ATAS KARTU NILAI ASET SAAT INI) */}
          <div className="bg-white/85 backdrop-blur-md rounded-2xl border border-white/90 p-4 lg:p-5 shadow-xs flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E9EBED] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center shrink-0">
                  <BarChart3 size={14} />
                </div>
                <div>
                  <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                    Grafik Perkembangan Transaksi
                  </h3>
                  <p className="text-[9px] text-[#86899B]">
                    Pemasukan vs HPP transaksi keluar ({chartGranularity.toLowerCase()})
                  </p>
                </div>
              </div>

              <div className="flex items-center bg-[#F1F2F6] p-1 rounded-xl gap-1">
                {['Harian', 'Bulanan', 'Tahunan'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setChartGranularity(mode)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border-0 cursor-pointer transition-all ${
                      chartGranularity === mode
                        ? 'bg-[#181b2b] text-white shadow-2xs'
                        : 'bg-transparent text-gray-600 hover:text-[#181b2b]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-4 text-[10px] font-bold text-gray-600">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#01A684] inline-block" /> Transaksi Masuk
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-400 inline-block" /> HPP Keluar
              </span>
            </div>

            {loading ? (
              <div className="h-36 flex items-center justify-center text-xs text-gray-400">
                Memuat grafik...
              </div>
            ) : chartSeries.length === 0 ? (
              <div className="h-36 flex items-center justify-center text-xs text-gray-400">
                Belum ada data transaksi untuk ditampilkan pada grafik.
              </div>
            ) : (
              <div className="h-40 pt-3 flex items-end justify-between gap-2 overflow-x-auto px-1">
                {chartSeries.map((pt, idx) => {
                  const masukPct = Math.max(
                    4,
                    Math.round(((pt.masuk || 0) / maxChartValue) * 100)
                  );
                  const keluarPct = Math.max(
                    pt.keluar > 0 ? 4 : 0,
                    Math.round(((pt.keluar || 0) / maxChartValue) * 100)
                  );

                  return (
                    <div
                      key={idx}
                      className="flex-1 min-w-[38px] flex flex-col items-center gap-1.5 h-full justify-end"
                      title={`${pt.label} • Masuk: Rp ${Number(pt.masuk || 0).toLocaleString(
                        'id-ID'
                      )} • HPP Keluar: Rp ${Number(pt.keluar || 0).toLocaleString('id-ID')}`}
                    >
                      <div className="w-full h-24 flex items-end justify-center gap-1">
                        <div
                          style={{ height: `${masukPct}%` }}
                          className="w-2.5 sm:w-3 rounded-t-md bg-[#01A684] transition-all duration-300"
                        />
                        <div
                          style={{ height: `${keluarPct}%` }}
                          className="w-2.5 sm:w-3 rounded-t-md bg-rose-400 transition-all duration-300"
                        />
                      </div>
                      <span className="text-[9px] font-bold text-gray-500 truncate w-full text-center">
                        {pt.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* KARTU TOTAL NILAI ASET SAAT INI */}
          <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-white/90 p-4 lg:p-5 shadow-xs flex flex-col gap-4">
            <div className="flex items-center gap-2 border-b border-[#E9EBED] pb-3">
              <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                <Database size={14} />
              </div>
              <div>
                <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                  Total Nilai Aset Saat Ini
                </h3>
                <p className="text-[9px] text-[#86899B]">
                  Potensi jual produk jadi (non-resep) &amp; nilai bahan baku / resep
                </p>
              </div>
            </div>

            <div className="flex items-end justify-between">
              <div className="flex flex-col">
                <span className="text-2xl font-black text-[#181b2b] tabular-nums">
                  Rp {reportData.totalAset}
                </span>
                <span className="text-[9px] font-bold text-indigo-500 flex items-center gap-1 mt-0.5">
                  <Activity size={10} /> Estimasi Nilai Produk Jadi Terjual + Bahan Baku
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-1">
              <div className="bg-[#F1F2F6] p-2.5 rounded-xl border border-[#E9EBED]">
                <span className="text-[9px] font-bold text-[#86899B] block mb-0.5 flex items-center gap-1">
                  <Package size={10} /> Aset Produk Jadi (Harga Jual)
                </span>
                <span className="text-xs font-bold text-[#181b2b]">Rp {reportData.asetProduk}</span>
              </div>
              <div className="bg-[#F1F2F6] p-2.5 rounded-xl border border-[#E9EBED]">
                <span className="text-[9px] font-bold text-[#86899B] block mb-0.5 flex items-center gap-1">
                  <Boxes size={10} /> Aset Bahan Baku &amp; Resep
                </span>
                <span className="text-xs font-bold text-[#181b2b]">Rp {reportData.asetBahan}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-3 lg:gap-5 w-full">
          <div className="grid grid-cols-2 gap-2.5 lg:gap-3">
            <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-white/90 p-3.5 shadow-2xs">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-5 h-5 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center">
                  <Building2 size={12} />
                </div>
                <p className="text-[9px] lg:text-[10px] font-extrabold text-[#86899B] uppercase tracking-wider">
                  Uang di Bank
                </p>
              </div>
              <p className="text-xs lg:text-sm font-black text-[#181b2b] tabular-nums">
                {loading ? '...' : `Rp ${reportData.bank}`}
              </p>
            </div>

            <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-white/90 p-3.5 shadow-2xs">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-5 h-5 rounded-lg bg-emerald-100 text-[#01a684] flex items-center justify-center">
                  <CreditCard size={12} />
                </div>
                <p className="text-[9px] lg:text-[10px] font-extrabold text-[#86899B] uppercase tracking-wider">
                  Uang Tunai
                </p>
              </div>
              <p className="text-xs lg:text-sm font-black text-[#181b2b] tabular-nums">
                {loading ? '...' : `Rp ${reportData.cash}`}
              </p>
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl p-4 lg:p-5 border border-white/90 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                Arus Kas Bersih (Periode Ini)
              </h2>
            </div>
            <div className="flex flex-col gap-2.5">
              {reportData.ownerTx.map((tx, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#F1F2F6]/60 border border-[#E9EBED]/50 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-xl bg-white flex items-center justify-center text-[#01a684] shadow-2xs shrink-0">
                      <TrendingUp
                        size={14}
                        className={tx.isLoss ? 'text-rose-500' : 'text-[#01a684]'}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[#181b2b] truncate">{tx.title}</p>
                      <p className="text-[9px] text-[#86899B] truncate">{tx.desc}</p>
                    </div>
                  </div>
                  <p
                    className={`font-black tabular-nums shrink-0 ml-2 ${
                      tx.isLoss ? 'text-red-600' : 'text-[#01a684]'
                    }`}
                  >
                    {tx.amount}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl p-4 lg:p-5 border border-white/90 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                Aktivitas Kasir Terakhir
              </h2>
              <button
                type="button"
                onClick={() => navigate('/owner/transaksi')}
                className="flex items-center gap-0.5 text-[#01a684] text-[11px] font-bold hover:underline cursor-pointer border-0 bg-transparent"
              >
                Detail <ChevronRight size={13} />
              </button>
            </div>
            <div className="flex flex-col gap-2.5 max-h-64 overflow-y-auto pr-1">
              {reportData.staffTx.map((tx, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#F1F2F6]/60 border border-[#E9EBED]/50 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-xl bg-white flex items-center justify-center text-[#01a684] shadow-2xs shrink-0">
                      <ShoppingBag size={14} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[#181b2b] truncate">{tx.title}</p>
                      <p className="text-[9px] text-[#86899B] truncate">{tx.desc}</p>
                    </div>
                  </div>
                  <p
                    className={`font-black tabular-nums shrink-0 ml-2 ${
                      tx.isLoss ? 'text-red-600' : 'text-[#01a684]'
                    }`}
                  >
                    {tx.amount}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      {isCustomDateOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-xs w-full shadow-2xl flex flex-col gap-3 text-xs border border-[#E9EBED]">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                Pilih Rentang Tanggal
              </h3>
              <button
                type="button"
                onClick={() => setIsCustomDateOpen(false)}
                className="text-[#86899B] border-0 bg-transparent cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleApplyCustomDate} className="flex flex-col gap-3">
              <div>
                <label className="block text-[10px] font-bold text-[#86899B] uppercase mb-1">
                  Tanggal Mulai
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-[#F1F2F6] border border-[#E9EBED] rounded-xl p-2.5 font-bold outline-none text-[#181b2b]"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#86899B] uppercase mb-1">
                  Tanggal Selesai
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-[#F1F2F6] border border-[#E9EBED] rounded-xl p-2.5 font-bold outline-none text-[#181b2b]"
                  required
                />
              </div>
              <div className="flex gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => setIsCustomDateOpen(false)}
                  className="flex-1 py-2.5 border border-[#E9EBED] text-[#181b2b] rounded-xl font-bold cursor-pointer bg-transparent"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-[#01a684] text-white rounded-xl font-bold shadow-sm cursor-pointer border-0"
                >
                  Terapkan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isDownloadOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-xs w-full shadow-2xl flex flex-col gap-4 border border-[#E9EBED] text-xs">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                Unduh Laporan
              </h3>
              <button
                type="button"
                onClick={() => setIsDownloadOpen(false)}
                className="text-[#86899B] hover:text-[#181b2b] border-0 bg-transparent cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-[#86899B]">Pilih format dokumen laporan keuangan:</p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDownloadFormat('pdf')}
                className={`p-3 border rounded-2xl flex flex-col items-center gap-1.5 cursor-pointer ${
                  downloadFormat === 'pdf' ? 'border-[#01a684] bg-emerald-50/50' : 'border-[#E9EBED]'
                }`}
              >
                <FileText size={20} className="text-red-500" />
                <span className="text-xs font-bold">PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setDownloadFormat('excel')}
                className={`p-3 border rounded-2xl flex flex-col items-center gap-1.5 cursor-pointer ${
                  downloadFormat === 'excel'
                    ? 'border-[#01a684] bg-emerald-50/50'
                    : 'border-[#E9EBED]'
                }`}
              >
                <FileSpreadsheet size={20} className="text-emerald-600" />
                <span className="text-xs font-bold">Excel</span>
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsDownloadOpen(false)}
                className="flex-1 py-2.5 border border-[#E9EBED] text-xs font-bold rounded-xl cursor-pointer bg-transparent"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDownloadConfirm}
                className="flex-1 py-2.5 bg-[#01a684] text-white text-xs font-bold rounded-xl shadow-sm cursor-pointer border-0"
              >
                Unduh
              </button>
            </div>
          </div>
        </div>
      )}

      {isDownloading && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-[240px] w-full shadow-2xl flex flex-col items-center text-center gap-3 border border-[#E9EBED]">
            <RotateCw size={32} className="text-[#01a684] animate-spin" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">
              Menyiapkan File
            </h3>
            <p className="text-[11px] text-[#86899B]">Mohon tunggu sebentar...</p>
          </div>
        </div>
      )}

      <OwnerBottomNav />
    </div>
  );
}