import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Package,
  Plus,
  ImagePlus,
  Trash2,
  Edit3,
  Save,
  X,
  CheckCircle2,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import OwnerBottomNav from './OwnerBottomNav';
import { supabase } from '../supabaseClient';

const formatRupiah = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return Math.round(num).toLocaleString('id-ID');
};

const parseJsonSafe = (raw, fallback = []) => {
  if (!raw) return fallback;
  if (Array.isArray(raw) || typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const convertRecipeToWarehouseUnit = (qty, recipeUnit, warehouseUnit) => {
  const q = parseFloat(qty) || 0;
  const rUnit = String(recipeUnit || '').toLowerCase();
  const wUnit = String(warehouseUnit || '').toLowerCase();

  if (!rUnit || !wUnit || rUnit === wUnit) return q;
  if (rUnit === 'gram' && wUnit === 'kg') return q / 1000;
  if (rUnit === 'kg' && wUnit === 'gram') return q * 1000;
  if (rUnit === 'ml' && wUnit === 'liter') return q / 1000;
  if (rUnit === 'liter' && wUnit === 'ml') return q * 1000;
  return q;
};

/**
 * Kompresi gambar dari device menggunakan Canvas agar ukuran file sangat ringan
 * untuk server namun tetap jelas untuk tampilan katalog produk.
 */
const compressImageFromDevice = (file, maxDimension = 800, quality = 0.72) => {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('File harus berupa gambar.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar dari device.'));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Gagal memuat gambar untuk dikompresi.'));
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
        if (!ctx) {
          reject(new Error('Canvas tidak didukung pada browser ini.'));
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        canvas.toBlob(
          (blob) => {
            resolve({
              dataUrl,
              blob,
              approxKb: blob ? Math.max(1, Math.round(blob.size / 1024)) : Math.max(1, Math.round(dataUrl.length / 1370)),
            });
          },
          'image/jpeg',
          quality
        );
      };
      img.src = String(event.target?.result || '');
    };
    reader.readAsDataURL(file);
  });
};

