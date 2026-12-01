// Shown while /company/catalog reads the catalog; inside the app shell the page's own header holds the title.

import { PageHeader } from "@/components/shell/page-header";
import { Loader } from "@/components/ui/loader";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader title="Catalog" />
      <Loader label="Loading the catalog…" />
    </div>
  );
}
