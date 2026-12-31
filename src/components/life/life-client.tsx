"use client";

import * as React from "react";
import {
  CheckCircle2,
  Compass,
  Home,
  Luggage,
  MapPin,
  Plus,
  Receipt,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";

type ObligationCategory =
  "INSURANCE" | "VEHICLE" | "ID_PASSPORT" | "LICENCE" | "WARRANTY" | "TAX_LEGAL" | "OTHER";

type ObligationStatus = "UPCOMING" | "IN_PROGRESS" | "USER_MARKED_COMPLETE";

interface ItineraryItemDto {
  id: string;
  dayNumber: number;
  title: string;
  location: string | null;
  notes: string | null;
  source: string;
}

interface PackingItemDto {
  id: string;
  label: string;
  packed: boolean;
}

interface TripDto {
  id: string;
  title: string;
  destination: string;
  timezone: string;
  startDate: string;
  endDate: string;
  budgetAmount: string | null;
  currency: string;
  notes: string | null;
  itineraryItems: ItineraryItemDto[];
  packingItems: PackingItemDto[];
}

interface HouseholdTaskDto {
  id: string;
  title: string;
  assigneeName: string | null;
  dueAt: string | null;
  completed: boolean;
  createdAt: string;
}

interface GroceryItemDto {
  id: string;
  name: string;
  quantity: string;
  purchased: boolean;
  createdAt: string;
}

interface HouseholdBillDto {
  id: string;
  title: string;
  amount: string;
  currency: string;
  dueAt: string;
  paid: boolean;
  paidAt: string | null;
}

interface MaintenanceRecordDto {
  id: string;
  assetName: string;
  taskSummary: string;
  nextDueAt: string | null;
  notes: string | null;
  createdAt: string;
}

interface HouseholdSnapshotDto {
  tasks: HouseholdTaskDto[];
  groceries: GroceryItemDto[];
  bills: HouseholdBillDto[];
  maintenance: MaintenanceRecordDto[];
}

interface ImportantDocumentDto {
  id: string;
  title: string;
  category: ObligationCategory;
  referenceNo: string | null;
  issuer: string | null;
  expiresAt: string | null;
  notes: string | null;
}

interface LifeObligationDto {
  id: string;
  title: string;
  category: ObligationCategory;
  dueAt: string;
  status: ObligationStatus;
  notes: string | null;
}

interface RadarItemDto {
  id: string;
  title: string;
  kind: string;
  category: ObligationCategory;
  dueAt: string;
  daysRemaining: number;
}

interface LifeAdminSnapshotDto {
  documents: ImportantDocumentDto[];
  obligations: LifeObligationDto[];
  radar: RadarItemDto[];
  disclaimer: string;
}

const CATEGORY_LABELS: Record<ObligationCategory, string> = {
  INSURANCE: "Insurance",
  VEHICLE: "Vehicle",
  ID_PASSPORT: "ID / Passport",
  LICENCE: "Licence",
  WARRANTY: "Warranty",
  TAX_LEGAL: "Tax & Legal",
  OTHER: "Other",
};

function fmtDate(iso: string): string {
  return iso.slice(0, 10);
}

function daysTone(days: number): StatusTone {
  if (days < 0) return "error";
  if (days <= 30) return "warning";
  return "healthy";
}

function daysLabel(days: number): string {
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return "Due today";
  return `${days}d remaining`;
}

export function LifeClient({
  workspaceId,
  initialTrips,
  initialHousehold,
  initialAdmin,
}: {
  workspaceId: string;
  initialTrips: TripDto[];
  initialHousehold: HouseholdSnapshotDto;
  initialAdmin: LifeAdminSnapshotDto;
}) {
  const [trips, setTrips] = React.useState<TripDto[]>(initialTrips);
  const [household, setHousehold] = React.useState<HouseholdSnapshotDto>(initialHousehold);
  const [admin, setAdmin] = React.useState<LifeAdminSnapshotDto>(initialAdmin);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Travel forms
  const [tripTitle, setTripTitle] = React.useState("");
  const [tripDestination, setTripDestination] = React.useState("");
  const [tripStart, setTripStart] = React.useState("2027-03-10");
  const [tripEnd, setTripEnd] = React.useState("2027-03-15");
  const [tripBudget, setTripBudget] = React.useState("");
  const [itineraryDraft, setItineraryDraft] = React.useState<
    Record<string, { day: string; title: string; location: string }>
  >({});
  const [packingDraft, setPackingDraft] = React.useState<Record<string, string>>({});

  // Household forms
  const [taskTitle, setTaskTitle] = React.useState("");
  const [taskAssignee, setTaskAssignee] = React.useState("");
  const [groceryName, setGroceryName] = React.useState("");
  const [groceryQty, setGroceryQty] = React.useState("1");
  const [billTitle, setBillTitle] = React.useState("");
  const [billAmount, setBillAmount] = React.useState("");
  const [billDue, setBillDue] = React.useState("2027-02-01");
  const [maintAsset, setMaintAsset] = React.useState("");
  const [maintSummary, setMaintSummary] = React.useState("");
  const [maintDue, setMaintDue] = React.useState("");

  // Life Admin form
  const [adminKind, setAdminKind] = React.useState<"obligation" | "document_record">("obligation");
  const [adminTitle, setAdminTitle] = React.useState("");
  const [adminCategory, setAdminCategory] = React.useState<ObligationCategory>("INSURANCE");
  const [adminDate, setAdminDate] = React.useState("2027-01-20");
  const [adminIssuer, setAdminIssuer] = React.useState("");
  const [adminRef, setAdminRef] = React.useState("");

  async function readError(res: Response): Promise<string> {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return body?.error?.message ?? `Request failed (${res.status}).`;
  }

  async function handleCreateTrip(e: React.FormEvent) {
    e.preventDefault();
    if (!tripTitle.trim() || !tripDestination.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/life/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: tripTitle.trim(),
          destination: tripDestination.trim(),
          timezone: "UTC",
          startDate: tripStart,
          endDate: tripEnd,
          budgetAmount: tripBudget.trim() ? tripBudget.trim() : null,
          currency: "USD",
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const created = ((await res.json()) as { data: TripDto }).data;
      setTrips((prev) => [...prev, created]);
      setTripTitle("");
      setTripDestination("");
      setTripBudget("");
      setBanner({ tone: "ok", text: `Trip "${created.title}" created.` });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddItinerary(tripId: string) {
    const draft = itineraryDraft[tripId] ?? { day: "1", title: "", location: "" };
    if (!draft.title.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/life/trips/${tripId}/itinerary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          dayNumber: Math.max(1, Number.parseInt(draft.day, 10) || 1),
          title: draft.title.trim(),
          location: draft.location.trim() || null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const item = ((await res.json()) as { data: ItineraryItemDto }).data;
      setTrips((prev) =>
        prev.map((t) =>
          t.id === tripId
            ? {
                ...t,
                itineraryItems: [...t.itineraryItems, item].sort(
                  (a, b) => a.dayNumber - b.dayNumber,
                ),
              }
            : t,
        ),
      );
      setItineraryDraft((prev) => ({
        ...prev,
        [tripId]: { day: draft.day, title: "", location: "" },
      }));
      setBanner({ tone: "ok", text: "Itinerary stop added." });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPacking(tripId: string) {
    const label = (packingDraft[tripId] ?? "").trim();
    if (!label) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/life/trips/${tripId}/packing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, label }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const item = ((await res.json()) as { data: PackingItemDto }).data;
      setTrips((prev) =>
        prev.map((t) => (t.id === tripId ? { ...t, packingItems: [...t.packingItems, item] } : t)),
      );
      setPackingDraft((prev) => ({ ...prev, [tripId]: "" }));
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePacking(tripId: string, itemId: string, packed: boolean) {
    const res = await fetch(`/api/life/packing/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, packed }),
    });
    if (!res.ok) {
      setBanner({ tone: "err", text: await readError(res) });
      return;
    }
    setTrips((prev) =>
      prev.map((t) =>
        t.id === tripId
          ? {
              ...t,
              packingItems: t.packingItems.map((p) => (p.id === itemId ? { ...p, packed } : p)),
            }
          : t,
      ),
    );
  }

  async function handleAddHouseholdTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/life/household/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: taskTitle.trim(),
          assigneeName: taskAssignee.trim() || null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const created = ((await res.json()) as { data: HouseholdTaskDto }).data;
      setHousehold((prev) => ({ ...prev, tasks: [created, ...prev.tasks] }));
      setTaskTitle("");
      setTaskAssignee("");
      setBanner({ tone: "ok", text: "Household task added." });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleHouseholdTask(id: string, completed: boolean) {
    const res = await fetch(`/api/life/household/tasks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, completed }),
    });
    if (!res.ok) {
      setBanner({ tone: "err", text: await readError(res) });
      return;
    }
    setHousehold((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, completed } : t)),
    }));
  }

  async function handleAddGrocery(e: React.FormEvent) {
    e.preventDefault();
    if (!groceryName.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/life/household/groceries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          name: groceryName.trim(),
          quantity: groceryQty.trim() || "1",
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const created = ((await res.json()) as { data: GroceryItemDto }).data;
      setHousehold((prev) => ({ ...prev, groceries: [created, ...prev.groceries] }));
      setGroceryName("");
      setGroceryQty("1");
      setBanner({ tone: "ok", text: "Grocery item added." });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleGrocery(id: string, purchased: boolean) {
    const res = await fetch(`/api/life/household/groceries/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, purchased }),
    });
    if (!res.ok) {
      setBanner({ tone: "err", text: await readError(res) });
      return;
    }
    setHousehold((prev) => ({
      ...prev,
      groceries: prev.groceries.map((g) => (g.id === id ? { ...g, purchased } : g)),
    }));
  }

  async function handleAddBill(e: React.FormEvent) {
    e.preventDefault();
    if (!billTitle.trim() || !billAmount.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/life/household/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: billTitle.trim(),
          amount: billAmount.trim(),
          currency: "USD",
          dueAt: billDue,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const created = ((await res.json()) as { data: HouseholdBillDto }).data;
      setHousehold((prev) => ({ ...prev, bills: [created, ...prev.bills] }));
      setBillTitle("");
      setBillAmount("");
      setBanner({ tone: "ok", text: "Household bill recorded." });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleBillPaid(id: string, paid: boolean) {
    const res = await fetch(`/api/life/household/bills/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, paid }),
    });
    if (!res.ok) {
      setBanner({ tone: "err", text: await readError(res) });
      return;
    }
    const updated = ((await res.json()) as { data: HouseholdBillDto }).data;
    setHousehold((prev) => ({
      ...prev,
      bills: prev.bills.map((b) => (b.id === id ? updated : b)),
    }));
  }

  async function handleAddMaintenance(e: React.FormEvent) {
    e.preventDefault();
    if (!maintAsset.trim() || !maintSummary.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/life/household/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          assetName: maintAsset.trim(),
          taskSummary: maintSummary.trim(),
          nextDueAt: maintDue.trim() || null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const created = ((await res.json()) as { data: MaintenanceRecordDto }).data;
      setHousehold((prev) => ({ ...prev, maintenance: [created, ...prev.maintenance] }));
      setMaintAsset("");
      setMaintSummary("");
      setMaintDue("");
      setBanner({ tone: "ok", text: "Maintenance record logged." });
    } finally {
      setBusy(false);
    }
  }

  async function refreshAdmin() {
    const res = await fetch(`/api/life/admin?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) {
      const snap = ((await res.json()) as { data: LifeAdminSnapshotDto }).data;
      setAdmin(snap);
    }
  }

  async function handleCreateAdminRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!adminTitle.trim() || !adminDate) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/life/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          kind: adminKind,
          title: adminTitle.trim(),
          category: adminCategory,
          date: adminDate,
          issuer: adminKind === "document_record" ? adminIssuer.trim() || null : null,
          referenceNo: adminKind === "document_record" ? adminRef.trim() || null : null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refreshAdmin();
      setAdminTitle("");
      setAdminIssuer("");
      setAdminRef("");
      setBanner({
        tone: "ok",
        text:
          adminKind === "document_record"
            ? "Private document expiry saved to radar."
            : "Private obligation added to deadline radar.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleObligationStatus(id: string, status: ObligationStatus) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/life/admin/obligations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, status }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refreshAdmin();
      setBanner({
        tone: "ok",
        text:
          status === "USER_MARKED_COMPLETE"
            ? "Marked complete by you (no external agency renewal claimed)."
            : "Obligation status updated.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Daily Life
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Trips, shared household operations, and your private deadline radar in one calm hub.
          </p>
        </div>
        <StatusBadge tone="neutral" label="Booking/Maps API not configured" />
      </div>

      {banner ? (
        <div
          role={banner.tone === "err" ? "alert" : "status"}
          className={
            banner.tone === "err"
              ? "rounded-[var(--radius-md)] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
              : "rounded-[var(--radius-md)] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          }
        >
          {banner.text}
        </div>
      ) : null}

      <Tabs defaultValue="travel" className="space-y-5">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-fit">
          <TabsTrigger value="travel" className="gap-1.5">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            Travel
          </TabsTrigger>
          <TabsTrigger value="household" className="gap-1.5">
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            Home & Household
          </TabsTrigger>
          <TabsTrigger value="admin" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Life Admin Radar
          </TabsTrigger>
        </TabsList>

        {/* TRAVEL TAB */}
        <TabsContent value="travel" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Plan a trip</CardTitle>
              <CardDescription>
                All itineraries and packing lists are user-entered. Live airline, hotel, and maps
                APIs are not configured.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleCreateTrip}
                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="trip-title">Trip title</Label>
                  <Input
                    id="trip-title"
                    value={tripTitle}
                    onChange={(e) => setTripTitle(e.target.value)}
                    placeholder="Kyoto Spring"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="trip-destination">Destination</Label>
                  <Input
                    id="trip-destination"
                    value={tripDestination}
                    onChange={(e) => setTripDestination(e.target.value)}
                    placeholder="Kyoto, Japan"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="trip-start">Start date</Label>
                  <Input
                    id="trip-start"
                    type="date"
                    value={tripStart}
                    onChange={(e) => setTripStart(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="trip-end">End date</Label>
                  <Input
                    id="trip-end"
                    type="date"
                    value={tripEnd}
                    onChange={(e) => setTripEnd(e.target.value)}
                    required
                  />
                </div>
                <div className="flex flex-col justify-end gap-1.5">
                  <Label htmlFor="trip-budget">Budget (USD, optional)</Label>
                  <div className="flex gap-2">
                    <Input
                      id="trip-budget"
                      value={tripBudget}
                      onChange={(e) => setTripBudget(e.target.value)}
                      placeholder="1500.00"
                    />
                    <Button type="submit" disabled={busy} className="shrink-0">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Create
                    </Button>
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>

          {trips.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-[var(--text-secondary)]">
                No trips yet. Create a trip above to organize itinerary stops and packing items.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {trips.map((trip) => {
                const iDraft = itineraryDraft[trip.id] ?? { day: "1", title: "", location: "" };
                const pDraft = packingDraft[trip.id] ?? "";
                return (
                  <Card key={trip.id} role="article" aria-label={trip.title}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">{trip.title}</CardTitle>
                          <CardDescription className="mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                              {trip.destination}
                            </span>
                            <span>
                              {fmtDate(trip.startDate)} → {fmtDate(trip.endDate)}
                            </span>
                          </CardDescription>
                        </div>
                        {trip.budgetAmount ? (
                          <Badge variant="neutral">
                            Budget {trip.currency} {trip.budgetAmount}
                          </Badge>
                        ) : null}
                      </div>
                    </CardHeader>
                    <CardContent className="grid gap-5 md:grid-cols-2">
                      {/* Itinerary */}
                      <div className="space-y-3">
                        <h3 className="text-sm font-medium text-[var(--text-primary)]">
                          Itinerary ({trip.itineraryItems.length})
                        </h3>
                        <ul className="space-y-1.5">
                          {trip.itineraryItems.map((item) => (
                            <li
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-sm"
                            >
                              <span>
                                <strong className="font-mono text-xs text-[var(--text-secondary)]">
                                  Day {item.dayNumber}
                                </strong>{" "}
                                {item.title}
                              </span>
                              {item.location ? (
                                <span className="text-xs text-[var(--text-secondary)]">
                                  {item.location}
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                        <div className="flex flex-wrap gap-2">
                          <Input
                            aria-label={`Day number for ${trip.title}`}
                            className="w-20"
                            type="number"
                            min={1}
                            value={iDraft.day}
                            onChange={(e) =>
                              setItineraryDraft((prev) => ({
                                ...prev,
                                [trip.id]: { ...iDraft, day: e.target.value },
                              }))
                            }
                          />
                          <Input
                            aria-label={`Itinerary stop for ${trip.title}`}
                            className="min-w-[140px] flex-1"
                            placeholder="Activity or stop"
                            value={iDraft.title}
                            onChange={(e) =>
                              setItineraryDraft((prev) => ({
                                ...prev,
                                [trip.id]: { ...iDraft, title: e.target.value },
                              }))
                            }
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleAddItinerary(trip.id)}
                          >
                            Add stop
                          </Button>
                        </div>
                      </div>

                      {/* Packing list */}
                      <div className="space-y-3">
                        <h3 className="flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]">
                          <Luggage className="h-3.5 w-3.5" aria-hidden="true" />
                          Packing list ({trip.packingItems.filter((p) => p.packed).length}/
                          {trip.packingItems.length})
                        </h3>
                        <ul className="space-y-1.5">
                          {trip.packingItems.map((item) => (
                            <li key={item.id} className="flex items-center gap-2 text-sm">
                              <Checkbox
                                id={`pack-${item.id}`}
                                checked={item.packed}
                                onCheckedChange={(checked) =>
                                  handleTogglePacking(trip.id, item.id, checked === true)
                                }
                              />
                              <label
                                htmlFor={`pack-${item.id}`}
                                className={
                                  item.packed
                                    ? "text-[var(--text-tertiary)] line-through"
                                    : "text-[var(--text-primary)]"
                                }
                              >
                                {item.label}
                              </label>
                            </li>
                          ))}
                        </ul>
                        <div className="flex gap-2">
                          <Input
                            aria-label={`Packing item for ${trip.title}`}
                            placeholder="Add packing item"
                            value={pDraft}
                            onChange={(e) =>
                              setPackingDraft((prev) => ({ ...prev, [trip.id]: e.target.value }))
                            }
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleAddPacking(trip.id)}
                          >
                            Pack
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* HOUSEHOLD TAB */}
        <TabsContent value="household" className="grid gap-5 md:grid-cols-2">
          {/* Tasks */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Household tasks</CardTitle>
              <CardDescription>
                Shared with members when used inside a Shared workspace.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddHouseholdTask} className="flex flex-wrap gap-2">
                <Input
                  aria-label="New household task"
                  placeholder="Replace air filter"
                  className="min-w-[140px] flex-1"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  required
                />
                <Input
                  aria-label="Household task assignee"
                  placeholder="Assignee (optional)"
                  className="w-36"
                  value={taskAssignee}
                  onChange={(e) => setTaskAssignee(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={busy}>
                  Add task
                </Button>
              </form>
              <ul className="space-y-2">
                {household.tasks.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`htask-${t.id}`}
                        checked={t.completed}
                        onCheckedChange={(checked) =>
                          handleToggleHouseholdTask(t.id, checked === true)
                        }
                      />
                      <label
                        htmlFor={`htask-${t.id}`}
                        className={
                          t.completed
                            ? "text-[var(--text-tertiary)] line-through"
                            : "text-[var(--text-primary)]"
                        }
                      >
                        {t.title}
                      </label>
                    </div>
                    {t.assigneeName ? <Badge variant="neutral">{t.assigneeName}</Badge> : null}
                  </li>
                ))}
                {household.tasks.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No tasks yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          {/* Groceries */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Groceries</CardTitle>
              <CardDescription>Track shared staples and household restocks.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddGrocery} className="flex flex-wrap gap-2">
                <Input
                  aria-label="New grocery item"
                  placeholder="Whole milk"
                  className="min-w-[140px] flex-1"
                  value={groceryName}
                  onChange={(e) => setGroceryName(e.target.value)}
                  required
                />
                <Input
                  aria-label="Grocery quantity"
                  placeholder="Qty"
                  className="w-20"
                  value={groceryQty}
                  onChange={(e) => setGroceryQty(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={busy}>
                  Add item
                </Button>
              </form>
              <ul className="space-y-2">
                {household.groceries.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`groc-${g.id}`}
                        checked={g.purchased}
                        onCheckedChange={(checked) => handleToggleGrocery(g.id, checked === true)}
                      />
                      <label
                        htmlFor={`groc-${g.id}`}
                        className={
                          g.purchased
                            ? "text-[var(--text-tertiary)] line-through"
                            : "text-[var(--text-primary)]"
                        }
                      >
                        {g.name}
                      </label>
                    </div>
                    <Badge variant="neutral">{g.quantity}</Badge>
                  </li>
                ))}
                {household.groceries.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No grocery items yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          {/* Bills */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5 text-base">
                <Receipt className="h-4 w-4" aria-hidden="true" />
                Household bills
              </CardTitle>
              <CardDescription>
                Exact Decimal tracking — payments are never submitted automatically.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddBill} className="grid gap-2 sm:grid-cols-4">
                <Input
                  aria-label="Bill title"
                  placeholder="Electricity"
                  className="sm:col-span-2"
                  value={billTitle}
                  onChange={(e) => setBillTitle(e.target.value)}
                  required
                />
                <Input
                  aria-label="Bill amount"
                  placeholder="84.50"
                  value={billAmount}
                  onChange={(e) => setBillAmount(e.target.value)}
                  required
                />
                <Input
                  aria-label="Bill due date"
                  type="date"
                  value={billDue}
                  onChange={(e) => setBillDue(e.target.value)}
                  required
                />
                <Button type="submit" size="sm" disabled={busy} className="sm:col-span-4 sm:w-fit">
                  Add bill
                </Button>
              </form>
              <ul className="space-y-2">
                {household.bills.map((b) => (
                  <li
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`bill-${b.id}`}
                        checked={b.paid}
                        onCheckedChange={(checked) => handleToggleBillPaid(b.id, checked === true)}
                      />
                      <label htmlFor={`bill-${b.id}`} className="font-medium">
                        {b.title}
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[var(--text-secondary)]">
                        {b.currency} {b.amount} · due {fmtDate(b.dueAt)}
                      </span>
                      <StatusBadge
                        tone={b.paid ? "healthy" : "warning"}
                        label={b.paid ? "Paid" : "Unpaid"}
                      />
                    </div>
                  </li>
                ))}
                {household.bills.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No bills recorded yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          {/* Maintenance */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5 text-base">
                <Wrench className="h-4 w-4" aria-hidden="true" />
                Maintenance log
              </CardTitle>
              <CardDescription>Appliance, home, and vehicle service history.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddMaintenance} className="grid gap-2 sm:grid-cols-2">
                <Input
                  aria-label="Maintenance asset"
                  placeholder="Boiler / HVAC"
                  value={maintAsset}
                  onChange={(e) => setMaintAsset(e.target.value)}
                  required
                />
                <Input
                  aria-label="Maintenance summary"
                  placeholder="Annual service check"
                  value={maintSummary}
                  onChange={(e) => setMaintSummary(e.target.value)}
                  required
                />
                <Input
                  aria-label="Next due date"
                  type="date"
                  value={maintDue}
                  onChange={(e) => setMaintDue(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={busy}>
                  Log record
                </Button>
              </form>
              <ul className="space-y-2">
                {household.maintenance.map((m) => (
                  <li
                    key={m.id}
                    className="rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-primary)]">{m.assetName}</span>
                      {m.nextDueAt ? (
                        <span className="font-mono text-xs text-[var(--text-secondary)]">
                          Next {fmtDate(m.nextDueAt)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{m.taskSummary}</p>
                  </li>
                ))}
                {household.maintenance.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">
                    No maintenance records yet.
                  </li>
                ) : null}
              </ul>
            </CardContent>
          </Card>
        </TabsContent>

        {/* LIFE ADMIN RADAR TAB */}
        <TabsContent value="admin" className="space-y-5">
          <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">Private to your account:</strong>{" "}
            {admin.disclaimer}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add deadline or expiry record</CardTitle>
              <CardDescription>
                Strictly isolated per user even inside Shared workspaces.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleCreateAdminRecord}
                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="admin-kind">Record type</Label>
                  <select
                    id="admin-kind"
                    value={adminKind}
                    onChange={(e) =>
                      setAdminKind(e.target.value as "obligation" | "document_record")
                    }
                    className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-primary)]"
                  >
                    <option value="obligation">Obligation / renewal</option>
                    <option value="document_record">Important document expiry</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="admin-title">Title</Label>
                  <Input
                    id="admin-title"
                    value={adminTitle}
                    onChange={(e) => setAdminTitle(e.target.value)}
                    placeholder="Car insurance renewal"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="admin-category">Category</Label>
                  <select
                    id="admin-category"
                    value={adminCategory}
                    onChange={(e) => setAdminCategory(e.target.value as ObligationCategory)}
                    className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-primary)]"
                  >
                    {(Object.keys(CATEGORY_LABELS) as ObligationCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="admin-date">
                    {adminKind === "document_record" ? "Expiry date" : "Due date"}
                  </Label>
                  <Input
                    id="admin-date"
                    type="date"
                    value={adminDate}
                    onChange={(e) => setAdminDate(e.target.value)}
                    required
                  />
                </div>
                <div className="flex flex-col justify-end gap-1.5">
                  <Button type="submit" disabled={busy}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add to radar
                  </Button>
                </div>
                {adminKind === "document_record" ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-issuer">Issuer (optional)</Label>
                      <Input
                        id="admin-issuer"
                        value={adminIssuer}
                        onChange={(e) => setAdminIssuer(e.target.value)}
                        placeholder="Passport Office"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-ref">Reference no. (optional)</Label>
                      <Input
                        id="admin-ref"
                        value={adminRef}
                        onChange={(e) => setAdminRef(e.target.value)}
                        placeholder="Last 4 digits only"
                      />
                    </div>
                  </>
                ) : null}
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Upcoming deadline radar ({admin.radar.length})
              </CardTitle>
              <CardDescription>
                Sorted by days remaining. Completed obligations leave the radar automatically.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {admin.radar.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  No active upcoming deadlines. Add an obligation or document expiry above.
                </p>
              ) : (
                <ul className="space-y-2">
                  {admin.radar.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2.5 text-sm"
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium text-[var(--text-primary)]">{item.title}</span>
                        <span className="text-xs text-[var(--text-secondary)]">
                          {item.kind} · {CATEGORY_LABELS[item.category]} · Due {fmtDate(item.dueAt)}
                        </span>
                      </div>
                      <StatusBadge
                        tone={daysTone(item.daysRemaining)}
                        label={daysLabel(item.daysRemaining)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Obligations ({admin.obligations.length})
                </CardTitle>
                <CardDescription>
                  Marking complete reflects your confirmation only — no external filing occurs.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {admin.obligations.map((o) => (
                    <li
                      key={o.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="font-medium text-[var(--text-primary)]">{o.title}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {CATEGORY_LABELS[o.category]} · {fmtDate(o.dueAt)}
                        </p>
                      </div>
                      {o.status === "USER_MARKED_COMPLETE" ? (
                        <StatusBadge tone="healthy" label="User marked complete" />
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => handleObligationStatus(o.id, "USER_MARKED_COMPLETE")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Mark complete
                        </Button>
                      )}
                    </li>
                  ))}
                  {admin.obligations.length === 0 ? (
                    <li className="text-xs text-[var(--text-secondary)]">No obligations yet.</li>
                  ) : null}
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Document expiries ({admin.documents.length})
                </CardTitle>
                <CardDescription>Metadata-only records stored privately.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {admin.documents.map((d) => (
                    <li
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="font-medium text-[var(--text-primary)]">{d.title}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {CATEGORY_LABELS[d.category]}
                          {d.issuer ? ` · ${d.issuer}` : ""}
                          {d.referenceNo ? ` · Ref ${d.referenceNo}` : ""}
                        </p>
                      </div>
                      {d.expiresAt ? (
                        <Badge variant="neutral">Exp {fmtDate(d.expiresAt)}</Badge>
                      ) : null}
                    </li>
                  ))}
                  {admin.documents.length === 0 ? (
                    <li className="text-xs text-[var(--text-secondary)]">
                      No document records yet.
                    </li>
                  ) : null}
                </ul>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
