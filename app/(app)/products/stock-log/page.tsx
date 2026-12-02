// The weekly stock log (0.7.4 spec §5.1b): this week's card, the upload, and past logs. Anyone with `view` reads it;
// uploading is for stock.report, which the sheet and the server action check again.

import { PageHeader } from "@/components/shell/page-header";
import { StockLogScreen } from "@/components/stock/stock-log-screen";
import { can, requireSwitch } from "@/lib/current-member";
import { stockLogs, thisWeeksLog } from "@/lib/stock/stock-logs";
import { storeTimezone } from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export default async function StockLogPage() {
  const member = await requireSwitch("view");
  const { activeStoreId } = member;
  const zone = await storeTimezone(activeStoreId);
  const [thisWeek, logs] = await Promise.all([thisWeeksLog(activeStoreId, zone), stockLogs(activeStoreId)]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Weekly stock log" back={{ href: "/products", label: "Products" }} />
      <StockLogScreen thisWeek={thisWeek} logs={logs} zone={zone} canUpload={can(member, "stock.report")} />
    </div>
  );
}
