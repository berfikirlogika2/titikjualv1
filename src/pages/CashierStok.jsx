import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, RefreshCw, X } from 'lucide-react';
import { supabase } from '../supabaseClient';
import CashierBottomNav from './CashierBottomNav';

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

const calculateRecipeStock = (product, ingredientsMap) => {
  let recipe = product.resep || [];
  if (typeof recipe === 'string') {
    try {
      recipe = JSON.parse(recipe);
    } catch {
      recipe = [];
    }
  }

  // Jika resep utama kosong, cek resep pada varian pertama
  if ((!Array.isArray(recipe) || recipe.length === 0) && product.varian) {
    let variants = product.varian;
    if (typeof variants === 'string') {
      try {
        variants = JSON.parse(variants);
      } catch {
        variants = [];
      }
    }
    if (Array.isArray(variants) && variants.length > 0 && Array.isArray(variants[0].resepVarian)) {
      recipe = variants[0].resepVarian;
    }
  }

  if (!Array.isArray(recipe) || recipe.length === 0) return 0;

  let minPortions = Infinity;
  for (const item of recipe) {
    const ing = ingredientsMap.get(String(item.bahanId));
    if (!ing) return 0;

    const availableWarehouseQty = Number(ing.stok || 0);
    const neededPerPortion = convertToWarehouseUnit(item.qty, item.satuan, ing.satuan);

    if (neededPerPortion <= 0) continue;
    const possiblePortions = Math.floor(availableWarehouseQty / neededPerPortion);
    if (possiblePortions < minPortions) {
      minPortions = possiblePortions;
    }
  }

  return minPortions === Infinity ? 0 : Math.max(0, minPortions);
};

