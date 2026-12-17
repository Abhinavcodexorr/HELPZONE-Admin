import { NextRequest, NextResponse } from "next/server";
import { backendFetch } from "@/lib/server/backend";
import { requireSession } from "@/lib/auth/guard";

type Ctx = { params: Promise<{ id: string; subId: string }> };

export async function PATCH(_req: NextRequest, { params }: Ctx) {
  const denied = await requireSession();
  if (denied) return denied;
  const { id, subId } = await params;
  const { status, data } = await backendFetch(
    `/api/v1/admin/customers/${encodeURIComponent(id)}/subscriptions/${encodeURIComponent(subId)}/cancel`,
    { method: "PATCH" }
  );
  return NextResponse.json(data, { status });
}
