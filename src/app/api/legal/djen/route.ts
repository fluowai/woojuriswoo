import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  getOfficeOpsStore,
  syncOabMonitorDjen,
} from "@/lib/legal/office-ops";
import {
  isHomologationDemoMode,
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";
import { getAccountBillingSnapshot } from "@/lib/saas/billing";

export async function GET(request: Request) {
  try {
    const user = await requireLegalPermission(request, "cases", "read");
    const ops = getOfficeOpsStore();
    return NextResponse.json({
      monitors: ops.oabMonitors.filter((m) => m.account_id === user.accountId),
      publications: ops.djenPublications.filter(
        (p) => p.account_id === user.accountId,
      ),
    });
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireLegalPermission(request, "cases", "write");
    const body = (await request.json()) as {
      action?: "add_monitor" | "sync";
      lawyer_name?: string;
      oab_number?: string;
      oab_uf?: string;
      monitor_id?: string;
    };
    const ops = getOfficeOpsStore();

    if (body.action === "sync") {
      if (!body.monitor_id) {
        return NextResponse.json(
          { error: "Informe monitor_id para sincronizar." },
          { status: 400 },
        );
      }
      const result = await syncOabMonitorDjen({
        accountId: user.accountId,
        monitorId: body.monitor_id,
        useHomologationFallback: isHomologationDemoMode(),
      });
      return NextResponse.json(result);
    }

    // add_monitor
    const lawyerName = String(body.lawyer_name ?? "").trim();
    const oabNumber = String(body.oab_number ?? "").replace(/\D/g, "");
    const oabUf = String(body.oab_uf ?? "").trim().toUpperCase().slice(0, 2);

    if (!lawyerName || !oabNumber || oabUf.length !== 2) {
      return NextResponse.json(
        { error: "Informe nome do advogado, número da OAB e UF (2 letras)." },
        { status: 400 },
      );
    }

    const billing = getAccountBillingSnapshot(user.accountId);
    const currentCount = ops.oabMonitors.filter(
      (m) => m.account_id === user.accountId && m.is_active,
    ).length;
    if (
      billing.plan.max_oab_monitors >= 0 &&
      currentCount >= billing.plan.max_oab_monitors
    ) {
      return NextResponse.json(
        {
          error: `Limite de OABs monitoradas atingido para o plano ${billing.plan.name} (${currentCount}/${billing.plan.max_oab_monitors}).`,
          code: "plan_quota_exceeded",
        },
        { status: 402 },
      );
    }

    const duplicate = ops.oabMonitors.find(
      (m) =>
        m.account_id === user.accountId &&
        m.oab_number === oabNumber &&
        m.oab_uf === oabUf,
    );
    if (duplicate) {
      return NextResponse.json(
        { error: `A OAB ${oabNumber}/${oabUf} já está sendo monitorada.` },
        { status: 409 },
      );
    }

    const monitor = {
      id: `oab-mon-${randomUUID().slice(0, 8)}`,
      account_id: user.accountId,
      lawyer_name: lawyerName,
      oab_number: oabNumber,
      oab_uf: oabUf,
      is_active: true,
      last_synced_at: null,
      last_sync_status: "nunca_sincronizado" as const,
      last_sync_message: "Pronto para sincronização inicial.",
      publications_found_total: 0,
      created_at: new Date().toISOString(),
    };
    ops.oabMonitors.unshift(monitor);
    return NextResponse.json({ monitor }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && !("status" in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return legalErrorResponse(err);
  }
}
