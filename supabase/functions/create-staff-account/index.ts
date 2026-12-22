import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const jsonResponse = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('Authorization');
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !authorization) {
    return jsonResponse(401, { error: 'Sesi owner tidak dapat diverifikasi.' });
  }

  let createdAuthUserId: string | null = null;
  try {
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: authorization } },
    });
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();
    if (userError || !user) {
      return jsonResponse(401, { error: 'Sesi owner tidak dapat diverifikasi.' });
    }

    let { data: ownerProfile, error: ownerError } = await admin
      .from('profiles')
      .select('id, owner_id, role, subscription_plan, subscription_status, trial_ends_at, billing_cycle')
      .eq('auth_user_id', user.id)
      .maybeSingle();
    if (!ownerProfile && !ownerError) {
      const result = await admin
        .from('profiles')
        .select('id, owner_id, role, subscription_plan, subscription_status, trial_ends_at, billing_cycle')
        .eq('id', user.id)
        .maybeSingle();
      ownerProfile = result.data;
      ownerError = result.error;
    }
    if (ownerError) throw ownerError;
    if (String(ownerProfile?.role || '').toLowerCase() !== 'owner') {
      return jsonResponse(403, { error: 'Hanya owner yang dapat membuat akun staf.' });
    }

    const ownerId = String(ownerProfile.owner_id || ownerProfile.id).trim();
    const body = await request.json();
    const profile = body.profile || {};
    const fullName = String(profile.full_name || '').trim();
    const username = String(profile.username || '').trim();
    const email = String(profile.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const role = String(profile.role || '').trim().toLowerCase();
    if (!fullName || !username || !email || password.length < 6) {
      return jsonResponse(400, { error: 'Data akun staf tidak lengkap atau kata sandi terlalu pendek.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse(400, { error: 'Alamat email tidak valid.' });
    }
    if (!['kasir', 'admin', 'owner'].includes(role)) {
      return jsonResponse(400, { error: 'Peran akun tidak valid.' });
    }

    const [{ data: usernameMatch, error: usernameError }, { data: emailMatch, error: emailError }] =
      await Promise.all([
        admin.from('profiles').select('id').eq('username', username).maybeSingle(),
        admin.from('profiles').select('id').ilike('email', email).maybeSingle(),
      ]);
    if (usernameError) throw usernameError;
    if (emailError) throw emailError;
    if (usernameMatch || emailMatch) {
      return jsonResponse(409, { error: 'Username atau email sudah digunakan.' });
    }

    const { data: createdUser, error: createUserError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { owner_id: ownerId, role, username, full_name: fullName },
    });
    if (createUserError) throw createUserError;
    createdAuthUserId = createdUser.user.id;

    const staffProfileId = role === 'owner' ? createdAuthUserId : crypto.randomUUID();
    const ownerSubscription =
      role === 'owner'
        ? {
            subscription_plan: ownerProfile.subscription_plan || 'free_trial',
            subscription_status: ownerProfile.subscription_status,
            trial_ends_at: ownerProfile.trial_ends_at,
            billing_cycle: ownerProfile.billing_cycle || 'monthly',
          }
        : {};
    const coreProfile = {
      id: staffProfileId,
      auth_user_id: createdAuthUserId,
      owner_id: ownerId,
      full_name: fullName,
      username,
      email,
      phone: String(profile.phone || ''),
      role,
      password: '',
      ...ownerSubscription,
      subscription_plan:
        ownerSubscription.subscription_plan || profile.subscription_plan || 'free_trial',
      billing_cycle: ownerSubscription.billing_cycle || profile.billing_cycle || 'monthly',
      gaji_pokok: Number(profile.gaji_pokok) || 0,
    };
    const optionalProfile = {
      ...coreProfile,
      berhak_komisi: Boolean(profile.berhak_komisi),
      tipe_komisi: profile.tipe_komisi || 'harian',
      target_omzet: Number(profile.target_omzet) || 200000,
      komisi_persen: Number(profile.komisi_persen) || 0,
      wajib_target: Boolean(profile.wajib_target),
      posisi_kerja: profile.posisi_kerja || role.toUpperCase(),
      punya_akun_app: true,
      nik_ktp: profile.nik_ktp || '',
      no_wa: profile.no_wa || profile.phone || '',
      email_gmail: profile.email_gmail || email,
      alamat_rumah: profile.alamat_rumah || '',
      kontak_darurat: profile.kontak_darurat || '',
    };

    const { error: insertError } = await admin.from('profiles').insert([optionalProfile]);
    if (insertError) {
      const { error: fallbackError } = await admin.from('profiles').insert([coreProfile]);
      if (fallbackError) throw fallbackError;
    }

    return jsonResponse(201, { profileId: staffProfileId });
  } catch (error) {
    if (createdAuthUserId) {
      const serviceClient = createClient(
        Deno.env.get('SUPABASE_URL') || '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
        { auth: { autoRefreshToken: false, persistSession: false } },
      );
      await serviceClient.auth.admin.deleteUser(createdAuthUserId);
    }
    console.error('Staff account creation failed:', error);
    return jsonResponse(400, { error: error instanceof Error ? error.message : 'Gagal membuat akun staf.' });
  }
});
