import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { supabase } from './supabaseClient';
import {
  canAccessOwnerDashboard,
  hasActivePaidSubscription,
  isTrialExpired,
} from './subscriptionAccess';

export default function RequireRole({ role }) {
  const location = useLocation();
  const [access, setAccess] = useState({ status: 'checking', message: '', key: '' });
  const pathname = location.pathname;
  const accessKey = `${role}:${pathname}`;

  useEffect(() => {
    let active = true;

    const authorize = async () => {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        let profileId;
        if (sessionData.session) {
          const {
            data: { user },
            error: userError,
          } = await supabase.auth.getUser();
          if (userError) throw userError;
          if (!user || user.id !== sessionData.session.user.id) {
            if (active) setAccess({ status: 'denied', message: '', key: accessKey });
            return;
          }
          profileId = user.id;
        } else {
          profileId = localStorage.getItem('user_id') || localStorage.getItem('active_user_id');
        }

        if (!profileId) {
          if (active) setAccess({ status: 'denied', message: '', key: accessKey });
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('id, role, owner_id, email, full_name, username, subscription_plan, subscription_status, trial_ends_at')
          .eq('id', profileId)
          .maybeSingle();
        if (profileError) throw profileError;

        const profileRole = String(profile?.role || '').trim().toLowerCase();
        if (!profile || profileRole !== role) {
          if (active) setAccess({ status: 'denied', message: '', key: accessKey });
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
        if (profile.owner_id) localStorage.setItem('owner_id', profile.owner_id);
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
  }, [accessKey, pathname, role]);

  if (access.status === 'checking' || access.key !== accessKey) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-[#01a684]" role="status" aria-label="Memeriksa sesi">
        <LoaderCircle size={20} className="animate-spin" />
      </div>
    );
  }
  if (access.status === 'denied') {
    return <Navigate to="/login-form" replace />;
  }
  if (access.status === 'subscription-required') {
    return <Navigate to={access.destination} replace />;
  }
  if (access.status === 'error') {
    return (
      <main role="alert">
        <p>Sesi atau profil pengguna tidak dapat diverifikasi: {access.message}</p>
        <Link to="/login-form">Kembali ke halaman masuk</Link>
      </main>
    );
  }
  return <Outlet />;
}
