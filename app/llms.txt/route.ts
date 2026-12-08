import { llmsTxt } from "@/lib/seo/llms";

/** The shop for AI assistants (llmstxt.org): facts, price lists, brands. Built in lib/seo/llms.ts. */
export const revalidate = 3600;

export async function GET() {
  return new Response(await llmsTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
