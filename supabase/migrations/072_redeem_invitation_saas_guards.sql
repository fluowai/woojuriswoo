-- ============================================================
-- 072_redeem_invitation_saas_guards.sql
-- Atualiza public.redeem_invitation para checar todas as novas
-- tabelas com account_id introduzidas pelas migrações 070 e 071
-- antes de permitir a exclusão de uma conta solo.
-- ============================================================

CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;
  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;
  IF v_old_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;
  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;
  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;
  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM waha_instances WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM office_units WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM teams WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM team_members WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM role_permission_grants WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM break_glass_grants WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM audit_events WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM retention_holds WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM data_subject_requests WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM saas_subscriptions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM people_entities WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM entity_relationships WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM legal_intakes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM appointments WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conflict_checks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conflict_candidates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM matters WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM matter_members WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM matter_access_grants WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM matter_parties WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM checklist_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM checklist_template_versions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM matter_checklists WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM court_cases WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM matter_case_links WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM case_source_records WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM case_movements WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM legal_communications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM court_calendars WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM calendar_exceptions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deadlines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deadline_revisions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM hearings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM legal_tasks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM protocols WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM document_versions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM document_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM document_template_versions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contracts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contract_versions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM signature_requests WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM signature_events WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM portal_invitations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM portal_publications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM client_fund_accounts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM fee_terms WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM receivables WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM installments WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM expenses WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM payments WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM settlement_allocations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ledger_entries WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM reconciliation_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM integration_connections WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM sync_jobs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM inbox_events WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM outbox_events WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM csv_import_batches WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_assist_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM account_subscriptions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM billing_checkout_sessions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM legal_oab_monitors WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM legal_djen_publications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM legal_proposals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM legal_support_tickets WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM legal_office_tasks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM legal_onboarding_steps WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;
  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;
  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;
  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;
  DELETE FROM accounts WHERE id = v_old_account_id;
  RETURN v_inv.account_id;
END;
$$;
ALTER FUNCTION public.redeem_invitation(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.redeem_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(TEXT) TO authenticated;
