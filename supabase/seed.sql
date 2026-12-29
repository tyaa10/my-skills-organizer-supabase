-- Local test seed (applied by `supabase db reset` after the baseline migration).
-- Local-only dummy credentials; e2e reads them from gitignored tests/.env.localtest.
-- Both auth users are created directly in auth.users with confirmed e-mail; the
-- on_auth_user_created trigger fills public.users and public.userdata.
-- Passwords are bcrypt-hashed with extensions.crypt (local Supabase pgcrypto).

INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change
) VALUES
(
    '00000000-0000-0000-0000-000000000000',
    '11111111-1111-4111-8111-111111111111',
    'authenticated',
    'authenticated',
    'local-test@example.com',
    extensions.crypt('local-test-pass-123', extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
),
(
    '00000000-0000-0000-0000-000000000000',
    '22222222-2222-4222-8222-222222222222',
    'authenticated',
    'authenticated',
    'local-other@example.com',
    extensions.crypt('local-other-pass-123', extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
) VALUES
(
    '11111111-1111-4111-8111-111111111111',
    '11111111-1111-4111-8111-111111111111',
    '{"sub":"11111111-1111-4111-8111-111111111111","email":"local-test@example.com"}'::jsonb,
    'email',
    '11111111-1111-4111-8111-111111111111',
    now(),
    now(),
    now()
),
(
    '22222222-2222-4222-8222-222222222222',
    '22222222-2222-4222-8222-222222222222',
    '{"sub":"22222222-2222-4222-8222-222222222222","email":"local-other@example.com"}'::jsonb,
    'email',
    '22222222-2222-4222-8222-222222222222',
    now(),
    now(),
    now()
)
ON CONFLICT DO NOTHING;

-- Foreign (second user) public template for RLS contracts: visible to all,
-- but not editable/deletable by the first local test user.
INSERT INTO public.templates (id, user_id, title, description, access, created_at, updated_at)
VALUES (
    '33333333-3333-4333-8333-333333333333',
    '22222222-2222-4222-8222-222222222222',
    'Local RLS foreign public template',
    'Seed template owned by the second local user (public read-only for others)',
    true,
    now(),
    now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.template_nodes (
    id,
    template_id,
    title,
    type,
    description,
    access,
    status,
    dependencies_satisfied,
    radius,
    top,
    left_pos,
    created_at,
    updated_at
) VALUES (
    '44444444-4444-4444-8444-444444444444',
    '33333333-3333-4333-8333-333333333333',
    'Foreign template node',
    '1',
    'Node of the seeded foreign public template',
    true,
    '1',
    true,
    50,
    0,
    0,
    now(),
    now()
)
ON CONFLICT (id) DO NOTHING;
