import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Lock,
  ReceiptText,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import AdminBottomNav from './AdminBottomNav';

const isOutflowType = (typeVal) => {
  const tipe = String(typeVal || 'Masuk').toLowerCase();
  return tipe === 'keluar' || tipe === 'pengeluaran' || tipe === 'expense';
};

const SENSITIVE_KEYWORDS = [
  'gaji',
  'komisi',
  'insentif',
  'bonus',
  'prive',
  'kasbon',
  'thr',
  'tunjangan',
];

const generateSecretCode = (tx) => {
  const seed = String(tx.id || tx.invoice_no || tx.created_at || '9999');
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 900000;
  }
  return `KODE-${String(100000 + hash).slice(0, 6)}`;
};

// Ganti keterangan otomatis menjadi kode rahasia bila transaksi keluar mengandung kata sensitif
const sanitizeTxForAdmin = (tx) => {
  if (!isOutflowType(tx.type)) {
    return {
      isSecret: false,
      title: tx.notes || tx.invoice_no || 'Transaksi Masuk',
      secretCode: null,
    };
  }

  const rawNotes = String(tx.notes || '').toLowerCase();
  const rawCategory = String(tx.category || tx.kategori || '').toLowerCase();
  const isSensitive = SENSITIVE_KEYWORDS.some(
    (kw) => rawNotes.includes(kw) || rawCategory.includes(kw)
  );

  if (!isSensitive) {
    return {
      isSecret: false,
      title: tx.notes || tx.invoice_no || 'Pengeluaran Operasional',
      secretCode: null,
    };
  }

  const code = generateSecretCode(tx);
  return {
    isSecret: true,
    title: code,
    secretCode: code,
  };
};

