// Shown while /my-day queries the database; renders inside the app shell, which already provides <main>.

import { PageHeader } from "@/components/shell/page-header";
import { Loader } from "@/components/ui/loader";

export default function Loading() {
  return (
    <>
      <PageHeader title="My Day" />
      <Loader label="Loading your day…" />
    </>
  );
}