export default function CashierStok() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('produk');
  const [products, setProducts] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [loading, setLoading] = useState(true);

  const [cashierName] = useState(() => localStorage.getItem('nama_lengkap') || 'Kasir');

  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [selectedProdId, setSelectedProdId] = useState('');
  const [addProdQty, setAddProdQty] = useState('');

  const [showAddIngModal, setShowAddIngModal] = useState(false);
  const [selectedIngId, setSelectedIngId] = useState('');
  const [addIngQty, setAddIngQty] = useState('');

  const getInitials = (name) => {
    if (!name) return 'KS';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.substring(0, 2).toUpperCase();
  };

  const getActiveOwnerId = useCallback(async () => {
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
  }, []);

  const fetchInventory = useCallback(async () => {
    setLoading(true);
    try {
      const currentOwnerId = await getActiveOwnerId();

      const [{ data: prodData }, { data: ingData }] = await Promise.all([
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
      ]);

      const rawIngredients = ingData || [];
      const ingredientsMap = new Map(rawIngredients.map((ing) => [String(ing.id), ing]));

      const formattedIng = rawIngredients.map((item) => {
        const currentStok = Number(item.stok ?? 0);
        const minLimit = item.limit_min !== null && item.limit_min !== undefined ? Number(item.limit_min) : 5;
        return {
          id: item.id,
          name: item.nama || 'Bahan Baku',
          category: item.kategori || 'Gudang',
          stockNum: currentStok,
          unit: item.satuan || 'kg',
          stock: `${currentStok} ${item.satuan || 'kg'}`,
          limitMin: minLimit,
          status: currentStok <= minLimit ? 'Kritis' : 'Aman',
        };
      });

      const formattedProd = (prodData || []).map((item) => {
        const isRecipe = (item.tipe_stok || 'manual') === 'bahan';
        const computedStock = isRecipe
          ? calculateRecipeStock(item, ingredientsMap)
          : Number(item.stok_manual ?? item.stok ?? 0);
        const minLimit = Number(item.stok_min ?? 5);
        const unitLabel = isRecipe ? 'Porsi' : item.satuan || 'Pcs';

        return {
          id: item.id,
          name: item.nama || item.name || 'Produk',
          category: item.kategori || item.category || 'Umum',
          tipeStok: isRecipe ? 'bahan' : 'manual',
          stockNum: computedStock,
          unit: unitLabel,
          stock: `${computedStock} ${unitLabel}`,
          price: `Rp ${Number(item.harga_jual ?? item.price ?? 0).toLocaleString('id-ID')}`,
          status: computedStock <= minLimit ? 'Menipis' : 'Tersedia',
        };
      });

      setIngredients(formattedIng);
      setProducts(formattedProd);
    } catch (err) {
      console.error('Gagal memuat inventori kasir:', err.message);
    } finally {
      setLoading(false);
    }
  }, [getActiveOwnerId]);

  useEffect(() => {
    // Supabase fetches update view state after the network requests complete.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchInventory();
  }, [fetchInventory]);

  const manualProductsOnly = products.filter((p) => p.tipeStok === 'manual');

  const handleAddProductStock = async (e) => {
    e.preventDefault();
    const qty = parseFloat(addProdQty);
    if (!selectedProdId || isNaN(qty) || qty <= 0) {
      alert('Pilih produk stok manual dan masukkan jumlah yang valid!');
      return;
    }

    const target = manualProductsOnly.find((p) => String(p.id) === String(selectedProdId));
    if (!target) return;

    try {
      const updatedStock = target.stockNum + qty;
      const { error } = await supabase
        .from('products')
        .update({ stok_manual: updatedStock })
        .eq('id', target.id);

      if (error) throw error;

      alert(`Stok "${target.name}" berhasil ditambah menjadi ${updatedStock} ${target.unit}!`);
      setShowAddProductModal(false);
      setSelectedProdId('');
      setAddProdQty('');
      fetchInventory();
    } catch (err) {
      alert('Gagal menambah stok produk: ' + err.message);
    }
  };

  const handleAddIngredientStock = async (e) => {
    e.preventDefault();
    const qty = parseFloat(addIngQty);
    if (!selectedIngId || isNaN(qty) || qty <= 0) {
      alert('Pilih bahan baku dan masukkan jumlah yang valid!');
      return;
    }

    const target = ingredients.find((i) => String(i.id) === String(selectedIngId));
    if (!target) return;

    try {
      const updatedStock = Number((target.stockNum + qty).toFixed(4));
      const { error } = await supabase
        .from('ingredients')
        .update({ stok: updatedStock })
        .eq('id', target.id);

      if (error) throw error;

      alert(`Stok bahan "${target.name}" berhasil ditambah! Stok produk berbasis resep otomatis diperbarui.`);
      setShowAddIngModal(false);
      setSelectedIngId('');
      setAddIngQty('');
      fetchInventory();
    } catch (err) {
      alert('Gagal menambah stok bahan baku: ' + err.message);
    }
  };

  const lowStockProductsCount = products.filter((p) => p.status === 'Menipis').length;
  const criticalIngredientsCount = ingredients.filter((i) => i.status === 'Kritis').length;

  return (
    <div className="bg-[#F1F2F6] text-[#1A1A1A] font-sans min-h-screen flex flex-col relative pb-[120px] lg:pb-12">
      {/* HEADER */}
      <header className="sticky pt-6 pb-4 px-4 md:px-8 lg:px-12 top-0 backdrop-blur-md z-40 flex items-center justify-between bg-[#F1F2F6]/90 border-b border-gray-200/50">
        <button
          type="button"
          onClick={() => navigate('/kasir')}
          className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-[#1A1A1A] hover:bg-gray-50 transition-colors cursor-pointer border-0 shrink-0"
        >
          <ArrowLeft size={18} />
        </button>

        <h1 className="text-sm md:text-base font-semibold flex-1 px-4 truncate text-center">
          Manajemen Stok &amp; Katalog
        </h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchInventory}
            className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-[#01A684] hover:bg-emerald-50 transition-colors cursor-pointer border-0 shrink-0"
            title="Refresh Stok"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>

          <div className="w-10 h-10 rounded-full overflow-hidden shadow-sm border border-emerald-100 bg-emerald-50 flex items-center justify-center font-bold text-[#01A684] shrink-0">
            {getInitials(cashierName)}
          </div>
        </div>
      </header>

      {/* MAIN */}
      <main className="w-full max-w-4xl lg:max-w-6xl mx-auto px-4 md:px-8 flex flex-col gap-4 mt-4">
        {/* SUMMARY CARD */}
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs">
          <div className="grid grid-cols-3 gap-4">
            <div className="flex flex-col pr-4 border-r border-gray-100">
              <span className="text-xs text-gray-500 block mb-1">Total Produk</span>
              <h2 className="font-bold text-base md:text-xl lg:text-2xl text-[#1A1A1A]">{products.length}</h2>
            </div>
            <div className="flex flex-col pr-4 border-r border-gray-100">
              <span className="text-xs text-gray-500 block mb-1">Stok Menipis</span>
              <h2 className="font-bold text-base md:text-xl lg:text-2xl text-red-500">{lowStockProductsCount}</h2>
            </div>
            <div className="flex flex-col">
              <span className="text-xs text-gray-500 block mb-1">Bahan Baku</span>
              <h2 className="font-bold text-base md:text-xl lg:text-2xl text-[#1A1A1A]">
                {ingredients.length}{' '}
                {criticalIngredientsCount > 0 && (
                  <span className="text-xs font-semibold text-red-500">({criticalIngredientsCount} Kritis)</span>
                )}
              </h2>
            </div>
          </div>
        </div>

        {/* TOMBOL TAMBAH STOK */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              if (manualProductsOnly.length === 0) {
                alert('Semua produk menggunakan resep bahan baku. Tambah stok melalui menu Bahan Baku.');
                return;
              }
              setSelectedProdId(manualProductsOnly[0]?.id || '');
              setShowAddProductModal(true);
            }}
            className="w-full bg-[#01A684] hover:opacity-90 text-white py-3 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer border-0 shadow-xs"
          >
            <Plus size={16} />
            <span>Tambah Stok Produk (Manual)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedIngId(ingredients[0]?.id || '');
              setShowAddIngModal(true);
            }}
            className="w-full bg-white hover:bg-emerald-50 text-[#01A684] border border-[#01A684] py-3 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
          >
            <Plus size={16} />
            <span>Tambah Stok Bahan Baku</span>
          </button>
        </div>

        {/* TAB SWITCHER */}
        <div className="grid grid-cols-2 gap-2 bg-gray-200/70 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setActiveTab('produk')}
            className={`py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border-0 ${
              activeTab === 'produk' ? 'bg-white text-[#1A1A1A] shadow-xs' : 'bg-transparent text-gray-500'
            }`}
          >
            Daftar Produk
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bahan')}
            className={`py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border-0 ${
              activeTab === 'bahan' ? 'bg-white text-[#1A1A1A] shadow-xs' : 'bg-transparent text-gray-500'
            }`}
          >
            Bahan Baku
          </button>
        </div>

        {/* TABEL DATA */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden">
          {activeTab === 'produk' ? (
            <div className="overflow-x-auto hide-scrollbar">
              <table className="w-full text-left min-w-[650px]">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr className="text-xs text-gray-500">
                    <th className="p-4 font-medium">Nama Produk</th>
                    <th className="p-4 font-medium">Kategori</th>
                    <th className="p-4 font-medium">Stok Tersedia</th>
                    <th className="p-4 font-medium">Harga Jual</th>
                    <th className="p-4 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="text-sm divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan="5" className="p-8 text-center text-xs text-gray-500">
                        Memuat data produk...
                      </td>
                    </tr>
                  ) : products.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="p-8 text-center text-xs text-gray-500">
                        Belum ada produk terdaftar.
                      </td>
                    </tr>
                  ) : (
                    products.map((prod) => (
                      <tr key={prod.id} className="hover:bg-gray-50 transition-colors">
                        <td className="p-4 text-[#1A1A1A] font-semibold text-xs">
                          <div>{prod.name}</div>
                          {prod.tipeStok === 'bahan' && (
                            <span className="text-[10px] font-medium text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded mt-0.5 inline-block">
                              Otomatis dari Bahan Baku
                            </span>
                          )}
                        </td>
                        <td className="p-4 text-gray-500 text-xs">{prod.category}</td>
                        <td
                          className={`p-4 font-bold text-xs ${
                            prod.status === 'Menipis' ? 'text-red-500' : 'text-[#1A1A1A]'
                          }`}
                        >
                          {prod.stock}
                        </td>
                        <td className="p-4 text-[#1A1A1A] text-xs font-medium">{prod.price}</td>
                        <td className="p-4 text-right">
                          <span
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold inline-block ${
                              prod.status === 'Tersedia'
                                ? 'bg-[#E6F6F3] text-[#01A684]'
                                : 'bg-red-50 text-red-500'
                            }`}
                          >
                            {prod.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto hide-scrollbar">
              <table className="w-full text-left min-w-[650px]">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr className="text-xs text-gray-500">
                    <th className="p-4 font-medium">Nama Bahan Baku</th>
                    <th className="p-4 font-medium">Kategori</th>
                    <th className="p-4 font-medium">Sisa Stok</th>
                    <th className="p-4 font-medium">Batas Minimum</th>
                    <th className="p-4 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="text-sm divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan="5" className="p-8 text-center text-xs text-gray-500">
                        Memuat data bahan baku...
                      </td>
                    </tr>
                  ) : ingredients.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="p-8 text-center text-xs text-gray-500">
                        Belum ada data bahan baku.
                      </td>
                    </tr>
                  ) : (
                    ingredients.map((ing) => (
                      <tr key={ing.id} className="hover:bg-gray-50 transition-colors">
                        <td className="p-4 text-[#1A1A1A] font-semibold text-xs">{ing.name}</td>
                        <td className="p-4 text-gray-500 text-xs">{ing.category}</td>
                        <td
                          className={`p-4 font-bold text-xs ${
                            ing.status === 'Kritis' ? 'text-red-500' : 'text-[#1A1A1A]'
                          }`}
                        >
                          {ing.stock}
                        </td>
                        <td className="p-4 text-gray-500 text-xs">
                          {ing.limitMin} {ing.unit}
                        </td>
                        <td className="p-4 text-right">
                          <span
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold inline-block ${
                              ing.status === 'Aman' ? 'bg-[#E6F6F3] text-[#01A684]' : 'bg-red-50 text-red-500'
                            }`}
                          >
                            {ing.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* MODAL TAMBAH STOK PRODUK MANUAL */}
      {showAddProductModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-xl space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold text-[#1A1A1A]">Tambah Stok Produk Manual</h3>
              <button
                type="button"
                onClick={() => setShowAddProductModal(false)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-[11px] text-gray-500">
              Produk berbasis resep otomatis mengikuti ketersediaan bahan baku di gudang.
            </p>
            <form onSubmit={handleAddProductStock} className="space-y-3">
              <div>
                <label className="text-xs text-gray-500 block mb-1">Pilih Produk</label>
                <select
                  value={selectedProdId}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold outline-none"
                >
                  {manualProductsOnly.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Sisa: {p.stock})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Jumlah Tambahan Stok</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={addProdQty}
                  onChange={(e) => setAddProdQty(e.target.value)}
                  placeholder="Contoh: 20"
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold outline-none"
                  required
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddProductModal(false)}
                  className="flex-1 bg-gray-100 text-gray-600 py-2.5 rounded-xl text-xs font-semibold border-0 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-[#01A684] text-white py-2.5 rounded-xl text-xs font-semibold border-0 cursor-pointer"
                >
                  Simpan Stok
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH STOK BAHAN BAKU */}
      {showAddIngModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-xl space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold text-[#1A1A1A]">Tambah Stok Bahan Baku</h3>
              <button
                type="button"
                onClick={() => setShowAddIngModal(false)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAddIngredientStock} className="space-y-3">
              <div>
                <label className="text-xs text-gray-500 block mb-1">Pilih Bahan Baku</label>
                <select
                  value={selectedIngId}
                  onChange={(e) => setSelectedIngId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold outline-none"
                >
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} (Sisa: {i.stock})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Jumlah Tambahan (Sesuai Satuan Gudang)</label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={addIngQty}
                  onChange={(e) => setAddIngQty(e.target.value)}
                  placeholder="Contoh: 5"
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold outline-none"
                  required
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddIngModal(false)}
                  className="flex-1 bg-gray-100 text-gray-600 py-2.5 rounded-xl text-xs font-semibold border-0 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-[#01A684] text-white py-2.5 rounded-xl text-xs font-semibold border-0 cursor-pointer"
                >
                  Simpan Bahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CashierBottomNav />
    </div>
  );
}