import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { supabase } from './supabaseClient';
import { getProfileForAuthUser } from './ownerContext';
import {
  canAccessOwnerDashboard,
  hasActivePaidSubscription,
  isTrialExpired,
} from './subscriptionAccess';

export default function RequireRole({ role }) {
  const location = useLocation();
  const [access, setAccess] = useState({ status: 'checking', message: '', key: '' });
  const [retryCount, setRetryCount] = useState(0);
  const pathname = location.pathname;
  const accessKey = `${role}:${pathname}`;

  useEffect(() => {
    let active = true;

    const authorize = async () => {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        if (!sessionData.session?.user?.id) {
          if (active) setAccess({ status: 'unauthenticated', message: '', key: accessKey });
          return;
        }

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();
        if (userError) throw userError;
        if (!user || user.id !== sessionData.session.user.id) {
          if (active) setAccess({ status: 'unauthenticated', message: '', key: accessKey });
          return;
        }

        let profile;
        try {
          profile = await getProfileForAuthUser(user.id);
        } catch (error) {
          if (active) {
            setAccess({
              status: 'profile-unavailable',
              message: error.message || 'Profil belum dapat dimuat.',
              key: accessKey,
            });
          }
          return;
        }

        if (!profile) {
          if (active) {
            setAccess({
              status: 'profile-unavailable',
              message: 'Profil pengguna belum tersedia. Sesi Anda tetap aktif.',
              key: accessKey,
            });
          }
          return;
        }

        const profileRole = String(profile.role || '').trim().toLowerCase();
        if (profileRole !== role) {
          if (active) setAccess({ status: 'denied', message: '', key: accessKey });
          return;
        }

        const ownerId = String(profile.owner_id || (profileRole === 'owner' ? profile.id : '')).trim();
        if (!ownerId) {
          if (active) {
            setAccess({
              status: 'error',
              message: 'Identitas toko pada profil pengguna tidak ditemukan.',
              key: accessKey,
            });
          }
          return;
        }

        if (role === 'owner' && !canAccessOwnerDashboard(profile)) {
          const expiredTrial =
            isTrialExpired(profile) && !hasActivePaidSubscription(profile);
          if (expiredTrial) {
            if (!['starter', 'growth', 'enterprise', 'pro'].includes(localStorage.getItem('selectedPlan'))) {
              localStorage.setItem('selectedPlan', 'growth');
            }
            if (!['monthly', 'yearly'].includes(localStorage.getItem('billingCycle'))) {
              localStorage.setItem('billingCycle', 'monthly');
            }
          }

          const destination = expiredTrial
            ? '/register-payment'
            : profile.subscription_plan === 'free_trial'
              ? '/register-success'
              : '/register-payment';
          if (active) setAccess({ status: 'subscription-required', destination, key: accessKey });
          return;
        }

        localStorage.setItem('user_id', profile.id);
        localStorage.setItem('user_role', profileRole);
        localStorage.setItem('owner_id', ownerId);
        if (profile.email) localStorage.setItem('user_email', profile.email);
        if (profile.full_name || profile.username) {
          localStorage.setItem('nama_lengkap', profile.full_name || profile.username);
        }

        if (active) setAccess({ status: 'allowed', message: '', key: accessKey });
      } catch (error) {
        if (active) setAccess({ status: 'error', message: error.message, key: accessKey });
      }
    };

    authorize();
    return () => {
      active = false;
    };
  }, [accessKey, pathname, retryCount, role]);

  if (access.status === 'checking' || access.key !== accessKey) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-[#01a684]" role="status" aria-label="Memeriksa sesi">
        <LoaderCircle size={20} className="animate-spin" />
      </div>
    );
  }
  if (access.status === 'denied') {
    const destinations = {
      owner: '/owner-dashboard',
      admin: '/admin-dashboard',
      kasir: '/kasir',
    };
    return <Navigate to={destinations[role] || '/login-form'} replace />;
  }
  if (access.status === 'unauthenticated') {
    return <Navigate to="/login-form" replace />;
  }
  if (access.status === 'subscription-required') {
    return <Navigate to={access.destination} replace />;
  }
  if (access.status === 'error') {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-[#F1F2F6] p-5 text-[#181b2b]">
        <section className="w-full max-w-md rounded-3xl border border-[#E9EBED] bg-white p-6 text-center shadow-lg">
          <h1 className="text-lg font-bold">Sesi belum dapat diverifikasi</h1>
          <p className="mt-2 text-sm text-slate-600">{access.message}</p>
          <button
            type="button"
            onClick={() => setRetryCount((count) => count + 1)}
            className="mt-5 rounded-xl bg-[#01a684] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Coba lagi
          </button>
        </section>
      </main>
    );
  }
  if (access.status === 'profile-unavailable') {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-[#F1F2F6] p-5 text-[#181b2b]">
        <section className="w-full max-w-md rounded-3xl border border-[#E9EBED] bg-white p-6 text-center shadow-lg">
          <h1 className="text-lg font-bold">Profil belum dapat dimuat</h1>
          <p className="mt-2 text-sm text-slate-600">{access.message}</p>
          <p className="mt-2 text-xs text-slate-500">Sesi Supabase Auth tetap aktif. Coba lagi tanpa masuk ulang.</p>
          <button
            type="button"
            onClick={() => setRetryCount((count) => count + 1)}
            className="mt-5 rounded-xl bg-[#01a684] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Coba lagi
          </button>
        </section>
      </main>
    );
  }
  return <Outlet />;
}
