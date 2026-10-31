"use client";

import { Button } from "@/components/ui";

/** Opens the browser's print dialog, where "Save as PDF" turns the page into a PDF file. */
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <Button type="button" variant="primary" onClick={() => window.print()} className="print:hidden">
      {label}
    </Button>
  );
}
