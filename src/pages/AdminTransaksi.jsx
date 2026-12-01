import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowDownRight,
  Clock,
  Lock,
  Unlock,
  Image as ImageIcon,
  X,
  RefreshCw,
  Receipt,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import AdminBottomNav from './AdminBottomNav';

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

export default function AdminTransaksi() {
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState('Hari Ini');
  const [transactions, setTransactions] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  // Modal Catat Pengeluaran Operasional Admin
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [submittingExpense, setSubmittingExpense] = useState(false);

  const adminName = localStorage.getItem('nama_lengkap') || 'Admin Outlet';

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

  const fetchData = async () => {
    setLoading(true);
    try {
      const currentOwnerId = await getActiveOwnerId();
      const now = new Date();

      let query = supabase
        .from('transactions')
        .select('*')
        .eq('owner_id', currentOwnerId)
        .order('created_at', { ascending: false });

      if (activeFilter === 'Hari Ini') {
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
        query = query.gte('created_at', startOfDay);
      } else if (activeFilter === 'Bulan Ini') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        query = query.gte('created_at', startOfMonth);
      }

      const [{ data: txData, error: txError }, { data: shiftData }] = await Promise.all([
        query,
        supabase
          .from('cashier_shifts')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('opened_at', { ascending: false })
          .limit(6),
      ]);

      if (txError) throw txError;

      setTransactions(txData || []);
      setShifts(shiftData || []);
    } catch (err) {
      console.error('Gagal memuat transaksi & shift:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [activeFilter]);

  const handleSaveExpense = async (e) => {
    e.preventDefault();
    const amountVal = parseRupiahNumber(expenseAmount);
    if (amountVal <= 0 || !expenseDesc.trim()) {
      alert('Mohon isi nominal dan keterangan pengeluaran operasional!');
      return;
    }

    setSubmittingExpense(true);
    try {
      const currentOwnerId = await getActiveOwnerId();

      const payload = {
        owner_id: currentOwnerId,
        cashier_name: `${adminName} (Admin)`,
        type: 'Keluar',
        total_amount: amountVal,
        total_pay: amountVal,
        notes: expenseDesc.trim(),
        transaction_code: `ADM-EXP-${Math.floor(1000 + Math.random() * 9000)}`,
        created_at: new Date().toISOString(),
      };

      const { error } = await supabase.from('transactions').insert([payload]);
      if (error) throw error;

      alert('Pengeluaran operasional berhasil dicatat!');
      setShowExpenseModal(false);
      setExpenseAmount('');
      setExpenseDesc('');
      await fetchData();
    } catch (err) {
      alert('Gagal mencatat pengeluaran: ' + err.message);
    } finally {
      setSubmittingExpense(false);
    }
  };

  const formatRp = (val) => Number(val || 0).toLocaleString('id-ID');

  const countMasuk = transactions.filter((t) => (t.type || 'Masuk') === 'Masuk').length;
  const countKeluar = transactions.filter((t) => t.type === 'Keluar').length;

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased relative">
      {/* HEADER */}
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
            Pantau Kasir &amp; Shift
          </h1>

          <button
            type="button"
            onClick={fetchData}
            className="w-8 h-8 lg:w-9 lg:h-9 flex items-center justify-center text-[#01a684] hover:bg-emerald-50 rounded-full transition-colors cursor-pointer shrink-0 border-0 bg-transparent"
            title="Refresh Data"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>

      {/* MAIN */}
      <main className="p-3 lg:p-8 max-w-md md:max-w-3xl lg:max-w-7xl mx-auto flex flex-col gap-3 lg:gap-6">
        {/* HERO BANNER */}
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-4 lg:p-7 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-[9px] lg:text-xs font-bold text-emerald-300 uppercase tracking-widest flex items-center gap-1.5">
              <Receipt size={12} /> MONITORING OPERASIONAL KASIR
            </span>
            <h2 className="text-sm lg:text-2xl font-black tracking-tight mt-0.5">Transaksi Harian &amp; Status Shift</h2>
            <p className="text-[10px] lg:text-xs text-slate-300 mt-1">
              Pantau arus transaksi kasir, status laci shift, dan catat pengeluaran belanja operasional harian.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowExpenseModal(true)}
            className="bg-rose-500 hover:bg-rose-600 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer border-0 shadow-sm shrink-0"
          >
            <ArrowDownRight size={15} /> Catat Pengeluaran Operasional
          </button>
        </div>

        {/* RINGKASAN JUMLAH TRANSAKSI & SHIFT */}
        <div className="grid grid-cols-3 gap-2.5 lg:gap-4">
          <div className="bg-white/85 rounded-2xl p-3.5 border border-white shadow-2xs">
            <span className="text-[9px] font-bold text-[#86899B] uppercase block">Penjualan Masuk</span>
            <strong className="text-lg lg:text-2xl font-black text-[#01a684]">{countMasuk}</strong>
            <span className="text-[9px] text-slate-500 block">Transaksi</span>
          </div>
          <div className="bg-white/85 rounded-2xl p-3.5 border border-white shadow-2xs">
            <span className="text-[9px] font-bold text-[#86899B] uppercase block">Kas Keluar</span>
            <strong className="text-lg lg:text-2xl font-black text-rose-600">{countKeluar}</strong>
            <span className="text-[9px] text-slate-500 block">Pengeluaran</span>
          </div>
          <div className="bg-white/85 rounded-2xl p-3.5 border border-white shadow-2xs">
            <span className="text-[9px] font-bold text-[#86899B] uppercase block">Shift Aktif</span>
            <strong className="text-lg lg:text-2xl font-black text-[#181b2b]">
              {shifts.filter((s) => s.status === 'OPEN').length}
            </strong>
            <span className="text-[9px] text-slate-500 block">Laci Kasir</span>
          </div>
        </div>

        {/* MONITOR SHIFT KASIR */}
        <section className="bg-white/85 rounded-2xl lg:rounded-3xl p-4 lg:p-5 border border-white shadow-xs flex flex-col gap-3">
          <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b] flex items-center gap-1.5">
            <Clock size={14} className="text-[#01a684]" /> Log Buka / Tutup Shift Kasir
          </h3>

          {shifts.length === 0 ? (
            <p className="text-xs text-[#86899B] py-3 text-center">Belum ada catatan shift kasir.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {shifts.map((s) => (
                <div
                  key={s.id}
                  className="bg-[#F1F2F6] rounded-xl p-3 border border-[#E9EBED] flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        s.status === 'OPEN' ? 'bg-emerald-100 text-[#01a684]' : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {s.status === 'OPEN' ? <Unlock size={15} /> : <Lock size={15} />}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[#181b2b] truncate">{s.cashier_name || 'Kasir'}</p>
                      <p className="text-[10px] text-[#86899B]">Modal: Rp {formatRp(s.opening_balance)}</p>
                      {s.notes && <p className="text-[9px] text-slate-600 truncate">{s.notes}</p>}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0 ${
                      s.status === 'OPEN' ? 'bg-emerald-100 text-[#01a684]' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {s.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* FILTER PERIODE */}
        <div className="flex gap-2">
          {['Hari Ini', 'Bulan Ini', 'Semua'].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setActiveFilter(f)}
              className={`px-4 py-2 rounded-full text-xs font-bold cursor-pointer border-0 transition-all ${
                activeFilter === f
                  ? 'bg-[#181b2b] text-white shadow-2xs'
                  : 'bg-white text-[#86899B] border border-[#E9EBED]'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        {/* TABEL TRANSAKSI HARIAN */}
        <section className="bg-white/85 rounded-2xl lg:rounded-3xl border border-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[700px]">
              <thead className="bg-slate-50 border-b border-[#E9EBED] text-[11px] text-[#86899B]">
                <tr>
                  <th className="p-4">No. Invoice / Kode</th>
                  <th className="p-4">Waktu</th>
                  <th className="p-4">Pelaku / Keterangan</th>
                  <th className="p-4">Metode</th>
                  <th className="p-4 text-right">Nominal</th>
                  <th className="p-4 text-center">Bukti</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBED] text-xs">
                {loading ? (
                  <tr>
                    <td colSpan="6" className="p-8 text-center text-[#86899B]">
                      Memuat riwayat transaksi...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="p-8 text-center text-[#86899B]">
                      Belum ada transaksi tercatat pada periode ini.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx, idx) => {
                    const isMasuk = (tx.type || 'Masuk') === 'Masuk';
                    const amt = Number(tx.total_pay ?? tx.total_amount ?? 0);
                    return (
                      <tr key={tx.id || idx} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 font-mono font-bold text-[#181b2b]">
                          {tx.invoice_no || tx.transaction_code || `TRX-${idx + 1}`}
                        </td>
                        <td className="p-4 text-[#86899B]">
                          {tx.created_at ? tx.created_at.replace('T', ' ').substring(0, 16) : '-'}
                        </td>
                        <td className="p-4">
                          <span className="font-bold text-[#181b2b] block">{tx.cashier_name || 'Kasir'}</span>
                          {tx.notes && <span className="text-[10px] text-[#86899B]">{tx.notes}</span>}
                        </td>
                        <td className="p-4 uppercase text-[10px] font-bold text-slate-600">
                          {tx.payment_method || (isMasuk ? 'CASH' : 'KAS KELUAR')}
                        </td>
                        <td
                          className={`p-4 text-right font-black tabular-nums ${
                            isMasuk ? 'text-[#01a684]' : 'text-rose-600'
                          }`}
                        >
                          {isMasuk ? '+ ' : '- '}Rp {formatRp(amt)}
                        </td>
                        <td className="p-4 text-center">
                          {tx.receipt_url ? (
                            <button
                              type="button"
                              onClick={() => setSelectedReceipt(tx.receipt_url)}
                              className="inline-flex items-center gap-1 bg-emerald-50 text-[#01a684] px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer border-0"
                            >
                              <ImageIcon size={13} /> Lihat
                            </button>
                          ) : (
                            <span className="text-slate-400 text-[10px] italic">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* MODAL CATAT PENGELUARAN OPERASIONAL */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-sm w-full shadow-2xl text-xs">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-bold uppercase text-[#181b2b]">Catat Pengeluaran Operasional</h3>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="bg-transparent border-0 text-slate-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveExpense} className="flex flex-col gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">Nominal Biaya (Rp)</label>
                <input
                  type="text"
                  placeholder="Contoh: 150.000"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(formatRupiahInput(e.target.value))}
                  className="w-full bg-[#F1F2F6] rounded-xl p-3 font-bold outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#86899B] mb-1">
                  Keterangan Belanja / Operasional
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Beli galon air & tisu outlet"
                  value={expenseDesc}
                  onChange={(e) => setExpenseDesc(e.target.value)}
                  className="w-full bg-[#F1F2F6] rounded-xl p-3 font-medium outline-none"
                  required
                />
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-[#E9EBED] bg-white font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingExpense}
                  className="flex-1 py-2.5 rounded-xl bg-[#01a684] text-white font-bold border-0 cursor-pointer"
                >
                  {submittingExpense ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL LIHAT BUKTI STRUK */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-sm w-full shadow-2xl flex flex-col gap-4">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">Bukti Nota / Struk</h3>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="text-[#86899B] cursor-pointer border-0 bg-transparent"
              >
                <X size={18} />
              </button>
            </div>
            <div className="w-full h-64 bg-slate-100 rounded-2xl overflow-hidden flex items-center justify-center border border-[#E9EBED]">
              <img src={selectedReceipt} alt="Bukti Nota" className="w-full h-full object-contain" />
            </div>
            <button
              type="button"
              onClick={() => setSelectedReceipt(null)}
              className="w-full py-2.5 bg-[#01a684] text-white text-xs font-bold rounded-xl cursor-pointer border-0"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      <AdminBottomNav />
    </div>
  );
}