export const dynamic = 'force-dynamic';

/** Retired standalone Translate PDF entry point: permanent, explicit 301. */
export function GET(request: Request) {
  return Response.redirect(new URL('/translate', request.url), 301);
}

export const HEAD = GET;
