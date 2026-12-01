import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Search,
  Plus,
  Trash2,
  Settings2,
  X,
  Check,
  Sparkles,
  Calculator,
  Package,
  Layers,
  Bot,
  Zap,
  RefreshCw,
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

// Helper: Inisial dari Nama Produk (Cth: "Kopi Gula Aren" -> "KG")
const getProductInitials = (name) => {
  if (!name) return 'PR';
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

// Helper: Satuan yang cocok berdasarkan satuan bahan di gudang
const getCompatibleUnits = (warehouseUnit) => {
  const u = (warehouseUnit || '').toLowerCase();
  if (u === 'kg' || u === 'gram') return ['Gram', 'kg'];
  if (u === 'liter' || u === 'ml') return ['ml', 'Liter'];
  return [warehouseUnit || 'Pcs'];
};

// Helper: Konversi jumlah pemakaian resep ke satuan gudang
const convertToWarehouseUnit = (qty, recipeUnit, warehouseUnit) => {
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

export default function OwnerProduk() {
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [masterBahan, setMasterBahan] = useState([]);
  const [totalGajiStafBulanan, setTotalGajiStafBulanan] = useState(0);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKategori, setSelectedKategori] = useState('Semua');
  const daftarKategori = ['Minuman', 'Makanan', 'Snack', 'Paket', 'Lainnya'];

  // State Modal Tambah / Edit Produk
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formNama, setFormNama] = useState('');
  const [formKategori, setFormKategori] = useState('Minuman');
  const [formSku, setFormSku] = useState('');
  const [tipeStok, setTipeStok] = useState('bahan'); // 'bahan' | 'manual'
  const [formStokManual, setFormStokManual] = useState('');
  const [formSatuanManual, setFormSatuanManual] = useState('Pcs');
  const [formStokMin, setFormStokMin] = useState('5');

  // Resep Produk Utama: [{ bahanId, namaBahan, qty, satuan }]
  const [resepList, setResepList] = useState([]);

  // Harga HPP & Jual Produk Utama
  const [formHpp, setFormHpp] = useState('');
  const [formHargaJual, setFormHargaJual] = useState('');

  // Varian Produk
  const [pakaiVarian, setPakaiVarian] = useState(false);
  const [varianList, setVarianList] = useState([]);

  // State AI Pricing Agent & Kalkulator Beban Operasional
  const [showAiAgent, setShowAiAgent] = useState(true);
  const [overheadBulanan, setOverheadBulanan] = useState('1500000'); // Listrik, air, internet, dll
  const [kemasanPerPorsi, setKemasanPerPorsi] = useState('1200'); // Cup, tutup, sedotan, plastik
  const [estimasiPorsiBulanan, setEstimasiPorsiBulanan] = useState('1000'); // Target cup/porsi per bulan
  const [aiMarketInsight, setAiMarketInsight] = useState(null);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);

  const getActiveOwnerId = async () => {
    const localId = localStorage.getItem('owner_id');
    if (localId && localId.trim() !== '') return localId;

    const { data: { session } } = await supabase.auth.getSession();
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

  const fetchAllData = async () => {
    setLoading(true);
    try {
      const currentOwnerId = await getActiveOwnerId();

      const [{ data: prodData }, { data: bahanData }, { data: stafData }] = await Promise.all([
        supabase
          .from('products')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('created_at', { ascending: false }),
        supabase
          .from('ingredients')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('nama', { ascending: true }),
        supabase
          .from('profiles')
          .select('gaji_pokok, role')
          .eq('owner_id', currentOwnerId),
      ]);

      setProducts(prodData || []);
      setMasterBahan(bahanData || []);

      // Hitung total gaji staf bulanan dari database untuk referensi AI Pricing
      const sumGaji = (stafData || []).reduce((acc, s) => {
        if (s.role !== 'owner') {
          return acc + (Number(s.gaji_pokok) || 0);
        }
        return acc;
      }, 0);
      setTotalGajiStafBulanan(sumGaji);
    } catch (err) {
      console.error('Gagal memuat data produk & bahan:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  // Hitung harga satuan gudang dari sebuah bahan (Rp per kg / Liter / Pcs)
  const getWarehouseUnitCost = (bahanObj) => {
    if (!bahanObj) return 0;
    const stok = Number(bahanObj.stok || 0);
    const totalBeli = Number(bahanObj.harga_beli || 0);
    if (stok > 0 && totalBeli > 0) {
      return totalBeli / stok;
    }
    return 0;
  };

  // Hitung modal sebuah baris resep
  const calculateRecipeItemCost = (row) => {
    const bahanObj = masterBahan.find((b) => String(b.id) === String(row.bahanId));
    if (!bahanObj) return 0;
    const unitCost = getWarehouseUnitCost(bahanObj);
    const convertedQty = convertToWarehouseUnit(row.qty, row.satuan, bahanObj.satuan);
    return convertedQty * unitCost;
  };

  // Total Modal Bahan Baku untuk Resep Produk Utama
  const totalModalBahanUtama = resepList.reduce((sum, row) => sum + calculateRecipeItemCost(row), 0);

  // Kalkulasi Beban Operasional per Porsi (Gaji Staf + Listrik/Sewa + Kemasan Cup)
  const porsiBulananNum = Math.max(1, Number(estimasiPorsiBulanan) || 1);
  const bebanTetapBulanan = Number(totalGajiStafBulanan || 0) + parseRupiah(overheadBulanan);
  const bebanTetapPerPorsi = bebanTetapBulanan / porsiBulananNum;
  const biayaKemasanNum = parseRupiah(kemasanPerPorsi);
  const totalOverheadPerPorsi = Math.round(bebanTetapPerPorsi + biayaKemasanNum);

  // Total HPP Lengkap (Modal Bahan + Beban Operasional & Kemasan)
  const totalHppRekomendasi = Math.round(
    (tipeStok === 'bahan' ? totalModalBahanUtama : parseRupiah(formHpp)) + totalOverheadPerPorsi
  );

  // Rekomendasi 3 Tingkat Harga Jual AI
  const roundTo500 = (num) => Math.ceil(num / 500) * 500;
  const aiPriceTiers = [
    {
      id: 'kompetitif',
      label: 'Harga Kompetitif',
      marginLabel: 'Margin ~35%',
      desc: 'Cocok untuk menarik pelanggan baru & bersaing harga sekitar.',
      price: roundTo500(totalHppRekomendasi * 1.35),
    },
    {
      id: 'standar',
      label: 'Standar Cafe / Outlet',
      marginLabel: 'Margin ~55%',
      desc: 'Keseimbangan ideal antara profit bersih dan daya beli pasar.',
      price: roundTo500(totalHppRekomendasi * 1.55),
      recommended: true,
    },
    {
      id: 'premium',
      label: 'Premium / Delivery App',
      marginLabel: 'Margin ~80%',
      desc: 'Aman untuk potongan komisi GoFood/GrabFood/ShopeeFood.',
      price: roundTo500(totalHppRekomendasi * 1.8),
    },
  ];

  // Simulasi Analisis AI Market & Beban Outlet
  const handleRunAiAnalysis = () => {
    setIsAnalyzingAi(true);
    setTimeout(() => {
      const namaLower = (formNama || 'Produk').toLowerCase();
      let pasarRange = 'Rp 15.000 – Rp 22.000';
      let saranStrategi = 'Pastikan margin bersih minimal 45% setelah menutup biaya cup & listrik.';

      if (namaLower.includes('kopi') || namaLower.includes('latte') || namaLower.includes('aren')) {
        pasarRange = 'Rp 16.000 – Rp 25.000';
        saranStrategi =
          'Menu kopi susu lokal rata-rata dijual di Rp 18.000 – Rp 22.000. Gunakan paket bundling snack untuk menaikkan nilai transaksi.';
      } else if (namaLower.includes('teh') || namaLower.includes('tea') || namaLower.includes('es')) {
        pasarRange = 'Rp 8.000 – Rp 15.000';
        saranStrategi =
          'Minuman berbasis teh memiliki modal bahan rendah; jaga biaya kemasan cup agar profit tetap tebal.';
      } else if (namaLower.includes('nasi') || namaLower.includes('ayam') || namaLower.includes('mie')) {
        pasarRange = 'Rp 18.000 – Rp 32.000';
        saranStrategi =
          'Makanan berat sensitif terhadap fluktuasi harga bahan pokok; sisihkan buffer 10% di HPP.';
      }

      setAiMarketInsight({
        pasarRange,
        saranStrategi,
        updatedAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      });
      setIsAnalyzingAi(false);
    }, 650);
  };

  // ==================== HANDLER MODAL PRODUK ====================
  const handleOpenAddModal = () => {
    setEditingId(null);
    setFormNama('');
    setFormKategori('Minuman');
    setFormSku(`SKU-${Math.floor(100 + Math.random() * 900)}`);
    setTipeStok(masterBahan.length > 0 ? 'bahan' : 'manual');
    setFormStokManual('');
    setFormSatuanManual('Pcs');
    setFormStokMin('5');
    setResepList([]);
    setFormHpp('');
    setFormHargaJual('');
    setPakaiVarian(false);
    setVarianList([]);
    setAiMarketInsight(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (item) => {
    setEditingId(item.id);
    setFormNama(item.nama || item.name || '');
    setFormKategori(item.kategori || item.category || 'Minuman');
    setFormSku(item.sku || `SKU-${Math.floor(100 + Math.random() * 900)}`);
    setTipeStok(item.tipe_stok || 'manual');
    setFormStokManual(String(item.stok_manual ?? item.stok ?? 0));
    setFormSatuanManual(item.satuan || 'Pcs');
    setFormStokMin(String(item.stok_min ?? 5));

    let parsedResep = item.resep || [];
    if (typeof parsedResep === 'string') {
      try {
        parsedResep = JSON.parse(parsedResep);
      } catch {
        parsedResep = [];
      }
    }
    setResepList(Array.isArray(parsedResep) ? parsedResep : []);

    setFormHpp(formatRupiah(item.hpp || 0));
    setFormHargaJual(formatRupiah(item.harga_jual ?? item.price ?? 0));

    let parsedVarian = item.varian || [];
    if (typeof parsedVarian === 'string') {
      try {
        parsedVarian = JSON.parse(parsedVarian);
      } catch {
        parsedVarian = [];
      }
    }
    const hasVar = Boolean(item.pakai_varian) || (Array.isArray(parsedVarian) && parsedVarian.length > 0);
    setPakaiVarian(hasVar);
    setVarianList(Array.isArray(parsedVarian) ? parsedVarian : []);
    setAiMarketInsight(null);
    setIsModalOpen(true);
  };

  // ==================== HANDLER RESEP UTAMA ====================
  const handleAddResepRow = () => {
    if (masterBahan.length === 0) {
      alert('Belum ada bahan baku di Gudang. Tambahkan bahan di menu Bahan terlebih dahulu!');
      return;
    }
    const firstBahan = masterBahan[0];
    const compatible = getCompatibleUnits(firstBahan.satuan);
    setResepList([
      ...resepList,
      {
        bahanId: firstBahan.id,
        namaBahan: firstBahan.nama,
        qty: '',
        satuan: compatible[0], // Otomatis pilih satuan terkecil yang mudah (misal Gram untuk kg, ml untuk Liter)
      },
    ]);
  };

  const handleChangeResepBahan = (index, newBahanId) => {
    const found = masterBahan.find((b) => String(b.id) === String(newBahanId));
    if (!found) return;
    const compatible = getCompatibleUnits(found.satuan);
    const updated = [...resepList];
    updated[index] = {
      ...updated[index],
      bahanId: found.id,
      namaBahan: found.nama,
      satuan: compatible[0],
    };
    setResepList(updated);
  };

  const handleUpdateResepField = (index, field, value) => {
    const updated = [...resepList];
    updated[index] = { ...updated[index], [field]: value };
    setResepList(updated);
  };

  const handleRemoveResepRow = (index) => {
    setResepList(resepList.filter((_, i) => i !== index));
  };

  // ==================== HANDLER VARIAN PRODUK ====================
  const handleAddVarian = () => {
    setVarianList([
      ...varianList,
      {
        id: `var-${Date.now()}`,
        nama: '',
        hpp: '',
        hargaJual: '',
        resepVarian: [],
      },
    ]);
  };

  const handleUpdateVarian = (vIdx, field, value) => {
    const updated = [...varianList];
    updated[vIdx] = { ...updated[vIdx], [field]: value };
    setVarianList(updated);
  };

  const handleRemoveVarian = (vIdx) => {
    setVarianList(varianList.filter((_, i) => i !== vIdx));
  };

  const handleAddVarianResep = (vIdx) => {
    if (masterBahan.length === 0) return;
    const firstBahan = masterBahan[0];
    const compatible = getCompatibleUnits(firstBahan.satuan);
    const updated = [...varianList];
    const currentResep = updated[vIdx].resepVarian || [];
    updated[vIdx].resepVarian = [
      ...currentResep,
      {
        bahanId: firstBahan.id,
        namaBahan: firstBahan.nama,
        qty: '',
        satuan: compatible[0],
      },
    ];
    setVarianList(updated);
  };

  const handleUpdateVarianResep = (vIdx, rIdx, field, value) => {
    const updated = [...varianList];
    const rList = [...(updated[vIdx].resepVarian || [])];
    if (field === 'bahanId') {
      const found = masterBahan.find((b) => String(b.id) === String(value));
      if (found) {
        rList[rIdx] = {
          ...rList[rIdx],
          bahanId: found.id,
          namaBahan: found.nama,
          satuan: getCompatibleUnits(found.satuan)[0],
        };
      }
    } else {
      rList[rIdx] = { ...rList[rIdx], [field]: value };
    }
    updated[vIdx].resepVarian = rList;
    setVarianList(updated);
  };

  const handleRemoveVarianResep = (vIdx, rIdx) => {
    const updated = [...varianList];
    updated[vIdx].resepVarian = (updated[vIdx].resepVarian || []).filter((_, i) => i !== rIdx);
    setVarianList(updated);
  };

  // ==================== SIMPAN PRODUK KE SUPABASE ====================
  const handleSaveProduk = async (e) => {
    e.preventDefault();
    if (!formNama.trim()) {
      alert('Nama produk wajib diisi!');
      return;
    }

    setIsSubmitting(true);
    try {
      const currentOwnerId = await getActiveOwnerId();

      const cleanedVarian = pakaiVarian
        ? varianList.map((v) => ({
            id: v.id || `var-${Date.now()}`,
            nama: v.nama || 'Varian',
            hpp: parseRupiah(v.hpp),
            hargaJual: parseRupiah(v.hargaJual),
            resepVarian: (v.resepVarian || []).map((r) => ({
              bahanId: r.bahanId,
              namaBahan: r.namaBahan,
              qty: parseFloat(r.qty) || 0,
              satuan: r.satuan,
            })),
          }))
        : [];

      const cleanedResep =
        tipeStok === 'bahan'
          ? resepList
              .filter((r) => r.bahanId && Number(r.qty) > 0)
              .map((r) => ({
                bahanId: r.bahanId,
                namaBahan: r.namaBahan,
                qty: parseFloat(r.qty) || 0,
                satuan: r.satuan,
              }))
          : [];

      const finalHpp =
        parseRupiah(formHpp) > 0
          ? parseRupiah(formHpp)
          : tipeStok === 'bahan'
          ? Math.round(totalModalBahanUtama)
          : 0;

      const finalHargaJual =
        pakaiVarian && cleanedVarian.length > 0 && parseRupiah(formHargaJual) === 0
          ? cleanedVarian[0].hargaJual
          : parseRupiah(formHargaJual);

      const payload = {
        owner_id: currentOwnerId,
        nama: formNama.trim(),
        kategori: formKategori,
        sku: formSku || `SKU-${Math.floor(100 + Math.random() * 900)}`,
        tipe_stok: tipeStok,
        stok_manual: tipeStok === 'manual' ? Number(formStokManual) || 0 : 0,
        satuan: formSatuanManual || 'Pcs',
        stok_min: Number(formStokMin) || 5,
        hpp: finalHpp,
        harga_jual: finalHargaJual,
        pakai_varian: pakaiVarian,
        varian: cleanedVarian,
        resep: cleanedResep,
        image_url: null, // Menggunakan inisial nama produk (tanpa foto cup kopi default)
      };

      if (editingId) {
        const { error } = await supabase.from('products').update(payload).eq('id', editingId);
        if (error) throw error;
        alert('Produk & resep berhasil diperbarui!');
      } else {
        const { error } = await supabase.from('products').insert([payload]);
        if (error) throw error;
        alert('Produk & resep baru berhasil ditambahkan!');
      }

      setIsModalOpen(false);
      await fetchAllData();
    } catch (err) {
      console.error('Gagal menyimpan produk:', err.message);
      alert('Gagal menyimpan produk: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteProduk = async (id) => {
    if (!window.confirm('Hapus produk ini dari katalog?')) return;
    try {
      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) throw error;
      setProducts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      alert('Gagal menghapus produk: ' + err.message);
    }
  };

  const filteredProducts = products.filter((p) => {
    const nama = (p.nama || p.name || '').toLowerCase();
    const kat = p.kategori || p.category || 'Umum';
    const matchSearch = nama.includes(searchQuery.toLowerCase()) || (p.sku || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchKat = selectedKategori === 'Semua' || kat.toLowerCase() === selectedKategori.toLowerCase();
    return matchSearch && matchKat;
  });

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased relative">
      {/* HEADER */}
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
            Katalog Produk &amp; Resep
          </h1>

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="w-8 h-8 lg:w-9 lg:h-9 flex items-center justify-center text-[#01a684] hover:bg-emerald-50 rounded-full transition-colors cursor-pointer shrink-0 border-0 bg-transparent"
            title="Tambah Produk"
          >
            <Plus size={18} />
          </button>
        </div>
      </header>

      {/* MAIN */}
      <main className="p-3 lg:p-8 max-w-md md:max-w-3xl lg:max-w-7xl mx-auto flex flex-col gap-3 lg:gap-6">
        {/* HERO BANNER */}
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-4 lg:p-8 shadow-md flex flex-col gap-2">
          <span className="text-[9px] lg:text-xs font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
            <Package size={12} /> KATALOG MENU, RESEP &amp; AI PRICING
          </span>
          <h2 className="text-sm lg:text-2xl font-black tracking-tight">Manajemen Produk &amp; HPP Otomatis</h2>
          <p className="text-[10px] lg:text-sm text-slate-300 leading-relaxed max-w-2xl">
            Atur takaran resep dalam satuan Gram/ml yang otomatis terkonversi ke stok gudang, lengkap dengan kalkulasi modal bahan dan rekomendasi harga berbasis beban operasional.
          </p>
        </div>

        {/* SEARCH & ACTION BAR */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#86899B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama produk atau SKU..."
              className="w-full bg-white/85 border border-white rounded-xl pl-9 pr-3 py-2.5 text-xs font-medium outline-none shadow-2xs focus:bg-white"
            />
          </div>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="bg-[#01a684] text-white rounded-xl px-4 py-2.5 flex items-center justify-center gap-1.5 font-bold text-xs shadow-xs cursor-pointer hover:opacity-90 border-0 shrink-0"
          >
            <Plus size={15} /> Tambah Menu Baru
          </button>
        </div>

        {/* FILTER KATEGORI */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {['Semua', ...daftarKategori].map((kat) => (
            <button
              key={kat}
              type="button"
              onClick={() => setSelectedKategori(kat)}
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold shrink-0 cursor-pointer border-0 transition-all ${
                selectedKategori === kat
                  ? 'bg-[#181b2b] text-white shadow-2xs'
                  : 'bg-white/80 text-[#86899B] hover:text-[#181b2b]'
              }`}
            >
              {kat}
            </button>
          ))}
        </div>

        {/* DAFTAR PRODUK */}
        <section className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white p-3 lg:p-6 shadow-xs">
          <div className="pb-3 mb-3 border-b border-[#E9EBED] flex justify-between items-center">
            <h2 className="font-bold text-xs uppercase text-[#181b2b] tracking-wider">Daftar Menu Outlet</h2>
            <span className="text-xs text-[#01a684] font-bold">{filteredProducts.length} Menu</span>
          </div>

          {loading ? (
            <p className="text-xs text-center text-[#86899B] py-10">Memuat katalog produk...</p>
          ) : filteredProducts.length === 0 ? (
            <p className="text-xs text-center text-[#86899B] py-10">Belum ada produk terdaftar.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 lg:gap-4">
              {filteredProducts.map((item) => {
                const nama = item.nama || item.name || 'Produk';
                const harga = Number(item.harga_jual ?? item.price ?? 0);
                const hpp = Number(item.hpp || 0);
                const isResep = (item.tipe_stok || 'manual') === 'bahan';
                const stokManual = Number(item.stok_manual ?? item.stok ?? 0);

                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-2xl border border-[#E9EBED] p-3 shadow-2xs flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      {/* Avatar Inisial Produk (Tanpa Foto Cup Kopi Default) */}
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200/70 text-[#01a684] font-black text-sm flex items-center justify-center shrink-0 select-none">
                          {getProductInitials(nama)}
                        </div>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#01a684] hover:bg-emerald-50 bg-transparent border-0 cursor-pointer"
                            title="Edit Produk & Resep"
                          >
                            <Settings2 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduk(item.id)}
                            className="p-1.5 rounded-lg text-rose-400 hover:text-rose-600 hover:bg-rose-50 bg-transparent border-0 cursor-pointer"
                            title="Hapus"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      <h4 className="text-xs font-bold text-[#181b2b] line-clamp-2 leading-snug">{nama}</h4>
                      <div className="flex flex-wrap gap-1 mt-1">
                        <span className="text-[9px] text-[#86899B] bg-slate-100 px-1.5 py-0.5 rounded font-medium">
                          {item.kategori || 'Umum'}
                        </span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                            isResep ? 'bg-indigo-50 text-indigo-600' : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {isResep ? 'Resep Gudang' : `Stok: ${stokManual} ${item.satuan || 'Pcs'}`}
                        </span>
                      </div>
                    </div>

                    <div className="bg-[#F1F2F6]/80 p-2 rounded-xl grid grid-cols-2 gap-1 text-[10px]">
                      <div>
                        <span className="text-[8px] text-[#86899B] block uppercase font-bold">HPP</span>
                        <span className="font-bold text-slate-700">Rp {formatRupiah(hpp)}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[8px] text-[#86899B] block uppercase font-bold">Jual</span>
                        <span className="font-black text-[#01a684]">Rp {formatRupiah(harga)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* ==================== MODAL TAMBAH / EDIT PRODUK & RESEP ==================== */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 lg:p-5">
          <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl flex flex-col max-h-[92vh] border border-[#E9EBED] overflow-hidden text-xs">
            {/* Header Modal */}
            <div className="p-4 border-b border-[#E9EBED] flex justify-between items-center bg-white shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#01a684] font-black text-xs flex items-center justify-center">
                  {getProductInitials(formNama || 'Menu Baru')}
                </div>
                <div>
                  <h3 className="font-bold text-xs lg:text-sm uppercase tracking-wider text-[#181b2b]">
                    {editingId ? 'Edit Menu & Resep' : 'Tambah Menu & Resep Baru'}
                  </h3>
                  <span className="text-[10px] text-[#86899B]">Avatar otomatis memakai inisial nama menu</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-[#86899B] hover:text-[#181b2b] bg-transparent border-0 cursor-pointer p-1"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body Modal Scrollable */}
            <form onSubmit={handleSaveProduk} className="p-4 overflow-y-auto flex-1 flex flex-col gap-3.5">
              {/* Nama Produk */}
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">Nama Produk / Menu</label>
                <input
                  type="text"
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  placeholder="Cth: Kopi Susu Gula Aren"
                  className="w-full bg-[#F1F2F6] rounded-xl p-3 font-bold text-xs text-[#181b2b] outline-none focus:ring-2 focus:ring-[#01a684]"
                  required
                />
              </div>

              {/* Kategori & SKU */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">Kategori</label>
                  <select
                    value={formKategori}
                    onChange={(e) => setFormKategori(e.target.value)}
                    className="w-full bg-[#F1F2F6] rounded-xl p-2.5 font-semibold text-xs outline-none"
                  >
                    {daftarKategori.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">Kode SKU</label>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    className="w-full bg-[#F1F2F6] rounded-xl p-2.5 font-mono font-bold text-xs outline-none"
                  />
                </div>
              </div>

              {/* Sumber Pengurangan Stok */}
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1.5">
                  Sumber Pengurangan Stok
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTipeStok('bahan')}
                    className={`py-2.5 rounded-xl font-bold text-xs border cursor-pointer transition-all ${
                      tipeStok === 'bahan'
                        ? 'bg-[#01a684] text-white border-[#01a684] shadow-2xs'
                        : 'bg-white text-[#86899B] border-[#E9EBED]'
                    }`}
                  >
                    Resep Bahan Baku
                  </button>
                  <button
                    type="button"
                    onClick={() => setTipeStok('manual')}
                    className={`py-2.5 rounded-xl font-bold text-xs border cursor-pointer transition-all ${
                      tipeStok === 'manual'
                        ? 'bg-[#01a684] text-white border-[#01a684] shadow-2xs'
                        : 'bg-white text-[#86899B] border-[#E9EBED]'
                    }`}
                  >
                    Stok Manual
                  </button>
                </div>
              </div>

              {/* KONDISI A: RESEP BAHAN BAKU DENGAN KONVERSI SATUAN & AUTO MODAL */}
              {tipeStok === 'bahan' ? (
                <div className="bg-[#F1F2F6]/80 rounded-2xl p-3.5 border border-[#E9EBED] flex flex-col gap-2.5">
                  <div className="flex justify-between items-center">
                    <div>
                      <span className="font-bold text-xs text-[#181b2b] block">Pilih Bahan dari Gudang</span>
                      <span className="text-[10px] text-[#86899B]">
                        Satuan takaran otomatis dikonversi ke stok gudang
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddResepRow}
                      className="text-[#01a684] font-bold text-xs bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-xl border border-emerald-200 cursor-pointer flex items-center gap-1"
                    >
                      <Plus size={13} /> Bahan
                    </button>
                  </div>

                  {resepList.length === 0 ? (
                    <p className="text-[11px] text-[#86899B] text-center py-3 bg-white rounded-xl border border-dashed border-slate-200">
                      Klik <b>+ Bahan</b> untuk memilih komposisi bahan baku produk ini.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {resepList.map((row, idx) => {
                        const bahanObj = masterBahan.find((b) => String(b.id) === String(row.bahanId));
                        const unitOptions = getCompatibleUnits(bahanObj?.satuan);
                        const rowCost = calculateRecipeItemCost(row);
                        const convertedQty = convertToWarehouseUnit(row.qty, row.satuan, bahanObj?.satuan);

                        return (
                          <div key={idx} className="bg-white p-2.5 rounded-xl border border-[#E9EBED] flex flex-col gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <select
                                value={row.bahanId}
                                onChange={(e) => handleChangeResepBahan(idx, e.target.value)}
                                className="flex-1 bg-[#F1F2F6] rounded-lg p-2 font-semibold text-[11px] outline-none min-w-0"
                              >
                                {masterBahan.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.nama} (Sisa: {b.stok} {b.satuan})
                                  </option>
                                ))}
                              </select>

                              <input
                                type="number"
                                step="any"
                                placeholder="Qty"
                                value={row.qty}
                                onChange={(e) => handleUpdateResepField(idx, 'qty', e.target.value)}
                                className="w-16 bg-[#F1F2F6] rounded-lg p-2 font-bold text-[11px] text-center outline-none"
                                required
                              />

                              {/* Dropdown Pilihan Satuan (Gram / kg / ml / Liter) */}
                              <select
                                value={row.satuan}
                                onChange={(e) => handleUpdateResepField(idx, 'satuan', e.target.value)}
                                className="w-20 bg-emerald-50 text-[#01a684] border border-emerald-200 rounded-lg p-2 font-bold text-[11px] outline-none cursor-pointer"
                              >
                                {unitOptions.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={() => handleRemoveResepRow(idx)}
                                className="text-rose-400 hover:text-rose-600 p-1 bg-transparent border-0 cursor-pointer shrink-0"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>

                            {/* Info Harga Modal Mentah & Konversi Gudang */}
                            <div className="flex justify-between items-center text-[10px] px-1 text-[#86899B]">
                              <span>
                                Potong gudang:{' '}
                                <b className="text-slate-700">
                                  {Number(convertedQty.toFixed(4))} {bahanObj?.satuan || ''}
                                </b>
                              </span>
                              <span className="font-bold text-[#01a684]">
                                Modal bahan: Rp {formatRupiah(rowCost)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Ringkasan Total Modal Bahan Baku */}
                  <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl p-2.5 flex justify-between items-center">
                    <span className="text-[11px] font-bold text-[#181b2b] flex items-center gap-1.5">
                      <Calculator size={14} className="text-[#01a684]" /> Total Harga Modal Bahan Baku
                    </span>
                    <span className="text-xs font-black text-[#01a684]">
                      Rp {formatRupiah(totalModalBahanUtama)}
                    </span>
                  </div>
                </div>
              ) : (
                /* KONDISI B: STOK MANUAL */
                <div className="grid grid-cols-3 gap-2 bg-[#F1F2F6]/80 p-3 rounded-2xl border border-[#E9EBED]">
                  <div>
                    <label className="block text-[9px] font-bold uppercase text-[#86899B] mb-1">Stok Awal</label>
                    <input
                      type="number"
                      value={formStokManual}
                      onChange={(e) => setFormStokManual(e.target.value)}
                      placeholder="0"
                      className="w-full bg-white rounded-xl p-2.5 font-bold text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-bold uppercase text-[#86899B] mb-1">Satuan</label>
                    <input
                      type="text"
                      value={formSatuanManual}
                      onChange={(e) => setFormSatuanManual(e.target.value)}
                      placeholder="Pcs"
                      className="w-full bg-white rounded-xl p-2.5 font-semibold text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-bold uppercase text-[#86899B] mb-1">Limit Min</label>
                    <input
                      type="number"
                      value={formStokMin}
                      onChange={(e) => setFormStokMin(e.target.value)}
                      placeholder="5"
                      className="w-full bg-white rounded-xl p-2.5 font-bold text-xs outline-none"
                    />
                  </div>
                </div>
              )}

              {/* ==================== PANEL REFERENSI HPP & AI PRICING AGENT ==================== */}
              <div className="bg-gradient-to-br from-slate-900 via-[#181b2b] to-slate-900 text-white rounded-2xl p-3.5 flex flex-col gap-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-[#01a684]/20 text-emerald-400 flex items-center justify-center">
                      <Bot size={16} />
                    </div>
                    <div>
                      <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                        AI Pricing &amp; Kalkulator Beban Outlet
                      </h4>
                      <p className="text-[9px] text-slate-400">
                        Hitung HPP riil (Bahan + Gaji Staf + Listrik + Cup) &amp; rekomendasi harga jual
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAiAgent(!showAiAgent)}
                    className="text-[10px] font-bold text-emerald-300 underline bg-transparent border-0 cursor-pointer"
                  >
                    {showAiAgent ? 'Tutup' : 'Buka'}
                  </button>
                </div>

                {showAiAgent && (
                  <>
                    {/* Rincian Beban Operasional */}
                    <div className="grid grid-cols-2 gap-2 bg-white/5 p-2.5 rounded-xl border border-white/10 text-[10px]">
                      <div>
                        <span className="text-slate-400 block">Gaji Staf (Otomatis DB)</span>
                        <strong className="text-white text-xs">Rp {formatRupiah(totalGajiStafBulanan)} / bln</strong>
                      </div>
                      <div>
                        <label className="text-slate-400 block">Listrik, Air &amp; Sewa / bln</label>
                        <input
                          type="text"
                          value={formatRupiah(overheadBulanan)}
                          onChange={(e) => setOverheadBulanan(String(parseRupiah(e.target.value)))}
                          className="w-full bg-white/10 text-white rounded-lg px-2 py-1 font-bold text-xs outline-none mt-0.5"
                        />
                      </div>
                      <div>
                        <label className="text-slate-400 block">Biaya Cup / Kemasan (per porsi)</label>
                        <input
                          type="text"
                          value={formatRupiah(kemasanPerPorsi)}
                          onChange={(e) => setKemasanPerPorsi(String(parseRupiah(e.target.value)))}
                          className="w-full bg-white/10 text-white rounded-lg px-2 py-1 font-bold text-xs outline-none mt-0.5"
                        />
                      </div>
                      <div>
                        <label className="text-slate-400 block">Target Jual Outlet / bln (Porsi)</label>
                        <input
                          type="number"
                          value={estimasiPorsiBulanan}
                          onChange={(e) => setEstimasiPorsiBulanan(e.target.value)}
                          className="w-full bg-white/10 text-white rounded-lg px-2 py-1 font-bold text-xs outline-none mt-0.5"
                        />
                      </div>
                    </div>

                    {/* Ringkasan HPP Aktual */}
                    <div className="flex justify-between items-center bg-emerald-500/15 border border-emerald-400/30 px-3 py-2 rounded-xl text-[11px]">
                      <div>
                        <span className="text-slate-300 block text-[9px]">
                          Bahan Rp {formatRupiah(totalModalBahanUtama)} + Beban/Cup Rp {formatRupiah(totalOverheadPerPorsi)}
                        </span>
                        <strong className="text-emerald-300">Referensi Total HPP Aktual:</strong>
                      </div>
                      <span className="text-sm font-black text-white">Rp {formatRupiah(totalHppRekomendasi)}</span>
                    </div>

                    {/* 3 Pilihan Harga Jual Rekomendasi */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {aiPriceTiers.map((tier) => (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => {
                            setFormHpp(formatRupiah(totalHppRekomendasi));
                            setFormHargaJual(formatRupiah(tier.price));
                          }}
                          className={`p-2 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between gap-1 ${
                            tier.recommended
                              ? 'bg-[#01a684] text-white border border-emerald-300'
                              : 'bg-white/10 hover:bg-white/15 text-white border border-white/10'
                          }`}
                        >
                          <span className="text-[8px] font-bold uppercase opacity-90">{tier.label}</span>
                          <span className="text-xs font-black">Rp {formatRupiah(tier.price)}</span>
                          <span className="text-[8px] opacity-80">{tier.marginLabel} • Klik Pakai</span>
                        </button>
                      ))}
                    </div>

                    {/* Tombol Analisis Tren Pasar AI */}
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={handleRunAiAnalysis}
                        disabled={isAnalyzingAi}
                        className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-300 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer border border-white/10"
                      >
                        <Zap size={13} className={isAnalyzingAi ? 'animate-spin' : ''} />
                        {isAnalyzingAi ? 'Menganalisis Harga Pasar Sekitar...' : 'Cek Referensi Harga Pasar Sekitar (AI)'}
                      </button>

                      {aiMarketInsight && (
                        <div className="bg-white/10 rounded-xl p-2.5 text-[10px] text-slate-200 leading-relaxed border border-emerald-400/20">
                          <div className="flex justify-between font-bold text-emerald-300 mb-0.5">
                            <span>Kisaran Pasar Sekitar: {aiMarketInsight.pasarRange}</span>
                            <span>{aiMarketInsight.updatedAt}</span>
                          </div>
                          <p>{aiMarketInsight.saranStrategi}</p>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* INPUT HARGA HPP & HARGA JUAL FINAL */}
              <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-3 grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-[#181b2b] mb-1">Harga HPP (Modal)</label>
                  <input
                    type="text"
                    value={formHpp}
                    onChange={(e) => setFormHpp(formatRupiah(e.target.value))}
                    placeholder={formatRupiah(totalHppRekomendasi) || '10.000'}
                    className="w-full bg-white border border-emerald-200 rounded-xl p-2.5 font-black text-xs text-[#181b2b] outline-none"
                    required={!pakaiVarian}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#181b2b] mb-1">Harga Jual (Retail)</label>
                  <input
                    type="text"
                    value={formHargaJual}
                    onChange={(e) => setFormHargaJual(formatRupiah(e.target.value))}
                    placeholder="20.000"
                    className="w-full bg-white border border-emerald-200 rounded-xl p-2.5 font-black text-xs text-[#01a684] outline-none"
                    required={!pakaiVarian}
                  />
                </div>
              </div>

              {/* OPSI VARIAN PRODUK */}
              <div className="bg-[#F1F2F6]/80 rounded-2xl p-3.5 border border-[#E9EBED] flex flex-col gap-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pakaiVarian}
                    onChange={(e) => {
                      setPakaiVarian(e.target.checked);
                      if (e.target.checked && varianList.length === 0) handleAddVarian();
                    }}
                    className="w-4 h-4 mt-0.5 accent-[#01a684]"
                  />
                  <div>
                    <span className="font-bold text-xs text-[#181b2b] block">Produk Ini Memiliki Varian</span>
                    <span className="text-[10px] text-[#86899B]">
                      Atur HPP, Harga Jual, serta Resep Bahan spesifik per varian (misal: Hot / Ice / Large)
                    </span>
                  </div>
                </label>

                {pakaiVarian && (
                  <div className="flex flex-col gap-2.5 mt-1">
                    {varianList.map((v, vIdx) => (
                      <div key={v.id || vIdx} className="bg-white p-3 rounded-xl border border-[#E9EBED] flex flex-col gap-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="Nama Varian (Cth: Ice Large)"
                            value={v.nama}
                            onChange={(e) => handleUpdateVarian(vIdx, 'nama', e.target.value)}
                            className="flex-1 bg-[#F1F2F6] rounded-lg p-2 font-bold text-xs outline-none"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveVarian(vIdx)}
                            className="text-rose-400 hover:text-rose-600 p-1 bg-transparent border-0 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="HPP Varian (Rp)"
                            value={formatRupiah(v.hpp)}
                            onChange={(e) => handleUpdateVarian(vIdx, 'hpp', formatRupiah(e.target.value))}
                            className="bg-[#F1F2F6] rounded-lg p-2 font-bold text-xs outline-none"
                          />
                          <input
                            type="text"
                            placeholder="Harga Jual Varian (Rp)"
                            value={formatRupiah(v.hargaJual)}
                            onChange={(e) => handleUpdateVarian(vIdx, 'hargaJual', formatRupiah(e.target.value))}
                            className="bg-[#F1F2F6] rounded-lg p-2 font-bold text-xs text-[#01a684] outline-none"
                            required
                          />
                        </div>

                        {tipeStok === 'bahan' && (
                          <div className="pt-1 border-t border-slate-100 flex flex-col gap-1.5">
                            <div className="flex justify-between items-center">
                              <span className="text-[9px] font-bold text-[#86899B] uppercase">Resep Khusus Varian:</span>
                              <button
                                type="button"
                                onClick={() => handleAddVarianResep(vIdx)}
                                className="text-[10px] font-bold text-[#01a684] bg-transparent border-0 cursor-pointer"
                              >
                                + Bahan Varian
                              </button>
                            </div>
                            {(v.resepVarian || []).map((rv, rIdx) => {
                              const bObj = masterBahan.find((b) => String(b.id) === String(rv.bahanId));
                              const uOpts = getCompatibleUnits(bObj?.satuan);
                              return (
                                <div key={rIdx} className="flex items-center gap-1">
                                  <select
                                    value={rv.bahanId}
                                    onChange={(e) => handleUpdateVarianResep(vIdx, rIdx, 'bahanId', e.target.value)}
                                    className="flex-1 bg-[#F1F2F6] rounded-lg p-1.5 text-[10px] font-semibold outline-none"
                                  >
                                    {masterBahan.map((b) => (
                                      <option key={b.id} value={b.id}>
                                        {b.nama}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="number"
                                    step="any"
                                    placeholder="Qty"
                                    value={rv.qty}
                                    onChange={(e) => handleUpdateVarianResep(vIdx, rIdx, 'qty', e.target.value)}
                                    className="w-14 bg-[#F1F2F6] rounded-lg p-1.5 text-[10px] font-bold text-center outline-none"
                                  />
                                  <select
                                    value={rv.satuan}
                                    onChange={(e) => handleUpdateVarianResep(vIdx, rIdx, 'satuan', e.target.value)}
                                    className="w-16 bg-emerald-50 text-[#01a684] rounded-lg p-1.5 text-[10px] font-bold outline-none"
                                  >
                                    {uOpts.map((u) => (
                                      <option key={u} value={u}>
                                        {u}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveVarianResep(vIdx, rIdx)}
                                    className="text-rose-400 p-1 bg-transparent border-0 cursor-pointer"
                                  >
                                    <X size={12} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={handleAddVarian}
                      className="w-full py-2 border border-dashed border-[#01a684] text-[#01a684] rounded-xl font-bold text-xs cursor-pointer bg-white hover:bg-emerald-50"
                    >
                      + Tambah Varian Lain
                    </button>
                  </div>
                )}
              </div>

              {/* TOMBOL SIMPAN */}
              <div className="flex gap-2 pt-3 border-t border-[#E9EBED] mt-1">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 border border-[#E9EBED] text-[#181b2b] rounded-xl font-bold cursor-pointer bg-white"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-3 bg-[#01a684] text-white rounded-xl font-bold cursor-pointer border-0 shadow-sm"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Menu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <OwnerBottomNav />
    </div>
  );
}