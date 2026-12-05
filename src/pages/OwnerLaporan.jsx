import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  TrendingUp,
  Coins,
  ShoppingBag,
  UserCheck,
  Calendar,
  Award,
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

  const [reportData, setReportData] = useState({
    omzetKotor: 0,
    totalPengeluaran: 0,
    labaBersih: 0,
    totalHppProdukTerjual: 0,
    totalTransaksi: 0,
    totalItemTerjual: 0,
    kasirList: [],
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

  const loadLaporan = async () => {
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

      const allTx = txData || [];

      const salesTx = allTx.filter((t) => {
        const tipe = (t.type || 'Masuk').toLowerCase();
        return tipe !== 'keluar' && tipe !== 'pengeluaran';
      });

      const expenseTx = allTx.filter((t) => {
        const tipe = (t.type || 'Masuk').toLowerCase();
        return tipe === 'keluar' || tipe === 'pengeluaran';
      });

      const omzetKotor = salesTx.reduce(
        (sum, t) => sum + Number(t.total_amount ?? t.total_pay ?? 0),
        0
      );

      const totalPengeluaran = expenseTx.reduce(
        (sum, t) => sum + Number(t.total_amount ?? t.total_pay ?? 0),
        0
      );

      // Hitung akumulasi total modal produk yang terjual (total HPP)
      const txIds = salesTx.map((t) => t.id).filter(Boolean);
      let txItems = [];
      if (txIds.length > 0) {
        const { data: itemsData } = await supabase
          .from('transaction_items')
          .select('*')
          .in('transaction_id', txIds);
        txItems = itemsData || [];
      }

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

      let totalHppProdukTerjual = 0;
      let totalItemTerjual = 0;
      const productMap = new Map();

      txItems.forEach((item) => {
        const qty = Number(item.quantity ?? item.qty ?? 1);
        const unitHpp =
          Number(item.hpp || 0) > 0
            ? Number(item.hpp)
            : productHppMap.get(String(item.product_id)) || 0;
        const hppSubtotal = unitHpp * qty;
        const omzetSubtotal = Number(item.subtotal ?? Number(item.price || 0) * qty);

        totalHppProdukTerjual += hppSubtotal;
        totalItemTerjual += qty;

        const pName = item.product_name || 'Produk';
        const curr = productMap.get(pName) || {
          name: pName,
          qty: 0,
          omzet: 0,
          totalHpp: 0,
        };
        curr.qty += qty;
        curr.omzet += omzetSubtotal;
        curr.totalHpp += hppSubtotal;
        productMap.set(pName, curr);
      });

      const labaBersih = omzetKotor - totalPengeluaran;

      // Pelaku transaksi khusus role KASIR
      const nonKasirNames = new Set(
        (profilesData || [])
          .filter((p) => (p.role || '').toLowerCase() !== 'kasir')
          .map((p) => (p.full_name || p.username || '').trim().toLowerCase())
          .filter(Boolean)
      );

      const kasirMap = new Map();
      salesTx.forEach((tx) => {
        const actor = (tx.cashier_name || '').trim();
        if (!actor) return;
        if (nonKasirNames.has(actor.toLowerCase())) return;

        const amount = Number(tx.total_amount ?? tx.total_pay ?? 0);
        const existing = kasirMap.get(actor) || {
          name: actor,
          role: 'KASIR',
          txCount: 0,
          totalOmzet: 0,
        };
        existing.txCount += 1;
        existing.totalOmzet += amount;
        kasirMap.set(actor, existing);
      });

      setReportData({
        omzetKotor,
        totalPengeluaran,
        labaBersih,
        totalHppProdukTerjual,
        totalTransaksi: salesTx.length,
        totalItemTerjual,
        kasirList: Array.from(kasirMap.values()).sort((a, b) => b.totalOmzet - a.totalOmzet),
        topProducts: Array.from(productMap.values()).sort((a, b) => b.qty - a.qty),
      });
    } catch (err) {
      console.error('Gagal memuat laporan:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLaporan();
  }, [period]);

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased">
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
            Laporan Bisnis Owner
          </h1>
          <button
            type="button"
            onClick={loadLaporan}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#01A684] hover:bg-emerald-50 bg-transparent border-0 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>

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

        {/* RINGKASAN UTAMA */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-gray-400 flex items-center gap-1">
              <TrendingUp size={12} className="text-[#01A684]" /> Omzet Kotor
            </span>
            <strong className="text-lg font-black text-[#181b2b] block mt-1 tabular-nums">
              {loading ? '...' : `Rp ${formatRupiah(reportData.omzetKotor)}`}
            </strong>
            <span className="text-[10px] text-gray-500 block mt-0.5">
              {reportData.totalTransaksi} Transaksi • {reportData.totalItemTerjual} Item
            </span>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-gray-400 flex items-center gap-1">
              <ShoppingBag size={12} className="text-amber-600" /> Total Modal Produk Terjual (HPP)
            </span>
            <strong className="text-lg font-black text-amber-700 block mt-1 tabular-nums">
              {loading ? '...' : `Rp ${formatRupiah(reportData.totalHppProdukTerjual)}`}
            </strong>
            <span className="text-[10px] text-gray-500 block mt-0.5">
              Akumulasi harga pokok produk terjual
            </span>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-gray-400 flex items-center gap-1">
              <Coins size={12} className="text-rose-500" /> Total Pengeluaran
            </span>
            <strong className="text-lg font-black text-rose-600 block mt-1 tabular-nums">
              {loading ? '...' : `Rp ${formatRupiah(reportData.totalPengeluaran)}`}
            </strong>
            <span className="text-[10px] text-gray-500 block mt-0.5">
              Arus kas keluar tercatat
            </span>
          </div>

          <div className="bg-gradient-to-br from-[#181b2b] to-[#01a684] text-white rounded-2xl p-4 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-emerald-300 flex items-center gap-1">
              <Award size={12} /> Laba Bersih
            </span>
            <strong className="text-lg font-black block mt-1 tabular-nums">
              {loading ? '...' : `Rp ${formatRupiah(reportData.labaBersih)}`}
            </strong>
            <span className="text-[10px] text-emerald-100/80 block mt-0.5">
              Omzet kotor dikurangi pengeluaran
            </span>
          </div>
        </div>

        {/* PRODUK TERJUAL & TOTAL HPP PER PRODUK */}
        <section className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#181b2b] flex items-center gap-1.5">
              <ShoppingBag size={15} className="text-[#01A684]" /> Produk Terjual &amp; Total HPP
            </h2>
            <span className="text-xs font-bold text-amber-700">
              Total HPP: Rp {formatRupiah(reportData.totalHppProdukTerjual)}
            </span>
          </div>

          {loading ? (
            <p className="text-xs text-gray-400 text-center py-6">Memuat produk terjual...</p>
          ) : reportData.topProducts.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">
              Belum ada produk terjual pada periode ini.
            </p>
          ) : (
            <div className="space-y-2">
              {reportData.topProducts.map((prod, idx) => (
                <div
                  key={idx}
                  className="bg-[#F8F9FB] rounded-2xl p-3 border border-gray-100 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <strong className="text-[#181b2b] block">{prod.name}</strong>
                    <span className="text-[11px] text-gray-500">
                      Terjual: <strong>{prod.qty}</strong> • Omzet: Rp {formatRupiah(prod.omzet)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-gray-400 block">Total Modal HPP</span>
                    <strong className="text-amber-700 font-extrabold">
                      Rp {formatRupiah(prod.totalHpp)}
                    </strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* LAPORAN PELAKU TRANSAKSI (KHUSUS ROLE KASIR) */}
        <section className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#181b2b] flex items-center gap-1.5">
              <UserCheck size={15} className="text-[#01A684]" /> Laporan Pelaku Transaksi (Kasir)
            </h2>
            <span className="text-xs font-bold text-[#01A684]">
              {reportData.kasirList.length} Kasir
            </span>
          </div>

          {loading ? (
            <p className="text-xs text-gray-400 text-center py-6">Memuat data kasir...</p>
          ) : reportData.kasirList.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">
              Belum ada transaksi kasir pada periode ini.
            </p>
          ) : (
            <div className="space-y-2">
              {reportData.kasirList.map((k, idx) => (
                <div
                  key={idx}
                  className="bg-[#F8F9FB] rounded-2xl p-3 border border-gray-100 flex items-center justify-between text-xs"
                >
                  <div>
                    <strong className="text-[#181b2b] block">{k.name}</strong>
                    <span className="text-[11px] text-gray-500">{k.txCount} Transaksi</span>
                  </div>
                  <strong className="text-sm font-black text-[#01A684]">
                    Rp {formatRupiah(k.totalOmzet)}
                  </strong>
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