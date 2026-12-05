import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  User,
  Store,
  LogOut,
  ShieldCheck,
  ReceiptText,
} from 'lucide-react';
import { supabase } from '../supabaseClient';

export default function CashierProfil() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState({
    name: localStorage.getItem('nama_lengkap') || 'Kasir',
    role: (localStorage.getItem('role') || 'KASIR').toUpperCase(),
    ownerId: localStorage.getItem('owner_id') || 'toko_123',
    storeName: 'Titik Jual POS',
    address: '',
  });

  useEffect(() => {
    const loadInfo = async () => {
      try {
        const ownerId = localStorage.getItem('owner_id') || 'toko_123';
        const { data: storeData } = await supabase
          .from('store_settings')
          .select('*')
          .eq('owner_id', ownerId)
          .maybeSingle();

        if (storeData) {
          setProfile((prev) => ({
            ...prev,
            ownerId,
            storeName: storeData.store_name || storeData.nama_toko || 'Titik Jual POS',
            address: storeData.address || storeData.alamat || '',
          }));
        }
      } catch (err) {
        console.error('Gagal memuat profil kasir:', err.message);
      }
    };

    loadInfo();
  }, []);

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Abaikan jika sesi lokal
    }
    localStorage.removeItem('nama_lengkap');
    localStorage.removeItem('role');
    navigate('/login');
  };

  return (
    <div className="bg-[#F1F2F6] min-h-screen text-[#181b2b] pb-24 font-sans antialiased">
      <header className="sticky top-0 z-40 bg-[#F1F2F6]/90 backdrop-blur-md border-b border-gray-200/70 px-4 h-14 flex items-center justify-between max-w-2xl mx-auto">
        <button
          type="button"
          onClick={() => navigate('/kasir')}
          className="w-9 h-9 rounded-full bg-white flex items-center justify-center text-gray-800 shadow-2xs border-0 cursor-pointer"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-sm font-bold text-[#181b2b]">Profil Kasir</h1>
        <div className="w-9" />
      </header>

      <main className="max-w-2xl mx-auto p-4 flex flex-col gap-4">
        <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#01A684] text-white font-black text-lg flex items-center justify-center shrink-0">
            {(profile.name || 'KS').substring(0, 2).toUpperCase()}
          </div>
          <div>
            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-emerald-50 text-[#01A684]">
              {profile.role}
            </span>
            <h2 className="text-base font-black text-[#181b2b] mt-1">{profile.name}</h2>
            <p className="text-xs text-gray-500">ID Outlet: {profile.ownerId}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs space-y-3 text-xs">
          <div className="flex items-center gap-3 text-gray-700">
            <Store size={16} className="text-[#01A684] shrink-0" />
            <div>
              <span className="text-[10px] text-gray-400 block">Nama Outlet</span>
              <strong className="text-gray-900">{profile.storeName}</strong>
            </div>
          </div>

          {profile.address && (
            <div className="flex items-center gap-3 text-gray-700 pt-2 border-t border-gray-100">
              <ShieldCheck size={16} className="text-indigo-500 shrink-0" />
              <div>
                <span className="text-[10px] text-gray-400 block">Alamat Outlet</span>
                <strong className="text-gray-900">{profile.address}</strong>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => navigate('/kasir/transaksi')}
          className="w-full py-3.5 px-4 rounded-2xl bg-white hover:bg-gray-50 border border-gray-200 text-xs font-bold text-gray-800 flex items-center justify-between cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <ReceiptText size={16} className="text-[#01A684]" /> Riwayat Transaksi Kasir
          </span>
          <span className="text-[#01A684]">Buka &gt;</span>
        </button>

        <button
          type="button"
          onClick={handleLogout}
          className="w-full py-3.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-xs border border-rose-200 cursor-pointer flex items-center justify-center gap-2"
        >
          <LogOut size={15} />
          <span>Keluar dari Akun Kasir</span>
        </button>
      </main>
    </div>
  );
}