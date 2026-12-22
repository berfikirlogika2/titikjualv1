import { supabase } from './supabaseClient';

export async function getProfileForAuthUser(authUserId) {
  const { data: mappedProfile, error: mappedProfileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('auth_user_id', authUserId)
    .maybeSingle();
  if (mappedProfileError) throw mappedProfileError;
  if (mappedProfile) return mappedProfile;

  const { data: legacyOwnerProfile, error: legacyProfileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', authUserId)
    .maybeSingle();
  if (legacyProfileError) throw legacyProfileError;
  return legacyOwnerProfile;
}

export async function getActiveOwnerId(expectedRole) {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;

  if (!session?.user?.id) {
    throw new Error('Sesi Supabase Auth tidak ditemukan. Silakan masuk kembali.');
  }
  const profile = await getProfileForAuthUser(session.user.id);

  const role = String(profile?.role || '').trim().toLowerCase();
  if (!profile || (expectedRole && role !== expectedRole)) {
    throw new Error('Profil pengguna tidak sesuai dengan sesi yang aktif.');
  }

  const ownerId = String(profile.owner_id || (role === 'owner' ? profile.id : '')).trim();
  if (!ownerId) {
    throw new Error('Identitas toko tidak ditemukan. Silakan masuk kembali.');
  }

  localStorage.setItem('owner_id', ownerId);
  return ownerId;
}
