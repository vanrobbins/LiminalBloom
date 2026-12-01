// Shown while the weekly stock log reads its logs.

import { PageHeader } from "@/components/shell/page-header";
import { Loader } from "@/components/ui/loader";

export default function Loading() {
  return (
    <>
      <PageHeader title="Weekly stock log" />
      <Loader label="Loading the weekly stock log…" />
    </>
  );
}
