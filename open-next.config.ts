import { defineCloudflareConfig } from '@opennextjs/cloudflare';

/**
 * Default (dummy) incremental cache: ApplyKit uses plain static prerendering
 * plus force-dynamic routes — no ISR/revalidate — so no R2/DO cache bindings
 * are required. If ISR is introduced later, add the R2 incremental cache here
 * (see https://opennext.js/cloudflare).
 */
export default defineCloudflareConfig();
