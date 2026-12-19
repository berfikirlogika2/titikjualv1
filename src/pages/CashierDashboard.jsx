
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Settings,
  RefreshCw,
  X,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import CashierBottomNav from './CashierBottomNav';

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
      .select('owner_id, full_name, role')
      .eq('id', session.user.id)
      .maybeSingle();

    if (prof?.owner_id) {
      localStorage.setItem('owner_id', prof.owner_id);
      return prof.owner_id;
    }
  }
  throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
};

const getProductInitials = (name) => {
  if (!name) return 'PR';
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

const getInitials = (name) => {
  if (!name) return 'KS';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

const formatRp = (val) => Number(val || 0).toLocaleString('id-ID');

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

export default function CashierDashboard() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Semua');

  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem('cashier_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [showMobileCart, setShowMobileCart] = useState(false);

  const [variantModalProduct, setVariantModalProduct] = useState(null);

  const [cashierProfile, setCashierProfile] = useState({
    name: 'Kasir Outlet',
    role: 'Kasir',
    ownerId: localStorage.getItem('owner_id') || '',
  });

  useEffect(() => {
    localStorage.setItem('cashier_cart', JSON.stringify(cart));
  }, [cart]);

  const resolveCashierIdentity = useCallback(async (currentOwnerId) => {
    const storedRole = String(localStorage.getItem('user_role') || '').toLowerCase();
    if (storedRole === 'kasir' && localStorage.getItem('nama_lengkap')) {
      return localStorage.getItem('nama_lengkap');
    }

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.user) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('full_name, username, role')
        .eq('id', session.user.id)
        .maybeSingle();

      if (prof?.full_name || prof?.username) {
        return prof.full_name || prof.username;
      }
    }

    return localStorage.getItem(`cashier_name_${currentOwnerId}`) || 'Kasir Outlet';
  }, []);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const currentOwnerId = await getActiveOwnerId();
      const resolvedName = await resolveCashierIdentity(currentOwnerId);
      localStorage.setItem(`cashier_name_${currentOwnerId}`, resolvedName);

      setCashierProfile({
        name: resolvedName,
        role: 'Kasir',
        ownerId: currentOwnerId,
      });

      const [{ data: prodData, error }, { data: ingData }] = await Promise.all([
        supabase
          .from('products')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('created_at', { ascending: false }),
        supabase
          .from('ingredients')
          .select('*')
          .eq('owner_id', currentOwnerId),
      ]);

      if (error) throw error;

      const ingredientsMap = new Map((ingData || []).map((ing) => [String(ing.id), ing]));

      const normalized = (prodData || []).map((p) => {
        let parsedVariants = p.varian || [];
        if (typeof parsedVariants === 'string') {
          try {
            parsedVariants = JSON.parse(parsedVariants);
          } catch {
            parsedVariants = [];
          }
        }
        const hasVariants = Boolean(p.pakai_varian) && Array.isArray(parsedVariants) && parsedVariants.length > 0;
        const isRecipe = (p.tipe_stok || 'manual') === 'bahan';
        const computedStock = isRecipe
          ? calculateRecipeStock(p, ingredientsMap)
          : Number(p.stok_manual ?? p.stok ?? 0);

        return {
          id: p.id,
          name: p.nama || p.name || 'Produk',
          category: p.kategori || p.category || 'Umum',
          price: Number(p.harga_jual ?? p.price ?? 0),
          hpp: Number(p.hpp || 0),
          tipeStok: isRecipe ? 'bahan' : 'manual',
          stok: computedStock,
          satuan: isRecipe ? 'Porsi' : p.satuan || 'Pcs',
          hasVariants,
          variants: hasVariants ? parsedVariants : [],
          resep: p.resep || [],
        };
      });

      setProducts(normalized);
    } catch (err) {
      console.error('Gagal memuat produk kasir:', err.message);
    } finally {
      setLoading(false);
    }
  }, [resolveCashierIdentity]);

  useEffect(() => {
    // Supabase fetches update view state after the network request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchProducts();
  }, [fetchProducts]);

  const categories = ['Semua', ...Array.from(new Set(products.map((p) => p.category).filter(Boolean)))];

  const filteredProducts = products.filter((p) => {
    const matchSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
    return matchSearch && matchCat;
  });

  const handleProductClick = (product) => {
    if (product.stok <= 0) {
      alert(`Stok "${product.name}" sedang habis!`);
      return;
    }
    if (product.hasVariants && product.variants.length > 0) {
      setVariantModalProduct(product);
      return;
    }
    addToCart(product, null);
  };

  const addToCart = (product, variantObj) => {
    const cartKey = variantObj ? `${product.id}__${variantObj.id || variantObj.nama}` : `${product.id}`;
    const itemName = variantObj ? `${product.name} (${variantObj.nama})` : product.name;
    const itemPrice = variantObj ? Number(variantObj.hargaJual || product.price) : product.price;
    const itemHpp = variantObj ? Number(variantObj.hpp || product.hpp) : product.hpp;

    setCart((prev) => {
      const existing = prev.find((item) => item.cartId === cartKey);
      if (existing) {
        if (existing.qty + 1 > product.stok) {
          alert(`Maksimal stok tersedia untuk "${itemName}" adalah ${product.stok} ${product.satuan}.`);
          return prev;
        }
        return prev.map((item) => (item.cartId === cartKey ? { ...item, qty: item.qty + 1 } : item));
      }
      return [
        ...prev,
        {
          cartId: cartKey,
          id: product.id,
          name: product.name,
          cartItemName: itemName,
          price: itemPrice,
          hpp: itemHpp,
          qty: 1,
          tipeStok: product.tipeStok,
          selectedVariant: variantObj ? variantObj.nama : null,
        },
      ];
    });
    setVariantModalProduct(null);
  };

  const updateCartQty = (cartId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.cartId !== cartId) return item;
          const prod = products.find((p) => String(p.id) === String(item.id));
          const maxStock = prod ? prod.stok : 999;
          const nextQty = item.qty + delta;
          if (nextQty > maxStock) {
            alert(`Stok tersedia hanya ${maxStock} ${prod?.satuan || 'item'}.`);
            return item;
          }
          return { ...item, qty: nextQty };
        })
        .filter((item) => item.qty > 0)
    );
  };

  const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);

  const handleProceedToOrder = () => {
    if (cart.length === 0) {
      alert('Keranjang pesanan masih kosong!');
      return;
    }
    navigate('/kasir/pesanan', {
      state: {
        cart,
        ownerId: cashierProfile.ownerId,
        cashierName: cashierProfile.name,
      },
    });
  };

  return (
    <div className="bg-[#F1F2F6] text-[#1A1A1A] font-sans min-h-dvh flex flex-col relative pb-[calc(env(safe-area-inset-bottom)+144px)] lg:pb-10">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-gray-200/60 px-4 md:px-8 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-emerald-100 border border-emerald-200 text-[#01A684] font-bold flex items-center justify-center text-sm shrink-0">
            {getInitials(cashierProfile.name)}
          </div>
          <div>
            <h1 className="text-sm font-bold text-[#1A1A1A] leading-tight">Halo, {cashierProfile.name}</h1>
            <p className="text-[11px] text-gray-500">Kasir Aktif • Siap Melayani</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchProducts}
            className="w-9 h-9 rounded-full bg-white flex items-center justify-center shadow-2xs text-[#01A684] border-0 cursor-pointer"
            title="Refresh Menu"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => navigate('/kasir/pengaturan')}
            className="w-9 h-9 rounded-full bg-white flex items-center justify-center shadow-2xs text-gray-700 border-0 cursor-pointer"
            title="Pengaturan Kasir"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      <main className="w-full max-w-7xl mx-auto px-4 md:px-8 pt-4 flex flex-col lg:grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 w-full flex flex-col gap-3.5">
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari menu minuman, makanan, atau snack..."
              className="w-full pl-10 pr-4 py-3 bg-white rounded-2xl border border-gray-100 text-xs font-medium shadow-2xs outline-none focus:border-[#01A684]"
            />
          </div>

          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-4 py-2 rounded-full text-xs font-semibold shrink-0 cursor-pointer border-0 transition-all ${
                  selectedCategory === cat
                    ? 'bg-[#01A684] text-white shadow-xs'
                    : 'bg-white text-gray-600 border border-gray-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl p-12 text-center text-xs text-gray-500">Memuat daftar menu...</div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white rounded-2xl p-12 text-center text-xs text-gray-500">
              Menu tidak ditemukan atau belum ditambahkan oleh Owner.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {filteredProducts.map((prod) => {
                const isOut = prod.stok <= 0;
                return (
                  <div
                    key={prod.id}
                    onClick={() => handleProductClick(prod)}
                    className={`bg-white rounded-2xl p-3.5 border border-gray-100 shadow-2xs flex flex-col justify-between gap-2.5 transition-all select-none ${
                      isOut
                        ? 'opacity-55 cursor-not-allowed'
                        : 'cursor-pointer hover:border-[#01A684] active:scale-[0.98]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2.5">
                        <div className="w-11 h-11 rounded-2xl bg-[#E6F6F3] text-[#01A684] font-extrabold text-sm flex items-center justify-center shrink-0 border border-emerald-200/60">
                          {getProductInitials(prod.name)}
                        </div>
                        <span
                          className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                            isOut
                              ? 'bg-red-100 text-red-600'
                              : prod.tipeStok === 'bahan'
                              ? 'bg-indigo-50 text-indigo-600'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {isOut ? 'Habis' : `${prod.stok} ${prod.satuan}`}
                        </span>
                      </div>

                      <h3 className="text-xs font-bold text-[#1A1A1A] line-clamp-2 leading-snug">{prod.name}</h3>
                      <span className="text-[10px] text-gray-400 block mt-0.5">{prod.category}</span>
                    </div>

                    <div className="pt-2 border-t border-gray-50 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#01A684]">Rp {formatRp(prod.price)}</span>
                      <div className="w-6 h-6 rounded-full bg-[#01A684] text-white flex items-center justify-center">
                        <Plus size={14} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <aside className="hidden lg:flex lg:col-span-4 w-full bg-white rounded-3xl border border-gray-100 shadow-xs p-5 flex-col gap-4 sticky top-20">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart size={18} className="text-[#01A684]" />
              <h2 className="text-sm font-bold text-[#1A1A1A]">Keranjang Pesanan</h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-[11px] font-semibold text-red-500 hover:underline bg-transparent border-0 cursor-pointer flex items-center gap-1"
              >
                <Trash2 size={12} /> Kosongkan
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2.5 max-h-[380px] overflow-y-auto pr-1">
            {cart.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-10">Klik menu di samping untuk menambahkan pesanan.</p>
            ) : (
              cart.map((item) => (
                <div
                  key={item.cartId}
                  className="bg-gray-50 rounded-2xl p-3 flex items-center justify-between gap-2 border border-gray-100"
                >
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-bold text-[#1A1A1A] truncate">{item.cartItemName}</h4>
                    <span className="text-[11px] font-semibold text-[#01A684]">
                      Rp {formatRp(item.price * item.qty)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.cartId, -1)}
                      className="w-7 h-7 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-gray-700 cursor-pointer"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="text-xs font-bold w-5 text-center">{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.cartId, 1)}
                      className="w-7 h-7 rounded-lg bg-[#01A684] text-white border-0 flex items-center justify-center cursor-pointer"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-gray-100 pt-3 space-y-3">
            <div className="flex justify-between items-center text-xs">
              <span className="text-gray-500">Subtotal ({totalItems} item)</span>
              <span className="text-base font-extrabold text-[#1A1A1A]">Rp {formatRp(subtotal)}</span>
            </div>

            <button
              type="button"
              disabled={cart.length === 0}
              onClick={handleProceedToOrder}
              className="w-full py-3.5 rounded-2xl bg-[#01A684] hover:opacity-95 disabled:bg-gray-300 text-white font-bold text-xs shadow-sm cursor-pointer border-0 transition-all"
            >
              Lanjut ke Pembayaran
            </button>
          </div>
        </aside>
      </main>

      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-[calc(env(safe-area-inset-bottom)+88px)] left-1/2 -translate-x-1/2 w-[92%] max-w-md z-40">
          <div className="bg-[#181b2b] text-white rounded-2xl px-4 py-3 shadow-xl flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowMobileCart(true)}
              className="flex items-center gap-2.5 bg-transparent border-0 text-white text-left cursor-pointer p-0"
            >
              <div className="w-9 h-9 rounded-xl bg-[#01A684] flex items-center justify-center font-extrabold text-xs">
                {totalItems}
              </div>
              <div>
                <span className="text-[10px] text-gray-300 block">Total Sementara</span>
                <strong className="text-sm font-extrabold">Rp {formatRp(subtotal)}</strong>
              </div>
            </button>

            <button
              type="button"
              onClick={handleProceedToOrder}
              className="bg-[#01A684] text-white px-4 py-2.5 rounded-xl text-xs font-bold border-0 cursor-pointer shrink-0"
            >
              Bayar Sekarang
            </button>
          </div>
        </div>
      )}

      {variantModalProduct && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-sm w-full shadow-2xl space-y-3 max-h-[85dvh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-[#1A1A1A]">Pilih Varian: {variantModalProduct.name}</h3>
              <button
                type="button"
                onClick={() => setVariantModalProduct(null)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {variantModalProduct.variants.map((v, idx) => (
                <button
                  key={v.id || idx}
                  type="button"
                  onClick={() => addToCart(variantModalProduct, v)}
                  className="w-full p-3 rounded-2xl bg-gray-50 hover:bg-emerald-50 border border-gray-200 hover:border-[#01A684] flex justify-between items-center text-xs font-bold cursor-pointer transition-all"
                >
                  <span>{v.nama}</span>
                  <span className="text-[#01A684]">Rp {formatRp(v.hargaJual || variantModalProduct.price)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showMobileCart && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end justify-center lg:hidden">
          <div className="bg-white rounded-t-3xl p-5 pb-[calc(env(safe-area-inset-bottom)+24px)] w-full max-w-md max-h-[85dvh] flex flex-col gap-3">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold">Detail Keranjang ({totalItems} Item)</h3>
              <button
                type="button"
                onClick={() => setShowMobileCart(false)}
                className="bg-transparent border-0 text-gray-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2.5">
              {cart.map((item) => (
                <div key={item.cartId} className="flex justify-between items-center bg-gray-50 p-3 rounded-xl">
                  <div>
                    <p className="text-xs font-bold">{item.cartItemName}</p>
                    <span className="text-[11px] text-[#01A684] font-semibold">
                      Rp {formatRp(item.price * item.qty)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.cartId, -1)}
                      className="w-7 h-7 rounded-lg bg-white border border-gray-200 flex items-center justify-center cursor-pointer"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="text-xs font-bold w-5 text-center">{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.cartId, 1)}
                      className="w-7 h-7 rounded-lg bg-[#01A684] text-white border-0 flex items-center justify-center cursor-pointer"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setShowMobileCart(false);
                handleProceedToOrder();
              }}
              className="w-full py-3.5 rounded-2xl bg-[#01A684] text-white font-bold text-xs border-0 cursor-pointer shrink-0"
            >
              Lanjut ke Pembayaran • Rp {formatRp(subtotal)}
            </button>
          </div>
        </div>
      )}

      <CashierBottomNav />
    </div>
  );
}