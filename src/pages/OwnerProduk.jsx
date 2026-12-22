import { confirmDialog, notify } from '../notifications';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Search,
  Plus,
  Trash2,
  Settings2,
  X,
  Check,
  Package,
  Layers,
  Bot,
  Image as ImageIcon,
  Upload,
  LoaderCircle,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { getActiveOwnerId as resolveActiveOwnerId } from '../ownerContext';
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

const DEFAULT_PRODUCT_CATEGORIES = ['Minuman', 'Makanan', 'Snack', 'Paket', 'Lainnya'];
const MAX_PRODUCT_IMAGE_SIZE = 5 * 1024 * 1024;
const getMissingProductColumn = (error) => {
  const message = (error?.message || '').toLowerCase();
  if (!message.includes('schema cache')) return '';
  return ['image_url', 'satuan'].find((column) => message.includes(column)) || '';
};
const PRODUCT_IMAGE_REFERENCES = [
  {
    name: 'Kopi',
    tags: 'kopi minuman coffee latte',
    url: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Latte',
    tags: 'kopi minuman latte coffee',
    url: 'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Teh',
    tags: 'teh tea minuman',
    url: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Jus Buah',
    tags: 'jus juice buah minuman',
    url: 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Burger',
    tags: 'burger roti daging makanan',
    url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Pizza',
    tags: 'pizza makanan roti',
    url: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Salad',
    tags: 'salad sayur makanan sehat',
    url: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Donat',
    tags: 'donat donut roti snack',
    url: 'https://images.unsplash.com/photo-1551024506-0bccd828d307?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Kue',
    tags: 'kue cake dessert manis',
    url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Es Krim',
    tags: 'es krim ice cream dessert',
    url: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Makanan',
    tags: 'makanan nasi hidangan',
    url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=320&h=320&q=60',
  },
  {
    name: 'Ayam Panggang',
    tags: 'ayam daging panggang makanan',
    url: 'https://images.unsplash.com/photo-1532550907401-a500c9a57435?auto=format&fit=crop&w=320&h=320&q=60',
  },
];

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
  const [daftarKategori, setDaftarKategori] = useState(DEFAULT_PRODUCT_CATEGORIES);
  const [kategoriError, setKategoriError] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isKategoriModalOpen, setIsKategoriModalOpen] = useState(false);
  const [isImagePickerOpen, setIsImagePickerOpen] = useState(false);
  const [searchReferenceImages, setSearchReferenceImages] = useState('');
  const [formKategoriBaru, setFormKategoriBaru] = useState('');
  const [isSavingKategori, setIsSavingKategori] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formNama, setFormNama] = useState('');
  const [formKategori, setFormKategori] = useState('Minuman');
  const [formSku, setFormSku] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [isCompressingImage, setIsCompressingImage] = useState(false);
  const galleryInputRef = useRef(null);

  const [tipeStok, setTipeStok] = useState('bahan');
  const [formStokManual, setFormStokManual] = useState('');
  const [formSatuanManual, setFormSatuanManual] = useState('Pcs');
  const [formStokMin, setFormStokMin] = useState('5');

  const [resepList, setResepList] = useState([]);

  const [formHpp, setFormHpp] = useState('');
  const [formHargaJual, setFormHargaJual] = useState('');

  const [pakaiVarian, setPakaiVarian] = useState(false);
  const [varianList, setVarianList] = useState([]);

  const [overheadBulanan, setOverheadBulanan] = useState('0');
  const [kemasanPerPorsi, setKemasanPerPorsi] = useState('1200');
  const [estimasiPorsiBulanan, setEstimasiPorsiBulanan] = useState('1000');
  const [marketSearchQuery, setMarketSearchQuery] = useState('');

  const getActiveOwnerId = useCallback(async () => {
    return resolveActiveOwnerId('owner');
  }, []);

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      const currentOwnerId = await getActiveOwnerId();

      const [productResult, ingredientResult, staffResult, expenseResult] = await Promise.all([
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
          .select('*')
          .eq('owner_id', currentOwnerId),
        supabase
          .from('monthly_expense_estimates')
          .select('listrik_air, sewa_tempat, internet_wifi, maintenance, lainnya')
          .eq('owner_id', currentOwnerId)
          .maybeSingle(),
      ]);
      const queryError = [productResult, ingredientResult, staffResult, expenseResult]
        .find((result) => result.error)?.error;
      if (queryError) throw queryError;

      const prodData = productResult.data;
      const bahanData = ingredientResult.data;
      const stafData = staffResult.data;
      const expenseData = expenseResult.data;

      setProducts(prodData || []);
      setMasterBahan(bahanData || []);
      const totalBiayaOperasional =
        Number(expenseData?.listrik_air || 0) +
        Number(expenseData?.sewa_tempat || 0) +
        Number(expenseData?.internet_wifi || 0) +
        Number(expenseData?.maintenance || 0) +
        Number(expenseData?.lainnya || 0);
      setOverheadBulanan(formatRupiah(totalBiayaOperasional));

      setKategoriError('');
      try {
        const { data: kategoriData, error: kategoriFetchError } = await supabase
          .from('product_categories')
          .select('nama_kategori')
          .eq('owner_id', currentOwnerId)
          .order('nama_kategori', { ascending: true });
        if (kategoriFetchError) throw kategoriFetchError;

        if (kategoriData?.length) {
          setDaftarKategori(kategoriData.map((item) => item.nama_kategori));
        } else {
          const { error: seedError } = await supabase.from('product_categories').insert(
            DEFAULT_PRODUCT_CATEGORIES.map((nama_kategori) => ({
              owner_id: currentOwnerId,
              nama_kategori,
            }))
          );
          if (seedError) throw seedError;
          setDaftarKategori(DEFAULT_PRODUCT_CATEGORIES);
        }
      } catch (error) {
        const message = error?.message || String(error);
        setKategoriError(message);
        console.error('Gagal memuat kategori produk:', message);
      }

      const sumGaji = (stafData || []).reduce((acc, s) => {
        if (s.role !== 'owner') {
          return (
            acc +
            (Number(s.gaji_pokok) || 0) +
            (Number(s.uang_makan) || 0) +
            (Number(s.tunjangan) || 0)
          );
        }
        return acc;
      }, 0);
      setTotalGajiStafBulanan(sumGaji);
    } catch (err) {
      setKategoriError(err?.message || String(err));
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
  const bebanMaintenancePerPorsi = parseRupiah(overheadBulanan) / porsiBulananNum;
  const gajiStafPerPorsi = Number(totalGajiStafBulanan || 0) / porsiBulananNum;
  const bebanTetapPerPorsi = bebanMaintenancePerPorsi + gajiStafPerPorsi;
  const biayaKemasanNum = parseRupiah(kemasanPerPorsi);
  const totalOverheadPerPorsi = Math.round(bebanTetapPerPorsi + biayaKemasanNum);
  const hppDasarPerPorsi =
    parseRupiah(formHpp) > 0
      ? parseRupiah(formHpp)
      : tipeStok === 'bahan'
        ? totalModalBahanUtama
        : 0;

  const totalHppRekomendasi = Math.round(
    hppDasarPerPorsi + totalOverheadPerPorsi
  );
  const hargaJualForMargin = parseRupiah(formHargaJual);
  const marginPercentage =
    hargaJualForMargin > 0
      ? ((hargaJualForMargin - totalHppRekomendasi) / hargaJualForMargin) * 100
      : 0;

  const roundTo500 = (num) => Math.ceil(num / 500) * 500;
  const priceForMargin = (margin) =>
    totalHppRekomendasi > 0 ? roundTo500(totalHppRekomendasi / (1 - margin)) : 0;
  const hargaJualRekomendasi = priceForMargin(0.55);
  const targetOmzetBulanan = hargaJualRekomendasi * porsiBulananNum;

  const handleSearchMarketPrices = () => {
    const query = [formNama.trim(), formKategori, 'harga menu sekitar'].filter(Boolean).join(' ');
    setMarketSearchQuery(query);
    window.open(
      `https://www.google.com/search?q=${encodeURIComponent(query)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handlePickProductImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!file.type.startsWith('image/')) {
      notify('Pilih file gambar yang valid (JPG, PNG, WEBP, dll).');
      return;
    }
    if (file.size > MAX_PRODUCT_IMAGE_SIZE) {
      notify('Ukuran gambar maksimal 5 MB.');
      return;
    }
    setIsCompressingImage(true);
    try {
      const compressed = await compressImageFromDevice(file, 800, 0.72);
      setFormImageUrl(compressed);
      setIsImagePickerOpen(false);
    } catch (err) {
      notify('Gagal memproses gambar: ' + err.message);
    } finally {
      setIsCompressingImage(false);
    }
  };

  const handleAddKategori = async (e) => {
    e.preventDefault();
    const namaKategori = formKategoriBaru.trim();
    if (!namaKategori) return;
    if (daftarKategori.some((kategori) => kategori.toLowerCase() === namaKategori.toLowerCase())) {
      notify('Kategori tersebut sudah tersedia.');
      return;
    }

    setIsSavingKategori(true);
    try {
      const currentOwnerId = await getActiveOwnerId();
      const { error } = await supabase.from('product_categories').insert([
        { owner_id: currentOwnerId, nama_kategori: namaKategori },
      ]);
      if (error) throw error;

      setDaftarKategori((categories) => [...categories, namaKategori]);
      setFormKategori(namaKategori);
      setFormKategoriBaru('');
      setKategoriError('');
    } catch (error) {
      const message = error?.message || String(error);
      setKategoriError(message);
      console.error('Gagal menambahkan kategori produk:', message);
      notify('Gagal menambahkan kategori produk: ' + message);
    } finally {
      setIsSavingKategori(false);
    }
  };

  const handleDeleteKategori = async (namaKategori) => {
    if (daftarKategori.length <= 1) {
      notify('Minimal harus ada 1 kategori produk.');
      return;
    }
    if (!(await confirmDialog(`Hapus kategori "${namaKategori}"? Produk yang sudah memakai kategori ini tidak ikut dihapus.`))) {
      return;
    }

    try {
      const currentOwnerId = await getActiveOwnerId();
      const { error } = await supabase
        .from('product_categories')
        .delete()
        .eq('owner_id', currentOwnerId)
        .eq('nama_kategori', namaKategori);
      if (error) throw error;

      const categories = daftarKategori.filter((kategori) => kategori !== namaKategori);
      setDaftarKategori(categories);
      if (selectedKategori === namaKategori) setSelectedKategori('Semua');
      if (formKategori === namaKategori) setFormKategori(categories[0]);
      setKategoriError('');
    } catch (error) {
      const message = error?.message || String(error);
      setKategoriError(message);
      console.error('Gagal menghapus kategori produk:', message);
      notify('Gagal menghapus kategori produk: ' + message);
    }
  };

  const handleOpenAddModal = () => {
    setEditingId(null);
    setFormNama('');
    setFormKategori(daftarKategori[0] || 'Lainnya');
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
    setMarketSearchQuery('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (item) => {
    setEditingId(item.id);
    setFormNama(item.nama || item.name || '');
    const itemCategory = item.kategori || item.category || '';
    setFormKategori(
      daftarKategori.includes(itemCategory) ? itemCategory : daftarKategori[0] || 'Lainnya'
    );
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
    setMarketSearchQuery('');
    setIsModalOpen(true);
  };

  const handleAddResepRow = () => {
    if (masterBahan.length === 0) {
      notify('Belum ada bahan baku di Gudang. Tambahkan bahan di menu Bahan terlebih dahulu!');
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
      notify('Nama produk wajib diisi!');
      return;
    }
    if (
      tipeStok === 'bahan' &&
      (!resepList.length ||
        resepList.some((row) => !row.bahanId || !Number.isFinite(Number(row.qty)) || Number(row.qty) <= 0))
    ) {
      notify('Tambahkan minimal satu bahan resep dengan takaran lebih dari 0.');
      return;
    }
    if (
      !Number.isFinite(Number(formStokMin)) ||
      Number(formStokMin) < 0 ||
      (tipeStok === 'manual' &&
        (!Number.isFinite(Number(formStokManual)) || Number(formStokManual) < 0))
    ) {
      notify('Stok dan batas minimum harus berupa angka nol atau lebih.');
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
        kategori: formKategori || daftarKategori[0] || 'Lainnya',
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

      const saveProduct = (productPayload) =>
        editingId
          ? supabase
              .from('products')
              .update(productPayload)
              .eq('id', editingId)
              .eq('owner_id', currentOwnerId)
          : supabase.from('products').insert([productPayload]);
      const payloadToSave = { ...payload };
      const omittedColumns = [];
      let saveResult;
      while (true) {
        saveResult = await saveProduct(payloadToSave);
        if (!saveResult.error) break;

        const missingColumn = getMissingProductColumn(saveResult.error);
        if (!missingColumn || !(missingColumn in payloadToSave)) throw saveResult.error;
        delete payloadToSave[missingColumn];
        omittedColumns.push(missingColumn);
      }

      const actionLabel = editingId ? 'Produk & resep berhasil diperbarui!' : 'Produk & resep baru berhasil ditambahkan!';
      notify(
        omittedColumns.length > 0
          ? `${actionLabel}\nKolom ${omittedColumns.join(', ')} belum tersedia sehingga tidak tersimpan. Terapkan migrasi Supabase untuk menyimpan semua data produk.`
          : actionLabel
      );
      setIsModalOpen(false);
      await fetchAllData();
    } catch (err) {
      console.error('Gagal menyimpan produk:', err.message);
      notify('Gagal menyimpan produk: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteProduk = async (id) => {
    if (!(await confirmDialog('Hapus produk ini dari katalog?'))) return;
    try {
      const ownerId = await getActiveOwnerId();
      const { error } = await supabase.from('products').delete().eq('id', id).eq('owner_id', ownerId);
      if (error) throw error;
      setProducts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      notify('Gagal menghapus produk: ' + err.message);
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
  const filteredReferenceImages = PRODUCT_IMAGE_REFERENCES.filter((image) =>
    `${image.name} ${image.tags}`.toLowerCase().includes(searchReferenceImages.trim().toLowerCase())
  );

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
          {kategoriError && (
            <p className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[10px] text-rose-700" role="alert">
              Gagal memuat kategori produk: {kategoriError}
            </p>
          )}
          <div className="pb-3 mb-3 border-b border-[#E9EBED] flex justify-between items-center">
            <h2 className="font-bold text-xs uppercase text-[#181b2b] tracking-wider">Daftar Produk</h2>
            <span className="text-xs text-[#01a684] font-bold">{filteredProducts.length} Menu</span>
          </div>

          {loading ? (
            <div className="flex justify-center py-10 text-[#01a684]" role="status" aria-label="Memuat produk">
              <LoaderCircle size={18} className="animate-spin" />
            </div>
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
        <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 lg:p-5">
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
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <label className="block text-[10px] font-bold uppercase text-[#86899B]">Kategori</label>
                    <button
                      type="button"
                      onClick={() => {
                        setFormKategoriBaru('');
                        setIsKategoriModalOpen(true);
                      }}
                      className="flex items-center gap-1 border-0 bg-transparent text-[9px] font-bold text-[#01a684] cursor-pointer"
                    >
                      <Plus size={11} /> Kelola
                    </button>
                  </div>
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
                <button
                  type="button"
                  onClick={() => {
                    setSearchReferenceImages('');
                    setIsImagePickerOpen(true);
                  }}
                  className="flex items-center gap-2.5 min-w-0 text-left border-0 bg-transparent cursor-pointer"
                  aria-label="Pilih atau ubah gambar produk"
                >
                  <div className="w-12 h-12 rounded-xl bg-white border border-[#E9EBED] flex items-center justify-center overflow-hidden shrink-0">
                    {formImageUrl ? (
                      <img src={formImageUrl} alt="Foto Produk" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon size={18} className="text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase text-[#181b2b] block">
                      Gambar Produk
                    </span>
                    <span className="text-[10px] text-[#86899B] block truncate">
                      {isCompressingImage
                        ? 'Mengompresi gambar...'
                        : formImageUrl
                          ? 'Klik untuk memilih gambar lain'
                          : 'Klik untuk memilih referensi atau galeri'}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchReferenceImages('');
                      setIsImagePickerOpen(true);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-[#01a684] text-white font-bold text-[10px] cursor-pointer hover:opacity-90 flex items-center gap-1 border-0"
                  >
                    <ImageIcon size={11} /> Pilih
                  </button>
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

              <div className="grid grid-cols-3 gap-2.5">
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
                    Margin
                  </label>
                  <input
                    type="text"
                    value={`${marginPercentage.toFixed(1)}%`}
                    readOnly
                    aria-label="Persentase margin produk"
                    className="w-full bg-emerald-50 rounded-xl p-2.5 font-bold text-xs text-[#01a684] outline-none"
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
                    onClick={handleSearchMarketPrices}
                    disabled={!formNama.trim()}
                    className="px-2.5 py-1 rounded-lg bg-[#181b2b] text-white font-bold text-[10px] border-0 cursor-pointer flex items-center gap-1"
                  >
                    <Search size={11} /> Analisis harga pasar
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[10px]">
                  <label className="text-[#86899B] font-bold">
                    Beban operasional tetap / bulan
                    <input
                      type="text"
                      value={overheadBulanan}
                      onChange={(e) => setOverheadBulanan(formatRupiah(parseRupiah(e.target.value)))}
                      className="w-full bg-white text-[#181b2b] rounded-lg p-2 font-bold border border-emerald-200 mt-1 outline-none"
                    />
                  </label>
                  <label className="text-[#86899B] font-bold">
                    Kemasan / porsi
                    <input
                      type="text"
                      value={kemasanPerPorsi}
                      onChange={(e) => setKemasanPerPorsi(formatRupiah(parseRupiah(e.target.value)))}
                      className="w-full bg-white text-[#181b2b] rounded-lg p-2 font-bold border border-emerald-200 mt-1 outline-none"
                    />
                  </label>
                  <div className="bg-white rounded-lg p-2 border border-emerald-200">
                    <span className="text-[#86899B] block">Gaji &amp; staff / bulan</span>
                    <strong className="text-[#181b2b]">Rp {formatRupiah(totalGajiStafBulanan)}</strong>
                  </div>
                  <label className="text-[#86899B] font-bold">
                    Target porsi / bulan
                    <input
                      type="number"
                      min="1"
                      value={estimasiPorsiBulanan}
                      onChange={(e) => setEstimasiPorsiBulanan(e.target.value)}
                      className="w-full bg-white text-[#181b2b] rounded-lg p-2 font-bold border border-emerald-200 mt-1 outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-white rounded-xl p-2.5 border border-emerald-200">
                    <span className="text-[9px] font-bold text-[#86899B] block">HPP + overhead / porsi</span>
                    <strong className="text-xs font-black text-[#181b2b]">Rp {formatRupiah(totalHppRekomendasi)}</strong>
                    <span className="text-[9px] text-slate-500 block">
                      Modal Rp {formatRupiah(Math.round(hppDasarPerPorsi))} + biaya Rp {formatRupiah(totalOverheadPerPorsi)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormHargaJual(formatRupiah(hargaJualRekomendasi))}
                    className="bg-white rounded-xl p-2.5 border border-[#01a684] text-left cursor-pointer"
                  >
                    <span className="text-[9px] font-bold text-[#86899B] block">Saran harga jual</span>
                    <strong className="text-xs font-black text-[#01a684]">Rp {formatRupiah(hargaJualRekomendasi)}</strong>
                    <span className="text-[9px] text-slate-500 block">Margin sasaran 55% · tekan untuk pakai</span>
                  </button>
                  <div className="bg-white rounded-xl p-2.5 border border-emerald-200">
                    <span className="text-[9px] font-bold text-[#86899B] block">Target omzet / bulan</span>
                    <strong className="text-xs font-black text-[#181b2b]">Rp {formatRupiah(targetOmzetBulanan)}</strong>
                    <span className="text-[9px] text-slate-500 block">{formatRupiah(porsiBulananNum)} porsi × saran harga</span>
                  </div>
                </div>

                <p className="text-[9px] text-slate-600">
                  Total beban tetap mengambil estimasi listrik, sewa, internet, maintenance, dan biaya lainnya. Per porsi: beban tetap Rp {formatRupiah(Math.round(bebanMaintenancePerPorsi))}, gaji &amp; staff Rp {formatRupiah(Math.round(gajiStafPerPorsi))}, kemasan Rp {formatRupiah(biayaKemasanNum)}.
                </p>

                {marketSearchQuery && (
                  <div className="bg-white rounded-xl p-2.5 border border-emerald-200 text-[10px] text-slate-700">
                    Pencarian harga untuk <strong>{marketSearchQuery}</strong> dibuka di tab baru.
                    Bandingkan menu dan lokasi yang setara; harga tidak diisi dengan perkiraan otomatis.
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

      {isKategoriModalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-sm w-full shadow-2xl flex flex-col gap-3 text-xs border border-[#E9EBED] max-h-[85dvh]">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm uppercase tracking-wider text-[#181b2b]">Kategori Produk</h3>
                <p className="mt-1 text-[10px] text-[#86899B]">Tambah atau hapus kategori untuk toko ini.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsKategoriModalOpen(false)}
                className="p-1 text-[#86899B] bg-transparent border-0 cursor-pointer"
                aria-label="Tutup kategori"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleAddKategori} className="flex gap-2">
              <input
                type="text"
                value={formKategoriBaru}
                onChange={(e) => setFormKategoriBaru(e.target.value)}
                placeholder="Nama kategori baru"
                maxLength={40}
                className="flex-1 min-w-0 bg-[#F1F2F6] rounded-xl p-2.5 font-medium outline-none text-xs"
                aria-label="Nama kategori produk baru"
              />
              <button
                type="submit"
                disabled={isSavingKategori || !formKategoriBaru.trim()}
                className="bg-[#01a684] text-white px-3 rounded-xl font-bold cursor-pointer shadow-sm border-0 disabled:opacity-50"
              >
                {isSavingKategori ? 'Menyimpan...' : 'Tambah'}
              </button>
            </form>

            {kategoriError && (
              <p className="rounded-lg bg-rose-50 p-2 text-[10px] text-rose-700" role="alert">
                {kategoriError}
              </p>
            )}

            <div className="flex flex-col gap-1.5 overflow-y-auto">
              {daftarKategori.map((kategori) => (
                <div
                  key={kategori}
                  className="bg-slate-50 p-2.5 rounded-xl flex justify-between items-center gap-2 text-xs border border-[#E9EBED]"
                >
                  <span className="font-medium text-[#181b2b] truncate">{kategori}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteKategori(kategori)}
                    className="text-rose-500 cursor-pointer p-1 border-0 bg-transparent shrink-0"
                    title={`Hapus kategori ${kategori}`}
                    aria-label={`Hapus kategori ${kategori}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setIsKategoriModalOpen(false)}
              className="w-full py-2.5 bg-[#181b2b] text-white rounded-xl font-bold mt-1 cursor-pointer border-0 shrink-0"
            >
              Selesai
            </button>
          </div>
        </div>
      )}

      {isImagePickerOpen && (
        <div className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-white rounded-3xl p-4 sm:p-5 max-w-xl w-full shadow-2xl flex flex-col gap-3 border border-[#E9EBED] max-h-[88dvh]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm uppercase tracking-wider text-[#181b2b]">Pilih Gambar Produk</h3>
                <p className="mt-1 text-[10px] text-[#86899B]">Cari gambar referensi atau pilih dari galeri.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsImagePickerOpen(false)}
                className="p-1 text-[#86899B] bg-transparent border-0 cursor-pointer"
                aria-label="Tutup pemilih gambar"
              >
                <X size={17} />
              </button>
            </div>

            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#86899B]" />
              <input
                type="search"
                value={searchReferenceImages}
                onChange={(e) => setSearchReferenceImages(e.target.value)}
                placeholder="Cari kopi, makanan, kue, minuman..."
                className="w-full bg-[#F1F2F6] rounded-xl pl-9 pr-3 py-2.5 text-xs outline-none focus:ring-2 focus:ring-[#01a684]"
                aria-label="Cari gambar referensi"
              />
            </div>

            <label className="flex items-center justify-center gap-2 rounded-xl bg-[#01a684] px-3 py-2.5 text-xs font-bold text-white cursor-pointer hover:opacity-90">
              <Upload size={14} />
              {isCompressingImage ? 'Mengompresi gambar...' : 'Pilih dari Galeri / Kamera'}
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handlePickProductImage}
                className="hidden"
              />
            </label>
            <p className="-mt-2 text-center text-[9px] text-[#86899B]">
              Ukuran file maksimal 5 MB. Gambar akan dikompresi sebelum disimpan.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 overflow-y-auto pr-0.5 flex-1 min-h-0">
              {filteredReferenceImages.map((image) => (
                <button
                  key={image.name}
                  type="button"
                  onClick={() => {
                    setFormImageUrl(image.url);
                    setIsImagePickerOpen(false);
                  }}
                  className="relative overflow-hidden rounded-xl border border-[#E9EBED] bg-[#F8F9FB] text-left cursor-pointer p-0 hover:border-[#01a684]"
                >
                  <img
                    src={image.url}
                    alt={image.name}
                    loading="lazy"
                    className="w-full aspect-square object-cover"
                  />
                  <span className="block px-2 py-1.5 text-[10px] font-bold text-[#181b2b]">{image.name}</span>
                  {formImageUrl === image.url && (
                    <span className="absolute top-1.5 right-1.5 rounded-full bg-[#01a684] p-1 text-white">
                      <Check size={12} />
                    </span>
                  )}
                </button>
              ))}
              {filteredReferenceImages.length === 0 && (
                <p className="col-span-full py-6 text-center text-xs text-[#86899B]">
                  Tidak ada gambar referensi yang cocok.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <OwnerBottomNav />
    </div>
  );
}