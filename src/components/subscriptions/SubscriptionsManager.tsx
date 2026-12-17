"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, CheckCircle2, Clock, CreditCard, Plus, SearchX, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SearchInput } from "@/components/ui/SearchInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn, formatDate, formatRupees } from "@/lib/utils";
import { useCountry } from "@/store/CountryContext";
import { useAccess } from "@/store/AccessContext";
import type { Plan } from "@/types";

interface AdminSubscriptionRow {
  id: string;
  country?: string;
  planName: string;
  price: number;
  durationDays: number;
  startsAt: string;
  expiresAt: string;
  status: "active" | "upcoming" | "expired" | "cancelled";
  daysLeft: number;
  source: "app" | "admin";
  paymentRef?: string | null;
  boughtAt?: string;
  user: {
    id: string;
    name?: string;
    email?: string;
    phone?: string;
  } | null;
}

interface CustomerOption {
  id: string;
  name?: string;
  email?: string;
}

type StatusFilter = "all" | "active" | "expired" | "cancelled";

const statusTone: Record<AdminSubscriptionRow["status"], "green" | "blue" | "gray" | "red"> = {
  active: "green",
  upcoming: "blue",
  expired: "gray",
  cancelled: "red",
};

export function SubscriptionsManager() {
  const { country } = useCountry();
  const { can } = useAccess();
  const [rows, setRows] = useState<AdminSubscriptionRow[]>([]);
  const [counts, setCounts] = useState({ total: 0, active: 0, upcoming: 0, expired: 0, cancelled: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [grantOpen, setGrantOpen] = useState(false);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [granting, setGranting] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "error" } | null>(null);

  const fetchSubscriptions = useCallback(async () => {
    const res = await fetch("/api/subscriptions?limit=200", { cache: "no-store" });
    const body = (await res.json().catch(() => null)) as {
      success?: boolean;
      message?: string;
      data?: AdminSubscriptionRow[];
      counts?: { total: number; active: number; upcoming: number; expired: number; cancelled: number };
    } | null;
    if (!res.ok || !body?.success) throw new Error(body?.message || "Couldn't load subscriptions.");
    const list = body.data ?? [];
    const nextCounts = body.counts ?? {
      total: list.length,
      active: list.filter((r) => r.status === "active").length,
      upcoming: list.filter((r) => r.status === "upcoming").length,
      expired: list.filter((r) => r.status === "expired").length,
      cancelled: list.filter((r) => r.status === "cancelled").length,
    };
    return { list, counts: nextCounts };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSubscriptions();
      setRows(data.list);
      setCounts(data.counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load subscriptions.");
    } finally {
      setLoading(false);
    }
  }, [fetchSubscriptions]);

  useEffect(() => {
    let cancelled = false;
    fetchSubscriptions()
      .then((data) => {
        if (cancelled) return;
        setRows(data.list);
        setCounts(data.counts);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load subscriptions.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchSubscriptions]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(id);
  }, [notice]);

  const openGrant = async () => {
    setGrantOpen(true);
    try {
      const [custRes, planRes] = await Promise.all([
        fetch("/api/users?limit=200", { cache: "no-store" }),
        fetch("/api/plans", { cache: "no-store" }),
      ]);
      const custBody = (await custRes.json().catch(() => null)) as { data?: CustomerOption[] } | null;
      const planBody = (await planRes.json().catch(() => null)) as { data?: Plan[] } | null;
      const custList = custBody?.data ?? [];
      const planList = (planBody?.data ?? []).filter((p) => p.isActive);
      setCustomers(custList);
      setPlans(planList);
      if (custList[0] && !selectedUserId) setSelectedUserId(custList[0].id);
      if (planList[0] && !selectedPlanId) setSelectedPlanId(planList[0].id);
    } catch {
      // ignore; modal shows empty list
    }
  };

  const handleCancel = async (row: AdminSubscriptionRow) => {
    if (!row.user?.id) return;
    setBusyId(row.id);
    try {
      const res = await fetch(
        `/api/users/${encodeURIComponent(row.user.id)}/subscriptions/${encodeURIComponent(row.id)}/cancel`,
        { method: "PATCH" }
      );
      const body = (await res.json().catch(() => null)) as { success?: boolean; message?: string } | null;
      if (!res.ok || !body?.success) throw new Error(body?.message || "Couldn't cancel subscription.");
      setNotice({ text: `Cancelled ${row.planName} for ${row.user.name || "customer"}`, tone: "ok" });
      await load();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : "Couldn't cancel subscription.", tone: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId || !selectedPlanId) return;
    setGranting(true);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(selectedUserId)}/subscriptions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: selectedPlanId }),
      });
      const body = (await res.json().catch(() => null)) as { success?: boolean; message?: string } | null;
      if (!res.ok || !body?.success) throw new Error(body?.message || "Couldn't grant subscription.");
      setNotice({ text: "Subscription granted", tone: "ok" });
      setGrantOpen(false);
      await load();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : "Couldn't grant subscription.", tone: "error" });
    } finally {
      setGranting(false);
    }
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (!q) return true;
      return (
        r.planName.toLowerCase().includes(q) ||
        (r.user?.name || "").toLowerCase().includes(q) ||
        (r.user?.email || "").toLowerCase().includes(q) ||
        (r.user?.phone || "").toLowerCase().includes(q)
      );
    });
  }, [rows, filter, query]);

  const activeRevenue = useMemo(
    () => rows.filter((r) => r.status !== "cancelled").reduce((sum, r) => sum + (Number(r.price) || 0), 0),
    [rows]
  );

  const tabs: { value: StatusFilter; label: string; count: number }[] = [
    { value: "all", label: "All", count: counts.total },
    { value: "active", label: "Active", count: counts.active },
    { value: "expired", label: "Expired", count: counts.expired },
    { value: "cancelled", label: "Cancelled", count: counts.cancelled },
  ];

  return (
    <div>
      <PageHeader
        icon={CreditCard}
        title="Subscriptions"
        description={`Customer subscriptions in ${country.name} (${country.currencyCode})`}
        actions={
          can("customers.manage") ? (
            <Button onClick={openGrant}>
              <Plus className="h-4 w-4" /> Grant subscription
            </Button>
          ) : undefined
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <CreditCard className="h-5 w-5" />
          </span>
          <div>
            {loading ? <Skeleton className="h-6 w-10" /> : <p className="text-xl font-semibold tabular-nums text-foreground">{counts.total}</p>}
            <p className="text-xs text-muted">Total</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-success-soft text-success">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div>
            {loading ? <Skeleton className="h-6 w-10" /> : <p className="text-xl font-semibold tabular-nums text-foreground">{counts.active}</p>}
            <p className="text-xs text-muted">Active</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-3 text-muted">
            <Clock className="h-5 w-5" />
          </span>
          <div>
            {loading ? <Skeleton className="h-6 w-10" /> : <p className="text-xl font-semibold tabular-nums text-foreground">{counts.expired}</p>}
            <p className="text-xs text-muted">Expired</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-info-soft text-info">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            {loading ? <Skeleton className="h-6 w-16" /> : <p className="text-xl font-semibold tabular-nums text-foreground">{formatRupees(activeRevenue)}</p>}
            <p className="text-xs text-muted">Revenue ({country.currencyCode})</p>
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div role="tablist" aria-label="Filter subscriptions" className="flex flex-wrap gap-1 rounded-xl bg-surface-2 p-1 ring-1 ring-border">
            {tabs.map((t) => (
              <button
                key={t.value}
                role="tab"
                aria-selected={filter === t.value}
                onClick={() => setFilter(t.value)}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-all",
                  filter === t.value ? "bg-surface text-primary shadow-sm ring-1 ring-border" : "text-muted hover:text-foreground"
                )}
              >
                {t.label}
                {!loading && (
                  <span className="rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted">
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>
          <SearchInput value={query} onChange={setQuery} placeholder="Search customer or plan..." />
        </div>

        {error && (
          <div className="flex items-center justify-between border-b border-border bg-danger-soft px-4 py-2 text-xs text-danger">
            <span>{error}</span>
            <button onClick={load} className="font-medium underline">
              Retry
            </button>
          </div>
        )}

        <div className="p-4">
          {loading ? (
            <Skeleton className="h-64 w-full rounded-xl" />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title={`No subscriptions in ${country.name}`}
              description="Customer subscriptions for this country will appear here once families subscribe."
            />
          ) : visible.length === 0 ? (
            <EmptyState icon={SearchX} title="No subscriptions match" description="Try another search or status filter." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                    <th className="pb-3 pr-4 font-semibold">Customer</th>
                    <th className="pb-3 pr-4 font-semibold">Plan</th>
                    <th className="pb-3 pr-4 font-semibold">Amount</th>
                    <th className="pb-3 pr-4 font-semibold">Period</th>
                    <th className="pb-3 pr-4 font-semibold">Status</th>
                    <th className="pb-3 pr-4 font-semibold">Source</th>
                    {can("customers.manage") && <th className="pb-3 text-right font-semibold">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visible.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-2/50">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-foreground">{row.user?.name || "Customer"}</p>
                        <p className="text-xs text-muted">{row.user?.email || row.user?.phone || "—"}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-foreground">{row.planName}</p>
                        <p className="text-xs text-muted">{row.durationDays} days</p>
                      </td>
                      <td className="py-3 pr-4 font-semibold tabular-nums text-foreground">{formatRupees(row.price)}</td>
                      <td className="py-3 pr-4 text-xs text-muted">
                        {formatDate(row.startsAt)} – {formatDate(row.expiresAt)}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge tone={statusTone[row.status]} dot>
                          {row.status}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 text-xs uppercase text-muted">{row.source}</td>
                      {can("customers.manage") && (
                        <td className="py-3 text-right">
                          {(row.status === "active" || row.status === "upcoming") && row.user?.id ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="text-danger"
                              disabled={busyId === row.id}
                              onClick={() => handleCancel(row)}
                            >
                              <Ban className="h-3.5 w-3.5" />
                              {busyId === row.id ? "Cancelling…" : "Cancel"}
                            </Button>
                          ) : (
                            <span className="text-xs text-subtle">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      {grantOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={() => !granting && setGrantOpen(false)} />
          <form onSubmit={handleGrant} className="relative w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
            <button
              type="button"
              onClick={() => setGrantOpen(false)}
              disabled={granting}
              aria-label="Close"
              className="absolute right-4 top-4 rounded-lg p-1 text-subtle hover:bg-surface-3"
            >
              <X className="h-4 w-4" />
            </button>
            <h3 className="text-base font-semibold text-foreground">Grant subscription ({country.name})</h3>
            <p className="mt-1 text-xs text-muted">Assign an active {country.name} plan to a customer in {country.name}.</p>

            <div className="mt-4 space-y-4">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-fg-2">Customer</span>
                <select
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg-2"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  required
                >
                  {customers.length === 0 && <option value="">No customers in {country.name}</option>}
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name || c.email} ({c.email})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-fg-2">Plan</span>
                <select
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg-2"
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  required
                >
                  {plans.length === 0 && <option value="">No active plans in {country.name}</option>}
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatRupees(p.price)} ({p.durationDays} days)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setGrantOpen(false)} disabled={granting}>
                Cancel
              </Button>
              <Button type="submit" disabled={granting || !selectedUserId || !selectedPlanId}>
                {granting ? "Granting…" : "Grant plan"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={cn(
            "fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 animate-pop-in rounded-xl px-4 py-2.5 text-sm font-medium shadow-xl",
            notice.tone === "ok" ? "bg-foreground text-background" : "bg-danger-solid text-white"
          )}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
}
