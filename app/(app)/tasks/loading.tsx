// Shown while /tasks queries the database; renders inside the app shell, which already provides <main>.

import { PageHeader } from "@/components/shell/page-header";
import { Loader } from "@/components/ui/loader";

export default function Loading() {
  return (
    <>
      <PageHeader title="Tasks" />
      <Loader label="Loading tasks…" />
    </>
  );
}
