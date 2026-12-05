import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Tag,
  Banknote,
  QrCode,
  Building2,
  UserCheck,
  CheckCircle2,
  Printer,
  Share2,
  X,
  Store,
} from 'lucide-react';
import { supabase } from '../supabaseClient';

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

export default function CashierPesanan() {
  const location = useLocation();
  const navigate = useNavigate();

  const stateData = location.state || {};
  const [cart] = useState(() => {
    if (Array.isArray(stateData.cart) && stateData.cart.length > 0) return stateData.cart;
    try {
      const saved = localStorage.getItem('cashier_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const ownerId = stateData.ownerId || localStorage.getItem('owner_id') || 'toko_123';
  const cashierName = stateData.cashierName || localStorage.getItem('nama_lengkap') || 'Kasir';

  const subtotal = cart.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 0), 0);

  // Informasi Toko untuk Header Struk
  const [storeInfo, setStoreInfo] = useState({
    name: 'TITIK JUAL POS',
    address: '',
    phone: '',
    footerNote: 'Terima kasih atas kunjungan Anda!',
  });

  // State Diskon, Pajak, Metode Bayar & Pelanggan
  const [discounts, setDiscounts] = useState([]);
  const [selectedDiscountId, setSelectedDiscountId] = useState('');
  const [taxRate, setTaxRate] = useState(0);
  const [taxActive, setTaxActive] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [orderType, setOrderType] = useState('Dine In');
  const [tableOrNote, setTableOrNote] = useState('');
  const [memberName, setMemberName] = useState('');
  const [staffHelper, setStaffHelper] = useState('');
  const [cashReceived, setCashReceived] = useState('');

  const [processing, setProcessing] = useState(false);
  const [successInvoice, setSuccessInvoice] = useState(null);

  // State Preview Struk & Kirim WhatsApp
  const [showReceiptPreview, setShowReceiptPreview] = useState(false);
  const [waPhoneInput, setWaPhoneInput] = useState('');

  useEffect(() => {
    const loadStoreConfig = async () => {
      try {
        const [{ data: discData }, { data: taxData }, { data: storeData }] = await Promise.all([
          supabase
            .from('discounts')
            .select('*')
            .eq('owner_id', ownerId)
            .eq('status', 'aktif'),
          supabase
            .from('tax_settings')
            .select('*')
            .eq('owner_id', ownerId)
            .maybeSingle(),
          supabase
            .from('store_settings')
            .select('*')
            .eq('owner_id', ownerId)
            .maybeSingle(),
        ]);

        if (discData) setDiscounts(discData);
        if (taxData) {
          setTaxActive(Boolean(taxData.is_active ?? taxData.aktif ?? false));
          setTaxRate(Number(taxData.rate ?? taxData.persentase ?? 0));
        }
        if (storeData) {
          setStoreInfo({
            name: storeData.store_name || storeData.nama_toko || 'TITIK JUAL POS',
            address: storeData.address || storeData.alamat || '',
            phone: storeData.phone || storeData.telepon || '',
            footerNote: storeData.receipt_footer || 'Terima kasih atas kunjungan Anda!',
          });
        }
      } catch (err) {
        console.error('Gagal memuat konfigurasi toko:', err.message);
      }
    };

    loadStoreConfig();
  }, [ownerId]);

  // Hitung Diskon, Pajak & Total Akhir
  const selectedDiscount = discounts.find((d) => String(d.id) === String(selectedDiscountId));
  let discountAmount = 0;
  if (selectedDiscount) {
    if (selectedDiscount.tipe === 'persen') {
      discountAmount = Math.round((subtotal * Number(selectedDiscount.nilai || 0)) / 100);
    } else {
      discountAmount = Number(selectedDiscount.nilai || 0);
    }
    if (discountAmount > subtotal) discountAmount = subtotal;
  }

  const afterDiscount = Math.max(0, subtotal - discountAmount);
  const taxAmount = taxActive && taxRate > 0 ? Math.round((afterDiscount * taxRate) / 100) : 0;
  const grandTotal = afterDiscount + taxAmount;

  const numericCash = Number(cashReceived.replace(/\./g, '')) || 0;
  const changeAmount = paymentMethod === 'Cash' ? Math.max(0, numericCash - grandTotal) : 0;

  const formatRp = (val) => Number(val || 0).toLocaleString('id-ID');

  const handleFormatCashInput = (val) => {
    const clean = val.replace(/\D/g, '');
    setCashReceived(clean ? Number(clean).toLocaleString('id-ID') : '');
  };

  // Potong Stok Produk Manual & Stok Bahan Baku Resep
  const deductInventory = async () => {
    try {
      const [{ data: dbProducts }, { data: dbIngredients }] = await Promise.all([
        supabase.from('products').select('*').eq('owner_id', ownerId),
        supabase.from('ingredients').select('*').eq('owner_id', ownerId),
      ]);

      const prodMap = new Map((dbProducts || []).map((p) => [String(p.id), p]));
      const ingredientDeductions = new Map();

      for (const item of cart) {
        const prod = prodMap.get(String(item.id));
        if (!prod) continue;

        const qtySold = Number(item.qty || 1);
        const stockType = prod.tipe_stok || 'manual';

        if (stockType === 'manual') {
          const currentManual = Number(prod.stok_manual ?? prod.stok ?? 0);
          const newManual = Math.max(0, currentManual - qtySold);
          await supabase
            .from('products')
            .update({ stok_manual: newManual })
            .eq('id', prod.id);
        } else if (stockType === 'bahan') {
          let activeRecipe = [];
          let variants = prod.varian || [];
          if (typeof variants === 'string') {
            try {
              variants = JSON.parse(variants);
            } catch {
              variants = [];
            }
          }

          if (item.selectedVariant && Array.isArray(variants)) {
            const matchedVar = variants.find((v) => (v.nama || v.name) === item.selectedVariant);
            if (matchedVar && Array.isArray(matchedVar.resepVarian) && matchedVar.resepVarian.length > 0) {
              activeRecipe = matchedVar.resepVarian;
            }
          }

          if (activeRecipe.length === 0) {
            let mainRecipe = prod.resep || [];
            if (typeof mainRecipe === 'string') {
              try {
                mainRecipe = JSON.parse(mainRecipe);
              } catch {
                mainRecipe = [];
              }
            }
            activeRecipe = Array.isArray(mainRecipe) ? mainRecipe : [];
          }

          for (const r of activeRecipe) {
            const bId = String(r.bahanId);
            const ingObj = (dbIngredients || []).find((ing) => String(ing.id) === bId);
            if (!ingObj) continue;

            const singlePortionWarehouse = convertToWarehouseUnit(r.qty, r.satuan, ingObj.satuan);
            const totalDeduct = singlePortionWarehouse * qtySold;
            ingredientDeductions.set(bId, (ingredientDeductions.get(bId) || 0) + totalDeduct);
          }
        }
      }

      for (const [bId, deductQty] of ingredientDeductions.entries()) {
        const ingObj = (dbIngredients || []).find((ing) => String(ing.id) === bId);
        if (!ingObj) continue;
        const newStock = Math.max(0, Number((Number(ingObj.stok || 0) - deductQty).toFixed(4)));
        await supabase.from('ingredients').update({ stok: newStock }).eq('id', ingObj.id);
      }
    } catch (err) {
      console.error('Peringatan pemotongan stok:', err.message);
    }
  };

  const handleConfirmPayment = async () => {
    if (cart.length === 0) {
      alert('Keranjang pesanan kosong!');
      return;
    }
    if (paymentMethod === 'Cash' && numericCash > 0 && numericCash < grandTotal) {
      alert('Uang tunai yang diterima kurang dari total tagihan!');
      return;
    }

    setProcessing(true);
    try {
      const now = new Date();
      const invoiceCode = `INV-${now.toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(
        1000 + Math.random() * 9000
      )}`;

      const itemsLabel = cart.map((c) => `${c.qty}x ${c.cartItemName || c.name}`).join(', ');
      const noteDetail = [
        orderType,
        tableOrNote ? `Meja/Catatan: ${tableOrNote}` : '',
        memberName ? `Pelanggan: ${memberName}` : '',
        itemsLabel,
      ]
        .filter(Boolean)
        .join(' | ');

      const fullPayload = {
        owner_id: ownerId,
        cashier_name: cashierName,
        invoice_no: invoiceCode,
        transaction_code: invoiceCode,
        type: 'Masuk',
        payment_method: paymentMethod,
        order_type: orderType,
        member_name: memberName || null,
        staff_helper: staffHelper || null,
        discount: discountAmount,
        tax: taxAmount,
        total_amount: grandTotal,
        total_pay: grandTotal,
        notes: noteDetail,
        created_at: now.toISOString(),
      };

      let insertedTx = null;
      const { data: txData, error: txError } = await supabase
        .from('transactions')
        .insert([fullPayload])
        .select()
        .single();

      if (txError) {
        const minimalPayload = {
          owner_id: ownerId,
          cashier_name: cashierName,
          payment_method: paymentMethod,
          discount: discountAmount,
          tax: taxAmount,
          total_amount: grandTotal,
          total_pay: grandTotal,
          created_at: now.toISOString(),
        };
        const { data: fallbackTx, error: fallbackErr } = await supabase
          .from('transactions')
          .insert([minimalPayload])
          .select()
          .single();

        if (fallbackErr) throw fallbackErr;
        insertedTx = fallbackTx;
      } else {
        insertedTx = txData;
      }

      if (insertedTx?.id) {
        const itemRows = cart.map((item) => ({
          transaction_id: insertedTx.id,
          product_id: item.id,
          product_name: item.cartItemName || item.name,
          quantity: Number(item.qty || 1),
          price: Number(item.price || 0),
          hpp: Number(item.hpp || 0),
          subtotal: Number(item.price || 0) * Number(item.qty || 1),
        }));

        await supabase.from('transaction_items').insert(itemRows);
      }

      await deductInventory();
      localStorage.removeItem('cashier_cart');

      const formattedDateTime = now.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      setSuccessInvoice({
        invoiceCode,
        dateTime: formattedDateTime,
        cashierName,
        orderType,
        tableOrNote,
        memberName,
        subtotal,
        discountAmount,
        discountCode: selectedDiscount?.kode || '',
        taxAmount,
        taxRate,
        total: grandTotal,
        method: paymentMethod,
        cash: numericCash || grandTotal,
        change: changeAmount,
        items: cart,
      });
    } catch (err) {
      console.error('Gagal menyimpan transaksi:', err.message);
      alert('Gagal menyimpan transaksi: ' + err.message);
    } finally {
      setProcessing(false);
    }
  };

  // Format Teks Struk & Kirim via WhatsApp
  const handleSendWhatsApp = () => {
    if (!successInvoice) return;

    const itemLines = successInvoice.items
      .map(
        (item) =>
          `• ${item.cartItemName || item.name}\n  ${item.qty} x Rp ${formatRp(item.price)} = *Rp ${formatRp(
            item.price * item.qty
          )}*`
      )
      .join('\n');

    const lines = [
      `*${storeInfo.name.toUpperCase()}*`,
      storeInfo.address ? `${storeInfo.address}` : null,
      storeInfo.phone ? `Telp: ${storeInfo.phone}` : null,
      `--------------------------------`,
      `No. Struk : *${successInvoice.invoiceCode}*`,
      `Waktu     : ${successInvoice.dateTime}`,
      `Kasir     : ${successInvoice.cashierName}`,
      `Tipe      : ${successInvoice.orderType}`,
      successInvoice.memberName ? `Pelanggan : ${successInvoice.memberName}` : null,
      successInvoice.tableOrNote ? `Catatan   : ${successInvoice.tableOrNote}` : null,
      `--------------------------------`,
      `*DETAIL PESANAN:*`,
      itemLines,
      `--------------------------------`,
      `Subtotal  : Rp ${formatRp(successInvoice.subtotal)}`,
      successInvoice.discountAmount > 0
        ? `Diskon    : - Rp ${formatRp(successInvoice.discountAmount)}`
        : null,
      successInvoice.taxAmount > 0
        ? `Pajak (${successInvoice.taxRate}%) : + Rp ${formatRp(successInvoice.taxAmount)}`
        : null,
      `*TOTAL    : Rp ${formatRp(successInvoice.total)}*`,
      `Metode    : ${successInvoice.method}`,
      successInvoice.method === 'Cash'
        ? `Tunai     : Rp ${formatRp(successInvoice.cash)}\nKembalian : Rp ${formatRp(successInvoice.change)}`
        : null,
      `--------------------------------`,
      `_${storeInfo.footerNote}_`,
    ]
      .filter(Boolean)
      .join('\n');

    const encodedText = encodeURIComponent(lines);

    // Normalisasi nomor HP Indonesia jika diisi (08xx -> 628xx)
    let cleanPhone = waPhoneInput.replace(/\D/g, '');
    if (cleanPhone.startsWith('0')) {
      cleanPhone = '62' + cleanPhone.slice(1);
    }

    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodedText}`
      : `https://wa.me/?text=${encodedText}`;

    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#1A1A1A] font-sans pb-32">
      {/* CSS Khusus Cetak Struk Thermal */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #printable-receipt-area,
          #printable-receipt-area * {
            visibility: visible !important;
          }
          #printable-receipt-area {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 80mm !important;
            max-width: 100% !important;
            padding: 12px !important;
            margin: 0 !important;
            box-shadow: none !important;
            border: none !important;
            background: #ffffff !important;
          }
        }
      `}</style>

      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/95 backdrop-blur-md border-b border-gray-200/70 px-4 h-14 flex items-center justify-between max-w-2xl mx-auto">
        <button
          type="button"
          onClick={() => navigate('/kasir')}
          className="w-9 h-9 rounded-full bg-white flex items-center justify-center text-gray-800 shadow-2xs border-0 cursor-pointer"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-sm font-bold text-[#1A1A1A]">Konfirmasi Pesanan</h1>
        <div className="w-9" />
      </header>

      {/* MAIN */}
      <main className="max-w-2xl mx-auto p-4 flex flex-col gap-4">
        {/* RINGKASAN ITEM PESANAN */}
        <section className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs flex flex-col gap-2.5">
          <div className="flex justify-between items-center border-b border-gray-100 pb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Daftar Item</span>
            <button
              type="button"
              onClick={() => navigate('/kasir')}
              className="text-xs font-bold text-[#01A684] bg-transparent border-0 cursor-pointer"
            >
              + Tambah Item
            </button>
          </div>

          {cart.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-4">Tidak ada item di pesanan.</p>
          ) : (
            cart.map((item) => (
              <div key={item.cartId} className="flex justify-between items-center text-xs py-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#01A684] font-bold">
                    {item.qty}x
                  </span>
                  <span className="font-semibold text-gray-800">{item.cartItemName || item.name}</span>
                </div>
                <span className="font-bold text-gray-900">Rp {formatRp(item.price * item.qty)}</span>
              </div>
            ))
          )}
        </section>

        {/* PILIH KUPON / DISKON */}
        <section className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs flex flex-col gap-2">
          <label className="text-[11px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
            <Tag size={13} className="text-[#01A684]" /> Pilih Kupon / Diskon (Opsional)
          </label>
          <select
            value={selectedDiscountId}
            onChange={(e) => setSelectedDiscountId(e.target.value)}
            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs font-semibold outline-none focus:border-[#01A684]"
          >
            <option value="">-- Tanpa Diskon --</option>
            {discounts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nama} ({d.kode}) -{' '}
                {d.tipe === 'persen' ? `${d.nilai}%` : `Rp ${formatRp(d.nilai)}`}
              </option>
            ))}
          </select>
        </section>

        {/* METODE PEMBAYARAN */}
        <section className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs flex flex-col gap-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Metode Pembayaran</span>
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { id: 'Cash', label: 'Cash', icon: Banknote },
              { id: 'QRIS', label: 'QRIS', icon: QrCode },
              { id: 'Transfer', label: 'Transfer', icon: Building2 },
            ].map((m) => {
              const Icon = m.icon;
              const active = paymentMethod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`py-3 px-2 rounded-2xl border flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    active
                      ? 'bg-[#E6F6F3] border-[#01A684] text-[#01A684] font-bold shadow-2xs'
                      : 'bg-gray-50 border-gray-200 text-gray-600 font-medium'
                  }`}
                >
                  <Icon size={20} />
                  <span className="text-xs">{m.label}</span>
                </button>
              );
            })}
          </div>

          {paymentMethod === 'Cash' && (
            <div className="pt-1">
              <label className="text-[11px] font-semibold text-gray-500 block mb-1">
                Uang Tunai Diterima (Opsional - kosongkan jika uang pas)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-2.5 text-xs font-bold text-gray-400">Rp</span>
                <input
                  type="text"
                  value={cashReceived}
                  onChange={(e) => handleFormatCashInput(e.target.value)}
                  placeholder={formatRp(grandTotal)}
                  className="w-full pl-9 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none focus:border-[#01A684]"
                />
              </div>
              {numericCash > grandTotal && (
                <p className="text-xs font-bold text-[#01A684] mt-1.5">
                  Kembalian: Rp {formatRp(changeAmount)}
                </p>
              )}
            </div>
          )}
        </section>

        {/* TIPE PESANAN, CATATAN MEJA & HELPER */}
        <section className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            {['Dine In', 'Take Away'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setOrderType(t)}
                className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  orderType === t
                    ? 'bg-[#1A1A1A] text-white border-[#1A1A1A]'
                    : 'bg-gray-50 text-gray-600 border-gray-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">
                Nomor Meja / Catatan
              </label>
              <input
                type="text"
                value={tableOrNote}
                onChange={(e) => setTableOrNote(e.target.value)}
                placeholder="Cth: Meja 04 / Less Sugar"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#01A684]"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">
                Nama Pelanggan (Opsional)
              </label>
              <input
                type="text"
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="Cth: Kak Budi"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#01A684]"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-gray-500 flex items-center gap-1 mb-1">
              <UserCheck size={12} className="text-[#01A684]" /> Staf Helper / Barista (Opsional)
            </label>
            <input
              type="text"
              value={staffHelper}
              onChange={(e) => setStaffHelper(e.target.value)}
              placeholder="Nama staf yang membantu menyiapkan pesanan"
              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#01A684]"
            />
          </div>
        </section>

        {/* RINCIAN TOTAL TAGIHAN */}
        <section className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs space-y-2 text-xs">
          <div className="flex justify-between text-gray-500">
            <span>Subtotal</span>
            <span className="font-semibold text-gray-800">Rp {formatRp(subtotal)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-[#01A684]">
              <span>Diskon ({selectedDiscount?.kode})</span>
              <span className="font-bold">- Rp {formatRp(discountAmount)}</span>
            </div>
          )}
          {taxAmount > 0 && (
            <div className="flex justify-between text-gray-500">
              <span>Pajak ({taxRate}%)</span>
              <span className="font-semibold text-gray-800">+ Rp {formatRp(taxAmount)}</span>
            </div>
          )}
          <div className="border-t border-gray-100 pt-2 flex justify-between items-center text-sm font-extrabold">
            <span>Total Tagihan</span>
            <span className="text-[#01A684] text-base">Rp {formatRp(grandTotal)}</span>
          </div>
        </section>
      </main>

      {/* TOMBOL BAYAR FIXED BAWAH */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 p-4 z-40">
        <div className="max-w-2xl mx-auto">
          <button
            type="button"
            disabled={processing || cart.length === 0}
            onClick={handleConfirmPayment}
            className="w-full py-3.5 rounded-2xl bg-[#01A684] hover:opacity-95 text-white font-bold text-sm shadow-lg shadow-[#01A684]/25 border-0 cursor-pointer disabled:bg-gray-300"
          >
            {processing ? 'Memproses...' : `Selesaikan Pembayaran • Rp ${formatRp(grandTotal)}`}
          </button>
        </div>
      </div>

      {/* MODAL PEMBAYARAN BERHASIL + OPSI CETAK STRUK */}
      {successInvoice && !showReceiptPreview && (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl flex flex-col items-center text-center gap-3">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-[#01A684] flex items-center justify-center">
              <CheckCircle2 size={32} />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-gray-900">Pembayaran Berhasil!</h3>
              <p className="text-xs font-mono text-gray-500 mt-0.5">{successInvoice.invoiceCode}</p>
            </div>

            <div className="w-full bg-gray-50 rounded-2xl p-3.5 text-xs space-y-1.5 text-left border border-gray-100">
              <div className="flex justify-between">
                <span className="text-gray-500">Metode Bayar:</span>
                <span className="font-bold text-gray-900">{successInvoice.method}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Total Tagihan:</span>
                <span className="font-bold text-[#01A684]">Rp {formatRp(successInvoice.total)}</span>
              </div>
              {successInvoice.method === 'Cash' && (
                <>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Tunai Diterima:</span>
                    <span className="font-semibold">Rp {formatRp(successInvoice.cash)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Kembalian:</span>
                    <span className="font-bold text-gray-900">Rp {formatRp(successInvoice.change)}</span>
                  </div>
                </>
              )}
            </div>

            {/* TOMBOL CETAK STRUK (BUKA PREVIEW + KIRIM WA) */}
            <button
              type="button"
              onClick={() => setShowReceiptPreview(true)}
              className="w-full py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer flex items-center justify-center gap-2 transition-colors"
            >
              <Printer size={15} />
              <span>Cetak Struk / Kirim WhatsApp</span>
            </button>

            <div className="w-full flex gap-2">
              <button
                type="button"
                onClick={() => navigate('/kasir/transaksi')}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold cursor-pointer"
              >
                Lihat Transaksi
              </button>
              <button
                type="button"
                onClick={() => navigate('/kasir')}
                className="flex-1 py-2.5 rounded-xl bg-[#01A684] text-white text-xs font-bold border-0 cursor-pointer"
              >
                Transaksi Baru
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW STRUK THERMAL & KIRIM WHATSAPP */}
      {successInvoice && showReceiptPreview && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-sm w-full shadow-2xl flex flex-col gap-3 my-auto">
            {/* Header Modal Preview */}
            <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-700">Preview Struk Pembayaran</span>
              <button
                type="button"
                onClick={() => setShowReceiptPreview(false)}
                className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 border-0 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {/* AREA STRUK THERMAL (SIAP PRINT) */}
            <div
              id="printable-receipt-area"
              className="bg-[#FAFAFA] border border-dashed border-gray-300 rounded-2xl p-4 font-mono text-[11px] text-gray-800 space-y-2.5 max-h-[52vh] overflow-y-auto"
            >
              <div className="text-center border-b border-dashed border-gray-300 pb-2.5">
                <div className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-100 text-[#01A684] mb-1">
                  <Store size={14} />
                </div>
                <h4 className="font-extrabold text-xs uppercase tracking-wide text-gray-900">{storeInfo.name}</h4>
                {storeInfo.address && <p className="text-[10px] text-gray-500 mt-0.5">{storeInfo.address}</p>}
                {storeInfo.phone && <p className="text-[10px] text-gray-500">Telp: {storeInfo.phone}</p>}
              </div>

              <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-300 pb-2">
                <div className="flex justify-between">
                  <span className="text-gray-500">No. Struk:</span>
                  <span className="font-bold">{successInvoice.invoiceCode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Waktu:</span>
                  <span>{successInvoice.dateTime}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Kasir:</span>
                  <span>{successInvoice.cashierName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Tipe:</span>
                  <span>{successInvoice.orderType}</span>
                </div>
                {successInvoice.memberName && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Pelanggan:</span>
                    <span>{successInvoice.memberName}</span>
                  </div>
                )}
                {successInvoice.tableOrNote && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Catatan:</span>
                    <span>{successInvoice.tableOrNote}</span>
                  </div>
                )}
              </div>

              {/* Item List */}
              <div className="space-y-1.5 border-b border-dashed border-gray-300 pb-2.5">
                {successInvoice.items.map((item, idx) => (
                  <div key={idx} className="flex flex-col">
                    <span className="font-bold text-gray-900">{item.cartItemName || item.name}</span>
                    <div className="flex justify-between text-[10px] text-gray-600 pl-2">
                      <span>
                        {item.qty} x Rp {formatRp(item.price)}
                      </span>
                      <span className="font-semibold text-gray-900">Rp {formatRp(item.price * item.qty)}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Ringkasan Harga */}
              <div className="space-y-1 text-[10px]">
                <div className="flex justify-between">
                  <span className="text-gray-500">Subtotal</span>
                  <span>Rp {formatRp(successInvoice.subtotal)}</span>
                </div>
                {successInvoice.discountAmount > 0 && (
                  <div className="flex justify-between text-[#01A684]">
                    <span>Diskon ({successInvoice.discountCode})</span>
                    <span>- Rp {formatRp(successInvoice.discountAmount)}</span>
                  </div>
                )}
                {successInvoice.taxAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Pajak ({successInvoice.taxRate}%)</span>
                    <span>+ Rp {formatRp(successInvoice.taxAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-extrabold text-xs text-gray-900 pt-1 border-t border-dashed border-gray-300">
                  <span>TOTAL</span>
                  <span>Rp {formatRp(successInvoice.total)}</span>
                </div>
                <div className="flex justify-between pt-0.5">
                  <span className="text-gray-500">Metode Bayar</span>
                  <span className="font-bold">{successInvoice.method}</span>
                </div>
                {successInvoice.method === 'Cash' && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Tunai</span>
                      <span>Rp {formatRp(successInvoice.cash)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Kembalian</span>
                      <span className="font-bold">Rp {formatRp(successInvoice.change)}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="text-center text-[10px] text-gray-500 pt-2 border-t border-dashed border-gray-300">
                <p>{storeInfo.footerNote}</p>
                <p className="text-[9px] text-gray-400 mt-0.5">Powered by Titik Jual POS</p>
              </div>
            </div>

            {/* INPUT NOMOR WA PELANGGAN (OPSIONAL) */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3 space-y-2">
              <label className="text-[10px] font-bold text-emerald-900 block">
                Kirim Struk Digital via WhatsApp
              </label>
              <input
                type="tel"
                value={waPhoneInput}
                onChange={(e) => setWaPhoneInput(e.target.value)}
                placeholder="No. WA pelanggan (cth: 08123456789) - opsional"
                className="w-full bg-white border border-emerald-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#01A684]"
              />
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="w-full py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold border-0 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Share2 size={14} />
                <span>Kirim Struk ke WhatsApp</span>
              </button>
            </div>

            {/* TOMBOL PRINT THERMAL & KEMBALI */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowReceiptPreview(false)}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold cursor-pointer"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-[#1A1A1A] hover:bg-black text-white text-xs font-bold border-0 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Printer size={14} />
                <span>Print Struk</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}