import { notify } from '../notifications';
import { useState, useEffect, useRef } from 'react';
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
  Download,
  X,
  Store,
  CreditCard,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { getActiveOwnerId } from '../ownerContext';
import { getEnabledPaymentMethods, resolveBusinessMode } from '../businessSettings';

const OWNER_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESTAURANT_TAX_RATE = 10;

const createInvoiceCode = () =>
  `INV-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(
    1000 + Math.random() * 9000
  )}`;

const createCheckoutRequestId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const resolveTaxOwnerUuid = async (ownerId) => {
  if (OWNER_UUID_REGEX.test(ownerId)) return ownerId;

  const { data: ownerProfile, error } = await supabase
    .from('profiles')
    .select('id')
    .eq('owner_id', ownerId)
    .ilike('role', 'owner')
    .maybeSingle();

  if (error) throw error;
  if (!ownerProfile?.id || !OWNER_UUID_REGEX.test(ownerProfile.id)) {
    throw new Error('UUID pemilik toko tidak ditemukan untuk memuat pengaturan pajak.');
  }

  return ownerProfile.id;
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

const loadReceiptLogo = (src) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Logo struk tidak dapat dimuat.'));
    image.src = src;
  });

// Render Struk Thermal menjadi File Gambar PNG Resolusi Tinggi via HTML5 Canvas
const generateReceiptImageFile = async (invoice, storeInfo) => {
  const logoImage = storeInfo.logoUrl
    ? await loadReceiptLogo(storeInfo.logoUrl).catch(() => null)
    : null;

  return new Promise((resolve, reject) => {
    try {
      const formatRp = (val) => Number(val || 0).toLocaleString('id-ID');
      const scale = 2; // Retina crisp quality
      const width = 380;
      const padX = 24;
      const contentWidth = width - padX * 2;

      const wrapText = (ctx, text, maxWidth) => {
        if (!text) return [];
        const words = String(text).split(' ');
        const lines = [];
        let current = '';
        for (const word of words) {
          const test = current ? `${current} ${word}` : word;
          if (ctx.measureText(test).width > maxWidth && current) {
            lines.push(current);
            current = word;
          } else {
            current = test;
          }
        }
        if (current) lines.push(current);
        return lines;
      };

      // 1. Pre-measure tinggi kanvas secara presisi
      const measureCanvas = document.createElement('canvas');
      const mCtx = measureCanvas.getContext('2d');

      mCtx.font = '11px monospace';
      const addressLines = storeInfo.address ? wrapText(mCtx, storeInfo.address, contentWidth) : [];
      const emailLines = storeInfo.email ? wrapText(mCtx, storeInfo.email, contentWidth) : [];
      const footerLines = wrapText(mCtx, storeInfo.footerNote || 'Terima kasih atas kunjungan Anda!', contentWidth);
      const customTextLines = (storeInfo.customTexts || []).flatMap((text) =>
        wrapText(mCtx, text, contentWidth)
      );
      const logoHeight = logoImage ? (storeInfo.template === '2' ? 58 : 38) : 0;

      let totalHeight = 36; // Top padding
      totalHeight += logoHeight ? logoHeight + 8 : 0;
      totalHeight += 24; // Nama Toko
      totalHeight += addressLines.length * 15;
      if (storeInfo.phone) totalHeight += 16;
      totalHeight += emailLines.length * 15;
      totalHeight += 20; // Divider 1

      // Info transaksi
      totalHeight += 18 * 4; // No Struk, Waktu, Kasir, Tipe
      if (storeInfo.template === '4' && invoice.shiftLabel) totalHeight += 18;
      if (invoice.memberName) totalHeight += 18;
      if (invoice.tableOrNote) totalHeight += 18;
      totalHeight += 18; // Divider 2

      // Items
      mCtx.font = 'bold 12px monospace';
      const preparedItems = invoice.items.map((item) => {
        const nameLines = wrapText(mCtx, item.cartItemName || item.name, contentWidth);
        return {
          nameLines,
          qtyPrice: `${item.qty} x Rp ${formatRp(item.price)}`,
          subtotal: `Rp ${formatRp(item.price * item.qty)}`,
        };
      });

      for (const it of preparedItems) {
        totalHeight += it.nameLines.length * 16 + 18 + 6;
      }
      totalHeight += 16; // Divider 3

      // Ringkasan harga
      totalHeight += 18; // Subtotal
      if (invoice.discountAmount > 0) totalHeight += 18;
      if (invoice.taxAmount > 0) totalHeight += 18;
      totalHeight += 28; // Total Bold
      totalHeight += 18; // Metode Bayar
      if (invoice.method === 'Cash') totalHeight += 36; // Tunai & Kembalian
      totalHeight += 20; // Divider 4

      // Footer
      totalHeight += (customTextLines.length + footerLines.length) * 15 + 34;

      // 2. Gambar struk ke kanvas utama
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = totalHeight * scale;
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);

      // Latar kertas struk putih bersih
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, totalHeight);

      // Border tipis di tepi gambar struk
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1;
      ctx.strokeRect(4, 4, width - 8, totalHeight - 8);

      let y = 32;

      const drawDashedLine = (yPos) => {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, yPos);
        ctx.lineTo(width - padX, yPos);
        ctx.stroke();
        ctx.restore();
      };

      const drawRow = (leftText, rightText, isBold = false, color = '#1E293B', fontSize = 11.5) => {
        ctx.font = `${isBold ? 'bold ' : ''}${fontSize}px monospace`;
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.fillText(leftText, padX, y);
        ctx.textAlign = 'right';
        ctx.fillText(rightText, width - padX, y);
      };

      // Header Toko
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0F172A';
      if (logoImage) {
        const maxLogoWidth = storeInfo.template === '2' ? 180 : 110;
        const maxLogoHeight = logoHeight;
        const imageScale = Math.min(maxLogoWidth / logoImage.width, maxLogoHeight / logoImage.height);
        const imageWidth = logoImage.width * imageScale;
        const imageHeight = logoImage.height * imageScale;
        ctx.globalAlpha = storeInfo.template === '3' ? 0.35 : 1;
        ctx.drawImage(logoImage, (width - imageWidth) / 2, y - 18, imageWidth, imageHeight);
        ctx.globalAlpha = 1;
        y += logoHeight + 4;
      }
      ctx.font = 'bold 16px monospace';
      ctx.fillText((storeInfo.name || 'HISABA POS').toUpperCase(), width / 2, y);
      y += 18;

      ctx.font = '11px monospace';
      ctx.fillStyle = '#64748B';
      for (const line of addressLines) {
        ctx.fillText(line, width / 2, y);
        y += 15;
      }
      if (storeInfo.phone) {
        ctx.fillText(`Telp: ${storeInfo.phone}`, width / 2, y);
        y += 16;
      }
      for (const line of emailLines) {
        ctx.fillText(line, width / 2, y);
        y += 15;
      }

      y += 4;
      drawDashedLine(y);
      y += 18;

      // Metadata Struk
      drawRow('No. Struk', invoice.invoiceCode, true, '#0F172A', 11);
      y += 18;
      drawRow('Waktu', invoice.dateTime, false, '#475569', 11);
      y += 18;
      drawRow('Kasir', invoice.cashierName, false, '#475569', 11);
      y += 18;
      drawRow('Tipe', invoice.orderType, false, '#475569', 11);
      y += 18;
      if (storeInfo.template === '4' && invoice.shiftLabel) {
        drawRow('Shift', invoice.shiftLabel, false, '#475569', 11);
        y += 18;
      }
      if (invoice.memberName) {
        drawRow('Pelanggan', invoice.memberName, false, '#475569', 11);
        y += 18;
      }
      if (invoice.tableOrNote) {
        drawRow('Catatan', invoice.tableOrNote, false, '#475569', 11);
        y += 18;
      }

      drawDashedLine(y);
      y += 18;

      // Daftar Item Pesanan
      for (const it of preparedItems) {
        ctx.textAlign = 'left';
        ctx.font = 'bold 12px monospace';
        ctx.fillStyle = '#0F172A';
        for (const nLine of it.nameLines) {
          ctx.fillText(nLine, padX, y);
          y += 16;
        }
        drawRow(`  ${it.qtyPrice}`, it.subtotal, false, '#334155', 11);
        y += 20;
      }

      drawDashedLine(y - 4);
      y += 14;

      // Ringkasan Pembayaran
      drawRow('Subtotal', `Rp ${formatRp(invoice.subtotal)}`, false, '#475569', 11.5);
      y += 18;

      if (invoice.discountAmount > 0) {
        drawRow(
          `Diskon${invoice.discountCode ? ` (${invoice.discountCode})` : ''}`,
          `- Rp ${formatRp(invoice.discountAmount)}`,
          true,
          '#01A684',
          11.5
        );
        y += 18;
      }

      if (invoice.taxAmount > 0) {
        drawRow(`Pajak (${invoice.taxRate}%)`, `+ Rp ${formatRp(invoice.taxAmount)}`, false, '#475569', 11.5);
        y += 18;
      }

      y += 4;
      drawRow('TOTAL', `Rp ${formatRp(invoice.total)}`, true, '#0F172A', 14);
      y += 22;

      drawRow('Metode Bayar', invoice.method, true, '#334155', 11.5);
      y += 18;

      if (invoice.method === 'Cash') {
        drawRow('Tunai', `Rp ${formatRp(invoice.cash)}`, false, '#475569', 11.5);
        y += 18;
        drawRow('Kembalian', `Rp ${formatRp(invoice.change)}`, true, '#0F172A', 11.5);
        y += 18;
      }

      y += 4;
      drawDashedLine(y);
      y += 18;

      // Footer
      ctx.textAlign = 'center';
      ctx.font = '11px monospace';
      ctx.fillStyle = '#64748B';
      for (const line of customTextLines) {
        ctx.fillText(line, width / 2, y);
        y += 15;
      }
      for (const fLine of footerLines) {
        ctx.fillText(fLine, width / 2, y);
        y += 15;
      }
      ctx.font = '10px monospace';
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('Powered by Hisaba POS', width / 2, y + 4);

      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Gagal membuat file gambar struk.'));
          return;
        }
        const file = new File([blob], `Struk-${invoice.invoiceCode}.png`, {
          type: 'image/png',
          lastModified: Date.now(),
        });
        resolve({ file, dataUrl: canvas.toDataURL('image/png') });
      }, 'image/png');
    } catch (err) {
      reject(err);
    }
  });
};

