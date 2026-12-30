-- ============================================================
-- 071_legal_all_in_one_ops.sql
-- WooJuris All-in-One — Monitoramento DJEN por OAB,
-- Propostas/Fechamento Comercial, Suporte ao Cliente com SLA,
-- Quadro de Tarefas com Produtividade e Onboarding Guiado.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.legal_oab_monitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  lawyer_name text NOT NULL,
  oab_number text NOT NULL,
  oab_uf char(2) NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  last_synced_at timestamptz,
  last_sync_status text NOT NULL DEFAULT 'nunca_sincronizado' CHECK (
    last_sync_status IN ('nunca_sincronizado', 'ok', 'homologacao', 'geo_blocked', 'rate_limited', 'erro')
  ),
  last_sync_message text,
  publications_found_total integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, oab_number, oab_uf)
);

CREATE TABLE IF NOT EXISTS public.legal_djen_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  monitor_id uuid REFERENCES public.legal_oab_monitors(id) ON DELETE SET NULL,
  external_id text NOT NULL,
  publication_hash text,
  cnj_number text,
  tribunal_sigla text,
  orgao_julgador text,
  communication_type text,
  data_disponibilizacao date NOT NULL,
  data_publicacao_estimada date NOT NULL,
  inicio_prazo_estimado date NOT NULL,
  texto_resumo text NOT NULL,
  texto_completo text,
  certidao_url text,
  sent_to_communications boolean NOT NULL DEFAULT false,
  synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, external_id)
);

CREATE TABLE IF NOT EXISTS public.legal_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  public_token text NOT NULL UNIQUE,
  intake_id uuid,
  client_id uuid,
  client_name text NOT NULL,
  client_email text,
  client_phone text,
  practice_area text NOT NULL,
  title text NOT NULL,
  scope_summary text NOT NULL,
  fee_model text NOT NULL DEFAULT 'fixo' CHECK (fee_model IN ('fixo', 'exito', 'hibrido', 'mensal')),
  upfront_cents bigint NOT NULL DEFAULT 0 CHECK (upfront_cents >= 0),
  installment_count integer NOT NULL DEFAULT 1 CHECK (installment_count >= 1 AND installment_count <= 60),
  installment_cents bigint NOT NULL DEFAULT 0 CHECK (installment_cents >= 0),
  success_fee_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (success_fee_percent >= 0 AND success_fee_percent <= 100),
  status text NOT NULL DEFAULT 'rascunho' CHECK (
    status IN ('rascunho', 'enviada', 'aceita', 'convertida', 'recusada', 'expirada')
  ),
  valid_until date,
  accepted_at timestamptz,
  accepted_by_name text,
  accepted_ip_hash text,
  converted_matter_id uuid,
  converted_contract_id uuid,
  converted_at timestamptz,
  idempotency_key text UNIQUE,
  created_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.legal_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  matter_id uuid,
  client_id uuid,
  client_name text NOT NULL,
  subject text NOT NULL,
  category text NOT NULL DEFAULT 'andamento' CHECK (
    category IN ('andamento', 'documento', 'financeiro', 'audiencia', 'geral')
  ),
  channel text NOT NULL DEFAULT 'portal' CHECK (channel IN ('portal', 'whatsapp', 'email', 'telefone')),
  priority text NOT NULL DEFAULT 'media' CHECK (priority IN ('baixa', 'media', 'alta', 'urgente')),
  status text NOT NULL DEFAULT 'aberto' CHECK (
    status IN ('aberto', 'em_atendimento', 'aguardando_cliente', 'resolvido')
  ),
  assigned_user_id uuid,
  sla_due_at timestamptz,
  messages jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.legal_office_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  matter_id uuid,
  case_number text,
  title text NOT NULL,
  description text,
  category text NOT NULL DEFAULT 'peticao' CHECK (
    category IN ('atendimento', 'proposta', 'peticao', 'audiencia', 'protocolo', 'cobranca', 'suporte')
  ),
  status text NOT NULL DEFAULT 'a_fazer' CHECK (
    status IN ('a_fazer', 'em_andamento', 'aguardando_cliente', 'concluida')
  ),
  priority text NOT NULL DEFAULT 'media' CHECK (priority IN ('baixa', 'media', 'alta', 'critica')),
  productivity_points integer NOT NULL DEFAULT 10 CHECK (productivity_points >= 0 AND productivity_points <= 500),
  assigned_user_id uuid,
  due_date date,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.legal_onboarding_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  step_key text NOT NULL,
  completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  UNIQUE (account_id, step_key)
);

-- RLS multi-tenant
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'legal_oab_monitors',
    'legal_djen_publications',
    'legal_proposals',
    'legal_support_tickets',
    'legal_office_tasks',
    'legal_onboarding_steps'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_tenant_isolation ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_tenant_isolation ON public.%I FOR ALL TO authenticated USING (account_id IN (SELECT p.account_id FROM public.profiles p WHERE p.user_id = auth.uid())) WITH CHECK (account_id IN (SELECT p.account_id FROM public.profiles p WHERE p.user_id = auth.uid()))',
      tbl, tbl
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl);
  END LOOP;
END $$;
