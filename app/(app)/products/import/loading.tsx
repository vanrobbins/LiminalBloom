// Shown while /products/import checks the store.

import { PageHeader } from "@/components/shell/page-header";
import { Loader } from "@/components/ui/loader";
import { IMPORT_TEXT } from "@/lib/import/text";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader title={IMPORT_TEXT.title} />
      <Loader label="Loading the import…" />
    </div>
  );
}