export default function CashierPesanan() {
  const location = useLocation();
  const navigate = useNavigate();

  const stateData = location.state || {};
  const [cart, setCart] = useState(() =>
    Array.isArray(stateData.cart) ? stateData.cart : []
  );

  const [ownerId, setOwnerId] = useState('');
  const cashierName = stateData.cashierName || localStorage.getItem('nama_lengkap') || 'Kasir';

  const subtotal = cart.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 0), 0);

  const [storeInfo, setStoreInfo] = useState({
    name: 'HISABA POS',
    address: '',
    phone: '',
    email: '',
    footerNote: 'Terima kasih atas kunjungan Anda!',
    logoUrl: null,
    customTexts: [],
    template: '1',
  });

  const [discounts, setDiscounts] = useState([]);
  const [selectedDiscountId, setSelectedDiscountId] = useState('');
  const [taxRate, setTaxRate] = useState(0);
  const [taxActive, setTaxActive] = useState(false);
  const [taxConfigReady, setTaxConfigReady] = useState(false);
  const [taxConfigError, setTaxConfigError] = useState('');
  const [storeConfigReady, setStoreConfigReady] = useState(false);
  const [storeConfigError, setStoreConfigError] = useState('');
  const [businessMode, setBusinessMode] = useState('fnb');
  const [paymentOptions, setPaymentOptions] = useState(() => getEnabledPaymentMethods(null));
  const [requireShift, setRequireShift] = useState(true);
  const [activeShift, setActiveShift] = useState(null);
  const [shiftConfigReady, setShiftConfigReady] = useState(false);
  const [shiftConfigError, setShiftConfigError] = useState('');

  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [orderType, setOrderType] = useState('Dine In');
  const [tableOrNote, setTableOrNote] = useState('');
  const [serviceUnit, setServiceUnit] = useState('');
  const [serviceNote, setServiceNote] = useState('');
  const [retailNote, setRetailNote] = useState('');
  const [memberName, setMemberName] = useState('');
  const [staffHelper, setStaffHelper] = useState('');
  const [cashReceived, setCashReceived] = useState('');

  const [processing, setProcessing] = useState(false);
  const invoiceCodeRef = useRef('');
  const checkoutRequestIdRef = useRef('');
  const [successInvoice, setSuccessInvoice] = useState(null);

  const [showReceiptPreview, setShowReceiptPreview] = useState(false);
  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [sendingImage, setSendingImage] = useState(false);

  useEffect(() => {
    let active = true;
    getActiveOwnerId('kasir')
      .then((activeOwnerId) => {
        if (active) {
          if (!Array.isArray(stateData.cart) || stateData.cart.length === 0) {
            try {
              const savedCart = JSON.parse(
                localStorage.getItem(`cashier_cart_${activeOwnerId}`) || '[]'
              );
              setCart(Array.isArray(savedCart) ? savedCart : []);
            } catch {
              setCart([]);
            }
          }
          setOwnerId(activeOwnerId);
        }
      })
      .catch((err) => {
        if (!active) return;
        setTaxConfigError(err.message || 'Identitas toko tidak dapat diverifikasi.');
        setTaxConfigReady(false);
        setStoreConfigError(err.message || 'Identitas toko tidak dapat diverifikasi.');
        setStoreConfigReady(false);
        setShiftConfigError(err.message || 'Identitas toko tidak dapat diverifikasi.');
        setShiftConfigReady(false);
      });

    return () => {
      active = false;
    };
  }, [stateData.cart]);

  useEffect(() => {
    const loadStoreConfig = async () => {
      if (!ownerId) return;

      try {
        const taxOwnerUuid = await resolveTaxOwnerUuid(ownerId);
        const { data: taxData, error: taxError } = await supabase
          .from('store_tax_settings')
          .select('auto_tax_active')
          .eq('owner_id', taxOwnerUuid)
          .maybeSingle();
        if (taxError) throw taxError;

        const isTaxActive = Boolean(taxData?.auto_tax_active);
        setTaxActive(isTaxActive);
        setTaxRate(isTaxActive ? RESTAURANT_TAX_RATE : 0);
        setTaxConfigError('');
        setTaxConfigReady(true);
      } catch (err) {
        console.error('Gagal memuat pengaturan pajak:', err.message);
        const message = 'Pengaturan pajak tidak dapat dimuat. Hubungi pemilik toko sebelum melanjutkan.';
        setTaxConfigError(message);
        setStoreConfigError(message);
        return;
      }

      try {
        const [
          { data: discData, error: discountsError },
          { data: storeData, error: settingsError },
          { data: shiftData, error: shiftError },
        ] = await Promise.all([
          supabase.from('discounts').select('*').eq('owner_id', ownerId).eq('status', 'aktif'),
          supabase.from('store_settings').select('*').eq('owner_id', ownerId).maybeSingle(),
          supabase
            .from('cashier_shifts')
            .select('id,cashier_name,opened_at,status')
            .eq('owner_id', ownerId)
            .eq('cashier_name', cashierName)
            .eq('status', 'OPEN')
            .order('opened_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);
        if (discountsError) throw discountsError;
        if (settingsError) throw settingsError;
        if (shiftError) throw shiftError;
        if (discData) setDiscounts(discData);
        const mode = resolveBusinessMode(storeData);
        const availableMethods = getEnabledPaymentMethods(storeData);
        setBusinessMode(mode);
        setOrderType(mode === 'fnb' ? 'Dine In' : mode === 'jasa' ? 'Jasa & Cuci' : 'Retail');
        setPaymentOptions(availableMethods);
        setPaymentMethod((current) =>
          availableMethods.some((method) => method.id === current)
            ? current
            : availableMethods[0]?.id || ''
        );
        setStoreInfo({
          name: storeData?.nama_toko || storeData?.store_name || 'HISABA POS',
          address: storeData?.alamat || storeData?.address || '',
          phone: storeData?.telepon || storeData?.phone || '',
          email: storeData?.email || '',
          footerNote:
            storeData?.footer_struk ||
            storeData?.receipt_footer ||
            'Terima kasih atas kunjungan Anda!',
          logoUrl: storeData?.logo_url || null,
          customTexts: Array.isArray(storeData?.custom_texts) ? storeData.custom_texts : [],
          template: storeData?.selected_template || '1',
        });
        setRequireShift(storeData?.wajib_buka_tutup_shift ?? true);
        setActiveShift(shiftData || null);
        setStoreConfigError('');
        setShiftConfigError('');
        setStoreConfigReady(true);
        setShiftConfigReady(true);
      } catch (err) {
        console.error('Gagal memuat konfigurasi toko:', err.message);
        const message = err.message || 'Pengaturan toko tidak dapat dimuat.';
        setStoreConfigError(message);
        setShiftConfigError(message);
        setStoreConfigReady(false);
        setShiftConfigReady(false);
      }
    };

    loadStoreConfig();
  }, [cashierName, ownerId]);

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

  const buildInventoryDeductions = async () => {
    try {
      const [
        { data: dbProducts, error: productsError },
        { data: dbIngredients, error: ingredientsError },
      ] = await Promise.all([
        supabase.from('products').select('*').eq('owner_id', ownerId),
        supabase.from('ingredients').select('*').eq('owner_id', ownerId),
      ]);

      if (productsError) throw productsError;
      if (ingredientsError) throw ingredientsError;

      const prodMap = new Map((dbProducts || []).map((p) => [String(p.id), p]));
      const manualDeductions = new Map();
      const ingredientDeductions = new Map();

      for (const item of cart) {
        const prod = prodMap.get(String(item.id));
        if (!prod) {
          throw new Error(`Produk "${item.cartItemName || item.name}" tidak ditemukan untuk toko ini.`);
        }

        const qtySold = Number(item.qty || 1);
        const stockType = prod.tipe_stok || 'manual';

        if (stockType === 'manual') {
          const productId = String(prod.id);
          manualDeductions.set(productId, (manualDeductions.get(productId) || 0) + qtySold);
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
            if (!ingObj) {
              throw new Error(`Bahan baku untuk produk "${item.cartItemName || item.name}" tidak ditemukan.`);
            }

            const singlePortionWarehouse = convertToWarehouseUnit(r.qty, r.satuan, ingObj.satuan);
            const totalDeduct = singlePortionWarehouse * qtySold;
            ingredientDeductions.set(bId, (ingredientDeductions.get(bId) || 0) + totalDeduct);
          }
        }
      }

      return {
        manualDeductions: [...manualDeductions].map(([productId, quantity]) => ({
          product_id: productId,
          quantity,
        })),
        ingredientDeductions: [...ingredientDeductions].map(([ingredientId, quantity]) => ({
          ingredient_id: ingredientId,
          quantity: Number(quantity.toFixed(4)),
        })),
      };
    } catch (err) {
      console.error('Gagal menghitung pemotongan stok:', err.message);
      throw err;
    }
  };

  const handleConfirmPayment = async () => {
    if (!taxConfigReady) {
      notify(taxConfigError || 'Pengaturan pajak toko sedang dimuat. Silakan coba lagi.');
      return;
    }
    if (!storeConfigReady) {
      notify(storeConfigError || 'Pengaturan toko sedang dimuat. Silakan coba lagi.');
      return;
    }
    if (!shiftConfigReady) {
      notify(shiftConfigError || 'Validasi shift belum selesai. Silakan coba lagi.');
      return;
    }
    if (!ownerId) {
      notify('Identitas toko tidak ditemukan. Silakan masuk kembali.');
      return;
    }
    if (requireShift && !activeShift) {
      notify('Shift kasir belum dibuka. Buka shift sebelum memproses pesanan.');
      return;
    }
    if (cart.length === 0) {
      notify('Keranjang pesanan kosong!');
      return;
    }
    if (!paymentOptions.some((method) => method.id === paymentMethod)) {
      notify('Tidak ada metode pembayaran aktif. Hubungi pemilik toko untuk mengaktifkan metode pembayaran.');
      return;
    }
    if (paymentMethod === 'Cash' && numericCash > 0 && numericCash < grandTotal) {
      notify('Uang tunai yang diterima kurang dari total tagihan!');
      return;
    }

    setProcessing(true);
    try {
      const now = new Date();
      const cartProductIds = [...new Set(cart.map((item) => item.id))];
      const { data: ownedProducts, error: productValidationError } = await supabase
        .from('products')
        .select('id')
        .eq('owner_id', ownerId)
        .in('id', cartProductIds);
      if (productValidationError) throw productValidationError;
      if ((ownedProducts || []).length !== cartProductIds.length) {
        throw new Error('Keranjang memuat produk yang bukan milik toko aktif. Muat ulang halaman kasir.');
      }

      const { manualDeductions, ingredientDeductions } = await buildInventoryDeductions();
      const invoiceCode = invoiceCodeRef.current || createInvoiceCode();
      const idempotencyKey = checkoutRequestIdRef.current || createCheckoutRequestId();
      invoiceCodeRef.current = invoiceCode;
      checkoutRequestIdRef.current = idempotencyKey;
      const operationLabel =
        businessMode === 'jasa' ? 'Jasa & Cuci' : businessMode === 'retail' ? 'Retail' : orderType;
      const operationNote =
        businessMode === 'jasa'
          ? [
              serviceUnit ? `Plat Nomor / Unit: ${serviceUnit}` : '',
              serviceNote ? `Catatan Pengerjaan / Antrean: ${serviceNote}` : '',
            ]
              .filter(Boolean)
              .join(' | ')
          : businessMode === 'retail'
            ? retailNote
            : tableOrNote;
      const itemsLabel = cart.map((c) => `${c.qty}x ${c.cartItemName || c.name}`).join(', ');
      const noteDetail = [
        operationLabel,
        operationNote ? `Catatan: ${operationNote}` : '',
        memberName ? `Pelanggan: ${memberName}` : '',
        staffHelper ? `Staf: ${staffHelper}` : '',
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
        order_type: operationLabel,
        member_name: memberName || null,
        staff_helper: staffHelper || null,
        discount: discountAmount,
        tax: taxAmount,
        total_amount: grandTotal,
        total_pay: grandTotal,
        notes: noteDetail,
        shift_id: activeShift?.id || null,
        created_at: now.toISOString(),
      };

      const itemRows = cart.map((item) => ({
        owner_id: ownerId,
        invoice_no: invoiceCode,
        product_id: item.id,
        product_name: item.cartItemName || item.name,
        quantity: Number(item.qty || 1),
        price: Number(item.price || 0),
        hpp: Number(item.hpp || 0),
        subtotal: Number(item.price || 0) * Number(item.qty || 1),
      }));

      const { data: saleResult, error: saleError } = await supabase.rpc('record_cashier_sale', {
        p_transaction: fullPayload,
        p_items: itemRows,
        p_idempotency_key: idempotencyKey,
        p_manual_deductions: manualDeductions,
        p_ingredient_deductions: ingredientDeductions,
        p_require_shift: requireShift,
      });
      if (saleError) throw saleError;
      if (!saleResult?.id) {
        throw new Error('Transaksi tersimpan tanpa ID yang dapat digunakan.');
      }

      localStorage.removeItem(`cashier_cart_${ownerId}`);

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
        orderType: operationLabel,
        tableOrNote: operationNote,
        memberName,
        staffHelper,
        shiftLabel: activeShift?.opened_at
          ? new Date(activeShift.opened_at).toLocaleString('id-ID', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })
          : '',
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
      setShowReceiptPreview(true);
      invoiceCodeRef.current = '';
      checkoutRequestIdRef.current = '';
    } catch (err) {
      console.error('Gagal menyimpan transaksi:', err.message);
      notify(
        `Transaksi belum terkonfirmasi: ${err.message || 'Terjadi kesalahan yang tidak diketahui.'} Periksa daftar transaksi sebelum mencoba kembali.`
      );
    } finally {
      setProcessing(false);
    }
  };

  // Kirim Struk dalam bentuk GAMBAR PNG ke WhatsApp
  const handleSendReceiptImageToWhatsApp = async () => {
    if (!successInvoice) return;
    setSendingImage(true);
    try {
      const { file, dataUrl } = await generateReceiptImageFile(successInvoice, storeInfo);

      // 1. Jika browser mendukung Web Share API dengan lampiran file gambar (Mobile Android/iOS/Safari/Chrome baru)
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Struk ${successInvoice.invoiceCode}`,
        });
        return;
      }

      // 2. Fallback Desktop: Download otomatis gambar struk & buka chat WhatsApp pelanggan
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `Struk-${successInvoice.invoiceCode}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      let cleanPhone = waPhoneInput.replace(/\D/g, '');
      if (cleanPhone.startsWith('0')) {
        cleanPhone = '62' + cleanPhone.slice(1);
      }

      const waUrl = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://web.whatsapp.com/';
      window.open(waUrl, '_blank', 'noopener,noreferrer');
      notify(
        `Gambar struk "Struk-${successInvoice.invoiceCode}.png" telah diunduh! Silakan tempel/kirim gambar tersebut di jendela WhatsApp yang terbuka.`
      );
    } catch (err) {
      if (err.name !== 'AbortError') {
        notify('Gagal memproses gambar struk: ' + err.message);
      }
    } finally {
      setSendingImage(false);
    }
  };

  const handleDownloadReceiptImage = async () => {
    if (!successInvoice) return;
    try {
      const { dataUrl } = await generateReceiptImageFile(successInvoice, storeInfo);
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `Struk-${successInvoice.invoiceCode}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      notify('Gagal mengunduh gambar struk: ' + err.message);
    }
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#1A1A1A] font-sans pb-32">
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

        <section className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs flex flex-col gap-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Metode Pembayaran</span>
          {paymentOptions.length === 0 ? (
            <p className="text-xs text-amber-700 bg-amber-50 rounded-xl p-3">
              Belum ada metode pembayaran aktif. Hubungi pemilik toko.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {paymentOptions.map((method) => {
                const Icon =
                  method.id === 'Cash'
                    ? Banknote
                    : method.id === 'QRIS'
                      ? QrCode
                      : method.id === 'Transfer'
                        ? Building2
                        : CreditCard;
                const active = paymentMethod === method.id;
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setPaymentMethod(method.id)}
                    className={`py-3 px-2 rounded-2xl border flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      active
                        ? 'bg-[#E6F6F3] border-[#01A684] text-[#01A684] font-bold shadow-2xs'
                        : 'bg-gray-50 border-gray-200 text-gray-600 font-medium'
                    }`}
                  >
                    <Icon size={20} />
                    <span className="text-xs">{method.label}</span>
                  </button>
                );
              })}
            </div>
          )}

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

        <section className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs flex flex-col gap-3">
          {businessMode === 'fnb' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {['Dine In', 'Take Away'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setOrderType(type)}
                    className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      orderType === type
                        ? 'bg-[#1A1A1A] text-white border-[#1A1A1A]'
                        : 'bg-gray-50 text-gray-600 border-gray-200'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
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
            </>
          )}

          {businessMode === 'jasa' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">
                  Plat Nomor / Unit
                </label>
                <input
                  type="text"
                  value={serviceUnit}
                  onChange={(e) => setServiceUnit(e.target.value)}
                  placeholder="Cth: B 1234 XYZ / Mesin cuci 2"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#01A684]"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">
                  Catatan Pengerjaan / Antrean
                </label>
                <input
                  type="text"
                  value={serviceNote}
                  onChange={(e) => setServiceNote(e.target.value)}
                  placeholder="Cth: Ganti oli / 5 kg, express"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#01A684]"
                />
              </div>
            </div>
          )}

          {businessMode === 'retail' && (
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">
                Catatan Struk (Opsional)
              </label>
              <input
                type="text"
                value={retailNote}
                onChange={(e) => setRetailNote(e.target.value)}
                placeholder="Catatan untuk pelanggan"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#01A684]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
            <div>
              <label className="text-[10px] font-bold uppercase text-gray-500 flex items-center gap-1 mb-1">
                <UserCheck size={12} className="text-[#01A684]" />{' '}
                {businessMode === 'jasa'
                  ? 'Teknisi / Crew (Opsional)'
                  : businessMode === 'retail'
                    ? 'Staff (Opsional)'
                    : 'Staf Helper / Barista (Opsional)'}
              </label>
              <input
                type="text"
                value={staffHelper}
                onChange={(e) => setStaffHelper(e.target.value)}
                placeholder={
                  businessMode === 'jasa'
                    ? 'Nama teknisi atau crew'
                    : businessMode === 'retail'
                      ? 'Nama staff'
                      : 'Nama staf yang membantu menyiapkan pesanan'
                }
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#01A684]"
              />
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs space-y-2 text-xs">
          {taxConfigError && (
            <p className="text-red-600" role="alert">
              {taxConfigError}
            </p>
          )}
          {storeConfigError && (
            <p className="text-red-600" role="alert">
              Pengaturan toko tidak dapat dimuat: {storeConfigError}
            </p>
          )}
          {shiftConfigError && (
            <p className="text-red-600" role="alert">
              Validasi shift tidak dapat dimuat: {shiftConfigError}
            </p>
          )}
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
          {requireShift && shiftConfigReady && !activeShift && (
            <button
              type="button"
              onClick={() => navigate('/kasir/transaksi')}
              className="w-full mb-2 py-2 rounded-xl bg-amber-50 text-amber-800 text-xs font-bold border border-amber-200 cursor-pointer"
            >
              Shift wajib dibuka — Buka Shift
            </button>
          )}
          <button
            type="button"
            disabled={
              processing ||
              cart.length === 0 ||
              !taxConfigReady ||
              !storeConfigReady ||
              !shiftConfigReady ||
              (requireShift && !activeShift) ||
              paymentOptions.length === 0
            }
            onClick={handleConfirmPayment}
            className="w-full py-3.5 rounded-2xl bg-[#01A684] hover:opacity-95 text-white font-bold text-sm shadow-lg shadow-[#01A684]/25 border-0 cursor-pointer disabled:bg-gray-300"
          >
            {processing
              ? 'Memproses...'
              : !taxConfigReady
                ? 'Memuat Pengaturan Pajak...'
                : !storeConfigReady || !shiftConfigReady
                  ? 'Memuat Pengaturan Toko & Shift...'
                  : requireShift && !activeShift
                    ? 'Buka Shift untuk Melanjutkan'
                    : paymentOptions.length === 0
                      ? 'Metode Pembayaran Tidak Aktif'
                : `Selesaikan Pembayaran • Rp ${formatRp(grandTotal)}`}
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

            {/* TOMBOL CETAK STRUK (BUKA PREVIEW + KIRIM GAMBAR WA) */}
            <button
              type="button"
              onClick={() => setShowReceiptPreview(true)}
              className="w-full py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer flex items-center justify-center gap-2 transition-colors"
            >
              <Printer size={15} />
              <span>Cetak Struk / Kirim Gambar WA</span>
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

      {/* MODAL PREVIEW STRUK THERMAL & KIRIM GAMBAR KE WHATSAPP */}
      {successInvoice && showReceiptPreview && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl p-5 max-w-sm w-full shadow-2xl flex flex-col gap-3 my-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-[#01A684]" />
                Pembayaran Berhasil · Cetak / Kirim Struk
              </span>
              <button
                type="button"
                onClick={() => setShowReceiptPreview(false)}
                className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 border-0 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {/* PREVIEW STRUK */}
            <div
              id="printable-receipt-area"
              className="bg-[#FAFAFA] border border-dashed border-gray-300 rounded-2xl p-4 font-mono text-[11px] text-gray-800 space-y-2.5 max-h-[48vh] overflow-y-auto"
            >
              <div className="text-center border-b border-dashed border-gray-300 pb-2.5">
                {storeInfo.logoUrl ? (
                  <img
                    src={storeInfo.logoUrl}
                    alt="Logo Toko"
                    className={`mx-auto object-contain mb-1 ${
                      storeInfo.template === '2' ? 'max-h-16 max-w-48' : 'max-h-10 max-w-28'
                    } ${storeInfo.template === '3' ? 'opacity-40' : ''}`}
                  />
                ) : (
                  <div className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-100 text-[#01A684] mb-1">
                    <Store size={14} />
                  </div>
                )}
                <h4 className="font-extrabold text-xs uppercase tracking-wide text-gray-900">{storeInfo.name}</h4>
                {storeInfo.address && <p className="text-[10px] text-gray-500 mt-0.5">{storeInfo.address}</p>}
                {storeInfo.phone && <p className="text-[10px] text-gray-500">Telp: {storeInfo.phone}</p>}
                {storeInfo.email && <p className="text-[10px] text-gray-500">{storeInfo.email}</p>}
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
                {storeInfo.template === '4' && successInvoice.shiftLabel && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Shift:</span>
                    <span>{successInvoice.shiftLabel}</span>
                  </div>
                )}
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
                {storeInfo.customTexts.map((text, index) => (
                  <p key={`${index}-${text}`}>{text}</p>
                ))}
                <p>{storeInfo.footerNote}</p>
                <p className="text-[9px] text-gray-400 mt-0.5">Powered by Hisaba POS</p>
              </div>
            </div>

            {/* KIRIM GAMBAR STRUK KE WHATSAPP */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3 space-y-2">
              <label className="text-[10px] font-bold text-emerald-900 block">
                Kirim Gambar Struk (PNG) ke WhatsApp
              </label>
              <input
                type="tel"
                value={waPhoneInput}
                onChange={(e) => setWaPhoneInput(e.target.value)}
                placeholder="No. WA pelanggan (untuk desktop) - opsional"
                className="w-full bg-white border border-emerald-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#01A684]"
              />
              <button
                type="button"
                disabled={sendingImage}
                onClick={handleSendReceiptImageToWhatsApp}
                className="w-full py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold border-0 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Share2 size={14} />
                <span>{sendingImage ? 'Membuat Gambar Struk...' : 'Kirim Gambar Struk ke WhatsApp'}</span>
              </button>
            </div>

            {/* TOMBOL SIMPAN PNG & PRINT THERMAL */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadReceiptImage}
                className="py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Download size={14} />
                <span>Simpan PNG</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="py-2.5 rounded-xl bg-[#1A1A1A] hover:bg-black text-white text-xs font-bold border-0 cursor-pointer flex items-center justify-center gap-1.5"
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