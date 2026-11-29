// Shown while /company/roles reads the company's roles; inside the app shell the page's own header holds the title.

import { PageHeader } from "@/components/shell/page-header";
import { Loader } from "@/components/ui/loader";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader title="Company-wide roles" />
      <Loader label="Loading the roles…" />
    </div>
  );
}
