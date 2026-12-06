import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Users,
  Percent,
  Target,
  UserSquare2,
  Save,
  CheckCircle2,
  RefreshCw,
  Edit3,
  X,
} from 'lucide-react';
import OwnerBottomNav from './OwnerBottomNav';
import { supabase } from '../supabaseClient';

const ALL_ROLES = ['ADMIN', 'KASIR', 'OWNER'];

const formatRupiah = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return Math.round(num).toLocaleString('id-ID');
};

export default function OwnerStaf() {
  const navigate = useNavigate();
  const editSectionRef = useRef(null);

  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });

  // Pengaturan hak komisi per role (bisa di-uncheck dan disimpan)
  const [roleCommissionEligibility, setRoleCommissionEligibility] = useState({
    ADMIN: true,
    KASIR: true,
    OWNER: false,
  });

  // Form edit komisi, target & biodata staf terpilih
  const [selectedStaffId, setSelectedStaffId] = useState(null);
  const [formData, setFormData] = useState({
    full_name: '',
    role: 'KASIR',
    nik: '',
    phone: '',
    address: '',
    emergency_contact: '',
    commission_eligible: true,
    commission_period: 'Bulanan',
    commission_rate: 5,
    sales_target: 0,
  });

  const getActiveOwnerId = async () => {
    const localId = localStorage.getItem('owner_id');
    if (localId && localId.trim() !== '') return localId.trim();

    try {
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
    } catch {
      // Fallback
    }
    return 'toko_123';
  };

  const loadStaffData = useCallback(async () => {
    setLoading(true);
    setStatusMsg({ type: '', text: '' });
    try {
      const ownerId = await getActiveOwnerId();

      // Muat preferensi hak komisi per role dari localStorage terlebih dahulu agar tidak ter-reset paksa
      const savedRolePref = localStorage.getItem(`role_commission_pref_${ownerId}`);
      let parsedRolePref = { ADMIN: true, KASIR: true, OWNER: false };
      if (savedRolePref) {
        try {
          parsedRolePref = { ...parsedRolePref, ...JSON.parse(savedRolePref) };
        } catch {
          // Abaikan
        }
      }
      setRoleCommissionEligibility(parsedRolePref);

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('owner_id', ownerId)
        .order('full_name', { ascending: true });

      if (error) throw error;

      const list = Array.isArray(data) ? data : [];
      setStaffList(list);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Gagal memuat data staf: ${err?.message || 'Terjadi kesalahan'}`,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaffData();
  }, [loadStaffData]);

  // Toggle hak komisi per role (mengizinkan uncheck & menyimpan tanpa dipaksa ke true lagi)
  const handleToggleRoleEligibility = (roleKey) => {
    const upperRole = String(roleKey || '').toUpperCase();
    setRoleCommissionEligibility((prev) => {
      const nextVal = !Boolean(prev[upperRole]);
      return {
        ...prev,
        [upperRole]: nextVal,
      };
    });
  };

  // Simpan aturan hak komisi per role ke localStorage & sinkronkan ke staf dengan role tersebut
  const handleSaveRoleEligibility = async () => {
    setSaving(true);
    setStatusMsg({ type: '', text: '' });
    try {
      const ownerId = await getActiveOwnerId();
      const cleanPref = {
        ADMIN: Boolean(roleCommissionEligibility.ADMIN),
        KASIR: Boolean(roleCommissionEligibility.KASIR),
        OWNER: Boolean(roleCommissionEligibility.OWNER),
      };

      localStorage.setItem(`role_commission_pref_${ownerId}`, JSON.stringify(cleanPref));

      // Sinkronkan ke profil staf di Supabase jika kolom commission_eligible tersedia
      for (const st of staffList) {
        const stRole = String(st?.role || 'KASIR').toUpperCase();
        const eligibleForRole = Object.prototype.hasOwnProperty.call(cleanPref, stRole)
          ? cleanPref[stRole]
          : true;

        try {
          await supabase
            .from('profiles')
            .update({ commission_eligible: eligibleForRole })
            .eq('id', st.id);
        } catch {
          // Abaikan jika kolom belum ada di schema
        }
      }

      if (selectedStaffId) {
        const currentRole = String(formData.role || 'KASIR').toUpperCase();
        if (Object.prototype.hasOwnProperty.call(cleanPref, currentRole)) {
          setFormData((prev) => ({
            ...prev,
            commission_eligible: cleanPref[currentRole],
          }));
        }
      }

      setStatusMsg({
        type: 'success',
        text: 'Hak komisi per role berhasil disimpan sesuai pilihan ceklis.',
      });
      await loadStaffData();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Gagal menyimpan hak komisi role: ${err?.message || 'Terjadi kesalahan'}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSelectStaff = (st) => {
    const roleUpper = String(st?.role || 'KASIR').toUpperCase();
    const fallbackEligible =
      typeof st?.commission_eligible === 'boolean'
        ? st.commission_eligible
        : Boolean(roleCommissionEligibility[roleUpper] ?? true);

    setSelectedStaffId(st.id);
    setFormData({
      full_name: st.full_name || st.username || '',
      role: roleUpper,
      nik: st.nik || '',
      phone: st.phone || st.no_hp || '',
      address: st.address || st.alamat || '',
      emergency_contact: st.emergency_contact || st.kontak_darurat || '',
      commission_eligible: fallbackEligible,
      commission_period: st.commission_period || 'Bulanan',
      commission_rate: Number(st.commission_rate ?? st.komisi_persen ?? 0) || 0,
      sales_target: Number(st.sales_target ?? st.target_omzet ?? 0) || 0,
    });
    setStatusMsg({ type: '', text: '' });

    // Scroll ke form edit agar tidak terhalang bottom nav
    setTimeout(() => {
      editSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  // Simpan komisi, target & biodata staf
  const handleSaveStaffDetail = async (e) => {
    e.preventDefault();
    if (!selectedStaffId) return;

    setSaving(true);
    setStatusMsg({ type: '', text: '' });
    try {
      const rateNum = Number(formData.commission_rate) || 0;
      const targetNum = Number(formData.sales_target) || 0;
      const isEligible = Boolean(formData.commission_eligible);

      const updatePayload = {
        full_name: formData.full_name.trim(),
        nik: formData.nik.trim(),
        phone: formData.phone.trim(),
        address: formData.address.trim(),
        emergency_contact: formData.emergency_contact.trim(),
        commission_eligible: isEligible,
        commission_period: formData.commission_period,
        commission_rate: isEligible ? rateNum : 0,
        sales_target: targetNum,
      };

      const { error } = await supabase
        .from('profiles')
        .update(updatePayload)
        .eq('id', selectedStaffId);

      if (error) {
        // Fallback jika sebagian kolom tambahan belum ada di tabel profiles
        const { error: basicErr } = await supabase
          .from('profiles')
          .update({
            full_name: formData.full_name.trim(),
          })
          .eq('id', selectedStaffId);
        if (basicErr) throw basicErr;
      }

      // Simpan juga detail biodata/target/komisi cadangan per staf di localStorage
      localStorage.setItem(
        `staff_detail_${selectedStaffId}`,
        JSON.stringify({
          ...updatePayload,
          commission_rate: rateNum,
        })
      );

      setStatusMsg({
        type: 'success',
        text: `Data komisi, target & biodata ${formData.full_name || 'staf'} berhasil disimpan.`,
      });
      await loadStaffData();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Gagal menyimpan data staf: ${err?.message || 'Terjadi kesalahan'}`,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-48 lg:pb-16 font-sans antialiased">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-[#E9EBED]/60 px-3 lg:px-10 pt-[env(safe-area-inset-top)]">
        <div className="h-12 lg:h-16 flex items-center justify-between max-w-6xl mx-auto">
          <button
            type="button"
            onClick={() => navigate('/owner-dashboard')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-200/60 bg-transparent border-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>

          <h1 className="text-xs lg:text-sm font-bold uppercase tracking-wider text-[#181b2b]">
            Manajemen Staf &amp; Komisi
          </h1>

          <button
            type="button"
            onClick={loadStaffData}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#01A684] hover:bg-emerald-50 bg-transparent border-0 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>

      <main className="p-3 lg:p-8 max-w-6xl mx-auto flex flex-col gap-4 lg:gap-6">
        {statusMsg.text && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
              statusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* PENGATURAN HAK KOMISI PER ROLE */}
        <section className="bg-white rounded-3xl p-4 lg:p-5 border border-gray-100 shadow-xs space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
            <div className="flex items-center gap-2">
              <Percent size={16} className="text-[#01A684]" />
              <div>
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#181b2b]">
                  Hak Komisi Per Role
                </h2>
                <p className="text-[10px] text-gray-500">
                  Centang atau hilangkan centang role yang berhak/tidak berhak mendapat komisi
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {ALL_ROLES.map((roleKey) => {
              const checked = Boolean(roleCommissionEligibility[roleKey]);
              return (
                <label
                  key={roleKey}
                  className={`p-3 rounded-2xl border flex items-center justify-between cursor-pointer transition-all select-none ${
                    checked
                      ? 'bg-emerald-50/60 border-[#01A684] text-[#181b2b]'
                      : 'bg-[#F8F9FB] border-gray-200 text-gray-500'
                  }`}
                >
                  <div>
                    <strong className="text-xs font-black block">{roleKey}</strong>
                    <span className="text-[10px] font-semibold">
                      {checked ? 'Berhak Komisi' : 'Tidak Dapat Komisi'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleRoleEligibility(roleKey)}
                    className="w-4 h-4 accent-[#01A684] cursor-pointer"
                  />
                </label>
              );
            })}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveRoleEligibility}
              className="px-4 py-2.5 rounded-xl bg-[#01A684] hover:bg-[#019274] text-white font-bold text-xs border-0 cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
            >
              <Save size={14} />
              <span>{saving ? 'Menyimpan...' : 'Simpan Hak Komisi Role'}</span>
            </button>
          </div>
        </section>

        {/* DAFTAR STAF */}
        <section className="bg-white rounded-3xl p-4 lg:p-5 border border-gray-100 shadow-xs space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#181b2b] flex items-center gap-1.5">
              <Users size={16} className="text-[#01A684]" /> Daftar Staf ({staffList.length})
            </h2>
            <button
              type="button"
              onClick={() => navigate('/owner/register-staff')}
              className="px-3 py-1.5 rounded-xl bg-[#181b2b] text-white font-bold text-[11px] border-0 cursor-pointer"
            >
              + Tambah Staf
            </button>
          </div>

          {loading ? (
            <p className="text-xs text-gray-400 text-center py-6">Memuat daftar staf...</p>
          ) : staffList.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">Belum ada data staf.</p>
          ) : (
            <div className="space-y-2">
              {staffList.map((st) => {
                const roleUpper = String(st?.role || 'KASIR').toUpperCase();
                const isSelected = selectedStaffId === st.id;
                const savedExtra = (() => {
                  try {
                    return JSON.parse(localStorage.getItem(`staff_detail_${st.id}`) || '{}');
                  } catch {
                    return {};
                  }
                })();

                const rate = Number(st.commission_rate ?? savedExtra.commission_rate ?? 0) || 0;
                const target = Number(st.sales_target ?? savedExtra.sales_target ?? 0) || 0;
                const eligible =
                  typeof st.commission_eligible === 'boolean'
                    ? st.commission_eligible
                    : typeof savedExtra.commission_eligible === 'boolean'
                    ? savedExtra.commission_eligible
                    : Boolean(roleCommissionEligibility[roleUpper] ?? true);

                return (
                  <div
                    key={st.id}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                      isSelected
                        ? 'bg-emerald-50/50 border-[#01A684]'
                        : 'bg-[#F8F9FB] border-gray-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-xs font-black text-[#181b2b]">
                          {st.full_name || st.username || 'Staf'}
                        </strong>
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-white text-[#01A684] border border-emerald-100">
                          {roleUpper}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            eligible
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-gray-200 text-gray-600'
                          }`}
                        >
                          {eligible ? `Komisi ${rate}%` : 'Tanpa Komisi'}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 mt-1">
                        Target: Rp {formatRupiah(target)} • Periode:{' '}
                        {st.commission_period || savedExtra.commission_period || 'Bulanan'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectStaff(st)}
                      className="px-3 py-2 rounded-xl bg-white hover:bg-emerald-50 text-[#181b2b] font-bold text-xs border border-gray-200 cursor-pointer flex items-center gap-1.5 shrink-0"
                    >
                      <Edit3 size={13} className="text-[#01A684]" />
                      <span>Atur</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* FORM ATUR KOMISI, TARGET & BIODATA STAF */}
        {selectedStaffId && (
          <section
            ref={editSectionRef}
            className="bg-white rounded-3xl p-4 lg:p-6 border border-[#01A684]/40 shadow-sm space-y-4 text-xs scroll-mt-20"
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <UserSquare2 size={18} className="text-[#01A684]" />
                <div>
                  <h2 className="text-xs lg:text-sm font-black text-[#181b2b]">
                    Atur Komisi, Target &amp; Biodata Staf
                  </h2>
                  <span className="text-[10px] text-gray-500">
                    Role: {formData.role} • Pastikan klik Simpan di bagian bawah
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStaffId(null)}
                className="w-8 h-8 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center border-0 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveStaffDetail} className="space-y-4">
              {/* Komisi & Target */}
              <div className="p-3.5 rounded-2xl bg-[#F8F9FB] border border-gray-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-[#181b2b] flex items-center gap-1.5">
                    <Target size={14} className="text-[#01A684]" /> Pengaturan Komisi &amp; Target
                  </span>

                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-xs">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.commission_eligible)}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          commission_eligible: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-[#01A684] cursor-pointer"
                    />
                    <span>Aktifkan Komisi Staf Ini</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                      Periode Target &amp; Komisi
                    </label>
                    <select
                      value={formData.commission_period}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, commission_period: e.target.value }))
                      }
                      className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                    >
                      <option value="Harian">Harian</option>
                      <option value="Mingguan">Mingguan</option>
                      <option value="Bulanan">Bulanan</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                      Persentase Komisi (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      disabled={!formData.commission_eligible}
                      value={formData.commission_rate}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, commission_rate: e.target.value }))
                      }
                      className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                      Target Omzet (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={formData.sales_target}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, sales_target: e.target.value }))
                      }
                      className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-bold text-[#181b2b] outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Biodata Lengkap */}
              <div className="p-3.5 rounded-2xl bg-[#F8F9FB] border border-gray-100 space-y-3">
                <span className="text-[11px] font-extrabold text-[#181b2b] block">
                  Biodata Staf
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                      Nama Lengkap
                    </label>
                    <input
                      type="text"
                      value={formData.full_name}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, full_name: e.target.value }))
                      }
                      className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                      NIK
                    </label>
                    <input
                      type="text"
                      value={formData.nik}
                      onChange={(e) => setFormData((prev) => ({ ...prev, nik: e.target.value }))}
                      placeholder="Nomor Induk Kependudukan"
                      className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                      No. HP / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={formData.phone}
                      onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                      placeholder="08xxxxxxxxxx"
                      className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                      Kontak Darurat
                    </label>
                    <input
                      type="text"
                      value={formData.emergency_contact}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, emergency_contact: e.target.value }))
                      }
                      placeholder="Nama & nomor darurat"
                      className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Alamat Domisili
                  </label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
                    placeholder="Alamat lengkap staf"
                    className="w-full bg-white border border-gray-200 rounded-xl p-2.5 font-semibold text-[#181b2b] outline-none"
                  />
                </div>
              </div>

              {/* Tombol Simpan dengan jarak aman dari OwnerBottomNav */}
              <div className="flex items-center justify-end gap-2.5 pt-2 pb-6">
                <button
                  type="button"
                  onClick={() => setSelectedStaffId(null)}
                  className="px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 font-bold text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-3 rounded-xl bg-[#01A684] hover:bg-[#019274] text-white font-extrabold text-xs border-0 cursor-pointer flex items-center gap-2 shadow-sm disabled:opacity-60"
                >
                  <Save size={15} />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Data Staf'}</span>
                </button>
              </div>
            </form>
          </section>
        )}
      </main>

      <OwnerBottomNav />
    </div>
  );
}