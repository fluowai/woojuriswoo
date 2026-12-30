import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  getOfficeOpsStore,
  type OfficeProductivityTask,
} from "@/lib/legal/office-ops";
import {
  legalErrorResponse,
  requireLegalPermission,
} from "@/lib/legal/server-context";

export async function GET(request: Request) {
  try {
    const user = await requireLegalPermission(request, "deadlines", "read");
    const tasks = getOfficeOpsStore().productivityTasks.filter(
      (t) => t.account_id === user.accountId,
    );
    return NextResponse.json({ tasks });
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireLegalPermission(request, "deadlines", "write");
    const body = (await request.json()) as {
      title?: string;
      category?: OfficeProductivityTask["category"];
      priority?: OfficeProductivityTask["priority"];
      productivity_points?: number;
      assigned_name?: string;
      due_date?: string;
    };
    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Informe o título da tarefa." }, { status: 400 });
    }
    const task: OfficeProductivityTask = {
      id: `otask-${randomUUID().slice(0, 8)}`,
      account_id: user.accountId,
      matter_id: null,
      title: body.title.trim(),
      category: body.category ?? "peticao",
      status: "a_fazer",
      priority: body.priority ?? "media",
      productivity_points: Math.max(0, Math.min(500, Math.round(body.productivity_points ?? 15))),
      assigned_name: body.assigned_name?.trim() || user.fullName,
      due_date: body.due_date ?? null,
      completed_at: null,
    };
    getOfficeOpsStore().productivityTasks.unshift(task);
    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    return legalErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireLegalPermission(request, "deadlines", "write");
    const body = (await request.json()) as {
      task_id?: string;
      status?: OfficeProductivityTask["status"];
    };
    if (!body.task_id || !body.status) {
      return NextResponse.json(
        { error: "Informe task_id e status." },
        { status: 400 },
      );
    }
    const task = getOfficeOpsStore().productivityTasks.find(
      (t) => t.id === body.task_id && t.account_id === user.accountId,
    );
    if (!task) {
      return NextResponse.json({ error: "Tarefa não encontrada." }, { status: 404 });
    }
    task.status = body.status;
    task.completed_at =
      body.status === "concluida" ? new Date().toISOString() : null;
    return NextResponse.json({ task });
  } catch (err) {
    return legalErrorResponse(err);
  }
}
