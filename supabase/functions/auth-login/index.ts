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

const genericLoginError = () =>
  jsonResponse(401, { error: 'Username/email atau kata sandi salah.' });

const hashPassword = async (password: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const hashIdentifier = async (identifier: string, secret: string) =>
  hashPassword(`${identifier.toLowerCase()}:${secret}`);

const escapeLikePattern = (value: string) => value.replace(/[\\%_]/g, '\\$&');

const resetRateLimit = async (admin, identifierHash: string) => {
  const { error } = await admin
    .from('legacy_login_rate_limits')
    .delete()
    .eq('identifier_hash', identifierHash);
  if (error) throw error;
};

const equalHash = (left: string, right: string) => {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
};

const verifyMagicLink = async (auth, tokenHash: string) => {
  const { data, error } = await auth.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'magiclink',
  });
  if (error) throw error;
  if (!data.session) throw new Error('Supabase Auth did not return a session.');
  return data.session;
};

const createMagicLinkSession = async (admin, auth, email) => {
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  if (linkError) throw linkError;
  const tokenHash = link.properties?.hashed_token;
  if (!tokenHash) throw new Error('Supabase Auth did not return a magic-link token.');
  return verifyMagicLink(auth, tokenHash);
};

const ensureProfileAuthLink = async (admin, profile, authUserId: string) => {
  if (profile.auth_user_id) {
    if (profile.auth_user_id !== authUserId) {
      throw new Error('Profil sudah tertaut ke akun autentikasi yang berbeda.');
    }
    return;
  }

  const { data, error } = await admin
    .from('profiles')
    .update({ auth_user_id: authUserId })
    .eq('id', profile.id)
    .select('auth_user_id')
    .single();
  if (error) throw error;
  if (data?.auth_user_id !== authUserId) {
    throw new Error('Tautan akun autentikasi pada profil gagal disimpan.');
  }
};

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
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Auth login function is missing Supabase environment variables.');
    return jsonResponse(500, { error: 'Layanan login belum dikonfigurasi.' });
  }

  try {
    const body = await request.json();
    const identifier = String(body.identifier || '').trim();
    const password = String(body.password || '');
    if (!identifier || !password || identifier.length > 255 || password.length > 1024) {
      return genericLoginError();
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const auth = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const identifierHash = await hashIdentifier(identifier, serviceRoleKey);
    const { data: allowed, error: rateLimitError } = await admin.rpc(
      'consume_legacy_login_attempt',
      { p_identifier_hash: identifierHash },
    );
    if (rateLimitError) throw rateLimitError;
    if (!allowed) return genericLoginError();
    const { error: rateLimitCleanupError } = await admin
      .from('legacy_login_rate_limits')
      .delete()
      .lt('window_started_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
    if (rateLimitCleanupError) throw rateLimitCleanupError;

    const profileQuery = admin
      .from('profiles')
      .select('id, auth_user_id, owner_id, role, email, username')
      .limit(2);
    const { data: profiles, error: profileError } = identifier.includes('@')
      ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)
        ? await profileQuery.ilike('email', escapeLikePattern(identifier))
        : { data: [], error: null }
      : await profileQuery.ilike('username', escapeLikePattern(identifier));
    if (profileError) throw profileError;
    if (!profiles || profiles.length !== 1) return genericLoginError();

    const profile = profiles[0];
    const role = String(profile.role || '').trim().toLowerCase();
    const email = String(profile.email || '').trim();
    if (!email || !['owner', 'admin', 'kasir'].includes(role)) return genericLoginError();

    const mappedAuthUserId =
      profile.auth_user_id || (role === 'owner' ? profile.id : null);
    const existingSignIn = await auth.auth.signInWithPassword({ email, password });
    if (!existingSignIn.error && existingSignIn.data.session) {
      await ensureProfileAuthLink(admin, profile, existingSignIn.data.user.id);
      await admin.from('legacy_login_credentials').delete().eq('profile_id', profile.id);
      await resetRateLimit(admin, identifierHash);
      return jsonResponse(200, { session: existingSignIn.data.session });
    }

    const { data: credentials, error: credentialsError } = await admin
      .from('legacy_login_credentials')
      .select('password_hash')
      .eq('profile_id', profile.id)
      .maybeSingle();
    if (credentialsError) throw credentialsError;
    if (!credentials?.password_hash) return genericLoginError();

    const providedHash = await hashPassword(password);
    if (!equalHash(String(credentials.password_hash).toLowerCase(), providedHash)) {
      return genericLoginError();
    }

    let authUserId = mappedAuthUserId;
    if (!authUserId) {
      const { data: createdUser, error } = await admin.auth.admin.createUser({
        email,
        password: crypto.randomUUID(),
        email_confirm: true,
        user_metadata: {
          owner_id: profile.owner_id,
          role,
          username: profile.username,
        },
      });
      if (error) {
        const { data: existingUserLink, error: linkError } = await admin.auth.admin.generateLink({
          type: 'magiclink',
          email,
        });
        if (linkError || !existingUserLink.user?.id || !existingUserLink.properties?.hashed_token) {
          throw error;
        }
        authUserId = existingUserLink.user.id;

        await ensureProfileAuthLink(admin, profile, authUserId);

        const session = await verifyMagicLink(auth, existingUserLink.properties.hashed_token);
        if (session.user.id !== authUserId) {
          throw new Error('Sesi autentikasi tidak sesuai dengan profil yang ditautkan.');
        }
        await resetRateLimit(admin, identifierHash);
        return jsonResponse(200, { session });
      }
      authUserId = createdUser.user.id;

      try {
        await ensureProfileAuthLink(admin, profile, authUserId);
      } catch (error) {
        await admin.auth.admin.deleteUser(authUserId);
        throw error;
      }
    }

    const session = await createMagicLinkSession(admin, auth, email);
    if (session.user.id !== authUserId) {
      throw new Error('Sesi autentikasi tidak sesuai dengan profil yang ditautkan.');
    }
    await resetRateLimit(admin, identifierHash);
    return jsonResponse(200, { session });
  } catch (error) {
    console.error('Auth login failed:', error);
    return jsonResponse(500, { error: 'Layanan login sedang mengalami gangguan. Silakan coba kembali.' });
  }
});
