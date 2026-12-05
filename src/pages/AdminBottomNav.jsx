import React, { useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  ClipboardList,
  Package,
  Receipt,
  Percent,
  Store,
  LogOut,
} from 'lucide-react';
import { supabase } from '../supabaseClient';

export default function CashierBottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const scrollContainerRef = useRef(null);

  const navItems = [
    { label: 'Kasir', fullLabel: 'Dashboard Kasir', icon: LayoutGrid, path: '/kasir' },
    { label: 'Pesanan', fullLabel: 'Konfirmasi Pesanan', icon: ClipboardList, path: '/kasir/pesanan' },
    { label: 'Stok', fullLabel: 'Stok & Inventori', icon: Package, path: '/kasir/stok' },
    { label: 'Transaksi', fullLabel: 'Transaksi & Shift', icon: Receipt, path: '/kasir/transaksi' },
    { label: 'Diskon', fullLabel: 'Daftar Promo & Diskon', icon: Percent, path: '/kasir/diskon' },
  ];

  useEffect(() => {
    const savedPosition = sessionStorage.getItem('cashierNavScrollPos');
    if (scrollContainerRef.current && savedPosition !== null) {
      scrollContainerRef.current.scrollLeft = parseFloat(savedPosition);
    }
  }, [location.pathname]);

  const handleScroll = () => {
    if (scrollContainerRef.current) {
      sessionStorage.setItem('cashierNavScrollPos', scrollContainerRef.current.scrollLeft);
    }
  };

  const handleLogout = async () => {
    if (window.confirm('Yakin ingin keluar dari sesi Kasir?')) {
      await supabase.auth.signOut();
      localStorage.clear();
      navigate('/login-form');
    }
  };

  return (
    <>
      <style>{`
        @media (min-width: 768px) {
          body:has(.cashier-sidebar-active) #root > div {
            padding-left: 14rem !important;
            padding-bottom: 2rem !important;
          }
          body:has(.cashier-sidebar-active) #root > div > header > div,
          body:has(.cashier-sidebar-active) #root > div > main {
            max-width: 100% !important;
          }
        }
        @media (min-width: 1024px) {
          body:has(.cashier-sidebar-active) #root > div {
            padding-left: 16rem !important;
          }
        }
      `}</style>

      {/* 1. MODE MOBILE (< 768px): FLOATING BOTTOM BAR (5 MENU ASLI) */}
      <nav className="md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 w-[92%] max-w-md bg-white/85 backdrop-blur-xl border border-white/60 z-50 shadow-[0_8px_30px_rgb(0,0,0,0.12)] rounded-3xl p-1.5 transition-all duration-300">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;

            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={`flex flex-col items-center justify-center py-2 px-3.5 rounded-2xl transition-all duration-200 cursor-pointer shrink-0 select-none border-0 ${
                  isActive
                    ? 'bg-[#01A684] text-white shadow-md shadow-[#01A684]/25 font-bold scale-105'
                    : 'bg-transparent text-[#86899B] hover:text-[#26293A] hover:bg-slate-100/50'
                }`}
              >
                <Icon size={18} />
                <span
                  className={`text-[10px] tracking-tight mt-1 ${
                    isActive ? 'text-white font-semibold' : 'text-[#86899B]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* 2. MODE TABLET & DESKTOP (>= 768px): SIDEBAR KIRI */}
      <aside className="cashier-sidebar-active hidden md:flex flex-col fixed top-0 left-0 bottom-0 w-56 lg:w-64 bg-[#181b2b] text-white z-40 border-r border-white/10 shadow-2xl select-none">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-[#01A684] flex items-center justify-center text-white shadow-md shadow-[#01A684]/30 shrink-0">
            <Store size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs lg:text-sm font-black tracking-wider uppercase truncate">POS Titik Jual</h2>
            <span className="text-[10px] text-emerald-400 font-bold block truncate">Terminal Kasir</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4 px-3 flex flex-col gap-1">
          <span className="text-[9px] font-extrabold uppercase tracking-widest text-slate-400 px-3 mb-1.5">
            Menu Kasir
          </span>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;

            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all duration-200 cursor-pointer text-left border-0 ${
                  isActive
                    ? 'bg-[#01A684] text-white shadow-md shadow-[#01A684]/25'
                    : 'bg-transparent text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon size={17} className={isActive ? 'text-white shrink-0' : 'text-emerald-400 shrink-0'} />
                <span className="truncate">{item.fullLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="p-3.5 border-t border-white/10 bg-black/20 shrink-0">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 py-2 px-3 rounded-xl text-[11px] font-bold transition-all cursor-pointer border-0"
          >
            <LogOut size={13} />
            <span>Keluar Sesi</span>
          </button>
        </div>
      </aside>
    </>
  );
}