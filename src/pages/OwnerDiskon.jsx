import { confirmDialog, notify } from '../notifications';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Search,
  Plus,
  Tag,
  Trash2,
  Settings2,
  X,
  BarChart3,
  Calendar,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';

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

export default function OwnerDiskon() {
  const navigate = useNavigate();
  const [discounts, setDiscounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formNama, setFormNama] = useState('');
  const [formKode, setFormKode] = useState('');
  const [formTipe, setFormTipe] = useState('nominal'); // 'nominal' | 'persen'
  const [formNilai, setFormNilai] = useState('');
  const [formMinBelanja, setFormMinBelanja] = useState('0');
  const [formKuota, setFormKuota] = useState('20');
  const [formTerpakai, setFormTerpakai] = useState('0');
  const [formMulai, setFormMulai] = useState('');
  const [formSelesai, setFormSelesai] = useState('');
  const [formStatus, setFormStatus] = useState('aktif');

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

  const fetchDiscounts = useCallback(async () => {
    setLoading(true);
    try {
      const ownerId = await getActiveOwnerId();
      const { data, error } = await supabase
        .from('discounts')
        .select('*')
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setDiscounts(data || []);
    } catch (err) {
      console.error('Gagal memuat daftar diskon:', err.message);
    } finally {
      setLoading(false);
    }
  }, [getActiveOwnerId]);

  useEffect(() => {
    // Supabase fetches update view state after the network request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchDiscounts();
  }, [fetchDiscounts]);

  const getQuotaStats = (item) => {
    const totalDisediakan = Math.max(0, Number(item.kuota ?? item.quota ?? 20));
    const terpakai = Math.max(0, Number(item.terpakai ?? item.used_count ?? 0));
    const sisaDiskon = Math.max(0, totalDisediakan - terpakai);
    return { totalDisediakan, terpakai, sisaDiskon };
  };

  const summaryStats = discounts.reduce(
    (acc, item) => {
      const { totalDisediakan, terpakai, sisaDiskon } = getQuotaStats(item);
      acc.totalDisediakan += totalDisediakan;
      acc.terpakai += terpakai;
      acc.sisaDiskon += sisaDiskon;
      if ((item.status || 'aktif').toLowerCase() === 'aktif' && sisaDiskon > 0) {
        acc.aktifCount += 1;
      }
      return acc;
    },
    { totalDisediakan: 0, terpakai: 0, sisaDiskon: 0, aktifCount: 0 }
  );

  const handleOpenAddModal = () => {
    setEditingId(null);
    setFormNama('');
    setFormKode(`PROMO${Math.floor(100 + Math.random() * 900)}`);
    setFormTipe('nominal');
    setFormNilai('');
    setFormMinBelanja('0');
    setFormKuota('20');
    setFormTerpakai('0');
    const today = new Date().toISOString().slice(0, 10);
    setFormMulai(today);
    setFormSelesai('');
    setFormStatus('aktif');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (item) => {
    const { totalDisediakan, terpakai } = getQuotaStats(item);
    setEditingId(item.id);
    setFormNama(item.nama || '');
    setFormKode(item.kode || '');
    setFormTipe(item.tipe || 'nominal');
    setFormNilai(item.tipe === 'persen' ? String(item.nilai || '') : formatRupiah(item.nilai || ''));
    setFormMinBelanja(formatRupiah(item.min_belanja || 0));
    setFormKuota(String(totalDisediakan));
    setFormTerpakai(String(terpakai));
    setFormMulai(item.tanggal_mulai || '');
    setFormSelesai(item.tanggal_selesai || '');
    setFormStatus(item.status || 'aktif');
    setIsModalOpen(true);
  };

  const handleSaveDiscount = async (e) => {
    e.preventDefault();
    if (!formNama.trim()) {
      notify('Nama promo/diskon wajib diisi!');
      return;
    }

    setIsSubmitting(true);
    try {
      const ownerId = await getActiveOwnerId();
      const quotaNum = Math.max(0, parseInt(formKuota, 10) || 0);
      const usedNum = Math.min(quotaNum, Math.max(0, parseInt(formTerpakai, 10) || 0));

      const payload = {
        owner_id: ownerId,
        nama: formNama.trim(),
        kode: (formKode || `DISC${Math.floor(100 + Math.random() * 900)}`).trim().toUpperCase(),
        tipe: formTipe,
        nilai: formTipe === 'persen' ? parseFloat(formNilai) || 0 : parseRupiah(formNilai),
        min_belanja: parseRupiah(formMinBelanja),
        kuota: quotaNum,
        terpakai: usedNum,
        tanggal_mulai: formMulai || null,
        tanggal_selesai: formSelesai || null,
        status: formStatus,
      };

      if (editingId) {
        const { error } = await supabase
          .from('discounts')
          .update(payload)
          .eq('id', editingId)
          .eq('owner_id', ownerId);
        if (error) throw error;
        notify('Voucher diskon berhasil diperbarui!');
      } else {
        const { error } = await supabase.from('discounts').insert([payload]);
        if (error) throw error;
        notify('Voucher diskon baru berhasil ditambahkan!');
      }

      setIsModalOpen(false);
      await fetchDiscounts();
    } catch (err) {
      notify('Gagal menyimpan diskon: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteDiscount = async (id) => {
    if (!(await confirmDialog('Hapus voucher diskon ini?'))) return;
    try {
      const ownerId = await getActiveOwnerId();
      const { error } = await supabase.from('discounts').delete().eq('id', id).eq('owner_id', ownerId);
      if (error) throw error;
      setDiscounts((prev) => prev.filter((d) => d.id !== id));
    } catch (err) {
      notify('Gagal menghapus diskon: ' + err.message);
    }
  };

  const filteredDiscounts = discounts.filter((d) => {
    const q = searchQuery.toLowerCase();
    return (d.nama || '').toLowerCase().includes(q) || (d.kode || '').toLowerCase().includes(q);
  });

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-7xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Kelola Diskon &amp; Promo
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

      <main className="p-3 lg:p-8 max-w-7xl mx-auto flex flex-col gap-4 lg:gap-6">
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-5 lg:p-8 shadow-md flex flex-col gap-2">
          <span className="text-[10px] lg:text-xs font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
            <Tag size={13} /> KUPON &amp; VOUCHER PROMO
          </span>
          <h2 className="text-base lg:text-2xl font-black tracking-tight">Diskon Penjualan Outlet</h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Sisa diskon otomatis berkurang saat voucher dipakai di kasir dan menjadi acuan ketersediaan kupon untuk kasir.
          </p>
        </div>

        {/* STATISTIK KUOTA DISKON: TOTAL DISEDIAKAN, TERPAKAI & SISA DISKON */}
        <section className="bg-white rounded-2xl lg:rounded-3xl p-4 lg:p-6 border border-gray-100 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#01A684] flex items-center justify-center shrink-0">
              <BarChart3 size={18} />
            </div>
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#181b2b]">
                Statistik &amp; Sisa Kuota Diskon
              </h3>
              <p className="text-[11px] text-gray-500">
                Acuan ketersediaan diskon untuk kasir berdasarkan sisa kuota aktif
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-[#F8F9FB] rounded-2xl p-4 border border-gray-100">
              <span className="text-[10px] font-bold uppercase text-gray-500 block">
                Total Diskon Disediakan
              </span>
              <strong className="text-xl font-black text-[#181b2b] mt-1 block">
                {summaryStats.totalDisediakan} <span className="text-xs font-semibold text-gray-500">Kuota</span>
              </strong>
            </div>

            <div className="bg-[#F8F9FB] rounded-2xl p-4 border border-gray-100">
              <span className="text-[10px] font-bold uppercase text-gray-500 block">
                Diskon Terpakai
              </span>
              <strong className="text-xl font-black text-amber-600 mt-1 block">
                {summaryStats.terpakai} <span className="text-xs font-semibold text-gray-500">Dipakai</span>
              </strong>
            </div>

            <div className="bg-emerald-50/80 rounded-2xl p-4 border border-emerald-200">
              <span className="text-[10px] font-bold uppercase text-[#01A684] block">
                Sisa Diskon (Acuan Kasir)
              </span>
              <strong className="text-xl font-black text-[#01A684] mt-1 block">
                {summaryStats.sisaDiskon} <span className="text-xs font-semibold">Tersedia</span>
              </strong>
            </div>
          </div>
        </section>

        {/* PENCARIAN & TOMBOL BUAT VOUCHER */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari promo atau kode voucher..."
              className="w-full bg-white border border-gray-100 rounded-xl pl-9 pr-3 py-2.5 text-xs font-medium outline-none focus:border-[#01A684]"
            />
          </div>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="bg-[#01A684] hover:opacity-95 text-white rounded-xl px-4 py-2.5 font-bold text-xs border-0 cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus size={15} /> Buat Voucher
          </button>
        </div>

        {/* DAFTAR KUPON PROMO */}
        <section className="bg-white rounded-2xl lg:rounded-3xl p-4 lg:p-6 border border-gray-100 shadow-xs space-y-3">
          <div className="flex justify-between items-center border-b border-gray-100 pb-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">Daftar Kupon Promo</h3>
            <span className="text-xs font-bold text-[#01A684]">{filteredDiscounts.length} Promo</span>
          </div>

          {loading ? (
            <p className="text-xs text-gray-400 text-center py-8">Memuat daftar promo...</p>
          ) : filteredDiscounts.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-8">Belum ada voucher diskon.</p>
          ) : (
            <div className="space-y-3">
              {filteredDiscounts.map((item) => {
                const { totalDisediakan, terpakai, sisaDiskon } = getQuotaStats(item);
                const isAvailableForCashier =
                  (item.status || 'aktif').toLowerCase() === 'aktif' && sisaDiskon > 0;

                return (
                  <div
                    key={item.id}
                    className="bg-[#F9FAFB] rounded-2xl p-4 border border-gray-100 flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#01A684] flex items-center justify-center shrink-0">
                          <Tag size={18} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-sm font-bold text-[#181b2b]">{item.nama}</h4>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isAvailableForCashier
                                  ? 'bg-emerald-100 text-[#01A684]'
                                  : 'bg-rose-100 text-rose-600'
                              }`}
                            >
                              {isAvailableForCashier ? 'Aktif di Kasir' : 'Habis / Nonaktif'}
                            </span>
                          </div>
                          {item.kode && (
                            <span className="inline-block mt-1 text-[10px] font-mono font-bold bg-emerald-50 text-[#01A684] border border-emerald-200 px-2 py-0.5 rounded-md">
                              {item.kode}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-sm font-black text-[#01A684] block">
                          {item.tipe === 'persen'
                            ? `${item.nilai}%`
                            : `Rp ${formatRupiah(item.nilai || 0)}`}
                        </span>
                        <span className="text-[10px] text-gray-400">
                          Min. Rp {formatRupiah(item.min_belanja || 0)}
                        </span>
                      </div>
                    </div>

                    {/* RINCIAN TOTAL DISEDIAKAN, TERPAKAI & SISA DISKON */}
                    <div className="grid grid-cols-3 gap-2 bg-white rounded-xl p-2.5 border border-gray-100 text-xs">
                      <div>
                        <span className="text-[9px] uppercase font-bold text-gray-400 block">
                          Total Disediakan
                        </span>
                        <strong className="text-gray-800">{totalDisediakan}x</strong>
                      </div>
                      <div>
                        <span className="text-[9px] uppercase font-bold text-gray-400 block">
                          Terpakai
                        </span>
                        <strong className="text-amber-600">{terpakai}x</strong>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] uppercase font-bold text-gray-400 block">
                          Sisa Diskon
                        </span>
                        <strong className={sisaDiskon > 0 ? 'text-[#01A684]' : 'text-rose-600'}>
                          {sisaDiskon}x
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1 border-t border-gray-100">
                      <span className="flex items-center gap-1">
                        <Calendar size={12} />
                        {item.tanggal_mulai || '-'} s/d {item.tanggal_selesai || 'Fleksibel'}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(item)}
                          className="p-1.5 rounded-lg text-gray-500 hover:text-[#01A684] hover:bg-emerald-50 bg-transparent border-0 cursor-pointer"
                          title="Edit Diskon"
                        >
                          <Settings2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDiscount(item.id)}
                          className="p-1.5 rounded-lg text-rose-400 hover:text-rose-600 hover:bg-rose-50 bg-transparent border-0 cursor-pointer"
                          title="Hapus Diskon"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-[#181b2b]">
                {editingId ? 'Edit Voucher Diskon' : 'Buat Voucher Diskon Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="bg-transparent border-0 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveDiscount} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Nama Promo</label>
                  <input
                    type="text"
                    value={formNama}
                    onChange={(e) => setFormNama(e.target.value)}
                    placeholder="Diskon akhir tahun"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Kode Voucher</label>
                  <input
                    type="text"
                    value={formKode}
                    onChange={(e) => setFormKode(e.target.value)}
                    placeholder="HEMAT10"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-mono font-bold outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Tipe Potongan</label>
                  <select
                    value={formTipe}
                    onChange={(e) => {
                      setFormTipe(e.target.value);
                      setFormNilai('');
                    }}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  >
                    <option value="nominal">Nominal (Rp)</option>
                    <option value="persen">Persentase (%)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Nilai ({formTipe === 'persen' ? '%' : 'Rp'})
                  </label>
                  <input
                    type="text"
                    value={formNilai}
                    onChange={(e) =>
                      setFormNilai(formTipe === 'persen' ? e.target.value : formatRupiah(e.target.value))
                    }
                    placeholder={formTipe === 'persen' ? '10' : '2.000'}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Total Disediakan
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formKuota}
                    onChange={(e) => setFormKuota(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Sudah Terpakai
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formTerpakai}
                    onChange={(e) => setFormTerpakai(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Min. Belanja
                  </label>
                  <input
                    type="text"
                    value={formMinBelanja}
                    onChange={(e) => setFormMinBelanja(formatRupiah(e.target.value))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-bold outline-none"
                  />
                </div>
              </div>

              <div className="bg-emerald-50/70 rounded-xl p-2.5 flex justify-between items-center text-xs">
                <span className="font-semibold text-gray-700">Sisa Diskon Tersedia untuk Kasir:</span>
                <strong className="text-[#01A684] font-black">
                  {Math.max(0, (parseInt(formKuota, 10) || 0) - (parseInt(formTerpakai, 10) || 0))}x
                </strong>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Tanggal Mulai</label>
                  <input
                    type="date"
                    value={formMulai}
                    onChange={(e) => setFormMulai(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Tanggal Selesai</label>
                  <input
                    type="date"
                    value={formSelesai}
                    onChange={(e) => setFormSelesai(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 font-semibold outline-none"
                  />
                </div>
              </div>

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
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-[#01A684] text-white font-bold border-0 cursor-pointer"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Voucher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <OwnerBottomNav />
    </div>
  );
}