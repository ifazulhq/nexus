"use client";

import * as React from "react";
import { Copy, Plus, Search, ShieldAlert, ShoppingBag, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/shared/status-badge";

interface ShoppingItemDto {
  id: string;
  name: string;
  quantity: string;
  unit: string | null;
  notes: string | null;
  priority: "LOW" | "MEDIUM" | "HIGH";
  completed: boolean;
  estimatedPrice: string | null;
  currency: string;
}

interface ShoppingListDto {
  id: string;
  name: string;
  description: string | null;
  isTemplate: boolean;
  items: ShoppingItemDto[];
}

interface WishlistDto {
  id: string;
  title: string;
  merchant: string | null;
  productUrl: string | null;
  targetPrice: string | null;
  currency: string;
  priority: string;
}

interface WatchDto {
  id: string;
  title: string;
  merchant: string | null;
  targetPrice: string;
  lastPrice: string | null;
  currency: string;
  thresholdTriggered: boolean;
  observations: Array<{ id: string; price: string; currency: string; observedAt: string }>;
}

interface WarrantyDto {
  id: string;
  productName: string;
  merchant: string | null;
  orderRef: string | null;
  purchasedAt: string;
  expiresAt: string;
}

interface ReturnDto {
  id: string;
  productName: string;
  merchant: string | null;
  orderRef: string | null;
  returnByAt: string;
  status: "OPEN" | "COMPLETED" | "DISMISSED";
}

export function ShoppingClient({
  workspaceId,
  initialLists,
  initialWishlist,
  initialWatches,
  initialWarranties,
  initialReturns,
}: {
  workspaceId: string;
  initialLists: ShoppingListDto[];
  initialWishlist: WishlistDto[];
  initialWatches: WatchDto[];
  initialWarranties: WarrantyDto[];
  initialReturns: ReturnDto[];
}) {
  const [lists, setLists] = React.useState(initialLists);
  const [wishlist, setWishlist] = React.useState(initialWishlist);
  const [watches, setWatches] = React.useState(initialWatches);
  const [warranties, setWarranties] = React.useState(initialWarranties);
  const [returnsList, setReturnsList] = React.useState(initialReturns);

  const [listName, setListName] = React.useState("");
  const [isTemplate, setIsTemplate] = React.useState(false);
  const [itemDrafts, setItemDrafts] = React.useState<Record<string, string>>({});

  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchMessage, setSearchMessage] = React.useState<string | null>(null);

  const [wishTitle, setWishTitle] = React.useState("");
  const [wishPrice, setWishPrice] = React.useState("");

  const [watchTitle, setWatchTitle] = React.useState("");
  const [watchTarget, setWatchTarget] = React.useState("");
  const [obsInputs, setObsInputs] = React.useState<Record<string, string>>({});

  const [warProduct, setWarProduct] = React.useState("");
  const [warExpiry, setWarExpiry] = React.useState("2028-01-01");
  const [retProduct, setRetProduct] = React.useState("");
  const [retDate, setRetDate] = React.useState("2027-01-31");

  const [error, setError] = React.useState<string | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  async function refreshLists() {
    const res = await fetch(`/api/shopping/lists?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) setLists((await res.json()).data.items as ShoppingListDto[]);
  }

  async function handleCreateList(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/shopping/lists", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, name: listName.trim(), isTemplate }),
    });
    const json = await res.json();
    if (!res.ok) return setError(json?.error?.message ?? "Failed to create list.");
    setListName("");
    setIsTemplate(false);
    setStatusMsg(`Created "${json.data.name}".`);
    await refreshLists();
  }

  async function handleAddItem(listId: string) {
    const name = (itemDrafts[listId] ?? "").trim();
    if (!name) return;
    const res = await fetch(`/api/shopping/lists/${listId}/items`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, name }),
    });
    if (res.ok) {
      setItemDrafts((prev) => ({ ...prev, [listId]: "" }));
      await refreshLists();
    }
  }

  async function handleToggleItem(itemId: string, completed: boolean) {
    await fetch(`/api/shopping/items/${itemId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, completed }),
    });
    await refreshLists();
  }

  async function handleCloneTemplate(listId: string) {
    const res = await fetch(`/api/shopping/lists/${listId}/clone`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId }),
    });
    if (res.ok) {
      setStatusMsg("Cloned template into a new shopping list.");
      await refreshLists();
    }
  }

  async function handleDeleteList(listId: string) {
    const res = await fetch(
      `/api/shopping/lists/${listId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (res.ok) await refreshLists();
  }

  async function handleExternalSearch(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(
      `/api/shopping/search?workspaceId=${encodeURIComponent(workspaceId)}&q=${encodeURIComponent(searchQuery)}`,
    );
    if (res.ok) {
      const json = await res.json();
      setSearchMessage(json.data.message as string);
    }
  }

  async function handleAddWishlist(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/shopping/wishlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        title: wishTitle.trim(),
        ...(wishPrice.trim() ? { targetPrice: wishPrice.trim() } : {}),
        currency: "USD",
      }),
    });
    if (res.ok) {
      const created = (await res.json()).data as WishlistDto;
      setWishlist((prev) => [created, ...prev]);
      setWishTitle("");
      setWishPrice("");
    }
  }

  async function handleAddWatch(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/shopping/watches", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        title: watchTitle.trim(),
        targetPrice: watchTarget.trim(),
        currency: "USD",
      }),
    });
    if (res.ok) {
      const created = (await res.json()).data as WatchDto;
      setWatches((prev) => [created, ...prev]);
      setWatchTitle("");
      setWatchTarget("");
    }
  }

  async function handleAddObservation(watchId: string) {
    const price = (obsInputs[watchId] ?? "").trim();
    if (!price) return;
    const res = await fetch(`/api/shopping/watches/${watchId}/observations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, price, currency: "USD" }),
    });
    if (res.ok) {
      const json = await res.json();
      setObsInputs((prev) => ({ ...prev, [watchId]: "" }));
      setStatusMsg(
        json.data.thresholdMet
          ? "Price threshold met — alert notification sent!"
          : "Price observation recorded.",
      );
      const wRes = await fetch(
        `/api/shopping/watches?workspaceId=${encodeURIComponent(workspaceId)}`,
      );
      if (wRes.ok) setWatches((await wRes.json()).data.items as WatchDto[]);
    }
  }

  async function handleAddWarranty(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/shopping/warranties", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        productName: warProduct.trim(),
        purchasedAt: new Date().toISOString().slice(0, 10),
        expiresAt: warExpiry,
      }),
    });
    if (res.ok) {
      const created = (await res.json()).data as WarrantyDto;
      setWarranties((prev) => [created, ...prev]);
      setWarProduct("");
    }
  }

  async function handleAddReturn(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/shopping/returns", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        productName: retProduct.trim(),
        returnByAt: retDate,
      }),
    });
    if (res.ok) {
      const created = (await res.json()).data as ReturnDto;
      setReturnsList((prev) => [created, ...prev]);
      setRetProduct("");
    }
  }

  return (
    <div className="grid min-w-0 gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Shopping
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Shared lists, reusable templates, wishlists, price-watch threshold alerts, warranties,
            and return reminders.
          </p>
        </div>
        <StatusBadge tone="neutral" label="No product API configured" />
      </div>

      <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
        <ShieldAlert
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-solid)]"
          aria-hidden="true"
        />
        <p>
          NEXUS never makes automatic purchases, never stores payment card credentials, and never
          fabricates stock, prices, or reviews.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger-hover)]"
        >
          {error}
        </div>
      ) : null}
      {statusMsg ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success-text)]"
        >
          {statusMsg}
        </div>
      ) : null}

      <Tabs defaultValue="lists">
        <TabsList>
          <TabsTrigger value="lists">Lists & Templates ({lists.length})</TabsTrigger>
          <TabsTrigger value="watch">Wishlist & Price Watch</TabsTrigger>
          <TabsTrigger value="admin">Warranties & Returns</TabsTrigger>
          <TabsTrigger value="discover">Product Search</TabsTrigger>
        </TabsList>

        <TabsContent value="lists" className="grid gap-4">
          <Card className="p-4">
            <form onSubmit={handleCreateList} className="flex flex-wrap items-end gap-3">
              <div className="min-w-[200px] flex-1">
                <Label htmlFor="shop-list-name" className="text-xs">
                  New shopping list or template
                </Label>
                <Input
                  id="shop-list-name"
                  required
                  value={listName}
                  onChange={(e) => setListName(e.target.value)}
                  placeholder="e.g. Weekly Essentials"
                  className="mt-1"
                />
              </div>
              <div className="flex items-center gap-2 pb-2">
                <Checkbox
                  id="shop-is-template"
                  checked={isTemplate}
                  onCheckedChange={(c) => setIsTemplate(Boolean(c))}
                />
                <Label htmlFor="shop-is-template" className="text-xs font-normal">
                  Save as reusable template
                </Label>
              </div>
              <Button type="submit" size="sm">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create list
              </Button>
            </form>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {lists.map((list) => (
              <Card key={list.id} className="min-w-0">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShoppingBag
                        className="h-4 w-4 text-[var(--accent-solid)]"
                        aria-hidden="true"
                      />
                      <CardTitle className="text-base">{list.name}</CardTitle>
                      {list.isTemplate ? <Badge variant="accent">Template</Badge> : null}
                    </div>
                    <div className="flex items-center gap-1">
                      {list.isTemplate ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => handleCloneTemplate(list.id)}
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Use template
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete list ${list.name}`}
                        onClick={() => handleDeleteList(list.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="grid gap-3">
                  <div className="flex gap-2">
                    <Input
                      aria-label={`Add item to ${list.name}`}
                      value={itemDrafts[list.id] ?? ""}
                      onChange={(e) =>
                        setItemDrafts((prev) => ({ ...prev, [list.id]: e.target.value }))
                      }
                      placeholder="Add item..."
                      className="h-8 text-xs"
                    />
                    <Button type="button" size="sm" onClick={() => handleAddItem(list.id)}>
                      Add
                    </Button>
                  </div>
                  <ul className="grid gap-1.5 text-xs">
                    {list.items.map((it) => (
                      <li key={it.id} className="flex items-center gap-2">
                        <Checkbox
                          checked={it.completed}
                          onCheckedChange={(c) => handleToggleItem(it.id, Boolean(c))}
                          aria-label={`Toggle ${it.name}`}
                        />
                        <span
                          className={it.completed ? "line-through text-[var(--text-tertiary)]" : ""}
                        >
                          {it.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="watch" className="grid gap-4 md:grid-cols-2">
          <Card className="p-4">
            <CardTitle className="text-base">Wishlist (private)</CardTitle>
            <form onSubmit={handleAddWishlist} className="mt-3 grid gap-2">
              <Input
                required
                placeholder="Item title"
                value={wishTitle}
                onChange={(e) => setWishTitle(e.target.value)}
              />
              <Input
                placeholder="Target price (USD, optional)"
                value={wishPrice}
                onChange={(e) => setWishPrice(e.target.value)}
              />
              <Button type="submit" size="sm">
                Save to wishlist
              </Button>
            </form>
            <ul className="mt-3 grid gap-1.5 text-xs">
              {wishlist.map((w) => (
                <li key={w.id} className="rounded bg-[var(--surface-subtle)] px-2.5 py-1.5">
                  {w.title} {w.targetPrice ? `· Target ${w.targetPrice} ${w.currency}` : ""}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-4">
            <CardTitle className="text-base">Price watches (private)</CardTitle>
            <form onSubmit={handleAddWatch} className="mt-3 grid gap-2">
              <Input
                required
                placeholder="Product name"
                value={watchTitle}
                onChange={(e) => setWatchTitle(e.target.value)}
              />
              <Input
                required
                placeholder="Alert below (USD)"
                value={watchTarget}
                onChange={(e) => setWatchTarget(e.target.value)}
              />
              <Button type="submit" size="sm">
                Create price watch
              </Button>
            </form>
            <div className="mt-3 grid gap-2 text-xs">
              {watches.map((pw) => (
                <div key={pw.id} className="rounded border border-[var(--border)] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{pw.title}</span>
                    <StatusBadge
                      tone={pw.thresholdTriggered ? "healthy" : "neutral"}
                      label={pw.thresholdTriggered ? "Threshold met" : `Target ${pw.targetPrice}`}
                    />
                  </div>
                  <div className="mt-2 flex gap-2">
                    <Input
                      aria-label={`Record price for ${pw.title}`}
                      placeholder="Observed price"
                      value={obsInputs[pw.id] ?? ""}
                      onChange={(e) =>
                        setObsInputs((prev) => ({ ...prev, [pw.id]: e.target.value }))
                      }
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => handleAddObservation(pw.id)}
                    >
                      Log price
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="admin" className="grid gap-4 md:grid-cols-2">
          <Card className="p-4">
            <CardTitle className="text-base">Warranty records</CardTitle>
            <form onSubmit={handleAddWarranty} className="mt-3 grid gap-2">
              <Input
                required
                placeholder="Product name"
                value={warProduct}
                onChange={(e) => setWarProduct(e.target.value)}
              />
              <Input
                required
                type="date"
                value={warExpiry}
                onChange={(e) => setWarExpiry(e.target.value)}
              />
              <Button type="submit" size="sm">
                Save warranty
              </Button>
            </form>
            <ul className="mt-3 grid gap-1.5 text-xs">
              {warranties.map((w) => (
                <li key={w.id} className="rounded bg-[var(--surface-subtle)] px-2.5 py-1.5">
                  {w.productName} · expires {w.expiresAt.slice(0, 10)}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-4">
            <CardTitle className="text-base">Return-window reminders</CardTitle>
            <form onSubmit={handleAddReturn} className="mt-3 grid gap-2">
              <Input
                required
                placeholder="Product name"
                value={retProduct}
                onChange={(e) => setRetProduct(e.target.value)}
              />
              <Input
                required
                type="date"
                value={retDate}
                onChange={(e) => setRetDate(e.target.value)}
              />
              <Button type="submit" size="sm">
                Add return reminder
              </Button>
            </form>
            <ul className="mt-3 grid gap-1.5 text-xs">
              {returnsList.map((r) => (
                <li key={r.id} className="rounded bg-[var(--surface-subtle)] px-2.5 py-1.5">
                  {r.productName} · return by {r.returnByAt.slice(0, 10)} · {r.status}
                </li>
              ))}
            </ul>
          </Card>
        </TabsContent>

        <TabsContent value="discover">
          <Card className="p-4">
            <CardDescription>
              External product comparison activates only when an approved product API provider is
              configured.
            </CardDescription>
            <form onSubmit={handleExternalSearch} className="mt-3 flex gap-2">
              <Input
                aria-label="Search products"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products..."
              />
              <Button type="submit" variant="secondary" size="sm">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Search
              </Button>
            </form>
            {searchMessage ? (
              <p className="mt-3 rounded bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text-secondary)]">
                {searchMessage}
              </p>
            ) : null}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
