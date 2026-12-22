import { useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  ReceiptText,
  Users,
  Percent,
  Boxes,
  Package,
  Settings,
  UserCog,
  Store,
  LogOut,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { notify } from '../notifications';

export default function AdminBottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const scrollContainerRef = useRef(null);

  const navItems = [
    { label: 'Dashboard', fullLabel: 'Dashboard Admin', icon: LayoutGrid, path: '/admin-dashboard' },
    { label: 'Transaksi', fullLabel: 'Transaksi Per Role', icon: ReceiptText, path: '/admin/transaksi' },
    { label: 'Karyawan', fullLabel: 'Data Staf & Karyawan', icon: Users, path: '/admin/staf' },
    { label: 'Diskon', fullLabel: 'Diskon & Promo', icon: Percent, path: '/admin/diskon' },
    { label: 'Bahan', fullLabel: 'Gudang Bahan Baku', icon: Boxes, path: '/admin/bahan' },
    { label: 'Produk', fullLabel: 'Katalog Produk & Resep', icon: Package, path: '/admin/produk' },
    { label: 'Setting', fullLabel: 'Pengaturan Sistem', icon: Settings, path: '/admin/pengaturan' },
    { label: 'Akun', fullLabel: 'Pengaturan Akun', icon: UserCog, path: '/admin/akun' },
  ];

  useEffect(() => {
    const savedPosition = sessionStorage.getItem('adminNavScrollPos');
    if (scrollContainerRef.current && savedPosition !== null) {
      scrollContainerRef.current.scrollLeft = parseFloat(savedPosition);
    }
  }, [location.pathname]);

  const handleScroll = () => {
    if (scrollContainerRef.current) {
      sessionStorage.setItem('adminNavScrollPos', scrollContainerRef.current.scrollLeft);
    }
  };

  const handleGo = (path) => {
    if (!path.startsWith('/admin')) return;
    if (location.pathname !== path) {
      navigate(path);
    }
  };

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      notify(`Gagal keluar dari akun: ${error.message}`);
      return;
    }
    localStorage.clear();
    navigate('/login', { replace: true });
  };

  return (
    <>
      <style>{`
        @media (min-width: 768px) {
          body:has(.admin-sidebar-active) #root > div {
            padding-left: 14rem !important;
            padding-bottom: 2rem !important;
          }
          body:has(.admin-sidebar-active) #root > div > header > div,
          body:has(.admin-sidebar-active) #root > div > main {
            max-width: 100% !important;
          }
        }
        @media (min-width: 1024px) {
          body:has(.admin-sidebar-active) #root > div {
            padding-left: 16rem !important;
          }
        }
      `}</style>

      {/* MOBILE BOTTOM BAR */}
      <nav className="md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 w-[92%] max-w-md bg-white/90 backdrop-blur-xl border border-white/60 z-50 shadow-[0_8px_30px_rgb(0,0,0,0.12)] rounded-3xl p-1.5">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex items-center overflow-x-auto no-scrollbar"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              location.pathname === item.path || location.pathname.startsWith(item.path + '/');

            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleGo(item.path)}
                className={`flex flex-col items-center justify-center shrink-0 w-[20%] py-2 px-1 rounded-2xl transition-colors duration-200 cursor-pointer select-none border-0 ${
                  isActive
                    ? 'bg-[#01A684] text-white shadow-md shadow-[#01A684]/20 font-bold'
                    : 'text-[#86899B] hover:text-[#26293A] hover:bg-slate-100/50 bg-transparent'
                }`}
              >
                <Icon size={18} />
                <span
                  className={`text-[10px] tracking-tight mt-1 truncate w-full text-center ${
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

      {/* TABLET & DESKTOP SIDEBAR */}
      <aside className="admin-sidebar-active hidden md:flex flex-col fixed top-0 left-0 bottom-0 w-56 lg:w-64 bg-[#181b2b] text-white z-40 border-r border-white/10 shadow-2xl select-none">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-[#01A684] flex items-center justify-center text-white shadow-md shadow-[#01A684]/30 shrink-0">
            <Store size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs lg:text-sm font-black tracking-wider uppercase truncate">
              POS Hisaba
            </h2>
            <span className="text-[10px] text-emerald-400 font-bold block truncate">
              Panel Operasional Admin
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4 px-3 flex flex-col gap-1">
          <span className="text-[9px] font-extrabold uppercase tracking-widest text-slate-400 px-3 mb-1.5">
            Navigasi Admin
          </span>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              location.pathname === item.path || location.pathname.startsWith(item.path + '/');

            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleGo(item.path)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all duration-200 cursor-pointer text-left border-0 ${
                  isActive
                    ? 'bg-[#01A684] text-white shadow-md shadow-[#01A684]/25'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white bg-transparent'
                }`}
              >
                <Icon
                  size={17}
                  className={isActive ? 'text-white shrink-0' : 'text-emerald-400 shrink-0'}
                />
                <span className="truncate">{item.fullLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="p-3.5 border-t border-white/10 bg-black/20 shrink-0 flex flex-col gap-1.5">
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