import Link from "next/link";
import { UploadForm } from "@/components/upload-form";
import { PaymentList } from "@/components/payment-list";
import { getApp } from "@/lib/db/client";
import { loadRows } from "@/lib/read/queries";

export const dynamic = "force-dynamic";

export default function TransactionsPage() {
  const rows = loadRows(getApp());
  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <div className="grid content-start gap-4">
        <UploadForm />
        <a href="/sample-statement.csv" className="text-sm font-semibold text-moss">
          Download sample-statement.csv
        </a>
        <p className="text-sm text-muted">
          The sample pays Kavya Rao from her rent reference, repeats Rahul Sharma&apos;s UTR, and leaves two payments for review.{" "}
          <Link href="/review" className="font-semibold text-moss">
            Review them
          </Link>
          .
        </p>
      </div>
      <section className="grid gap-3">
        <h2 className="font-serif text-3xl">Statement rows</h2>
        <PaymentList rows={rows} />
      </section>
    </div>
  );
}
