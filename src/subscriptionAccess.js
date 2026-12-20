const normalize = (value) => String(value || '').trim().toLowerCase();

export function isTrialExpired(profile, now = Date.now()) {
  if (normalize(profile?.subscription_plan) !== 'free_trial') return false;

  const trialEndsAt = new Date(profile.trial_ends_at).getTime();
  return !Number.isFinite(trialEndsAt) || now > trialEndsAt;
}

export function hasActivePaidSubscription(profile) {
  const plan = normalize(profile?.subscription_plan);
  return (
    normalize(profile?.subscription_status) === 'active' &&
    plan !== '' &&
    plan !== 'free_trial' &&
    plan !== 'pending'
  );
}

export function canAccessOwnerDashboard(profile, now = Date.now()) {
  return (
    hasActivePaidSubscription(profile) ||
    (normalize(profile?.subscription_status) === 'active' &&
      normalize(profile?.subscription_plan) === 'free_trial' &&
      !isTrialExpired(profile, now))
  );
}
