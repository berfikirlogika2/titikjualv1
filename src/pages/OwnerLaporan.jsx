import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  TrendingUp,
  ShoppingBag,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';

const formatRupiah = (val) => Number(val || 0).toLocaleString('id-ID');

const parseJsonSafe = (raw, fallback = []) => {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const convertRecipeToWarehouseUnit = (qty, recipeUnit, warehouseUnit) => {
  const q = parseFloat(qty) || 0;
  const rUnit = (recipeUnit || '').toLowerCase();
  const wUnit = (warehouseUnit || '').toLowerCase();

  if (rUnit === wUnit) return q;
  if (rUnit === 'gram' && wUnit === 'kg') return q / 1000;
  if (rUnit === 'kg' && wUnit === 'gram') return q * 1000;
  if (rUnit === 'ml' && wUnit === 'liter') return q / 1000;
  if (rUnit === 'liter' && wUnit === 'ml') return q * 1000;
  return q;
};

export default function OwnerLaporan() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState('Bulan'); // 'Hari' | 'Minggu' | 'Bulan'
  const [loading, setLoading] = useState(true);

  const [reportStats, setReportStats] = useState({
    omzetKotor: 0,
    totalHppTerjual: 0,
    labaBersih: 0,
    totalItemTerjual: 0,
    totalTransaksiKasir: 0,
    kasirBreakdown: [],
    topProducts: [],
  });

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

  const loadReport = async () => {
    setLoading(true);
    try {
      const ownerId = await getActiveOwnerId();
      const now = new Date();
      let startDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

      if (period === 'Hari') {
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).toISOString();
      } else if (period === 'Minggu') {
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      }

      const [
        { data: txData },
        { data: productsData },
        { data: ingredientsData },
        { data: profilesData },
      ] = await Promise.all([
        supabase
          .from('transactions')
          .select('*')
          .eq('owner_id', ownerId)
          .gte('created_at', startDate)
          .order('created_at', { ascending: false }),
        supabase.from('products').select('*').eq('owner_id', ownerId),
        supabase.from('ingredients').select('*').eq('owner_id', ownerId),
        supabase.from('profiles').select('id, full_name, username, role').eq('owner_id', ownerId),
      ]);

      const validSalesTx = (txData || []).filter((t) => {
        const tipe = (t.type || 'Masuk').toLowerCase();
        return tipe !== 'keluar' && tipe !== 'pengeluaran';
      });

      const txIds = validSalesTx.map((t) => t.id).filter(Boolean);
      let txItems = [];
      if (txIds.length > 0) {
        const { data: itemsData } = await supabase
          .from('transaction_items')
          .select('*')
          .in('transaction_id', txIds);
        txItems = itemsData || [];
      }

      // Hitung unit HPP tiap produk (dari kolom hpp/modal atau kalkulasi resep bahan baku)
      const ingMap = new Map();
      (ingredientsData || []).forEach((ing) => {
        const unitCost =
          Number(ing.harga_per_satuan ?? ing.harga_satuan ?? ing.cost_per_unit ?? 0) ||
          (Number(ing.stok || 0) > 0 ? Number(ing.total_harga || 0) / Number(ing.stok) : 0);
        ingMap.set(String(ing.id), {
          unit: ing.satuan || 'gram',
          unitCost,
        });
      });

      const productHppMap = new Map();
      (productsData || []).forEach((p) => {
        let unitHpp = Number(p.hpp ?? p.modal ?? 0);
        if (unitHpp <= 0) {
          const recipe = parseJsonSafe(p.resep, []);
          if (Array.isArray(recipe) && recipe.length > 0) {
            unitHpp = recipe.reduce((sum, r) => {
              const ing = ingMap.get(String(r.bahanId));
              if (!ing) return sum;
              const qtyInWarehouseUnit = convertRecipeToWarehouseUnit(r.qty, r.satuan, ing.unit);
              return sum + qtyInWarehouseUnit * ing.unitCost;
            }, 0);
          }
        }
        productHppMap.set(String(p.id), Math.round(unitHpp));
      });

      const omzetKotor = validSalesTx.reduce(
        (sum, t) => sum + Number(t.total_amount ?? t.total_pay ?? 0),
        0
      );

      let totalHppTerjual = 0;
      let totalItemTerjual = 0;
      const productSalesMap = new Map();

      txItems.forEach((item) => {
        const qty = Number(item.quantity ?? item.qty ?? 1);
        const itemHpp =
          Number(item.hpp || 0) > 0
            ? Number(item.hpp)
            : productHppMap.get(String(item.product_id)) || 0;

        const subtotalHpp = itemHpp * qty;
        const subtotalOmzet = Number(item.subtotal ?? Number(item.price || 0) * qty);

        totalHppTerjual += subtotalHpp;
        totalItemTerjual += qty;

        const pName = item.product_name || 'Produk';
        const prev = productSalesMap.get(pName) || {
          name: pName,
          qty: 0,
          omzet: 0,
          totalModal: 0,
          laba: 0,
        };
        prev.qty += qty;
        prev.omzet += subtotalOmzet;
        prev.totalModal += subtotalHpp;
        prev.laba += subtotalOmzet - subtotalHpp;
        productSalesMap.set(pName, prev);
      });

      // Laba / Untung Bersih = Omzet Kotor dikurangi Total Modal (HPP) Produk Terjual
      const labaBersih = omzetKotor - totalHppTerjual;

      // Pelaku Transaksi khusus role KASIR saja (role lain tidak memiliki POS)
      const nonKasirNames = new Set(
        (profilesData || [])
          .filter((p) => (p.role || '').toLowerCase() !== 'kasir')
          .map((p) => (p.full_name || p.username || '').trim().toLowerCase())
          .filter(Boolean)
      );

      const kasirMap = new Map();
      validSalesTx.forEach((tx) => {
        const actor = (tx.cashier_name || '').trim();
        if (!actor) return;
        if (nonKasirNames.has(actor.toLowerCase())) return;

        const amount = Number(tx.total_amount ?? tx.total_pay ?? 0);
        const entry = kasirMap.get(actor) || {
          name: actor,
          role: 'KASIR',
          txCount: 0,
          totalOmzet: 0,
        };
        entry.txCount += 1;
        entry.totalOmzet += amount;
        kasirMap.set(actor, entry);
      });

      setReportStats({
        omzetKotor,
        totalHppTerjual,
        labaBersih,
        totalItemTerjual,
        totalTransaksiKasir: validSalesTx.length,
        kasirBreakdown: Array.from(kasirMap.values()).sort((a, b) => b.totalOmzet - a.totalOmzet),
        topProducts: Array.from(productSalesMap.values()).sort((a, b) => b.laba - a.laba),
      });
    } catch (err) {
      console.error('Gagal memuat laporan owner:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [period]);

  const marginPersen =
    reportStats.omzetKotor > 0
      ? ((reportStats.labaBersih / reportStats.omzetKotor) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased">
      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-6xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Laporan Laba Bersih &amp; HPP
          </h1>
          <button
            type="button"
            onClick={loadReport}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#01A684] hover:bg-emerald-50 bg-transparent border-0 cursor-pointer"
            title="Refresh Laporan"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>

      {/* MAIN */}
      <main className="p-3 lg:p-8 max-w-6xl mx-auto flex flex-col gap-4 lg:gap-6">
        {/* FILTER PERIODE */}
        <div className="bg-white p-1.5 rounded-2xl border border-gray-100 flex shadow-2xs">
          {['Hari', 'Minggu', 'Bulan'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setPeriod(tab)}
              className={`flex-1 py-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition-all ${
                period === tab ? 'bg-[#181b2b] text-white shadow-xs' : 'bg-transparent text-gray-500'
              }`}
            >
              {tab === 'Hari' ? 'Hari Ini' : tab === 'Minggu' ? '7 Hari Terakhir' : 'Bulan Ini'}
            </button>
          ))}
        </div>

        {/* HERO LABA / UNTUNG BERSIH (OMZET KOTOR - TOTAL HPP TERJUAL) */}
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/85 text-white rounded-3xl p-5 lg:p-8 shadow-md flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] lg:text-xs font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
              <TrendingUp size={14} /> LABA / UNTUNG BERSIH (OMZET KOTOR - HPP)
            </span>
            <span className="text-[11px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2.5 py-0.5 rounded-full shrink-0">
              Margin {marginPersen}%
            </span>
          </div>

          <div>
            <h2 className="text-2xl lg:text-4xl font-black tracking-tight tabular-nums">
              {loading ? 'Menghitung...' : `Rp ${formatRupiah(reportStats.labaBersih)}`}
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Dihitung otomatis dari total omzet kotor dikurangi total modal (HPP) produk yang terjual.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-white/15 text-xs">
            <div className="bg-white/10 rounded-2xl p-3">
              <span className="text-[10px] text-slate-300 uppercase block">Omzet Kotor Penjualan</span>
              <strong className="text-sm lg:text-base font-extrabold text-white">
                Rp {formatRupiah(reportStats.omzetKotor)}
              </strong>
            </div>

            <div className="bg-white/10 rounded-2xl p-3">
              <span className="text-[10px] text-rose-200 uppercase block">
                Total Modal Produk Terjual (HPP)
              </span>
              <strong className="text-sm lg:text-base font-extrabold text-rose-300">
                - Rp {formatRupiah(reportStats.totalHppTerjual)}
              </strong>
            </div>

            <div className="bg-white/10 rounded-2xl p-3">
              <span className="text-[10px] text-emerald-200 uppercase block">Total Produk Terjual</span>
              <strong className="text-sm lg:text-base font-extrabold text-emerald-300">
                {reportStats.totalItemTerjual} Item ({reportStats.totalTransaksiKasir} Trx)
              </strong>
            </div>
          </div>
        </div>

        {/* RINCIAN MODAL (HPP) & KEUNTUNGAN PER PRODUK TERJUAL */}
        <section className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
            <div className="flex items-center gap-2">
              <ShoppingBag size={16} className="text-[#01A684]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                Rincian Modal (HPP) &amp; Untung Bersih Produk Terjual
              </h3>
            </div>
            <span className="text-xs font-bold text-gray-500">{reportStats.topProducts.length} Menu</span>
          </div>

          {loading ? (
            <p className="text-xs text-gray-400 text-center py-6">Menghitung modal produk terjual...</p>
          ) : reportStats.topProducts.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">
              Belum ada produk terjual pada periode ini.
            </p>
          ) : (
            <div className="space-y-2.5">
              {reportStats.topProducts.map((prod, idx) => (
                <div
                  key={idx}
                  className="bg-[#F8F9FB] rounded-2xl p-3.5 border border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#181b2b]">{prod.name}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#01A684]">
                        {prod.qty}x Terjual
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">
                      Omzet: <strong>Rp {formatRupiah(prod.omzet)}</strong> • Total Modal HPP:{' '}
                      <strong className="text-rose-600">Rp {formatRupiah(prod.totalModal)}</strong>
                    </p>
                  </div>

                  <div className="sm:text-right">
                    <span className="text-[10px] text-gray-400 uppercase block">Untung Bersih</span>
                    <strong className="text-sm font-black text-[#01A684]">
                      Rp {formatRupiah(prod.laba)}
                    </strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* LAPORAN PELAKU TRANSAKSI (KHUSUS ROLE KASIR SAJA) */}
        <section className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
            <div className="flex items-center gap-2">
              <UserCheck size={16} className="text-[#01A684]" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                  Laporan Pelaku Transaksi (Khusus Role Kasir)
                </h3>
                <p className="text-[10px] text-gray-500">
                  Hanya menampilkan operator Kasir yang menjalankan transaksi POS
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-[#01A684]">
              {reportStats.kasirBreakdown.length} Kasir Aktif
            </span>
          </div>

          {loading ? (
            <p className="text-xs text-gray-400 text-center py-6">Memuat performa kasir...</p>
          ) : reportStats.kasirBreakdown.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">
              Belum ada transaksi dari role Kasir pada periode ini.
            </p>
          ) : (
            <div className="space-y-2.5">
              {reportStats.kasirBreakdown.map((k, idx) => (
                <div
                  key={idx}
                  className="bg-[#F8F9FB] rounded-2xl p-3.5 border border-gray-100 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#01A684] text-white font-extrabold text-xs flex items-center justify-center">
                      {k.name.substring(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <strong className="text-sm text-[#181b2b]">{k.name}</strong>
                        <span className="text-[9px] font-extrabold px-2 py-0.5 rounded bg-emerald-50 text-[#01A684]">
                          KASIR
                        </span>
                      </div>
                      <span className="text-[11px] text-gray-500 block mt-0.5">
                        {k.txCount} Transaksi POS Berhasil
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] text-gray-400 uppercase block">Total Penjualan</span>
                    <strong className="text-sm font-black text-[#01A684]">
                      Rp {formatRupiah(k.totalOmzet)}
                    </strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <OwnerBottomNav />
    </div>
  );
}