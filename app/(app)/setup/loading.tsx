// Shown while /setup reads the store; inside the app shell, with the page's own header so the title does not jump.

import { PageHeader } from "@/components/shell/page-header";
import { Loader } from "@/components/ui/loader";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Set up the store" />
      <Loader label="Loading setup…" />
    </div>
  );
}
