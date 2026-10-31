"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Public header, footer and WhatsApp button around every page except the admin,
 * which brings its own chrome. The pieces are server-rendered and passed in as props.
 */
export function SiteChrome({
  header,
  footer,
  floating,
  children,
}: {
  header: ReactNode;
  footer: ReactNode;
  floating: ReactNode;
  children: ReactNode;
}) {
  const path = usePathname();
  // The admin brings its own chrome; an invoice is a document to print, so it has none.
  const bare = path.startsWith("/admin") || /^\/order\/[^/]+\/invoice/.test(path);
  return (
    <>
      {!bare && header}
      <div className="flex flex-1 flex-col">{children}</div>
      {!bare && footer}
      {!bare && floating}
    </>
  );
}
