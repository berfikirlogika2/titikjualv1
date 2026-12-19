import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet } from 'react-router-dom';
import { supabase } from './supabaseClient';

export default function RequireRole({ role }) {
  const [access, setAccess] = useState({ status: 'checking', message: '' });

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
            if (active) setAccess({ status: 'denied', message: '' });
            return;
          }
          profileId = user.id;
        } else {
          profileId = localStorage.getItem('user_id') || localStorage.getItem('active_user_id');
        }

        if (!profileId) {
          if (active) setAccess({ status: 'denied', message: '' });
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('id, role, owner_id, email, full_name, username')
          .eq('id', profileId)
          .maybeSingle();
        if (profileError) throw profileError;

        const profileRole = String(profile?.role || '').trim().toLowerCase();
        if (!profile || profileRole !== role) {
          if (active) setAccess({ status: 'denied', message: '' });
          return;
        }

        localStorage.setItem('user_id', profile.id);
        localStorage.setItem('user_role', profileRole);
        if (profile.owner_id) localStorage.setItem('owner_id', profile.owner_id);
        if (profile.email) localStorage.setItem('user_email', profile.email);
        if (profile.full_name || profile.username) {
          localStorage.setItem('nama_lengkap', profile.full_name || profile.username);
        }

        if (active) setAccess({ status: 'allowed', message: '' });
      } catch (error) {
        if (active) setAccess({ status: 'error', message: error.message });
      }
    };

    authorize();
    return () => {
      active = false;
    };
  }, [role]);

  if (access.status === 'checking') {
    return <p role="status">Memeriksa sesi pengguna...</p>;
  }
  if (access.status === 'denied') {
    return <Navigate to="/login-form" replace />;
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
