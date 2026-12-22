import { notify } from '../notifications';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Store,
  Receipt,
  Download,
  FileSpreadsheet,
  FileText,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Building2,
  User,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import OwnerBottomNav from './OwnerBottomNav';
import { isIncomeTransaction } from '../transactionUtils';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function OwnerPajak() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [taxOwnerUuid, setTaxOwnerUuid] = useState('');
  const [totalOmzetTahunan, setTotalOmzetTahunan] = useState(0);

  const [tipePemilik, setTipePemilik] = useState('pribadi');
  const [sudahPunyaNpwpd, setSudahPunyaNpwpd] = useState(false);
  const [nomorNpwpd, setNomorNpwpd] = useState('');
  const [potongPajakDiStruk, setPotongPajakDiStruk] = useState(false);
  const [showWarningModal, setShowWarningModal] = useState(false);

  const getTxOwnerId = async () => {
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
      return session.user.id;
    }

    throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
  };

  const resolveTaxOwnerUuid = async () => {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();
    if (error) throw error;

    if (session?.user?.id && UUID_REGEX.test(session.user.id)) {
      return session.user.id;
    }

    const localId = localStorage.getItem('owner_id');
    if (localId && UUID_REGEX.test(localId)) {
      return localId;
    }

    return '';
  };

  useEffect(() => {
    const fetchTaxData = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const currentTxOwnerId = await getTxOwnerId();
        const currentTaxUuid = await resolveTaxOwnerUuid();
        setTaxOwnerUuid(currentTaxUuid);

        const startOfYear = new Date(new Date().getFullYear(), 0, 1).toISOString();
        const { data: txData, error: txError } = await supabase
          .from('transactions')
          .select('total_pay, type, created_at')
          .eq('owner_id', currentTxOwnerId)
          .gte('created_at', startOfYear);

        if (txError) throw txError;
        const sumOmzet = (txData || []).reduce(
          (acc, curr) =>
            isIncomeTransaction(curr) ? acc + (Number(curr.total_pay) || 0) : acc,
          0
        );
        setTotalOmzetTahunan(sumOmzet);

        if (currentTaxUuid) {
          const { data: taxSettings, error: taxError } = await supabase
            .from('store_tax_settings')
            .select('business_type, has_npwpd, npwpd_number, auto_tax_active')
            .eq('owner_id', currentTaxUuid)
            .maybeSingle();

          if (taxError) throw taxError;
          if (taxSettings) {
            setTipePemilik(taxSettings.business_type || 'pribadi');
            setSudahPunyaNpwpd(Boolean(taxSettings.has_npwpd));
            setNomorNpwpd(taxSettings.npwpd_number || '');
            setPotongPajakDiStruk(Boolean(taxSettings.auto_tax_active));
          }
        } else {
          throw new Error('ID owner belum siap untuk memuat pengaturan pajak.');
        }
      } catch (err) {
        const message = err?.message || String(err);
        setLoadError(message);
        console.error('Gagal memuat data pajak:', message);
      } finally {
        setLoading(false);
      }
    };

    fetchTaxData();
  }, []);

  const thresholdOmzetPajak = 360000000;
  const memenuhiSyaratPajak = totalOmzetTahunan >= thresholdOmzetPajak;

  const handleTogglePajakStruk = (checked) => {
    if (loadError) {
      notify('Data omzet/pajak belum berhasil dimuat. Coba muat ulang sebelum mengubah pengaturan.');
      return;
    }
    if (checked && !memenuhiSyaratPajak) {
      notify(
        `Omzet tahunan Anda belum mencapai batas minimum wajib pungut pajak daerah (Rp ${thresholdOmzetPajak.toLocaleString('id-ID')}).`
      );
      return;
    }
    if (checked && !sudahPunyaNpwpd) {
      setShowWarningModal(true);
    } else {
      setPotongPajakDiStruk(checked);
    }
  };

  const handleSaveSettings = async () => {
    if (loadError) {
      notify('Data pengaturan pajak belum berhasil dimuat. Coba muat ulang sebelum menyimpan.');
      return;
    }
    try {
      const targetUuid = taxOwnerUuid || (await resolveTaxOwnerUuid());
      if (!targetUuid) {
        notify('Pengaturan pajak di database membutuhkan sesi login akun dengan UUID valid.');
        return;
      }

      const { error } = await supabase
        .from('store_tax_settings')
        .upsert(
          {
            owner_id: targetUuid,
            business_type: tipePemilik,
            has_npwpd: sudahPunyaNpwpd,
            npwpd_number: nomorNpwpd,
            auto_tax_active: potongPajakDiStruk,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'owner_id' }
        );

      if (error) throw error;
      notify('Pengaturan pajak berhasil disimpan dan disinkronkan ke Supabase!');
    } catch (err) {
      console.error('Gagal menyimpan pengaturan:', err.message);
      notify('Terjadi kesalahan saat menyimpan pengaturan pajak.');
    }
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-36 lg:pb-12 font-sans antialiased relative">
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
            Pajak &amp; Kepatuhan Usaha
          </h1>

          <div className="w-8 h-8 shrink-0" />
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-md md:max-w-3xl lg:max-w-7xl mx-auto flex flex-col lg:grid lg:grid-cols-12 gap-3 lg:gap-6 items-start">
        {loadError && (
          <div
            role="alert"
            className="lg:col-span-12 w-full rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
          >
            <p className="font-bold">Gagal memuat data pajak dan omzet.</p>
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
        <div className="lg:col-span-7 flex flex-col gap-3 lg:gap-5 w-full">
          <div className="bg-gradient-to-br from-[#181b2b] via-[#23273a] to-[#01a684]/80 text-white rounded-2xl lg:rounded-3xl p-4 lg:p-7 shadow-md relative overflow-hidden flex flex-col justify-between">
            <div className="relative z-10 w-full">
              <span className="text-[9px] lg:text-xs font-bold text-slate-300 uppercase tracking-widest flex items-center gap-1.5">
                <ShieldCheck size={12} className="text-[#01a684]" /> VALIDASI OMZET REAL-TIME ({new Date().getFullYear()})
              </span>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mt-2">
                <div>
                  <p className="text-[10px] lg:text-xs text-slate-300">Akumulasi Omzet Toko Anda:</p>
                  <h2 className="text-xl lg:text-2xl font-black tracking-tight tabular-nums mt-0.5">
                    {loading ? 'Memuat...' : `Rp ${totalOmzetTahunan.toLocaleString('id-ID')}`}
                  </h2>
                </div>
                <div
                  className={`px-3 py-1.5 rounded-xl text-[10px] lg:text-xs font-bold border flex items-center gap-1.5 ${
                    memenuhiSyaratPajak
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-amber-500/20 border-amber-400 text-amber-200'
                  }`}
                >
                  {memenuhiSyaratPajak ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                  <span>{memenuhiSyaratPajak ? 'Memenuhi Syarat Wajib Pajak' : 'Belum Wajib Pajak'}</span>
                </div>
              </div>
            </div>
          </div>

          <section className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white/90 p-4 lg:p-5 shadow-xs flex flex-col gap-3">
            <div className="flex items-center gap-2.5 border-b border-[#E9EBED]/60 pb-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-[#01a684] flex items-center justify-center shrink-0">
                <Store size={16} />
              </div>
              <div>
                <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                  1. Pajak Penghasilan Toko (PPh Final)
                </h3>
                <p className="text-[9px] lg:text-[10px] text-[#86899B]">Beban pajak resmi PPh 0,5% UMKM</p>
              </div>
            </div>

            <div className="flex flex-col gap-2 text-xs">
              <label className="font-bold text-[#181b2b]">Bentuk Badan Usaha:</label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTipePemilik('pribadi')}
                  className={`p-3 rounded-2xl border text-left flex flex-col gap-1 transition-all cursor-pointer bg-white ${
                    tipePemilik === 'pribadi'
                      ? 'border-[#01a684] bg-emerald-50/50 text-[#181b2b] shadow-2xs'
                      : 'border-[#E9EBED] text-[#86899B]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <User size={13} className={tipePemilik === 'pribadi' ? 'text-[#01a684]' : ''} />
                    Perorangan
                  </div>
                  <p className="text-[9px] leading-tight text-[#86899B]">Fasilitas bebas s.d. Rp500 Juta</p>
                </button>

                <button
                  type="button"
                  onClick={() => setTipePemilik('badan')}
                  className={`p-3 rounded-2xl border text-left flex flex-col gap-1 transition-all cursor-pointer bg-white ${
                    tipePemilik === 'badan'
                      ? 'border-[#01a684] bg-emerald-50/50 text-[#181b2b] shadow-2xs'
                      : 'border-[#E9EBED] text-[#86899B]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <Building2 size={13} className={tipePemilik === 'badan' ? 'text-[#01a684]' : ''} />
                    PT / CV
                  </div>
                  <p className="text-[9px] leading-tight text-[#86899B]">Tarif tetap 0,5% dari omzet</p>
                </button>
              </div>
            </div>

            <div className="p-3.5 bg-[#F1F2F6]/80 border border-[#E9EBED]/60 rounded-2xl flex flex-col gap-1 text-xs">
              {tipePemilik === 'pribadi' ? (
                <>
                  <div className="flex items-center gap-1.5 font-bold text-[#01a684] text-[11px]">
                    <CheckCircle2 size={14} /> Status PPh Perorangan
                  </div>
                  <p className="text-[10px] text-[#86899B] leading-relaxed">
                    {totalOmzetTahunan <= 500000000 ? (
                      <span>
                        Omzet Anda saat ini <b>belum melewati Rp500 Juta</b>. Anda dibebaskan dari
                        pemotongan PPh Final UMKM (Rp 0).
                      </span>
                    ) : (
                      <span>
                        Omzet Anda telah melewati Rp500 Juta. Kelebihan omzet dikenakan PPh Final 0,5%.
                      </span>
                    )}
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 font-bold text-amber-600 text-[11px]">
                    <HelpCircle size={14} /> Status PPh Badan PT/CV
                  </div>
                  <p className="text-[10px] text-[#86899B] leading-relaxed">
                    Wajib menyetorkan <b>0.5% dari total omzet bulanan</b> tanpa batasan threshold
                    perorangan.
                  </p>
                </>
              )}
            </div>
          </section>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-3 lg:gap-5 w-full">
          <section className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white/90 p-4 lg:p-5 shadow-xs flex flex-col gap-3">
            <div className="flex items-center gap-2.5 border-b border-[#E9EBED]/60 pb-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                <Receipt size={16} />
              </div>
              <div>
                <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                  2. Pajak Restoran / Pembeli (10%)
                </h3>
                <p className="text-[9px] lg:text-[10px] text-[#86899B]">Otomatis di kasir berdasarkan omzet</p>
              </div>
            </div>

            {!memenuhiSyaratPajak && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2 text-[10px] text-amber-800">
                <Lock size={15} className="shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Fitur pungut pajak 10% dikunci otomatis karena omzet tahunan belum mencapai ambang
                  batas wajib pajak daerah (Rp 360 Juta).
                </p>
              </div>
            )}

            <div className="flex flex-col gap-1.5 text-xs">
              <label className="font-bold text-[#181b2b]">Status Pendaftaran NPWPD:</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!memenuhiSyaratPajak}
                  onClick={() => setSudahPunyaNpwpd(true)}
                  className={`py-2 rounded-xl font-bold text-xs border text-center transition-all cursor-pointer ${
                    sudahPunyaNpwpd
                      ? 'bg-[#01a684] text-white border-[#01a684]'
                      : 'bg-white text-[#86899B] border-[#E9EBED]'
                  } ${!memenuhiSyaratPajak ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  Sudah Ada NPWPD
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSudahPunyaNpwpd(false);
                    setPotongPajakDiStruk(false);
                  }}
                  className={`py-2 rounded-xl font-bold text-xs border text-center transition-all cursor-pointer ${
                    !sudahPunyaNpwpd
                      ? 'bg-[#181b2b] text-white border-[#181b2b]'
                      : 'bg-white text-[#86899B] border-[#E9EBED]'
                  }`}
                >
                  Belum Terdaftar
                </button>
              </div>
            </div>

            {sudahPunyaNpwpd && (
              <div className="flex flex-col gap-1 text-xs">
                <label className="font-bold text-[#181b2b]">Nomor NPWPD Toko:</label>
                <input
                  type="text"
                  value={nomorNpwpd}
                  onChange={(e) => setNomorNpwpd(e.target.value)}
                  placeholder="Contoh: 12.345.678.9-012.000"
                  className="w-full bg-[#F1F2F6] border border-[#E9EBED] rounded-xl py-2 px-3 text-xs font-bold outline-none focus:ring-2 focus:ring-[#01a684]"
                />
              </div>
            )}

            <div className="p-3 bg-[#F1F2F6]/80 rounded-2xl flex items-center justify-between border border-[#E9EBED]/50">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-bold text-[#181b2b]">Aktifkan Pajak 10% di Kasir</span>
                <span className="text-[9px] text-[#86899B]">Sesuai validasi omzet &amp; izin</span>
              </div>
              <input
                type="checkbox"
                disabled={!memenuhiSyaratPajak}
                checked={potongPajakDiStruk}
                onChange={(e) => handleTogglePajakStruk(e.target.checked)}
                className="w-4 h-4 accent-[#01a684] cursor-pointer disabled:cursor-not-allowed"
              />
            </div>
          </section>

          <section className="bg-white/80 backdrop-blur-md rounded-2xl lg:rounded-3xl border border-white/90 p-4 lg:p-5 shadow-xs flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-[#01a684] flex items-center justify-center shrink-0">
                <Download size={16} />
              </div>
              <div>
                <h3 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-[#181b2b]">
                  Unduh Laporan Siap Lapor
                </h3>
                <p className="text-[9px] lg:text-[10px] text-[#86899B]">Rekap bulanan untuk pajak</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => notify('Mengunduh Laporan Excel Pajak...')}
                className="p-2.5 border border-[#E9EBED] rounded-xl flex items-center gap-2 hover:bg-slate-50 cursor-pointer text-left transition-all bg-white"
              >
                <FileSpreadsheet size={16} className="text-emerald-600 shrink-0" />
                <div>
                  <p className="text-[11px] font-bold text-[#181b2b]">Excel</p>
                  <p className="text-[8px] text-[#86899B]">.XLSX</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => notify('Mengunduh Laporan PDF Pajak...')}
                className="p-2.5 border border-[#E9EBED] rounded-xl flex items-center gap-2 hover:bg-slate-50 cursor-pointer text-left transition-all bg-white"
              >
                <FileText size={16} className="text-red-500 shrink-0" />
                <div>
                  <p className="text-[11px] font-bold text-[#181b2b]">PDF</p>
                  <p className="text-[8px] text-[#86899B]">Ringkasan</p>
                </div>
              </button>
            </div>
          </section>

          <button
            type="button"
            onClick={handleSaveSettings}
            className="w-full bg-[#01a684] text-white font-bold py-3 rounded-xl shadow-xs hover:opacity-90 transition-all cursor-pointer text-xs border-0"
          >
            Simpan Pengaturan Kepatuhan Pajak
          </button>
        </div>
      </main>

      {showWarningModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-xs w-full shadow-2xl flex flex-col gap-3 border border-red-100 text-xs">
            <div className="flex items-center gap-2 text-red-600">
              <AlertTriangle size={18} />
              <h3 className="font-bold text-xs uppercase tracking-wider">Peringatan Izin</h3>
            </div>
            <p className="text-[11px] text-[#86899B] leading-relaxed">
              Memungut pajak tanpa mendaftarkan izin NPWPD resmi ke dinas terkait menyalahi aturan
              perpajakan daerah.
            </p>
            <div className="flex justify-end gap-2 mt-1">
              <button
                type="button"
                onClick={() => {
                  setSudahPunyaNpwpd(true);
                  setPotongPajakDiStruk(true);
                  setShowWarningModal(false);
                }}
                className="px-3 py-1.5 border border-[#E9EBED] text-[#181b2b] text-[10px] font-bold rounded-xl cursor-pointer bg-transparent"
              >
                Sudah Punya
              </button>
              <button
                type="button"
                onClick={() => {
                  setPotongPajakDiStruk(false);
                  setShowWarningModal(false);
                }}
                className="px-3 py-1.5 bg-red-500 text-white text-[10px] font-bold rounded-xl cursor-pointer shadow-xs border-0"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      <OwnerBottomNav />
    </div>
  );
}
