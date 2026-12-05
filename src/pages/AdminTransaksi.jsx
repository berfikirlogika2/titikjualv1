import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  ShieldAlert,
  Lock,
  ReceiptText,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import AdminBottomNav from './AdminBottomNav';

// Hasilkan kode unik deterministik agar pengeluaran sensitif Owner (gaji/komisi) tidak terbaca detailnya oleh Admin
const maskSensitiveOwnerExpense = (tx) => {
  const tipe = (tx.type || 'Masuk').toLowerCase();
  if (tipe !== 'keluar' && tipe !== 'pengeluaran') {
    return { isMasked: false, title: tx.notes || tx.invoice_no || 'Transaksi Masuk', badge: null };
  }

  const rawNotes = (tx.notes || '').toLowerCase();
  const rawCategory = (tx.category || tx.kategori || '').toLowerCase();
  const isSensitiveOwnerOutflow =
    rawNotes.includes('gaji') ||
    rawNotes.includes('komisi') ||
    rawNotes.includes('insentif') ||
    rawNotes.includes('bonus') ||
    rawCategory.includes('gaji') ||
    rawCategory.includes('komisi');

  if (!isSensitiveOwnerOutflow) {
    return {
      isMasked: false,
      title: tx.notes || tx.invoice_no || 'Pengeluaran Operasional',
      badge: null,
    };
  }

  const seed = String(tx.id || tx.created_at || '9999');
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 900000;
  }
  const uniqueCode = `OWN-SEC-${String(100000 + hash).slice(0, 6)}`;

  return {
    isMasked: true,
    title: `Kode Otorisasi Owner #${uniqueCode}`,
    badge: uniqueCode,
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
    return 'toko_123';
  };

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const ownerId = await getActiveOwnerId();
        const [{ data: txData }, { data: profData }] = await Promise.all([
          supabase
            .from('transactions')
            .select('*')
            .eq('owner_id', ownerId)
            .order('created_at', { ascending: false }),
          supabase.from('profiles').select('id, full_name, username, role').eq('owner_id', ownerId),
        ]);

        setTransactions(txData || []);
        setProfiles(profData || []);
      } catch (err) {
        console.error('Gagal memuat transaksi per role:', err.message);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  const resolveTxRole = (tx) => {
    const masked = maskSensitiveOwnerExpense(tx);
    if (masked.isMasked) return 'OWNER';

    const actorName = (tx.cashier_name || '').trim().toLowerCase();
    const matchedProfile = profiles.find((p) => {
      const pName = (p.full_name || p.username || '').trim().toLowerCase();
      return pName && pName === actorName;
    });

    if (matchedProfile?.role) {
      return matchedProfile.role.toUpperCase();
    }

    const tipe = (tx.type || 'Masuk').toLowerCase();
    if (tipe === 'keluar' || tipe === 'pengeluaran') return 'OWNER';
    return 'KASIR';
  };

  const enrichedTx = transactions.map((tx) => {
    const actorRole = resolveTxRole(tx);
    const maskInfo = maskSensitiveOwnerExpense(tx);
    return {
      ...tx,
      actorRole,
      maskInfo,
    };
  });

  const filteredTx = enrichedTx.filter((tx) => {
    if (roleFilter !== 'SEMUA' && tx.actorRole !== roleFilter) return false;
    const isOut = (tx.type || 'Masuk').toLowerCase() === 'keluar';
    if (typeFilter === 'MASUK' && isOut) return false;
    if (typeFilter === 'KELUAR' && !isOut) return false;

    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const actor = tx.maskInfo.isMasked ? 'owner' : (tx.cashier_name || '').toLowerCase();
      const title = tx.maskInfo.title.toLowerCase();
      return actor.includes(q) || title.includes(q);
    }
    return true;
  });

  const totalMasuk = filteredTx
    .filter((t) => (t.type || 'Masuk').toLowerCase() !== 'keluar')
    .reduce((s, t) => s + Number(t.total_amount ?? t.total_pay ?? 0), 0);

  const totalKeluar = filteredTx
    .filter((t) => (t.type || 'Masuk').toLowerCase() === 'keluar')
    .reduce((s, t) => s + Number(t.total_amount ?? t.total_pay ?? 0), 0);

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
          <p className="text-xs text-slate-300">
            Filter transaksi berdasarkan role pelaku. Pengeluaran internal khusus Owner ditampilkan dalam kode unik terenkripsi.
          </p>
        </div>

        {/* FILTER ROLE & TIPE TRANSAKSI */}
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
                placeholder="Cari nama kasir, invoice, atau kode unik..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-8 pr-3 py-2 text-xs outline-none focus:border-[#01A684]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <div className="bg-emerald-50/70 rounded-xl p-3 border border-emerald-100">
              <span className="text-[10px] font-bold uppercase text-gray-500 block">Total Pemasukan Filter</span>
              <strong className="text-sm font-black text-[#01A684]">Rp {formatRp(totalMasuk)}</strong>
            </div>
            <div className="bg-rose-50/70 rounded-xl p-3 border border-rose-100">
              <span className="text-[10px] font-bold uppercase text-gray-500 block">Total Pengeluaran Filter</span>
              <strong className="text-sm font-black text-rose-600">Rp {formatRp(totalKeluar)}</strong>
            </div>
          </div>
        </div>

        {/* DAFTAR TRANSAKSI */}
        <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs space-y-2.5">
          {loading ? (
            <p className="text-xs text-gray-400 text-center py-8">Memuat data transaksi...</p>
          ) : filteredTx.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-8">Tidak ada transaksi sesuai filter.</p>
          ) : (
            filteredTx.map((tx, idx) => {
              const isOut = (tx.type || 'Masuk').toLowerCase() === 'keluar';
              const amount = Number(tx.total_amount ?? tx.total_pay ?? 0);

              return (
                <div
                  key={tx.id || idx}
                  className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-gray-100 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        tx.maskInfo.isMasked
                          ? 'bg-slate-200 text-slate-700'
                          : isOut
                          ? 'bg-rose-100 text-rose-600'
                          : 'bg-emerald-100 text-[#01A684]'
                      }`}
                    >
                      {tx.maskInfo.isMasked ? (
                        <Lock size={16} />
                      ) : isOut ? (
                        <ArrowUpRight size={16} />
                      ) : (
                        <ArrowDownLeft size={16} />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-[#181b2b] truncate">
                          {tx.maskInfo.title}
                        </span>
                        <span
                          className={`text-[9px] font-extrabold px-2 py-0.5 rounded ${
                            tx.actorRole === 'OWNER'
                              ? 'bg-slate-200 text-slate-700'
                              : tx.actorRole === 'ADMIN'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-emerald-100 text-[#01A684]'
                          }`}
                        >
                          {tx.actorRole}
                        </span>
                      </div>

                      <p className="text-[11px] text-gray-500 mt-0.5">
                        {tx.maskInfo.isMasked ? (
                          <span className="inline-flex items-center gap-1 text-slate-500 font-mono">
                            <ShieldAlert size={11} /> Transaksi Privat Owner ({tx.maskInfo.badge})
                          </span>
                        ) : (
                          <>
                            Pelaku: <strong>{tx.cashier_name || 'Kasir'}</strong> •{' '}
                            {tx.payment_method || 'Cash'}
                          </>
                        )}
                      </p>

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
                        isOut ? 'text-rose-600' : 'text-[#01A684]'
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