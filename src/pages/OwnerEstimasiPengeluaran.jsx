import React, { useState, useEffect } from 'react';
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

const formatRupiah = (val) => {
  if (val === undefined || val === null || val === '') return '';
  const num = Math.round(Number(val));
  if (isNaN(num)) return '';
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const parseRupiah = (str) => {
  if (!str) return 0;
  return parseInt(str.toString().replace(/\./g, ''), 10) || 0;
};

export default function OwnerEstimasiPengeluaran() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Otomatis dari database staf & transaksi
  const [totalGajiTim, setTotalGajiTim] = useState(0);
  const [totalKomisiBulanIni, setTotalKomisiBulanIni] = useState(0);
  const [omzetBulanIni, setOmzetBulanIni] = useState(0);
  const [staffBreakdown, setStaffBreakdown] = useState([]);

  // Komponen biaya tetap & maintenance bulanan
  const [listrikAir, setListrikAir] = useState('0');
  const [sewaTempat, setSewaTempat] = useState('0');
  const [internetWifi, setInternetWifi] = useState('0');
  const [maintenance, setMaintenance] = useState('0');
  const [lainnya, setLainnya] = useState('0');
  const [catatan, setCatatan] = useState('');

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
    const loadEstimateData = async () => {
      setLoading(true);
      try {
        const ownerId = await getActiveOwnerId();
        const now = new Date();
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

        const [{ data: staffData }, { data: txData }, { data: estData }] = await Promise.all([
          supabase.from('profiles').select('*').eq('owner_id', ownerId),
          supabase.from('transactions').select('*').eq('owner_id', ownerId).gte('created_at', firstDay),
          supabase.from('monthly_expense_estimates').select('*').eq('owner_id', ownerId).maybeSingle(),
        ]);

        const validSales = (txData || []).filter(
          (t) => (t.type || 'Masuk').toLowerCase() !== 'keluar'
        );
        const totalRevenue = validSales.reduce(
          (sum, t) => sum + Number(t.total_amount ?? t.total_pay ?? 0),
          0
        );
        setOmzetBulanIni(totalRevenue);

        let sumGaji = 0;
        let sumKomisi = 0;
        const breakdown = (staffData || []).map((st) => {
          const gaji =
            Number(st.gaji_pokok || 0) + Number(st.uang_makan || 0) + Number(st.tunjangan || 0);
          sumGaji += gaji;

          const sName = (st.full_name || st.username || '').trim().toLowerCase();
          const role = (st.role || 'kasir').toLowerCase();
          const achieved = validSales
            .filter((t) => {
              if (role === 'owner' || role === 'admin') return true;
              return (
                (t.cashier_name || '').trim().toLowerCase() === sName ||
                (t.staff_helper || '').trim().toLowerCase() === sName
              );
            })
            .reduce((s, t) => s + Number(t.total_amount ?? t.total_pay ?? 0), 0);

          const target = Number(st.target_omzet || 5000000);
          const rate = Number(st.komisi_persen ?? 2);
          const wajibTarget = st.wajib_target !== false;
          const komisi =
            achieved > 0 && (!wajibTarget || achieved >= target)
              ? Math.round((achieved * rate) / 100)
              : 0;

          sumKomisi += komisi;

          return {
            id: st.id,
            nama: st.full_name || st.username || 'Staf',
            role: role.toUpperCase(),
            gaji,
            komisi,
          };
        });

        setTotalGajiTim(sumGaji);
        setTotalKomisiBulanIni(sumKomisi);
        setStaffBreakdown(breakdown);

        if (estData) {
          setListrikAir(formatRupiah(estData.listrik_air || 0));
          setSewaTempat(formatRupiah(estData.sewa_tempat || 0));
          setInternetWifi(formatRupiah(estData.internet_wifi || 0));
          setMaintenance(formatRupiah(estData.maintenance || 0));
          setLainnya(formatRupiah(estData.lainnya || 0));
          setCatatan(estData.catatan || '');
        }
      } catch (err) {
        console.error('Gagal memuat estimasi pengeluaran:', err.message);
      } finally {
        setLoading(false);
      }
    };

    loadEstimateData();
  }, []);

  const numListrik = parseRupiah(listrikAir);
  const numSewa = parseRupiah(sewaTempat);
  const numWifi = parseRupiah(internetWifi);
  const numMaintenance = parseRupiah(maintenance);
  const numLainnya = parseRupiah(lainnya);

  const totalBiayaOperasionalTetap = numListrik + numSewa + numWifi + numMaintenance + numLainnya;
  const grandEstimasiPengeluaran = totalGajiTim + totalKomisiBulanIni + totalBiayaOperasionalTetap;
  const selisihTerhadapOmzet = omzetBulanIni - grandEstimasiPengeluaran;

  const handleSaveEstimate = async (e) => {
    e.preventDefault();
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
      alert('Estimasi pengeluaran bulanan berhasil disimpan & disinkronkan ke Dashboard!');
    } catch (err) {
      alert('Gagal menyimpan estimasi pengeluaran: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased">
      {/* HEADER */}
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

      {/* MAIN */}
      <main className="p-3 lg:p-8 max-w-5xl mx-auto flex flex-col gap-4 lg:gap-6">
        {/* RINGKASAN TOTAL ESTIMASI PENGELUARAN */}
        <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-rose-900/80 text-white rounded-3xl p-5 lg:p-8 shadow-md flex flex-col gap-3">
          <span className="text-[10px] lg:text-xs font-bold text-rose-300 uppercase tracking-widest flex items-center gap-1.5">
            <Calculator size={13} /> PROYEKSI BEBAN OPERASIONAL / BULAN
          </span>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs text-slate-300">Total Estimasi Pengeluaran Bulanan</p>
              <h2 className="text-2xl lg:text-4xl font-black tracking-tight mt-0.5">
                Rp {formatRupiah(grandEstimasiPengeluaran)}
              </h2>
            </div>
            <div className="bg-white/10 rounded-2xl px-4 py-2.5 text-xs">
              <span className="text-slate-300 block text-[10px]">Target Break-Even (BEP) Omzet</span>
              <strong className="text-emerald-300 font-extrabold">
                Min. Rp {formatRupiah(grandEstimasiPengeluaran)} / bln
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px]">
            <div>
              <span className="text-slate-300 block text-[10px]">Gaji Tim</span>
              <strong>Rp {formatRupiah(totalGajiTim)}</strong>
            </div>
            <div>
              <span className="text-slate-300 block text-[10px]">Komisi Bulan Ini</span>
              <strong className="text-amber-300">Rp {formatRupiah(totalKomisiBulanIni)}</strong>
            </div>
            <div className="text-right">
              <span className="text-slate-300 block text-[10px]">Listrik &amp; Maintenance</span>
              <strong className="text-rose-300">Rp {formatRupiah(totalBiayaOperasionalTetap)}</strong>
            </div>
          </div>
        </div>

        {/* SECTION 1: RINCIAN GAJI & KOMISI TIM (OTOMATIS) */}
        <section className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
            <div className="flex items-center gap-2">
              <Users size={16} className="text-[#01A684]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                1. Beban Gaji &amp; Komisi Tim (Otomatis)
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
                      Gaji: Rp {formatRupiah(st.gaji)} + Komisi: Rp {formatRupiah(st.komisi)}
                    </p>
                  </div>
                  <span className="font-extrabold text-[#181b2b]">
                    Rp {formatRupiah(st.gaji + st.komisi)}
                  </span>
                </div>
              ))}

              <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-3 flex justify-between items-center text-xs">
                <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <Award size={14} className="text-[#01A684]" /> Subtotal Gaji + Komisi Bulan Ini
                </span>
                <span className="font-black text-[#01A684]">
                  Rp {formatRupiah(totalGajiTim + totalKomisiBulanIni)}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* SECTION 2: INPUT BIAYA LISTRIK, MAINTENANCE & OPERASIONAL LAINNYA */}
        <form
          onSubmit={handleSaveEstimate}
          className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4"
        >
          <div className="border-b border-gray-100 pb-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#181b2b]">
              2. Biaya Listrik, Maintenance &amp; Operasional Rutin
            </h3>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Masukkan estimasi tagihan bulanan tetap di luar pembelian bahan baku harian.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Zap size={13} className="text-amber-500" /> Biaya Listrik &amp; Air (Rp / bulan)
              </label>
              <input
                type="text"
                value={listrikAir}
                onChange={(e) => setListrikAir(formatRupiah(e.target.value))}
                placeholder="Cth: 750.000"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Wrench size={13} className="text-rose-500" /> Biaya Maintenance &amp; Perawatan Alat (Rp / bulan)
              </label>
              <input
                type="text"
                value={maintenance}
                onChange={(e) => setMaintenance(formatRupiah(e.target.value))}
                placeholder="Cth: 500.000"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Home size={13} className="text-indigo-500" /> Sewa Tempat / Lapak (Rp / bulan)
              </label>
              <input
                type="text"
                value={sewaTempat}
                onChange={(e) => setSewaTempat(formatRupiah(e.target.value))}
                placeholder="Cth: 2.000.000"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Wifi size={13} className="text-sky-500" /> Internet / WiFi &amp; Kuota Kasir (Rp / bulan)
              </label>
              <input
                type="text"
                value={internetWifi}
                onChange={(e) => setInternetWifi(formatRupiah(e.target.value))}
                placeholder="Cth: 300.000"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5 mb-1">
                <Receipt size={13} className="text-gray-500" /> Biaya Operasional Lainnya (Kebersihan, Keamanan, dll.)
              </label>
              <input
                type="text"
                value={lainnya}
                onChange={(e) => setLainnya(formatRupiah(e.target.value))}
                placeholder="Cth: 250.000"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 font-bold outline-none focus:border-[#01A684]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-gray-700 block mb-1">
                Catatan Rincian Maintenance / Pengeluaran (Opsional)
              </label>
              <input
                type="text"
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Cth: Servis mesin espresso, ganti filter air, token listrik..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs outline-none focus:border-[#01A684]"
              />
            </div>
          </div>

          <div className="bg-gray-50 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs border border-gray-200">
            <div>
              <span className="text-gray-500 block">Status Omzet Bulan Ini vs Estimasi Beban:</span>
              <strong className={selisihTerhadapOmzet >= 0 ? 'text-[#01A684]' : 'text-rose-600'}>
                {selisihTerhadapOmzet >= 0
                  ? `Surplus +Rp ${formatRupiah(selisihTerhadapOmzet)}`
                  : `Kurang Rp ${formatRupiah(Math.abs(selisihTerhadapOmzet))} lagi untuk menutup beban bulanan`}
              </strong>
            </div>

            <button
              type="submit"
              disabled={saving}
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