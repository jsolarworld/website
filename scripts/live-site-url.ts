// Imported before lib/site.ts by scripts that show what customers receive: the .env may point the site address at
// localhost (right for development), but customers' emails carry the live address, which SITE.url falls back to.
delete process.env.NEXT_PUBLIC_SITE_URL;
