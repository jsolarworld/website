import { llmsFullTxt } from "@/lib/seo/llms";

/** Every published product with its price, one line each, for AI assistants. Built in lib/seo/llms.ts. */
export const revalidate = 3600;

export async function GET() {
  return new Response(await llmsFullTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
