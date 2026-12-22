import { notify } from '../notifications';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Zap,
  Wrench,
  Users,
  Award,
  Home,
  Wifi,
  Receipt,
  Save,
  Calculator,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';
import { isExpenseTransaction, isIncomeTransaction } from '../transactionUtils';

const formatDotsNumber = (val) => {
  if (val === undefined || val === null || val === '') return '';
  const digitsOnly = String(val).replace(/\D/g, '');
  if (!digitsOnly) return '';
  return Number(digitsOnly).toLocaleString('id-ID');
};

const parseDotsNumber = (val) => {
  if (val === undefined || val === null || val === '') return 0;
  const digitsOnly = String(val).replace(/\D/g, '');
  return digitsOnly ? parseInt(digitsOnly, 10) : 0;
};

const getPeriodStartDate = (periodType) => {
  const now = new Date();
  const mode = (periodType || 'bulanan').toLowerCase();
  if (mode === 'harian') {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  }
  if (mode === 'mingguan') {
    const day = now.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday, 0, 0, 0, 0);
  }
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
};

export default function OwnerEstimasiPengeluaran() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [totalGajiTim, setTotalGajiTim] = useState(0);
  const [totalSisaKomisi, setTotalSisaKomisi] = useState(0);
  const [omzetBulanIni, setOmzetBulanIni] = useState(0);
  const [staffBreakdown, setStaffBreakdown] = useState([]);

  const [listrikAir, setListrikAir] = useState('');
  const [sewaTempat, setSewaTempat] = useState('');
  const [internetWifi, setInternetWifi] = useState('');
  const [maintenance, setMaintenance] = useState('');
  const [lainnya, setLainnya] = useState('');
  const [catatan, setCatatan] = useState('');

  const getActiveOwnerId = async () => {
    const localId = localStorage.getItem('owner_id');
    if (localId && localId.trim() !== '') return localId;

    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();
    if (error) throw error;

    if (session?.user) {
      const metaOwner = session.user.user_metadata?.owner_id;
      if (metaOwner) {
        localStorage.setItem('owner_id', metaOwner);
        return metaOwner;
      }
      const { data: prof, error } = await supabase
        .from('profiles')
        .select('owner_id')
        .eq('id', session.user.id)
        .maybeSingle();

      if (error) throw error;
      if (prof?.owner_id) {
        localStorage.setItem('owner_id', prof.owner_id);
        return prof.owner_id;
      }
    }
    throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
  };

  useEffect(() => {
    const loadEstimateData = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const ownerId = await getActiveOwnerId();
        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const daysSinceMonday = now.getDay() === 0 ? 6 : now.getDay() - 1;
        const startOfWeek = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() - daysSinceMonday
        );
        const firstDay = monthStart.toISOString();
        const transactionStart =
          startOfWeek < monthStart ? startOfWeek.toISOString() : firstDay;

        const results = await Promise.all([
          supabase.from('profiles').select('*').eq('owner_id', ownerId),
          supabase
            .from('transactions')
            .select('id, total_pay, type, cashier_name, staff_helper, notes, created_at')
            .eq('owner_id', ownerId)
            .gte('created_at', transactionStart),
          supabase.from('commission_payouts').select('*').eq('owner_id', ownerId),
          supabase.from('monthly_expense_estimates').select('*').eq('owner_id', ownerId).maybeSingle(),
        ]);
        const queryError = results.find((result) => result.error)?.error;
        if (queryError) throw queryError;

        const [{ data: staffData }, { data: txData }, { data: payoutData }, { data: estData }] = results;

        const allTx = txData || [];
        const validSales = allTx.filter((transaction) => isIncomeTransaction(transaction));

        const totalRevenue = validSales
          .filter((transaction) => new Date(transaction.created_at) >= monthStart)
          .reduce(
            (sum, t) => sum + Number(t.total_pay ?? 0),
            0
          );
        setOmzetBulanIni(totalRevenue);

        let sumGaji = 0;
        let sumRemainingKomisi = 0;

        const breakdown = (staffData || []).map((st) => {
          const gaji =
            Number(st.gaji_pokok || 0) + Number(st.uang_makan || 0) + Number(st.tunjangan || 0);
          sumGaji += gaji;

          const sName = (st.full_name || st.username || st.nama_lengkap || '').trim().toLowerCase();
          const role = (st.role || 'kasir').toLowerCase();
          const periodStart = getPeriodStartDate(st.tipe_komisi || 'bulanan');

          const achieved = validSales
            .filter((t) => {
              const txDate = t.created_at ? new Date(t.created_at) : new Date();
              if (txDate < periodStart) return false;
              const cName = (t.cashier_name || '').trim().toLowerCase();
              const helperName = (t.staff_helper || '').trim().toLowerCase();
              if (role === 'owner' || role === 'admin') {
                return cName === sName || helperName === sName || !cName;
              }
              return (sName && cName === sName) || (sName && helperName === sName);
            })
            .reduce((s, t) => s + Number(t.total_pay ?? 0), 0);

          const berhakKomisi = st.berhak_komisi !== false;
          const target = Number(st.target_omzet || 200000);
          const rate = Number(st.komisi_persen ?? 2);
          const wajibTarget = st.wajib_target !== false;

          const grossKomisi =
            berhakKomisi && achieved > 0 && (!wajibTarget || achieved >= target)
              ? Math.round((achieved * rate) / 100)
              : 0;

          const paidFromPayouts = (payoutData || [])
            .filter((p) => {
              const paidAt = p.paid_at ? new Date(p.paid_at) : null;
              const isCurrentPeriod =
                paidAt &&
                !Number.isNaN(paidAt.getTime()) &&
                paidAt >= periodStart &&
                paidAt <= now;
              return (
                isCurrentPeriod &&
                (String(p.staff_id) === String(st.id) ||
                  (sName && (p.staff_name || '').trim().toLowerCase() === sName))
              );
            })
            .reduce((sum, p) => sum + Number(p.amount || 0), 0);

          const paidFromTx = allTx
            .filter((t) => {
              if (!isExpenseTransaction(t)) return false;
              const paidAt = t.created_at ? new Date(t.created_at) : null;
              if (
                !paidAt ||
                Number.isNaN(paidAt.getTime()) ||
                paidAt < periodStart ||
                paidAt > now
              ) {
                return false;
              }
              const notes = (t.notes || '').toLowerCase();
              return notes.includes('komisi') && sName && notes.includes(sName);
            })
            .reduce((sum, t) => sum + Number(t.total_pay ?? 0), 0);

          const sisaKomisi = Math.max(0, grossKomisi - Math.max(paidFromPayouts, paidFromTx));
          sumRemainingKomisi += sisaKomisi;

          return {
            id: st.id,
            nama: st.full_name || st.username || 'Staf',
            role: role.toUpperCase(),
            gaji,
            komisi: sisaKomisi,
          };
        });

        setTotalGajiTim(sumGaji);
        setTotalSisaKomisi(sumRemainingKomisi);
        setStaffBreakdown(breakdown);

        if (estData) {
          setListrikAir(estData.listrik_air ? formatDotsNumber(estData.listrik_air) : '');
          setSewaTempat(estData.sewa_tempat ? formatDotsNumber(estData.sewa_tempat) : '');
          setInternetWifi(estData.internet_wifi ? formatDotsNumber(estData.internet_wifi) : '');
          setMaintenance(estData.maintenance ? formatDotsNumber(estData.maintenance) : '');
          setLainnya(estData.lainnya ? formatDotsNumber(estData.lainnya) : '');
          setCatatan(estData.catatan || '');
        }
      } catch (err) {
        const message = err?.message || String(err);
        setLoadError(message);
        console.error('Gagal memuat estimasi pengeluaran:', message);
      } finally {
        setLoading(false);
      }
    };

    loadEstimateData();
  }, []);

  const numListrik = parseDotsNumber(listrikAir);
  const numSewa = parseDotsNumber(sewaTempat);
  const numWifi = parseDotsNumber(internetWifi);
  const numMaintenance = parseDotsNumber(maintenance);
  const numLainnya = parseDotsNumber(lainnya);

  const totalBiayaOperasionalTetap = numListrik + numSewa + numWifi + numMaintenance + numLainnya;
  const grandEstimasiPengeluaran = totalGajiTim + totalSisaKomisi + totalBiayaOperasionalTetap;
  const selisihTerhadapOmzet = omzetBulanIni - grandEstimasiPengeluaran;

  const handleSaveEstimate = async (e) => {
    e.preventDefault();
    if (loadError) {
      notify('Data estimasi belum berhasil dimuat. Muat ulang halaman sebelum menyimpan.');
      return;
    }
    setSaving(true);
    try {
      const ownerId = await getActiveOwnerId();
      const payload = {
        owner_id: ownerId,
        listrik_air: numListrik,
        sewa_tempat: numSewa,
        internet_wifi: numWifi,
        maintenance: numMaintenance,
        lainnya: numLainnya,
        catatan,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('monthly_expense_estimates')
        .upsert(payload, { onConflict: 'owner_id' });

      if (error) throw error;
      notify('Estimasi pengeluaran bulanan berhasil disimpan!');
    } catch (err) {
      notify('Gagal menyimpan estimasi pengeluaran: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/50 px-3 lg:px-10">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-5xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Estimasi Pengeluaran Bulanan
          </h1>
          <div className="w-9" />
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-5xl mx-auto flex flex-col gap-4 lg:gap-6">
        {loadError && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
          >
            <p className="font-bold">Gagal memuat data estimasi pengeluaran.</p>
            <p className="mt-1">{loadError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 font-bold underline"
            >
              Coba muat ulang
            </button>
          </div>
        )}
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-rose-900/80 text-white rounded-3xl p-5 lg:p-8 shadow-md flex flex-col gap-3">
          <span className="text-[10px] lg:text-xs font-bold text-rose-300 uppercase tracking-widest flex items-center gap-1.5">
            <Calculator size={13} /> PROYEKSI BEBAN OPERASIONAL / BULAN
          </span>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs text-slate-300">Total Estimasi Pengeluaran Bulanan</p>
              <h2 className="text-2xl lg:text-4xl font-black tracking-tight mt-0.5">
                Rp {formatDotsNumber(grandEstimasiPengeluaran) || '0'}
              </h2>
            </div>
            <div className="bg-white/10 rounded-2xl px-4 py-2.5 text-xs">
              <span className="text-slate-300 block text-[10px]">Target Break-Even (BEP) Omzet</span>
              <strong className="text-emerald-300 font-extrabold">
                Min. Rp {formatDotsNumber(grandEstimasiPengeluaran) || '0'} / bln
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px]">
            <div>
              <span className="text-slate-300 block text-[10px]">Gaji Tim</span>
              <strong>Rp {formatDotsNumber(totalGajiTim) || '0'}</strong>
            </div>
            <div>
              <span className="text-slate-300 block text-[10px]">Sisa Komisi</span>
              <strong className="text-amber-300">Rp {formatDotsNumber(totalSisaKomisi) || '0'}</strong>
            </div>
            <div className="text-right">
              <span className="text-slate-300 block text-[10px]">Listrik &amp; Maintenance</span>
              <strong className="text-rose-300">
                Rp {formatDotsNumber(totalBiayaOperasionalTetap) || '0'}
              </strong>
            </div>
          </div>
        </div>

        <section className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
            <div className="flex items-center gap-2">
              <Users size={16} className="text-[#01A684]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                1. Beban Gaji &amp; Sisa Komisi Tim (Otomatis)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => navigate('/owner/staf')}
              className="text-xs font-bold text-[#01A684] bg-transparent border-0 cursor-pointer hover:underline"
            >
              Atur Skema Staf &gt;
            </button>
          </div>

          {loading ? (
            <p className="text-xs text-gray-400 py-4 text-center">Menghitung gaji &amp; komisi...</p>
          ) : (
            <div className="space-y-2">
              {staffBreakdown.map((st) => (
                <div
                  key={st.id}
                  className="bg-gray-50 rounded-2xl p-3 flex items-center justify-between text-xs border border-gray-100"
                >
                  <div>
                    <span className="font-bold text-[#181b2b]">{st.nama}</span>
                    <span className="ml-2 text-[9px] font-bold px-2 py-0.5 rounded bg-white text-gray-600 border border-gray-200">
                      {st.role}
                    </span>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Gaji: Rp {formatDotsNumber(st.gaji) || '0'} + Komisi: Rp{' '}
                      {formatDotsNumber(st.komisi) || '0'}
                    </p>
                  </div>
                  <span className="font-extrabold text-[#181b2b]">
                    Rp {formatDotsNumber(st.gaji + st.komisi) || '0'}
                  </span>
                </div>
              ))}

              <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-3 flex justify-between items-center text-xs">
                <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <Award size={14} className="text-[#01A684]" /> Subtotal Gaji + Sisa Komisi
                </span>
                <span className="font-black text-[#01A684]">
                  Rp {formatDotsNumber(totalGajiTim + totalSisaKomisi) || '0'}
                </span>
              </div>
            </div>
          )}
        </section>

        <form
          onSubmit={handleSaveEstimate}
          className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4"
        >
          <div className="border-b border-gray-100 pb-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">
              2. Biaya Listrik, Maintenance &amp; Operasional Rutin
            </h3>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Format ribuan otomatis menggunakan titik (contoh: 1.000.590).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Zap size={13} className="text-amber-500" /> Biaya Listrik &amp; Air (Rp / bulan)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={listrikAir}
                onChange={(e) => setListrikAir(formatDotsNumber(e.target.value))}
                placeholder="1.000.590"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Wrench size={13} className="text-rose-500" /> Biaya Maintenance &amp; Perawatan (Rp / bulan)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={maintenance}
                onChange={(e) => setMaintenance(formatDotsNumber(e.target.value))}
                placeholder="500.000"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Home size={13} className="text-indigo-500" /> Sewa Tempat / Lapak (Rp / bulan)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={sewaTempat}
                onChange={(e) => setSewaTempat(formatDotsNumber(e.target.value))}
                placeholder="2.000.000"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Wifi size={13} className="text-sky-500" /> Internet / WiFi &amp; Kuota (Rp / bulan)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={internetWifi}
                onChange={(e) => setInternetWifi(formatDotsNumber(e.target.value))}
                placeholder="300.000"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Receipt size={13} className="text-gray-500" /> Biaya Lainnya (Kebersihan, Keamanan, dll.)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={lainnya}
                onChange={(e) => setLainnya(formatDotsNumber(e.target.value))}
                placeholder="250.000"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-gray-700 block mb-1">
                Catatan Rincian Pengeluaran (Opsional)
              </label>
              <input
                type="text"
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Cth: Servis peralatan, token listrik, kebersihan..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs outline-none focus:border-[#01A684]"
              />
            </div>
          </div>

          <div className="bg-gray-50 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs border border-gray-200">
            <div>
              <span className="text-gray-500 block">Status Omzet Bulan Ini vs Estimasi Beban:</span>
              <strong className={selisihTerhadapOmzet >= 0 ? 'text-[#01A684]' : 'text-rose-600'}>
                {selisihTerhadapOmzet >= 0
                  ? `Surplus +Rp ${formatDotsNumber(selisihTerhadapOmzet) || '0'}`
                  : `Kurang Rp ${formatDotsNumber(Math.abs(selisihTerhadapOmzet)) || '0'} lagi untuk menutup beban bulanan`}
              </strong>
            </div>

            <button
              type="submit"
              disabled={saving || loading || Boolean(loadError)}
              className="px-5 py-3 rounded-xl bg-[#01A684] hover:opacity-95 text-white font-bold text-xs border-0 cursor-pointer flex items-center justify-center gap-2 shrink-0"
            >
              <Save size={15} />
              <span>{saving ? 'Menyimpan...' : 'Simpan Estimasi Bulanan'}</span>
            </button>
          </div>
        </form>
      </main>

      <OwnerBottomNav />
    </div>
  );
}