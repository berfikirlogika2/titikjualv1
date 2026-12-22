import { notify } from '../notifications';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Filter, Image as ImageIcon, X, RefreshCw } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { isExpenseTransaction, isIncomeTransaction } from '../transactionUtils';
import { formatWIBDateTime } from '../dateTime';

export default function OwnerSemuaTransaksi() {
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState('Semua');
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState([]);
  const [selectedReceipt, setSelectedReceipt] = useState(null);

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

  const fetchAllTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const currentOwnerId = await getActiveOwnerId();
      let rawData = [];

      try {
        const { data, error } = await supabase
          .from('transactions')
          .select('*, transaction_items(*)')
          .eq('owner_id', currentOwnerId)
          .order('created_at', { ascending: false });

        if (error) throw error;
        rawData = data || [];
      } catch {
        const { data, error: fallbackError } = await supabase
          .from('transactions')
          .select('*')
          .eq('owner_id', currentOwnerId)
          .order('created_at', { ascending: false });

        if (fallbackError) throw fallbackError;
        rawData = data || [];
      }

      const { data: payoutRows } = await supabase
        .from('commission_payouts')
        .select('*')
        .eq('owner_id', currentOwnerId);

      const existingTxKeys = new Set(
        rawData.map((tx) => {
          const ts = tx.created_at ? String(tx.created_at).slice(0, 16) : '';
          const amt = Number(tx.total_pay ?? tx.total_amount ?? 0);
          return `${ts}_${amt}_${String(tx.notes || '').toLowerCase()}`;
        })
      );

      const syntheticPayoutTx = (payoutRows || [])
        .map((p, i) => {
          const amt = Number(p.amount || 0);
          if (amt <= 0) return null;
          const paidAt = p.paid_at || p.created_at || new Date().toISOString();
          const staffLabel = p.staff_name || p.cashier_name || p.employee_name || 'Staf';
          const noteText = `[Komisi] Pembayaran komisi ${staffLabel}`;
          const dedupKey = `${String(paidAt).slice(0, 16)}_${amt}_${noteText.toLowerCase()}`;
          if (existingTxKeys.has(dedupKey)) return null;

          return {
            id: p.id || `payout-${i}`,
            invoice_no: p.invoice_no || `KMS-${String(i + 1).padStart(4, '0')}`,
            type: 'Keluar',
            notes: noteText,
            total_pay: amt,
            tax: 0,
            discount: 0,
            payment_method: p.payment_method || 'Transfer / Kas',
            owner_id: currentOwnerId,
            cashier_name: staffLabel,
            role: 'owner',
            created_at: paidAt,
          };
        })
        .filter(Boolean);

      const mergedRaw = [...rawData, ...syntheticPayoutTx].sort((a, b) => {
        const da = a.created_at ? new Date(a.created_at).getTime() : 0;
        const db = b.created_at ? new Date(b.created_at).getTime() : 0;
        return db - da;
      });

      const formattedData = mergedRaw.map((tx, idx) => {
        const isOut = isExpenseTransaction(tx);
        const isIn = isIncomeTransaction(tx);
        const role = String(
          tx.role || (isOut && String(tx.notes || '').toLowerCase().includes('komisi') ? 'owner' : tx.cashier_name ? 'kasir' : 'owner')
        ).toLowerCase();

        let prefix = 'TRX-OWN';
        if (role === 'cashier' || role === 'kasir') prefix = 'TRX-KSR';
        else if (role === 'admin') prefix = 'TRX-ADM';

        const codeDisplay =
          tx.invoice_no ||
          tx.transaction_code ||
          `${prefix}-${String(idx + 1).padStart(4, '0')}`;

        const itemsSummary =
          Array.isArray(tx.transaction_items) && tx.transaction_items.length > 0
            ? tx.transaction_items.map((i) => `${i.quantity}x ${i.product_name}`).join(', ')
            : tx.member_name
            ? `Pelanggan: ${tx.member_name}`
            : '-';

        const descText =
          tx.notes ||
          tx.description ||
          (!isOut ? `Penjualan (${tx.order_type || 'POS'})` : 'Pengeluaran Operasional');

        return {
          id: codeDisplay,
          date: formatWIBDateTime(tx.created_at),
          type: isOut ? 'Keluar' : isIn ? 'Masuk' : String(tx.type || 'Tidak diketahui'),
          description: descText,
          productDetails: itemsSummary,
          amount: Number(tx.total_pay ?? tx.total_amount ?? 0),
          tax: Number(tx.tax || 0),
          discount: Number(tx.discount || 0),
          method: tx.payment_method ? String(tx.payment_method).toUpperCase() : !isOut ? 'CASH' : 'KAS KELUAR',
          ownerId: tx.owner_id || currentOwnerId,
          accountName: tx.cashier_name || tx.actor_name || 'Owner Utama',
          role,
          helper: tx.staff_helper || tx.helper_name || '-',
          receiptUrl: tx.receipt_url || null,
        };
      });

      setTransactions(formattedData);
    } catch (err) {
      console.error('Gagal memuat semua transaksi:', err.message);
    } finally {
      setLoading(false);
    }
  }, [getActiveOwnerId]);

  useEffect(() => {
    // Supabase fetches update view state after the network request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchAllTransactions();
  }, [fetchAllTransactions]);

  const filteredTransactions = transactions.filter((tx) => {
    if (activeFilter === 'Owner') return tx.role === 'owner';
    if (activeFilter === 'Kasir') return tx.role === 'cashier' || tx.role === 'kasir';
    if (activeFilter === 'Admin') return tx.role === 'admin';
    return true;
  });

  const escapeCsvCell = (val) => {
    const str = String(val ?? '');
    return `"${str.replace(/"/g, '""')}"`;
  };

  const handleExportCsv = () => {
    if (filteredTransactions.length === 0) {
      notify('Tidak ada data transaksi untuk diekspor.');
      return;
    }

    const headers = [
      'ID Transaksi',
      'Tanggal & Waktu',
      'Tipe',
      'Keterangan',
      'Detail Produk',
      'Jumlah (Rp)',
      'Pajak (Rp)',
      'Diskon (Rp)',
      'Metode',
      'ID Owner',
      'Nama Akun (Pelaku)',
      'Helper',
    ];

    const delimiter = ';';
    const lines = [
      'sep=;',
      headers.map(escapeCsvCell).join(delimiter),
      ...filteredTransactions.map((t) =>
        [
          escapeCsvCell(t.id),
          escapeCsvCell(t.date),
          escapeCsvCell(t.type),
          escapeCsvCell(t.description),
          escapeCsvCell(t.productDetails),
          escapeCsvCell(t.amount.toLocaleString('id-ID')),
          escapeCsvCell(t.tax.toLocaleString('id-ID')),
          escapeCsvCell(t.discount.toLocaleString('id-ID')),
          escapeCsvCell(t.method),
          escapeCsvCell(t.ownerId),
          escapeCsvCell(t.accountName),
          escapeCsvCell(t.helper),
        ].join(delimiter)
      ),
    ];

    const csvWithBom = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvWithBom], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Laporan_Transaksi_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] font-sans antialiased pb-24 pt-16">
      <header className="fixed top-0 w-full z-50 flex items-center justify-between px-4 h-16 bg-white border-b border-[#E9EBED]">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="text-black hover:bg-slate-100 transition-colors p-2 rounded-full cursor-pointer border-0 bg-transparent flex items-center justify-center"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-base font-bold text-black absolute left-1/2 -translate-x-1/2">Semua Transaksi Terpusat</h1>
        <button
          type="button"
          onClick={fetchAllTransactions}
          className="w-9 h-9 rounded-full bg-slate-50 hover:bg-emerald-50 text-[#01A684] flex items-center justify-center cursor-pointer border-0"
          title="Refresh Transaksi"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </header>

      <main className="p-4 md:p-6 lg:p-8 flex flex-col gap-6 max-w-7xl mx-auto w-full">
        <div className="bg-white rounded-2xl p-5 border border-[#E9EBED] shadow-sm">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col pr-4 border-r border-[#E9EBED]">
              <span className="text-xs font-medium text-[#86899B] mb-1">Total Pemasukan</span>
              <h2 className="text-lg font-bold text-[#01A684] tabular-nums">
                + Rp{' '}
                {filteredTransactions
                  .filter((t) => t.type === 'Masuk')
                  .reduce((acc, curr) => acc + curr.amount, 0)
                  .toLocaleString('id-ID')}
              </h2>
            </div>
            <div className="flex flex-col pl-2">
              <span className="text-xs font-medium text-[#86899B] mb-1">Total Pengeluaran</span>
              <h2 className="text-lg font-bold text-red-600 tabular-nums">
                - Rp{' '}
                {filteredTransactions
                  .filter((t) => t.type === 'Keluar')
                  .reduce((acc, curr) => acc + curr.amount, 0)
                  .toLocaleString('id-ID')}
              </h2>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-xs font-bold text-[#86899B] flex items-center gap-1 shrink-0">
              <Filter size={14} /> Filter Peran:
            </span>
            {['Semua', 'Owner', 'Kasir', 'Admin'].map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setActiveFilter(filter)}
                className={`px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-all border-0 ${
                  activeFilter === filter
                    ? 'bg-[#01A684] text-white font-bold shadow-sm'
                    : 'bg-white border border-[#E9EBED] text-[#86899B]'
                }`}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E9EBED] p-5 w-full flex flex-col gap-4 shadow-sm">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-bold text-[#181b2b]">Riwayat Lengkap ({filteredTransactions.length} Data)</h2>
            <button
              type="button"
              onClick={handleExportCsv}
              className="bg-[#01A684] hover:opacity-90 text-white px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer border-0 shadow-sm"
            >
              <Download size={16} />
              <span>Ekspor CSV</span>
            </button>
          </div>

          <div className="w-full overflow-x-auto border border-[#E9EBED] rounded-xl">
            <table className="w-full text-left min-w-[1400px]">
              <thead className="border-b border-[#E9EBED] bg-slate-50 text-xs font-bold text-[#86899B]">
                <tr>
                  <th className="p-4">ID Transaksi</th>
                  <th className="p-4">Tanggal &amp; Waktu</th>
                  <th className="p-4">Tipe</th>
                  <th className="p-4">Keterangan</th>
                  <th className="p-4">Detail Produk</th>
                  <th className="p-4 text-right">Jumlah (Rp)</th>
                  <th className="p-4 text-right">Pajak</th>
                  <th className="p-4 text-right">Diskon</th>
                  <th className="p-4">Metode</th>
                  <th className="p-4">ID Owner</th>
                  <th className="p-4">Nama Akun (Pelaku)</th>
                  <th className="p-4">Helper</th>
                  <th className="p-4 text-center">Bukti Struk</th>
                </tr>
              </thead>
              <tbody className="text-xs divide-y divide-[#E9EBED]">
                {loading ? (
                  <tr>
                    <td colSpan="13" className="p-8 text-center text-[#86899B]">
                      Memuat data transaksi...
                    </td>
                  </tr>
                ) : filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan="13" className="p-8 text-center text-[#86899B]">
                      Belum ada data transaksi untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((trx, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 transition-colors">
                      <td className="p-4 font-bold text-[#181b2b] font-mono">{trx.id}</td>
                      <td className="p-4 text-[#86899B]">{trx.date}</td>
                      <td className="p-4">
                        <span
                          className={`px-2.5 py-1 rounded-full font-bold text-[10px] ${
                            trx.type === 'Masuk' ? 'bg-emerald-50 text-[#01A684]' : 'bg-red-50 text-red-600'
                          }`}
                        >
                          {trx.type}
                        </span>
                      </td>
                      <td className="p-4 font-semibold text-[#181b2b]">{trx.description}</td>
                      <td className="p-4 text-[#86899B]">{trx.productDetails}</td>
                      <td
                        className={`p-4 text-right font-bold tabular-nums ${
                          trx.type === 'Masuk' ? 'text-[#01A684]' : 'text-red-600'
                        }`}
                      >
                        {trx.type === 'Masuk' ? '+ ' : '- '} Rp {trx.amount.toLocaleString('id-ID')}
                      </td>
                      <td className="p-4 text-right tabular-nums text-[#181b2b]">Rp {trx.tax.toLocaleString('id-ID')}</td>
                      <td className="p-4 text-right tabular-nums text-[#181b2b]">
                        Rp {trx.discount.toLocaleString('id-ID')}
                      </td>
                      <td className="p-4 font-medium text-[#181b2b]">{trx.method}</td>
                      <td className="p-4 font-mono text-[10px] text-[#86899B]">{trx.ownerId}</td>
                      <td className="p-4 font-semibold text-[#181b2b]">{trx.accountName}</td>
                      <td className="p-4 text-[#86899B]">{trx.helper}</td>
                      <td className="p-4 text-center">
                        {trx.receiptUrl ? (
                          <button
                            type="button"
                            onClick={() => setSelectedReceipt(trx.receiptUrl)}
                            className="inline-flex items-center gap-1 bg-emerald-50 text-[#01A684] px-2.5 py-1 rounded-lg text-[10px] font-bold hover:bg-emerald-100 cursor-pointer border-0"
                          >
                            <ImageIcon size={14} /> Lihat
                          </button>
                        ) : (
                          <span className="text-slate-400 text-[10px] italic">Tidak ada</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-sm w-full shadow-2xl flex flex-col gap-4 relative">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">Bukti Transaksi / Struk</h3>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="text-[#86899B] hover:text-[#181b2b] cursor-pointer border-0 bg-transparent"
              >
                <X size={18} />
              </button>
            </div>
            <div className="w-full h-64 bg-slate-100 rounded-2xl overflow-hidden flex items-center justify-center border border-[#E9EBED]">
              <img src={selectedReceipt} alt="Bukti Struk" className="w-full h-full object-contain" />
            </div>
            <button
              type="button"
              onClick={() => setSelectedReceipt(null)}
              className="w-full py-2.5 bg-[#01A684] text-white text-xs font-bold rounded-xl cursor-pointer border-0"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}