export default function OwnerProduk() {
  const navigate = useNavigate();
  const formEndRef = useRef(null);
  const fileInputRef = useRef(null);

  const [products, setProducts] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [compressedMeta, setCompressedMeta] = useState(null);

  const [formData, setFormData] = useState({
    nama: '',
    kategori: 'Umum',
    harga: '',
    hpp: '',
    tipe_stok: 'manual', // 'manual' | 'resep'
    stok_manual: '0',
    image_url: '',
    resep: [],
  });

  const getActiveOwnerId = async () => {
    const localId = localStorage.getItem('owner_id');
    if (localId && localId.trim() !== '') return localId.trim();

    try {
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
    } catch {
      // Fallback
    }
    return 'toko_123';
  };

  const loadProductsAndIngredients = useCallback(async () => {
    setLoading(true);
    setStatusMsg({ type: '', text: '' });
    try {
      const ownerId = await getActiveOwnerId();
      const [{ data: prodRows, error: prodErr }, { data: ingRows }] = await Promise.all([
        supabase.from('products').select('*').eq('owner_id', ownerId).order('created_at', { ascending: false }),
        supabase.from('ingredients').select('*').eq('owner_id', ownerId),
      ]);

      if (prodErr) throw prodErr;

      setProducts(Array.isArray(prodRows) ? prodRows : []);
      setIngredients(Array.isArray(ingRows) ? ingRows : []);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Gagal memuat produk: ${err?.message || 'Terjadi kesalahan'}`,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProductsAndIngredients();
  }, [loadProductsAndIngredients]);

  const calculateRecipeHpp = useCallback(
    (recipeList) => {
      if (!Array.isArray(recipeList) || recipeList.length === 0) return 0;

      const ingMap = new Map();
      ingredients.forEach((ing) => {
        if (!ing?.id) return;
        const unitCost =
          Number(ing.harga_per_satuan ?? ing.harga_satuan ?? ing.cost_per_unit ?? 0) ||
          (Number(ing.stok || 0) > 0 ? Number(ing.total_harga || 0) / Number(ing.stok) : 0);
        ingMap.set(String(ing.id), {
          unit: ing.satuan || 'gram',
          unitCost: Number.isFinite(unitCost) ? unitCost : 0,
        });
      });

      const total = recipeList.reduce((sum, r) => {
        const ing = ingMap.get(String(r?.bahanId || ''));
        if (!ing) return sum;
        const qtyInWh = convertRecipeToWarehouseUnit(r?.qty, r?.satuan, ing.unit);
        return sum + qtyInWh * ing.unitCost;
      }, 0);

      return Math.round(total);
    },
    [ingredients]
  );

  const openAddModal = () => {
    setEditingId(null);
    setCompressedMeta(null);
    setFormData({
      nama: '',
      kategori: 'Umum',
      harga: '',
      hpp: '',
      tipe_stok: 'manual',
      stok_manual: '0',
      image_url: '',
      resep: [],
    });
    setStatusMsg({ type: '', text: '' });
    setIsFormOpen(true);
    setTimeout(() => {
      formEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 100);
  };

  const openEditModal = (prod) => {
    const parsedRecipe = parseJsonSafe(prod?.resep, []);
    setEditingId(prod.id);
    setCompressedMeta(null);
    setFormData({
      nama: prod.nama || prod.name || '',
      kategori: prod.kategori || 'Umum',
      harga: String(prod.harga ?? prod.price ?? ''),
      hpp: String(prod.hpp ?? prod.modal ?? ''),
      tipe_stok: prod.tipe_stok || 'manual',
      stok_manual: String(prod.stok_manual ?? prod.stok ?? prod.stock ?? 0),
      image_url: prod.image_url || prod.gambar || prod.image || '',
      resep: Array.isArray(parsedRecipe) ? parsedRecipe : [],
    });
    setStatusMsg({ type: '', text: '' });
    setIsFormOpen(true);
    setTimeout(() => {
      formEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 100);
  };

  const handleDevicePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCompressing(true);
    setStatusMsg({ type: '', text: '' });
    try {
      const { dataUrl, blob, approxKb } = await compressImageFromDevice(file, 800, 0.72);
      const ownerId = await getActiveOwnerId();

      let finalUrl = dataUrl;
      let uploadedToStorage = false;

      if (blob) {
        try {
          const filePath = `${ownerId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
          const { error: upErr } = await supabase.storage
            .from('product-images')
            .upload(filePath, blob, {
              contentType: 'image/jpeg',
              upsert: true,
            });

          if (!upErr) {
            const { data: pubData } = supabase.storage
              .from('product-images')
              .getPublicUrl(filePath);
            if (pubData?.publicUrl) {
              finalUrl = pubData.publicUrl;
              uploadedToStorage = true;
            }
          }
        } catch {
          // Jika bucket belum ada, tetap gunakan dataUrl terkompresi agar tidak gagal
        }
      }

      setFormData((prev) => ({ ...prev, image_url: finalUrl }));
      setCompressedMeta({
        approxKb,
        uploadedToStorage,
      });
      setStatusMsg({
        type: 'success',
        text: `Foto berhasil dikompresi (~${approxKb} KB) dan siap dipakai.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err?.message || 'Gagal memproses foto dari device.',
      });
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddRecipeRow = () => {
    const firstIng = ingredients[0];
    setFormData((prev) => ({
      ...prev,
      resep: [
        ...prev.resep,
        {
          bahanId: firstIng?.id ? String(firstIng.id) : '',
          qty: 1,
          satuan: firstIng?.satuan || 'gram',
        },
      ],
    }));
  };

  const handleRecipeChange = (idx, field, val) => {
    setFormData((prev) => {
      const nextResep = prev.resep.map((row, i) => (i === idx ? { ...row, [field]: val } : row));
      const autoHpp = calculateRecipeHpp(nextResep);
      return {
        ...prev,
        resep: nextResep,
        hpp: autoHpp > 0 ? String(autoHpp) : prev.hpp,
      };
    });
  };

  const handleRemoveRecipeRow = (idx) => {
    setFormData((prev) => {
      const nextResep = prev.resep.filter((_, i) => i !== idx);
      const autoHpp = calculateRecipeHpp(nextResep);
      return {
        ...prev,
        resep: nextResep,
        hpp: autoHpp > 0 ? String(autoHpp) : prev.hpp,
      };
    });
  };

  const handleSuggestSellingPrice = () => {
    const baseHpp =
      Number(formData.hpp) > 0 ? Number(formData.hpp) : calculateRecipeHpp(formData.resep);
    if (!baseHpp || baseHpp <= 0) {
      setStatusMsg({
        type: 'error',
        text: 'Isi HPP/modal terlebih dahulu untuk menghitung saran harga jual.',
      });
      return;
    }
    // Markup 40% dan bulatkan ke ratusan terdekat
    const suggested = Math.ceil((baseHpp * 1.4) / 100) * 100;
    setFormData((prev) => ({
      ...prev,
      hpp: String(Math.round(baseHpp)),
      harga: String(suggested),
    }));
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!formData.nama.trim()) {
      setStatusMsg({ type: 'error', text: 'Nama produk wajib diisi.' });
      return;
    }

    const hargaNum = Number(String(formData.harga).replace(/[^0-9]/g, '')) || 0;
    const computedRecipeHpp = calculateRecipeHpp(formData.resep);
    const hppNum =
      Number(String(formData.hpp).replace(/[^0-9]/g, '')) > 0
        ? Number(String(formData.hpp).replace(/[^0-9]/g, ''))
        : computedRecipeHpp;
    const stokNum = Number(String(formData.stok_manual).replace(/[^0-9]/g, '')) || 0;

    setSaving(true);
    setStatusMsg({ type: '', text: '' });

    try {
      const ownerId = await getActiveOwnerId();
      const payload = {
        owner_id: ownerId,
        nama: formData.nama.trim(),
        kategori: formData.kategori.trim() || 'Umum',
        harga: hargaNum,
        hpp: hppNum,
        tipe_stok: formData.tipe_stok,
        stok_manual: stokNum,
        stok: stokNum,
        image_url: formData.image_url?.trim() || '',
        resep: formData.tipe_stok === 'resep' ? formData.resep : [],
      };

      if (editingId) {
        const { error } = await supabase.from('products').update(payload).eq('id', editingId);
        if (error) {
          const { error: fbErr } = await supabase
            .from('products')
            .update({
              nama: payload.nama,
              harga: payload.harga,
              hpp: payload.hpp,
              stok_manual: payload.stok_manual,
              image_url: payload.image_url,
            })
            .eq('id', editingId);
          if (fbErr) throw fbErr;
        }
        setStatusMsg({ type: 'success', text: `Produk "${payload.nama}" berhasil diperbarui.` });
      } else {
        const { error } = await supabase.from('products').insert([payload]);
        if (error) {
          const { error: insErr } = await supabase.from('products').insert([
            {
              owner_id: ownerId,
              nama: payload.nama,
              harga: payload.harga,
              hpp: payload.hpp,
              stok_manual: payload.stok_manual,
              image_url: payload.image_url,
            },
          ]);
          if (insErr) throw insErr;
        }
        setStatusMsg({ type: 'success', text: `Produk "${payload.nama}" berhasil ditambahkan.` });
      }

      setIsFormOpen(false);
      setEditingId(null);
      setCompressedMeta(null);
      await loadProductsAndIngredients();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Gagal menyimpan produk: ${err?.message || 'Terjadi kesalahan'}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (prod) => {
    if (!prod?.id) return;
    setSaving(true);
    setStatusMsg({ type: '', text: '' });
    try {
      const { error } = await supabase.from('products').delete().eq('id', prod.id);
      if (error) throw error;
      setStatusMsg({
        type: 'success',
        text: `Produk "${prod.nama || prod.name || 'Produk'}" berhasil dihapus.`,
      });
      await loadProductsAndIngredients();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Gagal menghapus produk: ${err?.message || 'Terjadi kesalahan'}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const filteredProducts = products.filter((p) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const nama = String(p?.nama || p?.name || '').toLowerCase();
    const kat = String(p?.kategori || '').toLowerCase();
    return nama.includes(q) || kat.includes(q);
  });

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-48 lg:pb-16 font-sans antialiased relative">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/60 px-3 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-6xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>

          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Kelola Produk &amp; HPP
          </h1>

          <button
            type="button"
            onClick={loadProductsAndIngredients}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#01A684] hover:bg-emerald-50 bg-transparent border-0 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-6xl mx-auto flex flex-col gap-4 lg:gap-6">
        {statusMsg.text && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
              statusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{statusMsg.text}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search
              size={15}
              className="text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama produk atau kategori..."
              className="w-full bg-white border border-gray-200 rounded-2xl pl-9 pr-3.5 py-2.5 text-xs font-semibold text-[#181b2b] outline-none shadow-2xs"
            />
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2.5 rounded-2xl bg-[#01A684] hover:bg-[#019274] text-white font-bold text-xs border-0 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm shrink-0"
          >
            <Plus size={16} /> Tambah Produk
          </button>
        </div>

        {/* DAFTAR PRODUK */}
        {loading ? (
          <div className="bg-white rounded-3xl p-8 text-center text-xs text-gray-400 border border-gray-100">
            Memuat daftar produk...
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 text-center text-xs text-gray-400 border border-gray-100">
            Belum ada produk ditemukan.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredProducts.map((prod) => {
              const nama = prod.nama || prod.name || 'Produk';
              const harga = Number(prod.harga ?? prod.price ?? 0) || 0;
              const hpp = Number(prod.hpp ?? prod.modal ?? 0) || 0;
              const stok = Number(prod.stok_manual ?? prod.stok ?? prod.stock ?? 0) || 0;
              const imgSrc = prod.image_url || prod.gambar || prod.image || '';

              return (
                <div
                  key={prod.id}
                  className="bg-white rounded-3xl p-4 border border-gray-100 shadow-2xs flex flex-col justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-16 h-16 rounded-2xl bg-[#F1F2F6] border border-gray-200/70 overflow-hidden flex items-center justify-center shrink-0">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={nama}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package size={22} className="text-gray-400" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-50 text-[#01A684]">
                        {prod.kategori || 'Umum'}
                      </span>
                      <h3 className="text-sm font-black text-[#181b2b] mt-1 truncate">{nama}</h3>
                      <p className="text-xs font-extrabold text-[#01A684] tabular-nums">
                        Rp {formatRupiah(harga)}
                      </p>
                      <p className="text-[10px] text-gray-500 mt-0.5 tabular-nums">
                        HPP: Rp {formatRupiah(hpp)} • Stok: {stok}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => openEditModal(prod)}
                      className="px-3 py-1.5 rounded-xl bg-[#F8F9FB] hover:bg-emerald-50 text-[#181b2b] font-bold border border-gray-200 cursor-pointer flex items-center gap-1"
                    >
                      <Edit3 size={12} className="text-[#01A684]" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDeleteProduct(prod)}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold border border-rose-200 cursor-pointer flex items-center gap-1 disabled:opacity-50"
                    >
                      <Trash2 size={12} /> Hapus
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* MODAL TAMBAH / EDIT PRODUK DENGAN SCROLL AMAN DI ATAS BOTTOM NAV */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-5 overflow-y-auto pb-40">
          <div className="bg-white rounded-3xl p-4 sm:p-6 max-w-xl w-full shadow-2xl border border-gray-100 space-y-4 my-4 max-h-[82vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3 sticky top-0 bg-white z-10">
              <div>
                <span className="text-[10px] font-bold uppercase text-[#01A684] block">
                  KATALOG &amp; KOMPRESI FOTO OTOMATIS
                </span>
                <h2 className="text-sm font-black text-[#181b2b]">
                  {editingId ? 'Edit Produk' : 'Tambah Produk Baru'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="w-8 h-8 rounded-full bg-gray-100 text-gray-700 flex items-center justify-center border-0 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {statusMsg.text && (
              <div
                className={`p-2.5 rounded-xl border text-xs font-bold ${
                  statusMsg.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="space-y-3.5">
              {/* UPLOAD FOTO DARI DEVICE + KOMPRESI OTOMATIS */}
              <div className="p-3.5 rounded-2xl bg-[#F8F9FB] border border-gray-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-[#181b2b] flex items-center gap-1.5">
                    <ImagePlus size={15} className="text-[#01A684]" /> Foto Produk (Dari Device)
                  </span>
                  {compressedMeta && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      Terkompresi ~{compressedMeta.approxKb} KB
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-2xl bg-white border border-gray-200 overflow-hidden flex items-center justify-center shrink-0">
                    {formData.image_url ? (
                      <img
                        src={formData.image_url}
                        alt="Preview Produk"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package size={20} className="text-gray-400" />
                    )}
                  </div>

                  <div className="flex-1 space-y-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleDevicePhotoChange}
                      className="hidden"
                      id="device-product-photo-input"
                    />
                    <button
                      type="button"
                      disabled={compressing}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-2 px-3 rounded-xl bg-[#181b2b] hover:bg-[#262b42] text-white font-bold text-xs border-0 cursor-pointer disabled:opacity-60"
                    >
                      {compressing
                        ? 'Mengompresi Foto...'
                        : 'Pilih Foto dari Perangkat (Auto Kompres)'}
                    </button>
                    <p className="text-[10px] text-gray-500">
                      Otomatis diperkecil ukurannya agar hemat penyimpanan server &amp; tetap jelas.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Atau Link / Data Gambar (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formData.image_url}
                    onChange={(e) => setFormData((prev) => ({ ...prev, image_url: e.target.value }))}
                    placeholder="Otomatis terisi setelah pilih foto atau masukkan URL"
                    className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-[#181b2b] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Nama Produk *
                  </label>
                  <input
                    type="text"
                    value={formData.nama}
                    onChange={(e) => setFormData((prev) => ({ ...prev, nama: e.target.value }))}
                    placeholder="Contoh: Kopi Susu Gula Aren"
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Kategori
                  </label>
                  <input
                    type="text"
                    value={formData.kategori}
                    onChange={(e) => setFormData((prev) => ({ ...prev, kategori: e.target.value }))}
                    placeholder="Contoh: Minuman, Makanan"
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Modal / HPP Produk (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.hpp}
                    onChange={(e) => setFormData((prev) => ({ ...prev, hpp: e.target.value }))}
                    placeholder="0"
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-bold uppercase text-gray-500">
                      Harga Jual (Rp) *
                    </label>
                    <button
                      type="button"
                      onClick={handleSuggestSellingPrice}
                      className="text-[10px] font-bold text-[#01A684] bg-transparent border-0 cursor-pointer flex items-center gap-0.5 hover:underline"
                    >
                      <Sparkles size={11} /> Saran Harga
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={formData.harga}
                    onChange={(e) => setFormData((prev) => ({ ...prev, harga: e.target.value }))}
                    placeholder="0"
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Tipe Stok
                  </label>
                  <select
                    value={formData.tipe_stok}
                    onChange={(e) => setFormData((prev) => ({ ...prev, tipe_stok: e.target.value }))}
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                  >
                    <option value="manual">Stok Manual</option>
                    <option value="resep">Resep Bahan Baku</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Stok Awal / Manual
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.stok_manual}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, stok_manual: e.target.value }))
                    }
                    className="w-full bg-[#F8F9FB] border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                  />
                </div>
              </div>

              {formData.tipe_stok === 'resep' && (
                <div className="p-3 rounded-2xl bg-[#F8F9FB] border border-gray-200/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold text-[#181b2b]">
                      Komposisi Resep Bahan Baku
                    </span>
                    <button
                      type="button"
                      onClick={handleAddRecipeRow}
                      className="px-2.5 py-1 rounded-lg bg-[#01A684] text-white font-bold text-[10px] border-0 cursor-pointer"
                    >
                      + Bahan
                    </button>
                  </div>

                  {formData.resep.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <select
                        value={row.bahanId || ''}
                        onChange={(e) => handleRecipeChange(idx, 'bahanId', e.target.value)}
                        className="col-span-6 bg-white border border-gray-200 rounded-lg p-1.5 text-[11px] font-semibold outline-none"
                      >
                        <option value="">Pilih bahan</option>
                        {ingredients.map((ing) => (
                          <option key={ing.id} value={String(ing.id)}>
                            {ing.nama || ing.name} ({ing.satuan || 'satuan'})
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        step="any"
                        value={row.qty}
                        onChange={(e) => handleRecipeChange(idx, 'qty', e.target.value)}
                        className="col-span-3 bg-white border border-gray-200 rounded-lg p-1.5 text-[11px] font-bold outline-none"
                      />

                      <select
                        value={row.satuan || 'gram'}
                        onChange={(e) => handleRecipeChange(idx, 'satuan', e.target.value)}
                        className="col-span-2 bg-white border border-gray-200 rounded-lg p-1.5 text-[10px] font-semibold outline-none"
                      >
                        <option value="gram">gram</option>
                        <option value="kg">kg</option>
                        <option value="ml">ml</option>
                        <option value="liter">liter</option>
                        <option value="pcs">pcs</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => handleRemoveRecipeRow(idx)}
                        className="col-span-1 text-rose-500 bg-transparent border-0 cursor-pointer flex justify-center"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Tombol Simpan dengan ruang scroll aman di atas OwnerBottomNav */}
              <div className="flex items-center justify-end gap-2 pt-3 pb-12">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 font-bold text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || compressing}
                  className="px-5 py-3 rounded-xl bg-[#01A684] hover:bg-[#019274] text-white font-extrabold text-xs border-0 cursor-pointer flex items-center gap-1.5 shadow-sm disabled:opacity-60"
                >
                  <Save size={15} />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Produk'}</span>
                </button>
              </div>
              <div ref={formEndRef} />
            </form>
          </div>
        </div>
      )}

      <OwnerBottomNav />
    </div>
  );
}