import { requireAdmin } from "@/lib/auth-helpers";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { ImportForm } from "@/components/import/import-form";

export default async function ImportPage() {
  await requireAdmin();

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6">
      <h1 className="font-display text-2xl text-brand-navy dark:text-white">Import accounts</h1>
      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">CSV import</h2>
        </CardHeader>
        <CardBody>
          <ImportForm />
        </CardBody>
      </Card>
    </div>
  );
}
