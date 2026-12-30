-- ============================================================
-- 070_saas_billing_platform.sql
-- WooJuris SaaS — Camada Multi-Tenant de Planos, Assinaturas,
-- Conexões de Pagamento (Mercado Pago, PagBank, AbacatePay,
-- Asaas e Stripe), Checkout Idempotente e Auditoria Platform.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  audience text NOT NULL DEFAULT 'law_firm' CHECK (audience IN ('law_firm', 'reseller')),
  billing_interval text NOT NULL DEFAULT 'monthly' CHECK (billing_interval IN ('monthly', 'yearly')),
  price_cents integer CHECK (price_cents IS NULL OR price_cents > 0),
  trial_days integer NOT NULL DEFAULT 7 CHECK (trial_days >= 0 AND trial_days <= 90),
  max_users integer NOT NULL DEFAULT 1,
  max_cases integer NOT NULL DEFAULT 50,
  max_oab_monitors integer NOT NULL DEFAULT 1,
  max_whatsapp_channels integer NOT NULL DEFAULT 1,
  max_ai_messages_month integer NOT NULL DEFAULT 500,
  modules text[] NOT NULL DEFAULT ARRAY[
    'inbox', 'funil', 'clients', 'conflicts', 'matters',
    'cases', 'djen', 'communications', 'deadlines', 'agenda',
    'proposals', 'documents', 'contracts', 'finance', 'portal', 'support'
  ],
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.account_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL UNIQUE REFERENCES public.accounts(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id),
  status text NOT NULL DEFAULT 'trialing' CHECK (
    status IN ('trialing', 'active', 'past_due', 'canceled', 'suspended')
  ),
  provider text CHECK (
    provider IS NULL OR provider IN ('mercadopago', 'pagbank', 'abacatepay', 'asaas', 'stripe')
  ),
  provider_subscription_id text,
  trial_ends_at timestamptz,
  current_period_start timestamptz NOT NULL DEFAULT now(),
  current_period_end timestamptz,
  canceled_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.platform_payment_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type text NOT NULL CHECK (scope_type IN ('platform', 'reseller')),
  reseller_id uuid,
  provider text NOT NULL CHECK (
    provider IN ('mercadopago', 'pagbank', 'abacatepay', 'asaas', 'stripe')
  ),
  environment text NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production')),
  credentials_encrypted text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'untested' CHECK (status IN ('untested', 'active', 'error')),
  last_tested_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_connections_platform_unique
  ON public.platform_payment_connections (scope_type)
  WHERE reseller_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_connections_reseller_unique
  ON public.platform_payment_connections (scope_type, reseller_id)
  WHERE reseller_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.billing_checkout_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id),
  provider text NOT NULL CHECK (
    provider IN ('mercadopago', 'pagbank', 'abacatepay', 'asaas', 'stripe')
  ),
  provider_session_id text NOT NULL,
  provider_payment_id text,
  payment_connection_id uuid REFERENCES public.platform_payment_connections(id),
  payment_environment text NOT NULL DEFAULT 'sandbox' CHECK (payment_environment IN ('sandbox', 'production')),
  checkout_url text NOT NULL,
  pix_qr_code text,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL DEFAULT 'BRL',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'failed', 'canceled')),
  provider_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_billing_checkout_account
  ON public.billing_checkout_sessions (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.billing_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  checkout_id uuid REFERENCES public.billing_checkout_sessions(id),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, event_id)
);

CREATE TABLE IF NOT EXISTS public.platform_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid,
  actor_role text NOT NULL,
  scope_account_id uuid,
  operation text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  outcome text NOT NULL CHECK (outcome IN ('success', 'denied', 'error')),
  summary text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Função transacional e idempotente para liquidar checkout aprovado
