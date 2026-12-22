import { notify } from '../notifications';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  Lock,
  Unlock,
  ArrowDownRight,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import {
  getActiveOwnerId as resolveActiveOwnerId,
  getProfileForAuthUser,
} from '../ownerContext';
import { formatWIBDateTime } from '../dateTime';
import CashierBottomNav from './CashierBottomNav';

export default function CashierTransaksi() {
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState('Hari Ini');
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({
    masuk: 0,
    tunaiMasuk: 0,
    keluar: 0,
    countMasuk: 0,
    countKeluar: 0,
  });
  const [shiftSummary, setShiftSummary] = useState({ tunaiMasuk: 0, keluar: 0 });

  const [profile, setProfile] = useState({
    name: localStorage.getItem('nama_lengkap') || 'Kasir Outlet',
    role: localStorage.getItem('user_role') || 'Kasir',
  });

  const [requireShift, setRequireShift] = useState(true);
  const [currentShift, setCurrentShift] = useState(null);
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [modalInput, setModalInput] = useState('');
  const [closingInput, setClosingInput] = useState('');

  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseFile, setExpenseFile] = useState(null);
  const [submittingExpense, setSubmittingExpense] = useState(false);

  const getActiveOwnerId = useCallback(async () => {
    return resolveActiveOwnerId('kasir');
  }, []);

  const formatRupiahInput = (value) => {
    const numberString = value.replace(/[^,\d]/g, '').toString();
    const split = numberString.split(',');
    let sisa = split[0].length % 3;
    let rupiah = split[0].substr(0, sisa);
    const ribuan = split[0].substr(sisa).match(/\d{3}/gi);

    if (ribuan) {
      const separator = sisa ? '.' : '';
      rupiah += separator + ribuan.join('.');
    }
    return split[1] !== undefined ? rupiah + ',' + split[1] : rupiah;
  };

  const parseRupiahNumber = (formattedStr) => {
    if (!formattedStr) return 0;
    return Number(formattedStr.replace(/\./g, ''));
  };

  const loadShiftAndProfile = useCallback(async () => {
    try {
      const currentOwnerId = await getActiveOwnerId();

      const { data: settingsData, error: settingsError } = await supabase
        .from('store_settings')
        .select('wajib_buka_tutup_shift')
        .eq('owner_id', currentOwnerId)
        .maybeSingle();
      if (settingsError) throw settingsError;

      setRequireShift(settingsData?.wajib_buka_tutup_shift ?? true);

      let currentName = localStorage.getItem('nama_lengkap') || '';
      let currentRole = localStorage.getItem('user_role') || 'Kasir';

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.user) {
        const profileData = await getProfileForAuthUser(session.user.id);

        currentName =
          profileData?.full_name ||
          session.user.user_metadata?.full_name ||
          currentName ||
          'Kasir Outlet';
        currentRole = profileData?.role || currentRole;
      } else if (!currentName) {
        currentName = 'Kasir Outlet';
      }

      setProfile({ name: currentName, role: currentRole });

      const { data: shiftData, error: shiftError } = await supabase
        .from('cashier_shifts')
        .select('*')
        .eq('owner_id', currentOwnerId)
        .eq('cashier_name', currentName)
        .eq('status', 'OPEN')
        .order('opened_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (shiftError) throw shiftError;

      setCurrentShift(shiftData || null);
    } catch (err) {
      console.error('Gagal memuat data shift/profil:', err.message);
      notify(`Pengaturan shift tidak dapat dimuat: ${err.message}`);
    }
  }, [getActiveOwnerId]);

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const currentOwnerId = await getActiveOwnerId();
      let query = supabase
        .from('transactions')
        .select('id, total_pay, type, payment_method, cashier_name, notes, created_at')
        .eq('owner_id', currentOwnerId)
        .order('created_at', { ascending: false });

      const now = new Date();
      if (activeFilter === 'Hari Ini') {
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
        query = query.gte('created_at', startOfDay);
      } else if (activeFilter === 'Bulan Ini') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        query = query.gte('created_at', startOfMonth);
      }

      const { data, error } = await query;
      if (error) throw error;

      let shiftCashIn = 0;
      let shiftCashOut = 0;
      if (currentShift?.opened_at) {
        const { data: shiftTransactions, error: shiftTransactionsError } = await supabase
          .from('transactions')
          .select('total_pay, type, payment_method')
          .eq('owner_id', currentOwnerId)
          .eq('shift_id', currentShift.id);
        if (shiftTransactionsError) throw shiftTransactionsError;

        for (const transaction of shiftTransactions || []) {
          const amount = Number(transaction.total_pay || 0);
          if ((transaction.type || 'Masuk') === 'Masuk') {
            const method = (transaction.payment_method || '').toLowerCase();
            if (method.includes('cash') || method.includes('tunai') || !method) {
              shiftCashIn += amount;
            }
          } else {
            shiftCashOut += amount;
          }
        }
      }
      setShiftSummary({ tunaiMasuk: shiftCashIn, keluar: shiftCashOut });

      let totalMasuk = 0;
      let totalTunaiMasuk = 0;
      let totalKeluar = 0;
      let countM = 0;
      let countK = 0;

      const formatted = (data || []).map((tx, idx) => {
        const amount = Number(tx.total_pay ?? 0);
        const isMasuk = (tx.type || 'Masuk') === 'Masuk';
        const methodLower = (tx.payment_method || '').toLowerCase();
        const isCash = methodLower.includes('cash') || methodLower.includes('tunai') || !tx.payment_method;

        if (isMasuk) {
          totalMasuk += amount;
          if (isCash) totalTunaiMasuk += amount;
          countM++;
        } else {
          totalKeluar += amount;
          countK++;
        }

        return {
          id: tx.id || `TRX-${idx + 1}`,
          code: `TRX-${String(idx + 1).padStart(4, '0')}`,
          date: formatWIBDateTime(tx.created_at),
          staff: `${tx.cashier_name || profile.name} • ${(tx.payment_method || (isMasuk ? 'CASH' : 'KAS KELUAR')).toUpperCase()}`,
          amount,
          isMasuk,
          notes: tx.notes || '',
          receipt_url: null,
        };
      });

      setTransactions(formatted);
      setSummary({
        masuk: totalMasuk,
        tunaiMasuk: totalTunaiMasuk,
        keluar: totalKeluar,
        countMasuk: countM,
        countKeluar: countK,
      });
    } catch (err) {
      console.error('Gagal memuat transaksi kasir:', err.message);
    } finally {
      setLoading(false);
    }
  }, [activeFilter, currentShift, getActiveOwnerId, profile.name]);

  useEffect(() => {
    // Supabase fetches update view state after the network requests complete.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadShiftAndProfile();
  }, [loadShiftAndProfile]);

  useEffect(() => {
    // Supabase fetches update view state after the network request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchTransactions();
  }, [fetchTransactions]);

  const handleOpenShift = async (e) => {
    e.preventDefault();
    const openingBal = parseRupiahNumber(modalInput);
    if (isNaN(openingBal) || openingBal < 0) {
      notify('Masukkan nominal modal awal yang valid!');
      return;
    }

    try {
      const currentOwnerId = await getActiveOwnerId();
      if (currentShift) {
        throw new Error('Shift kasir ini sudah aktif.');
      }
      const { data: existingShift, error: existingShiftError } = await supabase
        .from('cashier_shifts')
        .select('id')
        .eq('owner_id', currentOwnerId)
        .eq('cashier_name', profile.name)
        .eq('status', 'OPEN')
        .limit(1)
        .maybeSingle();
      if (existingShiftError) throw existingShiftError;
      if (existingShift) throw new Error('Masih ada shift aktif untuk kasir ini.');

      const newShift = {
        owner_id: currentOwnerId,
        cashier_name: profile.name,
        opening_balance: openingBal,
        status: 'OPEN',
        opened_at: new Date().toISOString(),
      };

      const { data, error } = await supabase.from('cashier_shifts').insert([newShift]).select().single();
      if (error) throw error;

      setCurrentShift(data);
      setShowShiftModal(false);
      setModalInput('');
      notify('Shift berhasil dibuka! Laci kasir siap digunakan.');
    } catch (err) {
      notify('Gagal membuka shift: ' + err.message);
    }
  };

  const handleCloseShift = async (e) => {
    e.preventDefault();
    const physicalCash = parseRupiahNumber(closingInput);
    if (isNaN(physicalCash) || physicalCash < 0) {
      notify('Masukkan jumlah uang fisik di laci dengan benar!');
      return;
    }

    const expected =
      Number(currentShift.opening_balance) + shiftSummary.tunaiMasuk - shiftSummary.keluar;
    const difference = physicalCash - expected;

    try {
      const ownerId = await getActiveOwnerId();
      const { data: closedShift, error } = await supabase
        .from('cashier_shifts')
        .update({
          closing_balance: physicalCash,
          expected_balance: expected,
          difference,
          status: 'CLOSED',
          closed_at: new Date().toISOString(),
          notes:
            difference === 0
              ? 'Valid (Nol Selisih)'
              : difference > 0
              ? `Lebih Rp ${difference.toLocaleString('id-ID')}`
              : `Kurang Rp ${Math.abs(difference).toLocaleString('id-ID')}`,
        })
        .eq('id', currentShift.id)
        .eq('owner_id', ownerId)
        .eq('cashier_name', profile.name)
        .eq('status', 'OPEN')
        .select('id')
        .maybeSingle();

      if (error) throw error;
      if (!closedShift) throw new Error('Shift tidak ditemukan atau sudah ditutup.');

      notify(
        `Shift ditutup!\nUang Tunai Seharusnya: Rp ${expected.toLocaleString('id-ID')}\nUang Fisik: Rp ${physicalCash.toLocaleString('id-ID')}\nSelisih: Rp ${difference.toLocaleString('id-ID')}`
      );

      setCurrentShift(null);
      setShowShiftModal(false);
      setClosingInput('');
    } catch (err) {
      notify('Gagal menutup shift: ' + err.message);
    }
  };

  const compressImage = (file) =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 800;
          const MAX_HEIGHT = 800;
          let { width, height } = img;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          canvas.toBlob(
            (blob) => {
              resolve(
                new File([blob], file.name, {
                  type: 'image/jpeg',
                  lastModified: Date.now(),
                })
              );
            },
            'image/jpeg',
            0.7
          );
        };
      };
    });

  const handleSaveExpense = async (e) => {
    e.preventDefault();
    const amountVal = parseRupiahNumber(expenseAmount);
    if (amountVal <= 0 || !expenseDesc.trim()) {
      notify('Mohon isi nominal dan keterangan pengeluaran dengan benar.');
      return;
    }
    if (requireShift && !currentShift) {
      notify('Shift kasir belum dibuka. Buka shift sebelum mencatat pengeluaran.');
      return;
    }

    setSubmittingExpense(true);
    try {
      const currentOwnerId = await getActiveOwnerId();
      if (expenseFile) {
        const optimizedFile = await compressImage(expenseFile);
        const fileName = `expense_${Date.now()}.jpg`;
        const filePath = `${currentOwnerId}/${fileName}`;
        await supabase.storage.from('receipts').upload(filePath, optimizedFile);
      }

      const { error: insertError } = await supabase.from('transactions').insert([
        {
          owner_id: currentOwnerId,
          shift_id: currentShift?.id || null,
          cashier_name: profile.name,
          type: 'Keluar',
          subtotal: amountVal,
          tax: 0,
          discount: 0,
          total_pay: amountVal,
          amount_paid: amountVal,
          change_amount: 0,
          payment_method: 'Kas Keluar',
          notes: expenseDesc.trim(),
          created_at: new Date().toISOString(),
        },
      ]);

      if (insertError) throw insertError;

      notify('Pengeluaran dadakan berhasil dicatat!');
      setShowExpenseModal(false);
      setExpenseAmount('');
      setExpenseDesc('');
      setExpenseFile(null);
      await fetchTransactions();
    } catch (err) {
      notify('Gagal mencatat pengeluaran: ' + err.message);
    } finally {
      setSubmittingExpense(false);
    }
  };

  const formatRp = (val) => Number(val || 0).toLocaleString('id-ID');

  const getInitials = (name) => {
    if (!name) return 'KS';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.substring(0, 2).toUpperCase();
  };

  return (
    <div className="bg-[#F1F2F6] text-[#1A1A1A] font-sans min-h-screen flex flex-col relative pb-[120px] lg:pb-12">
      <header className="sticky pt-6 pb-4 px-4 md:px-8 lg:px-12 top-0 backdrop-blur-md z-40 flex items-center justify-between bg-[#F1F2F6]/90 border-b border-gray-200/50">
        <button
          type="button"
          onClick={() => navigate('/kasir')}
          className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-[#1A1A1A] hover:bg-gray-50 transition-colors cursor-pointer border-0 shrink-0"
        >
          <ArrowLeft size={18} />
        </button>

        <h1 className="text-sm md:text-base font-semibold flex-1 px-4 truncate text-center">
          Transaksi Masuk &amp; Shift Kasir
        </h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchTransactions}
            className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-[#01A684] hover:bg-emerald-50 transition-colors cursor-pointer border-0 shrink-0"
            title="Refresh Transaksi"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
          <div className="w-10 h-10 rounded-full overflow-hidden shadow-sm border border-emerald-100 bg-emerald-50 flex items-center justify-center font-bold text-[#01A684] shrink-0">
            {getInitials(profile.name)}
          </div>
        </div>
      </header>

      <main className="w-full max-w-4xl lg:max-w-6xl mx-auto px-4 md:px-8 flex flex-col gap-4 mt-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs flex items-center justify-between flex-1">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  currentShift ? 'bg-emerald-100 text-[#01A684]' : 'bg-amber-100 text-amber-600'
                }`}
              >
                {currentShift ? <Unlock size={20} /> : <Lock size={20} />}
              </div>
              <div>
                <h4 className="text-xs font-semibold text-gray-800">
                  {currentShift
                    ? `Shift Aktif (${currentShift.cashier_name})`
                    : requireShift
                    ? 'Wajib Buka Shift Aktif'
                    : 'Shift Opsional (Non-Aktif)'}
                </h4>
                <p className="text-[11px] text-gray-500">
                  {currentShift
                    ? `Modal Awal: Rp ${formatRp(currentShift.opening_balance)}`
                    : 'Buka shift untuk kontrol laci kasir'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowShiftModal(true)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold text-white border-0 cursor-pointer shadow-xs transition-colors shrink-0 ml-2 ${
                currentShift ? 'bg-red-500 hover:bg-red-600' : 'bg-[#01A684] hover:opacity-90'
              }`}
            >
              {currentShift ? 'Tutup Shift' : 'Buka Shift'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowExpenseModal(true)}
            className="bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 px-4 py-3 rounded-2xl text-xs font-semibold cursor-pointer flex items-center justify-center gap-2 shadow-xs transition-colors sm:w-auto"
          >
            <ArrowDownRight size={16} />
            Catat Pengeluaran
          </button>
        </div>

        {showShiftModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6 backdrop-blur-sm">
            <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-xl space-y-4">
              <h3 className="text-base font-bold text-[#1A1A1A]">
                {currentShift ? 'Tutup Shift (Close Shift)' : 'Buka Shift (Open Shift)'}
              </h3>

              {currentShift ? (
                <form onSubmit={handleCloseShift} className="space-y-3">
                  <p className="text-xs text-gray-500">
                    Hitung total uang tunai fisik yang ada di laci saat ini untuk menghindari selisih keuangan.
                  </p>
                  <div className="bg-gray-50 p-3 rounded-xl text-xs space-y-1">
                    <div className="flex justify-between">
                      <span>Modal Awal:</span>
                      <span className="font-semibold">Rp {formatRp(currentShift.opening_balance)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Total Masuk (Tunai):</span>
                      <span className="font-semibold text-[#01A684]">+ Rp {formatRp(shiftSummary.tunaiMasuk)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Total Keluar:</span>
                      <span className="font-semibold text-red-500">- Rp {formatRp(shiftSummary.keluar)}</span>
                    </div>
                    <div className="border-t border-gray-200 pt-1 flex justify-between font-bold mt-2">
                      <span>Uang Tunai Seharusnya:</span>
                      <span>
                        Rp {formatRp(
                          Number(currentShift.opening_balance) +
                            shiftSummary.tunaiMasuk -
                            shiftSummary.keluar
                        )}
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Total Uang Fisik di Laci Sekarang (Rp)</label>
                    <div className="relative">
                      <span className="absolute left-4 top-3 text-sm font-bold text-gray-400">Rp</span>
                      <input
                        type="text"
                        className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm font-bold focus:ring-[#01A684] focus:border-[#01A684] outline-none"
                        placeholder="Contoh: 2.500.000"
                        value={closingInput}
                        onChange={(e) => setClosingInput(formatRupiahInput(e.target.value))}
                        required
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowShiftModal(false)}
                      className="flex-1 bg-gray-100 text-gray-600 py-2.5 rounded-xl text-xs font-semibold cursor-pointer border-0"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="flex-1 bg-red-500 text-white py-2.5 rounded-xl text-xs font-semibold cursor-pointer border-0 shadow-xs"
                    >
                      Tutup Shift
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleOpenShift} className="space-y-3">
                  <p className="text-xs text-gray-500">
                    Masukkan jumlah uang tunai modal awal yang tersedia di laci kasir saat ini.
                  </p>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Modal Awal Laci (Rp)</label>
                    <div className="relative">
                      <span className="absolute left-4 top-3 text-sm font-bold text-gray-400">Rp</span>
                      <input
                        type="text"
                        className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm font-bold focus:ring-[#01A684] focus:border-[#01A684] outline-none"
                        placeholder="Contoh: 500.000"
                        value={modalInput}
                        onChange={(e) => setModalInput(formatRupiahInput(e.target.value))}
                        required
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowShiftModal(false)}
                      className="flex-1 bg-gray-100 text-gray-600 py-2.5 rounded-xl text-xs font-semibold cursor-pointer border-0"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="flex-1 bg-[#01A684] text-white py-2.5 rounded-xl text-xs font-semibold cursor-pointer border-0 shadow-xs"
                    >
                      Mulai Shift
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {showExpenseModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6 backdrop-blur-sm">
            <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-xl space-y-4">
              <h3 className="text-base font-bold text-[#1A1A1A]">Catat Pengeluaran Dadakan</h3>
              <p className="text-xs text-gray-500">
                Gunakan ini jika kasir mendadak beli bahan baku atau keperluan operasional dari laci.
              </p>

              <form onSubmit={handleSaveExpense} className="space-y-3">
                <div>
                  <label className="text-xs text-gray-500 block mb-1">Nominal Biaya (Rp)</label>
                  <div className="relative">
                    <span className="absolute left-4 top-3 text-sm font-bold text-gray-400">Rp</span>
                    <input
                      type="text"
                      className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm font-bold focus:ring-[#01A684] focus:border-[#01A684] outline-none"
                      placeholder="Contoh: 75.000"
                      value={expenseAmount}
                      onChange={(e) => setExpenseAmount(formatRupiahInput(e.target.value))}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs text-gray-500 block mb-1">Keterangan (Catatan)</label>
                  <input
                    type="text"
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm focus:ring-[#01A684] focus:border-[#01A684] outline-none"
                    placeholder="Contoh: Beli es batu & cabai di pasar"
                    value={expenseDesc}
                    onChange={(e) => setExpenseDesc(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="text-xs text-gray-500 block mb-1">Upload Bukti Struk / Nota (Opsional)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setExpenseFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-[#01A684] hover:file:bg-emerald-100 cursor-pointer"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowExpenseModal(false)}
                    className="flex-1 bg-gray-100 text-gray-600 py-2.5 rounded-xl text-xs font-semibold cursor-pointer border-0"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submittingExpense}
                    className="flex-1 bg-[#01A684] text-white py-2.5 rounded-xl text-xs font-semibold cursor-pointer border-0 shadow-xs"
                  >
                    {submittingExpense ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col pr-4 border-r border-gray-100">
              <span className="text-xs text-gray-500 block mb-1">Total Masuk</span>
              <h2 className="font-bold text-base md:text-xl lg:text-2xl text-[#01A684] truncate">
                + Rp {formatRp(summary.masuk)}
              </h2>
              <div className="flex items-center gap-1 mt-2 text-gray-500">
                <ChevronUp size={12} className="text-[#01A684]" />
                <span className="text-xs">{summary.countMasuk} Transaksi</span>
              </div>
            </div>

            <div className="flex flex-col pl-2">
              <span className="text-xs text-gray-500 block mb-1">Total Keluar</span>
              <h2 className="font-bold text-base md:text-xl lg:text-2xl text-red-500 truncate">
                - Rp {formatRp(summary.keluar)}
              </h2>
              <div className="flex items-center gap-1 mt-2 text-gray-500">
                <ChevronDown size={12} className="text-red-500" />
                <span className="text-xs">{summary.countKeluar} Transaksi</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto hide-scrollbar pb-1">
          {['Hari Ini', 'Bulan Ini', 'Semua'].map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setActiveFilter(filter)}
              className={`px-4 py-2 rounded-full text-xs font-medium cursor-pointer border-0 transition-all ${
                activeFilter === filter
                  ? 'bg-[#01A684] text-white shadow-sm'
                  : 'bg-white border border-gray-100 text-gray-500'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden">
          <div className="overflow-x-auto hide-scrollbar">
            <table className="w-full text-left min-w-[650px]">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr className="text-xs text-gray-500">
                  <th className="p-4 font-medium">ID Transaksi</th>
                  <th className="p-4 font-medium">Tanggal &amp; Waktu</th>
                  <th className="p-4 font-medium">Kasir / Keterangan</th>
                  <th className="p-4 font-medium text-right">Jumlah (Rp)</th>
                </tr>
              </thead>
              <tbody className="text-sm divide-y divide-gray-100">
                {loading ? (
                  <tr>
                    <td colSpan="4" className="p-8 text-center text-xs text-gray-500">
                      Memuat data transaksi kasir...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="p-8 text-center text-xs text-gray-500">
                      Belum ada riwayat transaksi tercatat.
                    </td>
                  </tr>
                ) : (
                  transactions.map((trx) => (
                    <tr key={trx.id} className="hover:bg-gray-50 transition-colors">
                      <td className="p-4 text-[#1A1A1A] font-mono text-xs font-semibold">
                        {trx.code}
                        {trx.receipt_url && (
                          <a
                            href={trx.receipt_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] text-[#01A684] hover:underline flex items-center gap-0.5 mt-0.5"
                          >
                            <FileText size={10} /> Lihat Struk
                          </a>
                        )}
                      </td>
                      <td className="p-4 text-gray-500 text-xs">{trx.date}</td>
                      <td className="p-4 text-[#1A1A1A] text-xs font-medium">
                        {trx.staff}
                        {trx.notes && <span className="block text-[11px] text-gray-400 mt-0.5">{trx.notes}</span>}
                      </td>
                      <td
                        className={`p-4 text-right font-bold text-xs ${
                          trx.isMasuk ? 'text-[#01A684]' : 'text-red-500'
                        }`}
                      >
                        {trx.isMasuk ? '+ ' : '- '}Rp {formatRp(trx.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="p-4 border-t border-gray-100 flex justify-between items-center bg-white">
            <span className="text-xs text-gray-500">Menampilkan {transactions.length} data transaksi</span>
            <div className="flex gap-1">
              <button
                type="button"
                className="w-8 h-8 flex items-center justify-center rounded-full bg-[#01A684] text-white text-xs font-bold border-0 cursor-pointer"
              >
                1
              </button>
            </div>
          </div>
        </div>
      </main>

      <CashierBottomNav />
    </div>
  );
}