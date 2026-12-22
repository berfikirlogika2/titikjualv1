import { confirmDialog, notify } from '../notifications';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Search,
  Package,
  Image as ImageIcon,
  Trash2,
  Settings2,
  X,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { getActiveOwnerId as resolveActiveOwnerId } from '../ownerContext';
import AdminBottomNav from './AdminBottomNav';

const createSku = () => `SKU-${Math.floor(100 + Math.random() * 900)}`;
const MAX_PRODUCT_IMAGE_SIZE = 5 * 1024 * 1024;
const PRODUCT_COLUMNS = [
  'id',
  'owner_id',
  'nama',
  'kategori',
  'sku',
  'tipe_stok',
  'stok_manual',
  'satuan',
  'stok_min',
  'resep',
  'image_url',
  'created_at',
];

const getMissingProductColumn = (error, candidates) => {
  const message = (error?.message || '').toLowerCase();
  if (!message.includes('schema cache') && !message.includes('column')) return '';
  return candidates.find((column) => message.includes(column)) || '';
};

const getCompatibleUnits = (warehouseUnit) => {
  const unit = String(warehouseUnit || '').toLowerCase();
  if (unit === 'kg' || unit === 'gram') return ['Gram', 'kg'];
  if (unit === 'liter' || unit === 'ml') return ['ml', 'Liter'];
  return [warehouseUnit || 'Pcs'];
};