CREATE OR REPLACE FUNCTION public.settle_billing_checkout(
  p_checkout_id uuid,
  p_provider text,
  p_session_id text,
  p_amount_cents integer,
  p_payment_id text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.billing_checkout_sessions%ROWTYPE;
  v_period_end timestamptz;
BEGIN
  SELECT * INTO v_session
  FROM public.billing_checkout_sessions
  WHERE id = p_checkout_id
    AND provider = p_provider
    AND provider_session_id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'checkout_not_found';
  END IF;

  IF v_session.status = 'paid' THEN
    RETURN false;
  END IF;

  IF v_session.status <> 'pending' THEN
    RAISE EXCEPTION 'checkout_invalid_status:%', v_session.status;
  END IF;

  IF v_session.amount_cents <> p_amount_cents THEN
    RAISE EXCEPTION 'checkout_amount_mismatch';
  END IF;

  SELECT CASE WHEN billing_interval = 'yearly'
    THEN now() + interval '1 year'
    ELSE now() + interval '1 month'
  END INTO v_period_end
  FROM public.plans
  WHERE id = v_session.plan_id;

  UPDATE public.billing_checkout_sessions
  SET status = 'paid',
      provider_payment_id = p_payment_id,
      paid_at = now(),
      updated_at = now()
  WHERE id = p_checkout_id;

  INSERT INTO public.account_subscriptions (
    account_id, plan_id, status, provider, provider_subscription_id,
    current_period_start, current_period_end, canceled_at, updated_at
  )
  VALUES (
    v_session.account_id, v_session.plan_id, 'active', p_provider, p_payment_id,
    now(), v_period_end, NULL, now()
  )
  ON CONFLICT (account_id) DO UPDATE SET
    plan_id = EXCLUDED.plan_id,
    status = 'active',
    provider = EXCLUDED.provider,
    provider_subscription_id = EXCLUDED.provider_subscription_id,
    current_period_start = EXCLUDED.current_period_start,
    current_period_end = EXCLUDED.current_period_end,
    canceled_at = NULL,
    updated_at = now();

  RETURN true;
END;
$$;

-- RLS rigoroso: credenciais de pagamento jamais expostas para clientes comuns
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_payment_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plans_read_active ON public.plans;
CREATE POLICY plans_read_active ON public.plans
  FOR SELECT TO authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS account_subscriptions_read_own ON public.account_subscriptions;
CREATE POLICY account_subscriptions_read_own ON public.account_subscriptions
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT p.account_id FROM public.profiles p WHERE p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS billing_checkouts_read_own ON public.billing_checkout_sessions;
CREATE POLICY billing_checkouts_read_own ON public.billing_checkout_sessions
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT p.account_id FROM public.profiles p WHERE p.user_id = auth.uid()
    )
  );

-- Nenhuma policy pública para platform_payment_connections, billing_webhook_events
-- ou platform_audit_logs: acesso exclusivo via service_role no backend autenticado.

GRANT SELECT ON public.plans, public.account_subscriptions, public.billing_checkout_sessions TO authenticated;
REVOKE ALL ON public.platform_payment_connections, public.billing_webhook_events, public.platform_audit_logs FROM anon, authenticated;

-- Seed inicial de planos jurídicos brasileiros (referência de mercado 2026)
INSERT INTO public.plans (
  code, name, description, audience, billing_interval, price_cents,
  trial_days, max_users, max_cases, max_oab_monitors, max_whatsapp_channels,
  max_ai_messages_month, modules, sort_order
)
VALUES
  (
    'solo', 'Solo',
    'Para advogado autônomo gerenciar atendimento, propostas, processos DataJud/DJEN, prazos e financeiro em um único painel.',
    'law_firm', 'monthly', 9900, 7, 1, 100, 1, 1, 1000,
    ARRAY['inbox','funil','clients','conflicts','matters','cases','djen','communications','deadlines','agenda','proposals','documents','contracts','finance','portal','support'],
    1
  ),
  (
    'escritorio', 'Escritório',
    'Preço fixo por banca com equipe, portal do cliente, suporte integrado, WhatsApp e monitoramento DJEN multi-OAB.',
    'law_firm', 'monthly', 19900, 7, 10, 1000, 5, 2, 5000,
    ARRAY['inbox','funil','clients','conflicts','matters','cases','djen','communications','deadlines','agenda','proposals','documents','contracts','finance','portal','support','automations','ai_assist'],
    2
  ),
  (
    'banca_pro', 'Banca Pro',
    'Operação completa com usuários e processos ilimitados, fluxos, IA com base de conhecimento, relatórios gerenciais e auditoria LGPD.',
    'law_firm', 'monthly', 39900, 14, -1, -1, 20, 5, 25000,
    ARRAY['inbox','funil','clients','conflicts','matters','cases','djen','communications','deadlines','agenda','proposals','documents','contracts','finance','portal','support','automations','flows','broadcasts','ai_assist','reports','api_access'],
    3
  ),
  (
    'whitelabel', 'Revenda White Label',
    'Para consultorias e operações jurídicas comercializarem a plataforma com marca própria e gestão de múltiplos escritórios.',
    'reseller', 'monthly', 99000, 14, -1, -1, -1, -1, -1,
    ARRAY['inbox','funil','clients','conflicts','matters','cases','djen','communications','deadlines','agenda','proposals','documents','contracts','finance','portal','support','automations','flows','broadcasts','ai_assist','reports','api_access','white_label'],
    4
  )
ON CONFLICT (code) DO NOTHING;
