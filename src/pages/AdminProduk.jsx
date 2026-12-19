import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Search,
  Package,
  Trash2,
  Settings2,
  X,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import AdminBottomNav from './AdminBottomNav';

const formatRupiah = (val) => {
  if (val === undefined || val === null || val === '') return '';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('id-ID');
};

const parseRupiah = (str) => {
  if (!str) return 0;
  const digits = String(str).replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
};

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
  const [formHargaJual, setFormHargaJual] = useState('');
  const [formTipeStok, setFormTipeStok] = useState('bahan');
  const [formStokManual, setFormStokManual] = useState('0');
  const [formResep, setFormResep] = useState([]);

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

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const ownerId = await getActiveOwnerId();
      const [{ data: prodData }, { data: ingData }] = await Promise.all([
        supabase
          .from('products')
          .select('*')
          .eq('owner_id', ownerId)
          .order('created_at', { ascending: false }),
        supabase.from('ingredients').select('*').eq('owner_id', ownerId),
      ]);

      setProducts(prodData || []);
      setIngredients(ingData || []);
    } catch (err) {
      console.error('Gagal memuat produk:', err.message);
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
    setFormHargaJual('');
    setFormTipeStok('bahan');
    setFormStokManual('0');
    setFormResep([]);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (prod) => {
    setEditingProd(prod);
    setFormNama(prod.nama || prod.name || '');
    setFormKategori(prod.kategori || prod.category || 'Minuman');
    setFormHargaJual(formatRupiah(prod.harga_jual ?? prod.price ?? 0));
    setFormTipeStok(prod.tipe_stok || 'manual');
    setFormStokManual(String(prod.stok_manual ?? prod.stok ?? 0));

    let parsedResep = prod.resep || [];
    if (typeof parsedResep === 'string') {
      try {
        parsedResep = JSON.parse(parsedResep);
      } catch {
        parsedResep = [];
      }
    }
    setFormResep(Array.isArray(parsedResep) ? parsedResep : []);
    setIsModalOpen(true);
  };

  const handleAddRecipeRow = () => {
    const firstIng = ingredients[0];
    setFormResep((prev) => [
      ...prev,
      {
        bahanId: firstIng ? String(firstIng.id) : '',
        qty: 10,
        satuan: firstIng?.satuan === 'kg' ? 'gram' : firstIng?.satuan || 'gram',
      },
    ]);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!formNama.trim()) {
      alert('Nama produk wajib diisi!');
      return;
    }

    setIsSaving(true);
    try {
      const ownerId = await getActiveOwnerId();
      // Admin mengatur menu, harga jual & takaran resep tanpa menyentuh nilai HPP rahasia Owner
      const payload = {
        owner_id: ownerId,
        nama: formNama.trim(),
        kategori: formKategori,
        harga_jual: parseRupiah(formHargaJual),
        tipe_stok: formTipeStok,
        stok_manual: formTipeStok === 'manual' ? parseInt(formStokManual, 10) || 0 : 0,
        resep: formTipeStok === 'bahan' ? formResep : [],
      };

      if (editingProd) {
        const { error } = await supabase.from('products').update(payload).eq('id', editingProd.id);
        if (error) throw error;
        alert('Produk berhasil diperbarui!');
      } else {
        const { error } = await supabase.from('products').insert([payload]);
        if (error) throw error;
        alert('Produk baru berhasil ditambahkan!');
      }

      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      alert('Gagal menyimpan produk: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteProduct = async (id) => {
    if (!window.confirm('Hapus produk ini dari katalog?')) return;
    try {
      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) throw error;
      setProducts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      alert('Gagal menghapus produk: ' + err.message);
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
            Kelola daftar menu, harga jual kasir, stok manual, dan komposisi takaran bahan baku.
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
              const price = Number(prod.harga_jual ?? prod.price ?? 0);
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
                      <div>
                        <span className="text-[10px] text-gray-500 block">Harga Jual</span>
                        <strong className="text-sm font-black text-[#01A684]">
                          Rp {formatRupiah(price) || '0'}
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-gray-500 block">Sistem Stok</span>
                        <strong className="text-xs text-gray-800">
                          {isManual ? `Manual (${prod.stok_manual ?? 0} pcs)` : 'Potong Bahan Baku'}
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
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4 my-auto">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-[#181b2b]">
                {editingProd ? 'Edit Produk' : 'Tambah Produk Baru'}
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
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Harga Jual (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formHargaJual}
                    onChange={(e) => setFormHargaJual(formatRupiah(e.target.value))}
                    placeholder="18.000"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                    required
                  />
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
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Jumlah Stok Tersedia
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formStokManual}
                    onChange={(e) => setFormStokManual(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  />
                </div>
              ) : (
                <div className="bg-gray-50 rounded-2xl p-3 border border-gray-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold uppercase text-gray-600">
                      Takaran Bahan Baku (Tanpa Info HPP)
                    </span>
                    <button
                      type="button"
                      onClick={handleAddRecipeRow}
                      className="text-[11px] font-bold text-[#01A684] bg-transparent border-0 cursor-pointer"
                    >
                      + Tambah Bahan
                    </button>
                  </div>

                  {formResep.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <select
                        value={row.bahanId}
                        onChange={(e) => {
                          const updated = [...formResep];
                          updated[idx].bahanId = e.target.value;
                          setFormResep(updated);
                        }}
                        className="col-span-6 bg-white border border-gray-200 rounded-lg p-2 text-[11px] font-semibold"
                      >
                        <option value="">-- Pilih Bahan --</option>
                        {ingredients.map((ing) => (
                          <option key={ing.id} value={ing.id}>
                            {ing.nama}
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        step="0.1"
                        value={row.qty}
                        onChange={(e) => {
                          const updated = [...formResep];
                          updated[idx].qty = e.target.value;
                          setFormResep(updated);
                        }}
                        className="col-span-3 bg-white border border-gray-200 rounded-lg p-2 text-[11px] font-bold"
                      />

                      <select
                        value={row.satuan}
                        onChange={(e) => {
                          const updated = [...formResep];
                          updated[idx].satuan = e.target.value;
                          setFormResep(updated);
                        }}
                        className="col-span-2 bg-white border border-gray-200 rounded-lg p-2 text-[10px]"
                      >
                        <option value="gram">gr</option>
                        <option value="ml">ml</option>
                        <option value="pcs">pcs</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => setFormResep((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 text-rose-500 bg-transparent border-0 cursor-pointer font-bold"
                      >
                        ×
                      </button>
                    </div>
                  ))}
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