export default function AdminTransaksi() {
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);

  const [roleFilter, setRoleFilter] = useState('SEMUA'); // SEMUA | KASIR | ADMIN | OWNER
  const [typeFilter, setTypeFilter] = useState('SEMUA'); // SEMUA | MASUK | KELUAR
  const [searchQuery, setSearchQuery] = useState('');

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
    throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
  };

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const ownerId = await getActiveOwnerId();
        const [{ data: txData }, { data: payoutData }, { data: profData }] = await Promise.all([
          supabase
            .from('transactions')
            .select('*')
            .eq('owner_id', ownerId)
            .order('created_at', { ascending: false }),
          supabase.from('commission_payouts').select('*').eq('owner_id', ownerId),
          supabase.from('profiles').select('id, full_name, username, role').eq('owner_id', ownerId),
        ]);

        const baseTxs = txData || [];
        const existingCommissionTotal = baseTxs
          .filter(
            (t) =>
              isOutflowType(t.type) &&
              String(t.notes || '').toLowerCase().includes('komisi')
          )
          .reduce((sum, t) => sum + Number(t.total_pay ?? t.total_amount ?? 0), 0);

        const payoutsList = payoutData || [];
        const payoutsTotal = payoutsList.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const missingPayoutDiff = Math.max(0, payoutsTotal - existingCommissionTotal);

        const mergedTxs =
          missingPayoutDiff > 0
            ? [
                {
                  id: `payout-sync-${ownerId}`,
                  invoice_no: 'KMS-SYNC',
                  type: 'Keluar',
                  total_pay: missingPayoutDiff,
                  cashier_name: 'Owner',
                  payment_method: 'Transfer',
                  notes: '[Komisi] Pembayaran komisi staf',
                  created_at:
                    payoutsList[0]?.paid_at || new Date().toISOString(),
                },
                ...baseTxs,
              ]
            : baseTxs;

        mergedTxs.sort(
          (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
        );

        setTransactions(mergedTxs);
        setProfiles(profData || []);
      } catch (err) {
        console.error('Gagal memuat transaksi per role:', err.message);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  const resolveTxRole = (tx, info) => {
    if (info.isSecret) return 'OWNER';

    const actorName = String(tx.cashier_name || '').trim().toLowerCase();
    const matchedProfile = profiles.find((p) => {
      const pName = String(p.full_name || p.username || '').trim().toLowerCase();
      return pName && pName === actorName;
    });

    if (matchedProfile?.role) {
      return String(matchedProfile.role).toUpperCase();
    }

    if (isOutflowType(tx.type)) return 'OWNER';
    return 'KASIR';
  };

  const enrichedTx = transactions.map((tx) => {
    const info = sanitizeTxForAdmin(tx);
    const actorRole = resolveTxRole(tx, info);
    return {
      ...tx,
      actorRole,
      info,
    };
  });

  const filteredTx = enrichedTx.filter((tx) => {
    if (roleFilter !== 'SEMUA' && tx.actorRole !== roleFilter) return false;
    const isOut = isOutflowType(tx.type);
    if (typeFilter === 'MASUK' && isOut) return false;
    if (typeFilter === 'KELUAR' && !isOut) return false;

    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      if (tx.info.isSecret) {
        return (
          String(tx.info.secretCode || '').toLowerCase().includes(q) ||
          'owner'.includes(q)
        );
      }
      const actor = String(tx.cashier_name || '').toLowerCase();
      const title = String(tx.info.title || '').toLowerCase();
      const invoice = String(tx.invoice_no || '').toLowerCase();
      return actor.includes(q) || title.includes(q) || invoice.includes(q);
    }
    return true;
  });

  const totalMasuk = filteredTx
    .filter((t) => !isOutflowType(t.type))
    .reduce((s, t) => s + Number(t.total_pay ?? t.total_amount ?? 0), 0);

  const totalKeluar = filteredTx
    .filter((t) => isOutflowType(t.type))
    .reduce((s, t) => s + Number(t.total_pay ?? t.total_amount ?? 0), 0);

  const formatRp = (val) => Number(val || 0).toLocaleString('id-ID');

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
            Laporan Transaksi Per Role
          </h1>
          <div className="w-9" />
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-6xl mx-auto flex flex-col gap-4">
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-3xl p-5 lg:p-7 shadow-md flex flex-col gap-2">
          <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
            <ReceiptText size={13} /> PENGAWASAN ARUS KAS &amp; ROLE
          </span>
          <h2 className="text-base lg:text-xl font-black">Monitor Transaksi Masuk &amp; Keluar</h2>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {['SEMUA', 'KASIR', 'ADMIN', 'OWNER'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border-0 cursor-pointer ${
                  roleFilter === r
                    ? 'bg-[#01A684] text-white shadow-2xs'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                Role: {r}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex gap-1.5">
              {['SEMUA', 'MASUK', 'KELUAR'].map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setTypeFilter(tp)}
                  className={`px-3 py-2 rounded-xl text-[11px] font-bold border-0 cursor-pointer ${
                    typeFilter === tp ? 'bg-[#181b2b] text-white' : 'bg-gray-50 text-gray-600'
                  }`}
                >
                  {tp}
                </button>
              ))}
            </div>

            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama kasir, invoice, atau kode rahasia..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-8 pr-3 py-2 text-xs outline-none focus:border-[#01A684]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <div className="bg-emerald-50/75 rounded-xl p-3 border border-emerald-200/70">
              <span className="text-[10px] font-bold uppercase text-[#01a684] block">Total Pemasukan Filter</span>
              <strong className="text-sm font-black text-[#181b2b]">Rp {formatRp(totalMasuk)}</strong>
            </div>
            <div className="bg-amber-50/75 rounded-xl p-3 border border-amber-200/80">
              <span className="text-[10px] font-bold uppercase text-amber-800 block">Total Pengeluaran Filter</span>
              <strong className="text-sm font-black text-[#181b2b]">Rp {formatRp(totalKeluar)}</strong>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs space-y-2.5">
          {loading ? (
            <p className="text-xs text-gray-400 text-center py-8">Memuat data transaksi...</p>
          ) : filteredTx.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-8">Tidak ada transaksi sesuai filter.</p>
          ) : (
            filteredTx.map((tx, idx) => {
              const isOut = isOutflowType(tx.type);
              const amount = Number(tx.total_pay ?? tx.total_amount ?? 0);

              return (
                <div
                  key={tx.id || idx}
                  className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-gray-100 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        tx.info.isSecret
                          ? 'bg-slate-200 text-slate-700'
                          : isOut
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-emerald-100 text-[#01a684]'
                      }`}
                    >
                      {tx.info.isSecret ? (
                        <Lock size={16} />
                      ) : isOut ? (
                        <ArrowUpRight size={16} />
                      ) : (
                        <ArrowDownLeft size={16} />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-xs font-bold text-[#181b2b] truncate ${
                            tx.info.isSecret ? 'font-mono tracking-wider' : ''
                          }`}
                        >
                          {tx.info.title}
                        </span>
                        <span
                          className={`text-[9px] font-extrabold px-2 py-0.5 rounded ${
                            tx.actorRole === 'OWNER'
                              ? 'bg-slate-200 text-slate-700'
                              : tx.actorRole === 'ADMIN'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-emerald-100 text-[#01a684]'
                          }`}
                        >
                          {tx.actorRole}
                        </span>
                      </div>

                      {!tx.info.isSecret && (
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          Pelaku: <strong>{tx.cashier_name || 'Kasir'}</strong> •{' '}
                          {tx.payment_method || 'Cash'}
                        </p>
                      )}

                      <span className="text-[10px] text-gray-400 block mt-0.5">
                        {tx.created_at
                          ? new Date(tx.created_at).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-black ${
                        isOut ? 'text-amber-800' : 'text-[#01a684]'
                      }`}
                    >
                      {isOut ? '- ' : '+ '}Rp {formatRp(amount)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>

      <AdminBottomNav />
    </div>
  );
}
