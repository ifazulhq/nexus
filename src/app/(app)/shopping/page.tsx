import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import {
  listProductWatches,
  listShoppingLists,
  listWarrantiesAndReturns,
  listWishlist,
} from "@/domains/shopping/service";
import { ShoppingClient } from "@/components/shopping/shopping-client";

export const dynamic = "force-dynamic";

export default async function ShoppingPage() {
  const session = await requirePageSession("/shopping");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");

  const [lists, wishlist, watches, admin] = await Promise.all([
    listShoppingLists(workspaceId),
    listWishlist(workspaceId, session.userId),
    listProductWatches(workspaceId, session.userId),
    listWarrantiesAndReturns(workspaceId, session.userId),
  ]);

  return (
    <ShoppingClient
      workspaceId={workspaceId}
      initialLists={lists}
      initialWishlist={wishlist}
      initialWatches={watches}
      initialWarranties={admin.warranties}
      initialReturns={admin.returns}
    />
  );
}