const parseRecipe = (recipe) => {
  if (Array.isArray(recipe)) return recipe;
  if (typeof recipe !== 'string') return [];
  try {
    const parsed = JSON.parse(recipe);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const compressImageFromDevice = (file, maxDimension = 800, quality = 0.72) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('Gagal memuat file gambar.'));
      image.onload = () => {
        let { width, height } = image;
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
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Browser tidak dapat memproses gambar.'));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      image.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

export default function AdminProduk() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const [formNama, setFormNama] = useState('');
  const [formKategori, setFormKategori] = useState('Minuman');
  const [formSku, setFormSku] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formTipeStok, setFormTipeStok] = useState('bahan');
  const [formStokManual, setFormStokManual] = useState('0');
  const [formSatuan, setFormSatuan] = useState('Pcs');
  const [formStokMin, setFormStokMin] = useState('5');
  const [formResep, setFormResep] = useState([]);
  const [isCompressingImage, setIsCompressingImage] = useState(false);

  const getActiveOwnerId = useCallback(async () => {
    return resolveActiveOwnerId('admin');
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const ownerId = await getActiveOwnerId();
      let productColumns = [...PRODUCT_COLUMNS];
      let productResult;
      while (true) {
        productResult = await supabase
          .from('products')
          .select(productColumns.join(','))
          .eq('owner_id', ownerId);
        if (productColumns.includes('created_at')) {
          productResult = await productResult.order('created_at', { ascending: false });
        }
        if (!productResult.error) break;
        const missingColumn = getMissingProductColumn(productResult.error, productColumns);
        if (!missingColumn || missingColumn === 'id' || missingColumn === 'owner_id') {
          throw productResult.error;
        }
        productColumns = productColumns.filter((column) => column !== missingColumn);
      }

      let ingredientColumns = ['id', 'owner_id', 'nama', 'stok', 'satuan'];
      let ingredientResult;
      while (true) {
        ingredientResult = await supabase
          .from('ingredients')
          .select(ingredientColumns.join(','))
          .eq('owner_id', ownerId);
        if (!ingredientResult.error) break;
        const missingColumn = getMissingProductColumn(ingredientResult.error, ingredientColumns);
        if (!missingColumn || ['id', 'owner_id', 'nama'].includes(missingColumn)) {
          throw ingredientResult.error;
        }
        ingredientColumns = ingredientColumns.filter((column) => column !== missingColumn);
      }

      setProducts(productResult.data || []);
      setIngredients(ingredientResult.data || []);
    } catch (err) {
      console.error('Gagal memuat produk:', err.message);
      notify(`Gagal memuat katalog produk: ${err.message}`);
      notify(`Gagal memuat katalog produk: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [getActiveOwnerId]);

  useEffect(() => {
    // Supabase fetches update view state after the network requests complete.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchData();
  }, [fetchData]);

  const handleOpenAddModal = () => {
    setEditingProd(null);
    setFormNama('');
    setFormKategori('Minuman');
    setFormSku(createSku());
    setFormImageUrl('');
    setFormTipeStok('bahan');
    setFormStokManual('0');
    setFormSatuan('Pcs');
    setFormStokMin('5');
    setFormResep([]);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (prod) => {
    setEditingProd(prod);
    setFormNama(prod.nama || prod.name || '');
    setFormKategori(prod.kategori || prod.category || 'Minuman');
    setFormSku(prod.sku || createSku());
    setFormImageUrl(prod.image_url || '');
    setFormTipeStok(prod.tipe_stok || 'manual');
    setFormStokManual(String(prod.stok_manual ?? prod.stok ?? 0));
    setFormSatuan(prod.satuan || 'Pcs');
    setFormStokMin(String(prod.stok_min ?? 5));

    const parsedResep = parseRecipe(prod.resep);
    setFormResep(
      Array.isArray(parsedResep)
        ? parsedResep.map((row) => {
            const ingredient = ingredients.find((item) => String(item.id) === String(row.bahanId));
            return {
              ...row,
              bahanId: String(row.bahanId || ''),
              namaBahan: row.namaBahan || ingredient?.nama || '',
              qty: String(row.qty ?? ''),
              satuan: row.satuan || getCompatibleUnits(ingredient?.satuan)[0],
            };
          })
        : [],
    );
    setIsModalOpen(true);
  };

  const handleAddRecipeRow = () => {
    const firstIng = ingredients[0];
    if (!firstIng) {
      notify('Belum ada bahan baku. Tambahkan bahan melalui menu Gudang terlebih dahulu.');
      return;
    }
    setFormResep((prev) => [
      ...prev,
      {
        bahanId: firstIng ? String(firstIng.id) : '',
        namaBahan: firstIng?.nama || '',
        qty: '',
        satuan: getCompatibleUnits(firstIng?.satuan)[0],
      },
    ]);
  };

  const handleChangeRecipeIngredient = (index, ingredientId) => {
    const ingredient = ingredients.find((item) => String(item.id) === String(ingredientId));
    if (!ingredient) return;
    setFormResep((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index
          ? {
              ...row,
              bahanId: String(ingredient.id),
              namaBahan: ingredient.nama,
              satuan: getCompatibleUnits(ingredient.satuan)[0],
            }
          : row,
      ),
    );
  };

  const handlePickProductImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('Pilih file gambar yang valid.');
      return;
    }
    if (file.size > MAX_PRODUCT_IMAGE_SIZE) {
      notify('Ukuran gambar maksimal 5 MB.');
      return;
    }
    setIsCompressingImage(true);
    try {
      setFormImageUrl(await compressImageFromDevice(file));
    } catch (error) {
      notify(`Gagal memproses gambar: ${error.message}`);
    } finally {
      setIsCompressingImage(false);
    }
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!formNama.trim()) {
      notify('Nama produk wajib diisi!');
      return;
    }
    if (formTipeStok === 'bahan') {
      if (!formResep.length || formResep.some((row) => !row.bahanId || !Number.isFinite(Number(row.qty)) || Number(row.qty) <= 0)) {
        notify('Tambahkan minimal satu bahan resep dengan takaran lebih dari 0.');
        return;
      }
    }
    if (
      !Number.isFinite(Number(formStokMin)) ||
      Number(formStokMin) < 0 ||
      (formTipeStok === 'manual' &&
        (!Number.isFinite(Number(formStokManual)) || Number(formStokManual) < 0))
    ) {
      notify('Stok dan batas minimum harus berupa angka nol atau lebih.');
      return;
    }

    setIsSaving(true);
    try {
      const ownerId = await getActiveOwnerId();
      const payload = {
        nama: formNama.trim(),
        kategori: formKategori.trim() || 'Lainnya',
        sku: formSku.trim() || createSku(),
        tipe_stok: formTipeStok,
        stok_manual: formTipeStok === 'manual' ? parseInt(formStokManual, 10) || 0 : 0,
        satuan: formSatuan.trim() || 'Pcs',
        stok_min: Number(formStokMin) || 0,
        resep:
          formTipeStok === 'bahan'
            ? formResep.map((row) => ({
                bahanId: row.bahanId,
                namaBahan: row.namaBahan,
                qty: Number(row.qty),
                satuan: row.satuan,
              }))
            : [],
        image_url: formImageUrl || null,
      };

      if (editingProd) {
        const payloadToSave = { ...payload };
        let result;
        while (true) {
          result = await supabase
            .from('products')
            .update(payloadToSave)
            .eq('id', editingProd.id)
            .eq('owner_id', ownerId);
          if (!result.error) break;
          const missingColumn = getMissingProductColumn(result.error, Object.keys(payloadToSave));
          if (!missingColumn || !['image_url', 'satuan', 'sku', 'stok_min'].includes(missingColumn)) {
            throw result.error;
          }
          delete payloadToSave[missingColumn];
        }
        notify('Produk berhasil diperbarui!');
      } else {
        const payloadToSave = { ...payload, owner_id: ownerId };
        let result;
        while (true) {
          result = await supabase.from('products').insert([payloadToSave]);
          if (!result.error) break;
          const missingColumn = getMissingProductColumn(result.error, Object.keys(payloadToSave));
          if (!missingColumn || !['image_url', 'satuan', 'sku', 'stok_min'].includes(missingColumn)) {
            throw result.error;
          }
          delete payloadToSave[missingColumn];
        }
        notify('Produk baru berhasil ditambahkan!');
      }

      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      notify('Gagal menyimpan produk: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteProduct = async (id) => {
    if (!(await confirmDialog('Hapus produk ini dari katalog?'))) return;
    try {
      const ownerId = await getActiveOwnerId();
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', id)
        .eq('owner_id', ownerId);
      if (error) throw error;
      setProducts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      notify('Gagal menghapus produk: ' + err.message);
    }
  };

  const filteredProducts = products.filter((p) =>
    (p.nama || p.name || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-6xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/admin-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Katalog Produk &amp; Takaran Resep
          </h1>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#01A684] hover:bg-emerald-50 bg-transparent border-0 cursor-pointer"
          >
            <Plus size={18} />
          </button>
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-6xl mx-auto flex flex-col gap-4">
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-3xl p-5 lg:p-7 shadow-md flex flex-col gap-2">
          <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
            <Package size={13} /> KATALOG MENU OUTLET
          </span>
          <h2 className="text-base lg:text-xl font-black">Daftar Menu &amp; Komposisi Bahan</h2>
          <p className="text-xs text-slate-300">
            Kelola identitas menu, stok, gambar produk, dan komposisi takaran bahan baku.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama produk..."
              className="w-full bg-white border border-gray-100 rounded-xl pl-9 pr-3 py-2.5 text-xs outline-none focus:border-[#01A684]"
            />
          </div>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="px-4 py-2.5 rounded-xl bg-[#01A684] text-white font-bold text-xs border-0 cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus size={15} /> Tambah Produk
          </button>
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl p-10 text-center text-xs text-gray-500">
            Memuat katalog produk...
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center text-xs text-gray-500">
            Belum ada produk terdaftar.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredProducts.map((prod) => {
              const name = prod.nama || prod.name || 'Produk';
              const isManual = (prod.tipe_stok || 'manual') === 'manual';

              return (
                <div
                  key={prod.id}
                  className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[9px] font-bold uppercase text-gray-400">
                          {prod.kategori || 'Menu'}
                        </span>
                        <h3 className="text-sm font-bold text-[#181b2b]">{name}</h3>
                        <span className="text-[10px] text-slate-500">{prod.sku || 'SKU belum diatur'}</span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(prod)}
                          className="p-1.5 rounded-lg bg-gray-50 hover:bg-emerald-50 text-gray-500 hover:text-[#01A684] border-0 cursor-pointer"
                        >
                          <Settings2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(prod.id)}
                          className="p-1.5 rounded-lg bg-gray-50 hover:bg-rose-50 text-rose-400 hover:text-rose-600 border-0 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between text-xs bg-gray-50 rounded-xl p-2.5">
                      {prod.image_url ? (
                        <img src={prod.image_url} alt={name} className="h-10 w-10 rounded-lg object-cover" />
                      ) : (
                        <span className="text-[10px] text-gray-500">
                          {isManual
                            ? `Stok min. ${prod.stok_min ?? 5} ${prod.satuan || 'Pcs'}`
                            : `${parseRecipe(prod.resep).length} bahan resep`}
                        </span>
                      )}
                      <div className="text-right">
                        <span className="text-[10px] text-gray-500 block">Sistem Stok</span>
                        <strong className="text-xs text-gray-800">
                          {isManual
                            ? `Manual (${prod.stok_manual ?? 0} ${prod.satuan || 'Pcs'})`
                            : 'Potong Bahan Baku'}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 shadow-2xl space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-[#181b2b]">
                {editingProd ? 'Edit Menu & Resep' : 'Tambah Menu & Resep Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Nama Produk</label>
                <input
                  type="text"
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  placeholder="Cth: Es Kopi Susu Gula Aren"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Kategori</label>
                  <input
                    type="text"
                    value={formKategori}
                    onChange={(e) => setFormKategori(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Kode SKU</label>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-mono font-bold outline-none"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3">
                <label className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase text-gray-600">
                  <ImageIcon size={14} /> Gambar Produk
                </label>
                <div className="flex items-center gap-3">
                  {formImageUrl ? (
                    <img src={formImageUrl} alt="Pratinjau produk" className="h-14 w-14 rounded-xl object-cover" />
                  ) : (
                    <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-white text-slate-400">
                      <ImageIcon size={20} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePickProductImage}
                      disabled={isCompressingImage}
                      className="block w-full text-[10px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-emerald-100 file:px-3 file:py-2 file:font-semibold file:text-emerald-800"
                    />
                    <span className="mt-1 block text-[10px] text-slate-500">
                      {isCompressingImage ? 'Mengompresi gambar...' : 'JPG, PNG, atau WEBP · Maks. 5 MB'}
                    </span>
                  </div>
                  {formImageUrl && (
                    <button
                      type="button"
                      onClick={() => setFormImageUrl('')}
                      className="rounded-lg border-0 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-600"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Metode Stok</label>
                <select
                  value={formTipeStok}
                  onChange={(e) => setFormTipeStok(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                >
                  <option value="bahan">Otomatis Potong Bahan Baku (Resep)</option>
                  <option value="manual">Stok Manual (Porsi / Pcs)</option>
                </select>
              </div>

              {formTipeStok === 'manual' ? (
                <div className="grid grid-cols-3 gap-2 rounded-2xl border border-gray-200 bg-gray-50 p-3">
                  <label className="text-[10px] font-bold uppercase text-gray-500">
                    Stok Awal
                    <input
                      type="number"
                      min="0"
                      value={formStokManual}
                      onChange={(e) => setFormStokManual(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-2 font-bold outline-none"
                    />
                  </label>
                  <label className="text-[10px] font-bold uppercase text-gray-500">
                    Satuan
                    <input
                      type="text"
                      value={formSatuan}
                      onChange={(e) => setFormSatuan(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-2 font-bold outline-none"
                    />
                  </label>
                  <label className="text-[10px] font-bold uppercase text-gray-500">
                    Stok Min.
                    <input
                      type="number"
                      min="0"
                      value={formStokMin}
                      onChange={(e) => setFormStokMin(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-2 font-bold outline-none"
                    />
                  </label>
                </div>
              ) : (
                <div className="bg-gray-50 rounded-2xl p-3 border border-gray-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold uppercase text-gray-600">
                      Komposisi Resep Bahan
                    </span>
                    <button
                      type="button"
                      onClick={handleAddRecipeRow}
                      className="text-[11px] font-bold text-[#01A684] bg-transparent border-0 cursor-pointer"
                    >
                      + Tambah Bahan
                    </button>
                  </div>

                  {formResep.map((row, idx) => {
                    const ingredient = ingredients.find((item) => String(item.id) === String(row.bahanId));
                    const units = getCompatibleUnits(ingredient?.satuan);
                    return (
                      <div key={idx} className="rounded-xl border border-gray-200 bg-white p-2.5">
                        <div className="flex items-center gap-2">
                          <select
                            value={row.bahanId}
                            onChange={(e) => handleChangeRecipeIngredient(idx, e.target.value)}
                            className="flex-1 rounded-lg bg-gray-50 p-2 text-[11px] font-semibold"
                            required
                          >
                            <option value="">-- Pilih Bahan --</option>
                            {ingredients.map((ing) => (
                              <option key={ing.id} value={ing.id}>
                                {ing.nama} ({ing.stok ?? 0} {ing.satuan || ''})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setFormResep((current) => current.filter((_, i) => i !== idx))}
                            className="rounded-lg bg-rose-50 p-2 text-rose-500"
                            aria-label="Hapus bahan resep"
                          >
                            <X size={14} />
                          </button>
                        </div>
                        <div className="mt-2 flex gap-2">
                          <input
                            type="number"
                            min="0.001"
                            step="any"
                            value={row.qty}
                            onChange={(e) =>
                              setFormResep((current) =>
                                current.map((item, i) => (i === idx ? { ...item, qty: e.target.value } : item)),
                              )
                            }
                            placeholder="Takaran"
                            className="w-28 rounded-lg bg-gray-50 p-2 text-[11px] font-bold"
                            required
                          />
                          <select
                            value={row.satuan}
                            onChange={(e) =>
                              setFormResep((current) =>
                                current.map((item, i) => (i === idx ? { ...item, satuan: e.target.value } : item)),
                              )
                            }
                            className="rounded-lg bg-gray-50 p-2 text-[11px] font-semibold"
                          >
                            {units.map((unit) => (
                              <option key={unit} value={unit}>
                                {unit}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 bg-white font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 py-2.5 rounded-xl bg-[#01A684] text-white font-bold border-0 cursor-pointer"
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan Produk'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AdminBottomNav />
    </div>
  );
}