import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, PlusCircle, X, RefreshCw } from 'lucide-react';
import { supabase } from '../supabaseClient';
import CashierBottomNav from './CashierBottomNav';

export default function CashierStok() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('produk');
  const [products, setProducts] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({ totalProduk: 0, stokMenipis: 0, totalBahan: 0 });
  const [ownerId, setOwnerId] = useState(() => localStorage.getItem('owner_id') || 'toko_123');

  const [isAddProductModalOpen, setIsAddProductModalOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [tambahStokProduk, setTambahStokProduk] = useState('');
  const [submittingProd, setSubmittingProd] = useState(false);

  const [isAddIngredientModalOpen, setIsAddIngredientModalOpen] = useState(false);
  const [selectedIngredientId, setSelectedIngredientId] = useState('');
  const [tambahStokBahan, setTambahStokBahan] = useState('');
  const [submittingIng, setSubmittingIng] = useState(false);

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

  const fetchData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setLoading((prev) => (products.length === 0 ? true : prev));

    try {
      const currentOwnerId = await getActiveOwnerId();
      setOwnerId(currentOwnerId);

      const [{ data: prodData, error: prodError }, { data: ingData, error: ingError }] = await Promise.all([
        supabase
          .from('products')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('created_at', { ascending: false }),
        supabase
          .from('ingredients')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('created_at', { ascending: false }),
      ]);

      if (prodError) throw prodError;
      if (ingError) throw ingError;

      let menipisCount = 0;

      const formattedProducts = (prodData || []).map((item, idx) => {
        const stock = Number(item.stok_manual ?? item.stok ?? item.stock ?? 0);
        const minStock = Number(item.stok_min ?? 5);
        const isMenipis = stock <= minStock;
        if (isMenipis) menipisCount++;

        return {
          id: item.id ?? `prod-${idx}`,
          nama: item.nama || item.name || 'Produk Tanpa Nama',
          kategori: item.kategori || item.category || 'Umum',
          stok: stock,
          satuan: item.satuan || item.unit || 'Pcs',
          harga: Number(item.harga_jual ?? item.price ?? 0),
          status: isMenipis ? 'Menipis' : 'Tersedia',
        };
      });

      const formattedIngredients = (ingData || []).map((item, idx) => {
        const stock = Number(item.stok ?? item.stock ?? 0);
        const limit = item.limit_min !== null && item.limit_min !== undefined ? Number(item.limit_min) : 5;
        const isKritis = stock <= limit;

        return {
          id: item.id ?? `ing-${idx}`,
          nama: item.nama || item.name || 'Bahan Baku',
          kategori: item.kategori || item.category || 'Bahan Utama',
          stok: stock,
          satuan: item.satuan || item.unit || 'kg',
          status: isKritis ? 'Kritis' : 'Aman',
        };
      });

      setProducts(formattedProducts);
      setIngredients(formattedIngredients);
      setStats({
        totalProduk: formattedProducts.length,
        stokMenipis: menipisCount,
        totalBahan: formattedIngredients.length,
      });
    } catch (err) {
      console.error('Gagal memuat data stok:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData(false);
  }, []);

  const handleUpdateProductStock = async (e) => {
    e.preventDefault();
    if (!selectedProductId || !tambahStokProduk) return;

    setSubmittingProd(true);
    try {
      const targetProd = products.find((p) => String(p.id) === String(selectedProductId));
      if (!targetProd) throw new Error('Produk tidak ditemukan');

      const qtyAdded = Number(tambahStokProduk);
      const stokBaru = Number(targetProd.stok) + qtyAdded;

      const { error } = await supabase
        .from('products')
        .update({ stok_manual: stokBaru })
        .eq('id', targetProd.id)
        .eq('owner_id', ownerId);

      if (error) throw error;

      alert(`Stok produk "${targetProd.nama}" berhasil ditambah sebanyak ${qtyAdded} ${targetProd.satuan}!`);
      setIsAddProductModalOpen(false);
      setSelectedProductId('');
      setTambahStokProduk('');
      await fetchData(true);
    } catch (err) {
      alert('Gagal memperbarui stok produk: ' + err.message);
    } finally {
      setSubmittingProd(false);
    }
  };

  const handleUpdateIngredientStock = async (e) => {
    e.preventDefault();
    if (!selectedIngredientId || !tambahStokBahan) return;

    setSubmittingIng(true);
    try {
      const targetIng = ingredients.find((i) => String(i.id) === String(selectedIngredientId));
      if (!targetIng) throw new Error('Bahan baku tidak ditemukan');

      const qtyAdded = Number(tambahStokBahan);
      const stokBaru = Number(targetIng.stok) + qtyAdded;

      const { error } = await supabase
        .from('ingredients')
        .update({ stok: stokBaru })
        .eq('id', targetIng.id)
        .eq('owner_id', ownerId);

      if (error) throw error;

      alert(`Stok bahan "${targetIng.nama}" berhasil ditambah sebanyak ${qtyAdded} ${targetIng.satuan}!`);
      setIsAddIngredientModalOpen(false);
      setSelectedIngredientId('');
      setTambahStokBahan('');
      await fetchData(true);
    } catch (err) {
      alert('Gagal memperbarui stok bahan: ' + err.message);
    } finally {
      setSubmittingIng(false);
    }
  };

  const formatRp = (val) => Number(val || 0).toLocaleString('id-ID');

  const selectedProductObj = products.find((p) => String(p.id) === String(selectedProductId));
  const selectedIngredientObj = ingredients.find((i) => String(i.id) === String(selectedIngredientId));

  return (
    <div className="bg-[#F1F2F6] text-[#1A1A1A] font-sans min-h-screen flex flex-col relative pb-[120px] lg:pb-12">
      <header className="sticky pt-6 pb-4 px-4 md:px-8 lg:px-12 top-0 backdrop-blur-md z-40 flex items-center justify-between bg-[#F1F2F6]/90 border-b border-gray-200/50">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-[#1A1A1A] hover:bg-gray-50 transition-colors cursor-pointer border-0 shrink-0"
        >
          <ArrowLeft size={18} />
        </button>

        <h1 className="text-sm md:text-base font-semibold flex-1 px-4 truncate text-center">Manajemen Stok &amp; Katalog</h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchData(true)}
            className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-[#01A684] hover:bg-emerald-50 transition-colors cursor-pointer border-0 shrink-0"
            title="Refresh Data Stok"
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
          </button>
          <div className="w-10 h-10 rounded-full overflow-hidden shadow-sm border border-gray-100 bg-emerald-100 flex items-center justify-center font-bold text-[#01A684] shrink-0">
            FK
          </div>
        </div>
      </header>

      <main className="w-full max-w-4xl lg:max-w-6xl mx-auto px-4 md:px-8 flex flex-col gap-4 mt-4">
        <div>
          <div className="bg-white rounded-2xl p-5 border border-gray-100 mb-4 shadow-xs">
            <div className="grid grid-cols-3 gap-4">
              <div className="flex flex-col pr-4 border-r border-gray-100">
                <span className="text-xs text-gray-500 block mb-1">Total Produk</span>
                <h2 className="font-bold text-lg md:text-xl lg:text-2xl text-[#1A1A1A] tabular-nums">
                  {stats.totalProduk}
                </h2>
              </div>
              <div className="flex flex-col px-4 border-r border-gray-100">
                <span className="text-xs text-gray-500 block mb-1">Stok Menipis</span>
                <h2 className="font-bold text-lg md:text-xl lg:text-2xl text-red-500 tabular-nums">
                  {stats.stokMenipis}
                </h2>
              </div>
              <div className="flex flex-col pl-4">
                <span className="text-xs text-gray-500 block mb-1">Bahan Baku</span>
                <h2 className="font-bold text-lg md:text-xl lg:text-2xl text-[#1A1A1A] tabular-nums">
                  {stats.totalBahan}
                </h2>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <button
              type="button"
              onClick={() => setIsAddProductModalOpen(true)}
              className="flex-1 bg-[#01A684] text-white py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 shadow-xs hover:opacity-90 transition-colors cursor-pointer border-0"
            >
              <Plus size={18} /> Tambah Stok Produk
            </button>
            <button
              type="button"
              onClick={() => setIsAddIngredientModalOpen(true)}
              className="flex-1 bg-white border border-[#01A684] text-[#01A684] py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 shadow-xs hover:bg-emerald-50 transition-colors cursor-pointer"
            >
              <PlusCircle size={18} /> Tambah Stok Bahan Baku
            </button>
          </div>

          <div className="bg-gray-100 p-1.5 rounded-xl flex mb-4">
            <button
              type="button"
              onClick={() => setActiveTab('produk')}
              className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all cursor-pointer border-0 ${
                activeTab === 'produk' ? 'bg-white shadow-xs text-[#1A1A1A]' : 'text-gray-500 bg-transparent hover:text-[#1A1A1A]'
              }`}
            >
              Daftar Produk
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bahan')}
              className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all cursor-pointer border-0 ${
                activeTab === 'bahan' ? 'bg-white shadow-xs text-[#1A1A1A]' : 'text-gray-500 bg-transparent hover:text-[#1A1A1A]'
              }`}
            >
              Bahan Baku
            </button>
          </div>
        </div>

        <div>
          {activeTab === 'produk' && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden">
              <div className="overflow-x-auto hide-scrollbar">
                <table className="w-full text-left min-w-[700px]">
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
                          Belum ada data produk.
                        </td>
                      </tr>
                    ) : (
                      products.map((item) => (
                        <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                          <td className="p-4 text-[#1A1A1A] font-medium text-xs">{item.nama}</td>
                          <td className="p-4 text-gray-500 text-xs">{item.kategori}</td>
                          <td
                            className={`p-4 font-bold text-xs tabular-nums ${
                              item.stok <= 5 ? 'text-red-500' : 'text-[#1A1A1A]'
                            }`}
                          >
                            {item.stok} {item.satuan}
                          </td>
                          <td className="p-4 text-[#1A1A1A] text-xs tabular-nums">Rp {formatRp(item.harga)}</td>
                          <td className="p-4 text-right">
                            <span
                              className={`px-3 py-1 rounded-full text-xs font-medium inline-block ${
                                item.status === 'Tersedia' ? 'bg-[#E6F6F3] text-[#01A684]' : 'bg-red-100 text-red-600'
                              }`}
                            >
                              {item.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'bahan' && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden">
              <div className="overflow-x-auto hide-scrollbar">
                <table className="w-full text-left min-w-[700px]">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr className="text-xs text-gray-500">
                      <th className="p-4 font-medium">Nama Bahan</th>
                      <th className="p-4 font-medium">Kategori</th>
                      <th className="p-4 font-medium">Stok Saat Ini</th>
                      <th className="p-4 font-medium">Satuan</th>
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
                      ingredients.map((item) => (
                        <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                          <td className="p-4 text-[#1A1A1A] font-medium text-xs">{item.nama}</td>
                          <td className="p-4 text-gray-500 text-xs">{item.kategori}</td>
                          <td
                            className={`p-4 font-bold text-xs tabular-nums ${
                              item.stok <= 5 ? 'text-red-500' : 'text-[#1A1A1A]'
                            }`}
                          >
                            {item.stok} {item.satuan}
                          </td>
                          <td className="p-4 text-gray-500 text-xs">{item.satuan}</td>
                          <td className="p-4 text-right">
                            <span
                              className={`px-3 py-1 rounded-full text-xs font-medium inline-block ${
                                item.status === 'Aman' ? 'bg-[#E6F6F3] text-[#01A684]' : 'bg-red-100 text-red-600'
                              }`}
                            >
                              {item.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </main>

      {isAddProductModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 lg:p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full shadow-2xl flex flex-col p-6 border border-[#E9EBED]">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-bold text-sm uppercase tracking-wider text-[#181b2b]">Tambah Stok Produk</h3>
              <button
                type="button"
                onClick={() => setIsAddProductModalOpen(false)}
                className="text-[#86899B] border-0 bg-transparent cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateProductStock} className="flex flex-col gap-3">
              <div>
                <label className="font-bold text-[#181b2b] text-xs block mb-1">Pilih Nama Produk</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full bg-[#F1F2F6] rounded-xl p-3 font-semibold outline-none text-xs border border-gray-200"
                  required
                >
                  <option value="">-- Pilih Produk Yang Sudah Ada --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nama} (Stok: {p.stok} {p.satuan})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-[#181b2b] text-xs block mb-1">
                  Jumlah Tambahan Stok {selectedProductObj ? `(${selectedProductObj.satuan})` : '(Pcs)'}
                </label>
                <div className="relative flex items-center">
                  <input
                    type="number"
                    step="any"
                    value={tambahStokProduk}
                    onChange={(e) => setTambahStokProduk(e.target.value)}
                    placeholder="Cth: 20"
                    className="w-full bg-[#F1F2F6] border border-gray-200 rounded-xl p-3 pr-16 font-bold outline-none text-xs"
                    required
                  />
                  <span className="absolute right-3 text-xs font-bold text-gray-500 uppercase bg-gray-200 px-2 py-1 rounded-lg">
                    {selectedProductObj ? selectedProductObj.satuan : 'Pcs'}
                  </span>
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-[#E9EBED] mt-2">
                <button
                  type="button"
                  onClick={() => setIsAddProductModalOpen(false)}
                  className="flex-1 py-3 border border-[#E9EBED] text-[#181b2b] rounded-xl font-bold cursor-pointer bg-white text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingProd}
                  className="flex-1 py-3 bg-[#01a684] border-0 text-white rounded-xl font-bold cursor-pointer shadow-sm text-xs"
                >
                  {submittingProd ? 'Menyimpan...' : 'Tambah Stok'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isAddIngredientModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 lg:p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full shadow-2xl flex flex-col p-6 border border-[#E9EBED]">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-bold text-sm uppercase tracking-wider text-[#181b2b]">Tambah Stok Bahan Baku</h3>
              <button
                type="button"
                onClick={() => setIsAddIngredientModalOpen(false)}
                className="text-[#86899B] border-0 bg-transparent cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateIngredientStock} className="flex flex-col gap-3">
              <div>
                <label className="font-bold text-[#181b2b] text-xs block mb-1">Pilih Nama Bahan Baku</label>
                <select
                  value={selectedIngredientId}
                  onChange={(e) => setSelectedIngredientId(e.target.value)}
                  className="w-full bg-[#F1F2F6] rounded-xl p-3 font-semibold outline-none text-xs border border-gray-200"
                  required
                >
                  <option value="">-- Pilih Bahan Yang Sudah Ada --</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nama} (Stok: {i.stok} {i.satuan})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-[#181b2b] text-xs block mb-1">
                  Jumlah Tambahan Stok{' '}
                  {selectedIngredientObj ? `(${selectedIngredientObj.satuan})` : '(kg / Gram / Liter / ml / Pcs / Pack)'}
                </label>
                <div className="relative flex items-center">
                  <input
                    type="number"
                    step="any"
                    value={tambahStokBahan}
                    onChange={(e) => setTambahStokBahan(e.target.value)}
                    placeholder="Cth: 5"
                    className="w-full bg-[#F1F2F6] border border-gray-200 rounded-xl p-3 pr-20 font-bold outline-none text-xs"
                    required
                  />
                  <span className="absolute right-3 text-xs font-bold text-gray-500 uppercase bg-gray-200 px-2 py-1 rounded-lg">
                    {selectedIngredientObj ? selectedIngredientObj.satuan : 'satuan'}
                  </span>
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-[#E9EBED] mt-2">
                <button
                  type="button"
                  onClick={() => setIsAddIngredientModalOpen(false)}
                  className="flex-1 py-3 border border-[#E9EBED] text-[#181b2b] rounded-xl font-bold cursor-pointer bg-white text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingIng}
                  className="flex-1 py-3 bg-[#01a684] border-0 text-white rounded-xl font-bold cursor-pointer shadow-sm text-xs"
                >
                  {submittingIng ? 'Menyimpan...' : 'Tambah Stok'}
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