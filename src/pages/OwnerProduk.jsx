import { useState, useEffect, useCallback } from 'react';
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
  Package,
  Layers,
  Bot,
  Image as ImageIcon,
  Upload,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';

const createSku = () => `SKU-${Math.floor(100 + Math.random() * 900)}`;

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

const getProductInitials = (name) => {
  if (!name) return 'PR';
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

const getCompatibleUnits = (warehouseUnit) => {
  const u = (warehouseUnit || '').toLowerCase();
  if (u === 'kg' || u === 'gram') return ['Gram', 'kg'];
  if (u === 'liter' || u === 'ml') return ['ml', 'Liter'];
  return [warehouseUnit || 'Pcs'];
};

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

const compressImageFromDevice = (file, maxDimension = 800, quality = 0.72) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Gagal memuat gambar'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

export default function OwnerProduk() {
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [masterBahan, setMasterBahan] = useState([]);
  const [totalGajiStafBulanan, setTotalGajiStafBulanan] = useState(0);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKategori, setSelectedKategori] = useState('Semua');
  const daftarKategori = ['Minuman', 'Makanan', 'Snack', 'Paket', 'Lainnya'];

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formNama, setFormNama] = useState('');
  const [formKategori, setFormKategori] = useState('Minuman');
  const [formSku, setFormSku] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [isCompressingImage, setIsCompressingImage] = useState(false);

  const [tipeStok, setTipeStok] = useState('bahan');
  const [formStokManual, setFormStokManual] = useState('');
  const [formSatuanManual, setFormSatuanManual] = useState('Pcs');
  const [formStokMin, setFormStokMin] = useState('5');

  const [resepList, setResepList] = useState([]);

  const [formHpp, setFormHpp] = useState('');
  const [formHargaJual, setFormHargaJual] = useState('');

  const [pakaiVarian, setPakaiVarian] = useState(false);
  const [varianList, setVarianList] = useState([]);

  const [overheadBulanan, setOverheadBulanan] = useState('1500000');
  const [kemasanPerPorsi, setKemasanPerPorsi] = useState('1200');
  const [estimasiPorsiBulanan, setEstimasiPorsiBulanan] = useState('1000');
  const [aiMarketInsight, setAiMarketInsight] = useState(null);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);

  const getActiveOwnerId = useCallback(async () => {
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
    throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
  }, []);

  const fetchAllData = useCallback(async () => {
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
  }, [getActiveOwnerId]);

  useEffect(() => {
    // Supabase fetches update view state after the network requests complete.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchAllData();
  }, [fetchAllData]);

  const getWarehouseUnitCost = (bahanObj) => {
    if (!bahanObj) return 0;
    const stok = Number(bahanObj.stok || 0);
    const totalBeli = Number(bahanObj.harga_beli || 0);
    if (stok > 0 && totalBeli > 0) {
      return totalBeli / stok;
    }
    return 0;
  };

  const calculateRecipeItemCost = (row) => {
    const bahanObj = masterBahan.find((b) => String(b.id) === String(row.bahanId));
    if (!bahanObj) return 0;
    const unitCost = getWarehouseUnitCost(bahanObj);
    const convertedQty = convertToWarehouseUnit(row.qty, row.satuan, bahanObj.satuan);
    return convertedQty * unitCost;
  };

  const totalModalBahanUtama = resepList.reduce((sum, row) => sum + calculateRecipeItemCost(row), 0);

  const porsiBulananNum = Math.max(1, Number(estimasiPorsiBulanan) || 1);
  const bebanTetapBulanan = Number(totalGajiStafBulanan || 0) + parseRupiah(overheadBulanan);
  const bebanTetapPerPorsi = bebanTetapBulanan / porsiBulananNum;
  const biayaKemasanNum = parseRupiah(kemasanPerPorsi);
  const totalOverheadPerPorsi = Math.round(bebanTetapPerPorsi + biayaKemasanNum);

  const totalHppRekomendasi = Math.round(
    (tipeStok === 'bahan' ? totalModalBahanUtama : parseRupiah(formHpp)) + totalOverheadPerPorsi
  );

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

  const handlePickProductImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Pilih file gambar yang valid (JPG, PNG, WEBP, dll).');
      return;
    }
    setIsCompressingImage(true);
    try {
      const compressed = await compressImageFromDevice(file, 800, 0.72);
      setFormImageUrl(compressed);
    } catch (err) {
      alert('Gagal memproses gambar: ' + err.message);
    } finally {
      setIsCompressingImage(false);
      e.target.value = '';
    }
  };

  const handleOpenAddModal = () => {
    setEditingId(null);
    setFormNama('');
    setFormKategori('Minuman');
    setFormSku(createSku());
    setFormImageUrl('');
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
    setFormSku(item.sku || createSku());
    setFormImageUrl(item.image_url || '');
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
        satuan: compatible[0],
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
        sku: formSku || createSku(),
        tipe_stok: tipeStok,
        stok_manual: tipeStok === 'manual' ? Number(formStokManual) || 0 : 0,
        satuan: formSatuanManual || 'Pcs',
        stok_min: Number(formStokMin) || 5,
        hpp: finalHpp,
        harga_jual: finalHargaJual,
        pakai_varian: pakaiVarian,
        varian: cleanedVarian,
        resep: cleanedResep,
        image_url: formImageUrl ? formImageUrl : null,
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
    const matchSearch =
      nama.includes(searchQuery.toLowerCase()) ||
      (p.sku || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchKat =
      selectedKategori === 'Semua' || kat.toLowerCase() === selectedKategori.toLowerCase();
    return matchSearch && matchKat;
  });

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

      <main className="p-3 lg:p-8 max-w-md md:max-w-3xl lg:max-w-7xl mx-auto flex flex-col gap-3 lg:gap-6">
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-4 lg:p-8 shadow-md flex flex-col gap-2">
          <span className="text-[9px] lg:text-xs font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
            <Package size={12} /> KATALOG MENU, RESEP &amp; AI PRICING
          </span>
          <h2 className="text-sm lg:text-2xl font-black tracking-tight">Manajemen Produk &amp; HPP Otomatis</h2>
          <p className="text-[10px] lg:text-sm text-slate-300 leading-relaxed max-w-2xl">
            Atur takaran resep dalam satuan Gram/ml yang otomatis terkonversi ke stok gudang, lengkap dengan kalkulasi modal bahan dan rekomendasi harga berbasis beban operasional.
          </p>
        </div>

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
                      <div className="flex items-start justify-between gap-2 mb-2">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={nama}
                            className="w-11 h-11 rounded-2xl object-cover border border-[#E9EBED] shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200/70 text-[#01a684] font-black text-sm flex items-center justify-center shrink-0 select-none">
                            {getProductInitials(nama)}
                          </div>
                        )}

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

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 lg:p-5">
          <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl flex flex-col max-h-[88vh] border border-[#E9EBED] overflow-hidden text-xs">
            <div className="p-4 border-b border-[#E9EBED] flex justify-between items-center bg-white shrink-0">
              <div className="flex items-center gap-2.5">
                {formImageUrl ? (
                  <img
                    src={formImageUrl}
                    alt="Preview"
                    className="w-9 h-9 rounded-xl object-cover border border-[#E9EBED] shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#01a684] font-black text-xs flex items-center justify-center shrink-0">
                    {getProductInitials(formNama || 'Menu Baru')}
                  </div>
                )}
                <div>
                  <h3 className="font-bold text-xs lg:text-sm uppercase tracking-wider text-[#181b2b]">
                    {editingId ? 'Edit Menu & Resep' : 'Tambah Menu & Resep Baru'}
                  </h3>
                  <span className="text-[10px] text-[#86899B]">Foto opsional dari device atau inisial nama menu</span>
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

            <form onSubmit={handleSaveProduk} className="p-4 overflow-y-auto flex-1 flex flex-col gap-3.5 pb-10">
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

              <div className="bg-[#F8F9FB] rounded-2xl p-3 border border-[#E9EBED] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-white border border-[#E9EBED] flex items-center justify-center overflow-hidden shrink-0">
                    {formImageUrl ? (
                      <img src={formImageUrl} alt="Foto Produk" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon size={18} className="text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase text-[#181b2b] block">
                      Gambar Produk (Dari Device)
                    </span>
                    <span className="text-[10px] text-[#86899B] block truncate">
                      {isCompressingImage
                        ? 'Mengompresi gambar...'
                        : formImageUrl
                        ? 'Gambar terpasang'
                        : 'Pilih foto dari galeri / kamera perangkat'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <label className="px-2.5 py-1.5 rounded-xl bg-[#01a684] text-white font-bold text-[10px] cursor-pointer hover:opacity-90 flex items-center gap-1">
                    <Upload size={11} /> Pilih Foto
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePickProductImage}
                      className="hidden"
                    />
                  </label>
                  {formImageUrl && (
                    <button
                      type="button"
                      onClick={() => setFormImageUrl('')}
                      className="px-2 py-1.5 rounded-xl bg-rose-50 text-rose-600 font-bold text-[10px] border-0 cursor-pointer"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>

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
                    Stok Manual (Non-Resep)
                  </button>
                </div>
              </div>

              {tipeStok === 'manual' && (
                <div className="grid grid-cols-3 gap-2 bg-[#F8F9FB] p-3 rounded-2xl border border-[#E9EBED]">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">Stok Awal</label>
                    <input
                      type="number"
                      value={formStokManual}
                      onChange={(e) => setFormStokManual(e.target.value)}
                      placeholder="0"
                      className="w-full bg-white rounded-xl p-2 font-bold text-xs border border-[#E9EBED] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">Satuan</label>
                    <input
                      type="text"
                      value={formSatuanManual}
                      onChange={(e) => setFormSatuanManual(e.target.value)}
                      placeholder="Pcs"
                      className="w-full bg-white rounded-xl p-2 font-bold text-xs border border-[#E9EBED] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">Stok Min.</label>
                    <input
                      type="number"
                      value={formStokMin}
                      onChange={(e) => setFormStokMin(e.target.value)}
                      placeholder="5"
                      className="w-full bg-white rounded-xl p-2 font-bold text-xs border border-[#E9EBED] outline-none"
                    />
                  </div>
                </div>
              )}

              {tipeStok === 'bahan' && (
                <div className="bg-[#F8F9FB] p-3 rounded-2xl border border-[#E9EBED] flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-[#181b2b] flex items-center gap-1">
                      <Layers size={13} className="text-[#01a684]" /> Komposisi Resep Bahan
                    </span>
                    <button
                      type="button"
                      onClick={handleAddResepRow}
                      className="px-2.5 py-1 rounded-lg bg-[#01a684] text-white font-bold text-[10px] border-0 cursor-pointer flex items-center gap-1"
                    >
                      <Plus size={12} /> Tambah Bahan
                    </button>
                  </div>

                  {resepList.length === 0 ? (
                    <p className="text-[10px] text-[#86899B] text-center py-3">
                      Belum ada bahan di resep. Klik "Tambah Bahan".
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {resepList.map((row, idx) => {
                        const bahanObj = masterBahan.find((b) => String(b.id) === String(row.bahanId));
                        const units = getCompatibleUnits(bahanObj?.satuan);
                        const rowCost = calculateRecipeItemCost(row);

                        return (
                          <div
                            key={idx}
                            className="bg-white p-2.5 rounded-xl border border-[#E9EBED] flex flex-col gap-2"
                          >
                            <div className="flex items-center gap-2">
                              <select
                                value={row.bahanId}
                                onChange={(e) => handleChangeResepBahan(idx, e.target.value)}
                                className="flex-1 bg-[#F1F2F6] rounded-lg px-2 py-1.5 text-xs font-semibold outline-none"
                              >
                                {masterBahan.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.nama} ({b.stok} {b.satuan})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleRemoveResepRow(idx)}
                                className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg bg-transparent border-0 cursor-pointer"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-1">
                                <input
                                  type="number"
                                  step="any"
                                  value={row.qty}
                                  onChange={(e) => handleUpdateResepField(idx, 'qty', e.target.value)}
                                  placeholder="Takaran"
                                  className="w-24 bg-[#F1F2F6] rounded-lg px-2 py-1.5 text-xs font-bold outline-none"
                                />
                                <select
                                  value={row.satuan}
                                  onChange={(e) => handleUpdateResepField(idx, 'satuan', e.target.value)}
                                  className="bg-[#F1F2F6] rounded-lg px-2 py-1.5 text-xs font-semibold outline-none"
                                >
                                  {units.map((u) => (
                                    <option key={u} value={u}>
                                      {u}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <span className="text-[10px] font-bold text-slate-600">
                                Modal: Rp {formatRupiah(rowCost)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#E9EBED] flex justify-between items-center text-xs">
                    <span className="font-bold text-[#86899B]">Total Modal Bahan Resep:</span>
                    <span className="font-black text-[#181b2b]">
                      Rp {formatRupiah(totalModalBahanUtama)}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">
                    HPP / Modal (Rp)
                  </label>
                  <input
                    type="text"
                    value={formHpp}
                    onChange={(e) => setFormHpp(formatRupiah(parseRupiah(e.target.value)))}
                    placeholder={tipeStok === 'bahan' ? formatRupiah(totalModalBahanUtama) : '0'}
                    className="w-full bg-[#F1F2F6] rounded-xl p-2.5 font-bold text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">
                    Harga Jual (Rp)
                  </label>
                  <input
                    type="text"
                    value={formHargaJual}
                    onChange={(e) => setFormHargaJual(formatRupiah(parseRupiah(e.target.value)))}
                    placeholder="0"
                    className="w-full bg-[#F1F2F6] rounded-xl p-2.5 font-black text-xs text-[#01a684] outline-none"
                  />
                </div>
              </div>

              <div className="bg-emerald-50/60 border border-emerald-200/70 rounded-2xl p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase text-[#01a684] flex items-center gap-1">
                    <Bot size={13} /> Rekomendasi Harga &amp; Beban Operasional
                  </span>
                  <button
                    type="button"
                    onClick={handleRunAiAnalysis}
                    disabled={isAnalyzingAi}
                    className="px-2.5 py-1 rounded-lg bg-[#181b2b] text-white font-bold text-[10px] border-0 cursor-pointer flex items-center gap-1"
                  >
                    <Sparkles size={11} /> {isAnalyzingAi ? 'Analisis...' : 'Analisis'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <div>
                    <span className="text-[#86899B] block font-bold">Kemasan/Porsi</span>
                    <input
                      type="text"
                      value={kemasanPerPorsi}
                      onChange={(e) => setKemasanPerPorsi(formatRupiah(parseRupiah(e.target.value)))}
                      className="w-full bg-white rounded-lg p-1.5 font-bold border border-emerald-200 mt-0.5 outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[#86899B] block font-bold">Overhead/Bln</span>
                    <input
                      type="text"
                      value={overheadBulanan}
                      onChange={(e) => setOverheadBulanan(formatRupiah(parseRupiah(e.target.value)))}
                      className="w-full bg-white rounded-lg p-1.5 font-bold border border-emerald-200 mt-0.5 outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[#86899B] block font-bold">Target Porsi/Bln</span>
                    <input
                      type="number"
                      value={estimasiPorsiBulanan}
                      onChange={(e) => setEstimasiPorsiBulanan(e.target.value)}
                      className="w-full bg-white rounded-lg p-1.5 font-bold border border-emerald-200 mt-0.5 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {aiPriceTiers.map((tier) => (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setFormHargaJual(formatRupiah(tier.price))}
                      className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                        tier.recommended
                          ? 'bg-white border-[#01a684] shadow-2xs'
                          : 'bg-white/80 border-emerald-200/70'
                      }`}
                    >
                      <span className="text-[9px] font-bold text-[#86899B] block">{tier.label}</span>
                      <strong className="text-xs font-black text-[#01a684] block">
                        Rp {formatRupiah(tier.price)}
                      </strong>
                    </button>
                  ))}
                </div>

                {aiMarketInsight && (
                  <div className="bg-white rounded-xl p-2.5 border border-emerald-200 text-[10px] text-slate-700 space-y-1">
                    <div className="font-bold text-[#181b2b]">
                      Kisaran Pasar: {aiMarketInsight.pasarRange}
                    </div>
                    <p className="text-slate-600 leading-relaxed">{aiMarketInsight.saranStrategi}</p>
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-3 pb-4 border-t border-[#E9EBED] bg-white">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-[#E9EBED] text-[#181b2b] font-bold text-xs cursor-pointer bg-white"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isCompressingImage}
                  className="flex-1 py-2.5 rounded-xl bg-[#01a684] hover:opacity-95 text-white font-bold text-xs border-0 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-60"
                >
                  <Check size={14} /> {isSubmitting ? 'Menyimpan...' : 'Simpan Produk'}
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