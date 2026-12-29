/**
 * Links built on the server without a browser (Telegram, email, push payloads). They follow the
 * ONE_DOMAIN env only (no cookie exists here) and go through lib/site-paths.ts.
 */
import { adminRequestsLink, requestsLink } from './site-paths';
import { oneDomainEnv } from './one-domain';

export const myRequestsLink = () => requestsLink(oneDomainEnv());
export const adminRequestsPath = () => adminRequestsLink(oneDomainEnv());
