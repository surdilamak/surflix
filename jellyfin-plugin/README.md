# Surflix SSO (Jellyfin plugin)

Signs people in to the Surflix sites (landing, Request Hub, Reference) when they sign in to Jellyfin.

## What it does
- When someone signs in to Jellyfin, the plugin adds a cookie `surflix_sso` for the Surflix domain (for example `.surflix.my.id`).
- The cookie holds only the Jellyfin user id and display name, signed with a shared secret (HMAC-SHA256). No password, no Jellyfin token.
- A browser that is already signed in to Jellyfin gets the cookie on its next Jellyfin request, so nobody has to sign in again.
- Signing out of Jellyfin removes the cookie. Signing out on a Surflix site removes it too.
- Surflix checks the signature in `lib/sso-cookie.ts`. Without `SSO_SHARED_SECRET` the feature is off.
- Requests made with an API key (Surflix itself talking to Jellyfin) are ignored.

## Sign in once / Play handoff (1.1.1.0)
Surflix's **Play** and **Watch** links can sign the viewer in to Jellyfin web on the way, so the title's details page opens already signed in. The links look and behave as before (new tab, ↗); only their href goes through Surflix `/api/watch`. Surflix side: `PLAY_HANDOFF=1` (see `.env.example`). Without that flag, or without this plugin, the links open Jellyfin's details page as before (the viewer may have to sign in).
- `GET /SurflixSso/Handoff#t=<token>`: reads a signed token from the URL fragment, redeems it, writes Jellyfin web's sign-in into this browser's storage and opens `/web/#/details?id=<item>`. The page says "Signing you in…".
- `POST /SurflixSso/Redeem`: checks the token (HMAC, 60 s expiry, single use, bound to the `surflix_handoff` cookie, Origin, user exists and is enabled, return host allow-listed), then calls `ISessionManager.AuthenticateDirect`. `AuthenticateDirect` skips the rules `UserManager.AuthenticateUser` applies to a password login, so the plugin mirrors them (Jellyfin 12.2): disabled user, "allow remote connections" off while the request is not from the local network, and the parental access schedule. **After every Jellyfin upgrade, compare `UserManager.AuthenticateUser` and copy any new rule into `HandoffController.Redeem`.** The device id must be 256 characters or fewer (Jellyfin web's own is about 176 to 200); a longer one is refused, not cut. It never logs the token or the access token.
- `GET /SurflixSso/SignOut#r=<url>`: signs Jellyfin web out in this browser, then returns to Surflix.
- `GET /SurflixSso/web.js`: injected into `/web/index.html` (in memory, no file changes, fails open). Inert unless the handoff page armed `sessionStorage['surflix.play']`, which it no longer does by default (see Autoplay below).
- Token format and threat model: `.geeky/slices/sso-direct-play/PLAN.md` §3.2 and §4. Golden vectors: `test-vectors.json` (written by `npx tsx scripts/check-handoff-token.ts --write`).

Optional env on the Jellyfin container (none required; the secret and domain above are enough):
- `SURFLIX_SSO_HANDOFF_ADMINS=true`: allow the handoff for Jellyfin administrators. **Default is off**: a leaked shared secret would otherwise open a passwordless admin session. Admins sign in to Jellyfin with their password and Play falls back to the details page.
- `SURFLIX_SSO_RETURN_HOSTS`: comma list of hosts the viewer may be returned to (`example.com`, `*.example.com`). Default: the `SURFLIX_SSO_DOMAIN` and its subdomains. The Jellyfin host is always refused.
- `SURFLIX_SSO_PUBLIC_ORIGIN`: e.g. `https://streaming.surflix.my.id`, only if a proxy hides the real Host/Origin.

Limits and notes:
- **Jellyfin base URL:** the web script injection runs before the path base is stripped, so with a base URL such as `/jellyfin` the script is never injected and Play does not start (the viewer lands on the details page). Not supported; keep Jellyfin at the root of its host.
- **Second tab:** a handoff replaces the token of the same browser's device id. A second Jellyfin tab already open in that browser loses its session (and any playback in it).
- **Different user:** if another user was signed in to Jellyfin web in that browser, the handoff signs that token out (best effort) before signing the new user in.
- **Two Plays at once** (double click, or Play then Watch ↗) share one nonce cookie; the first one falls back to the details page.
- **Clock:** the token is valid for 60 s and Jellyfin accepts it up to 120 s ahead, so the Surflix and Jellyfin hosts must agree on the time within about a minute.
- `SURFLIX_SSO_DOMAIN` (Jellyfin) must equal `VIEWER_COOKIE_DOMAIN` (Surflix). The plugin deletes the nonce cookie with its own domain; if they differ the cookie lingers for its 120 s.

**Autoplay: backlog.** 1.1.0.0 tried to start playback and return to Surflix when the player closed; on prod the viewer was signed in but playback never started. Since 1.1.1.0 the handoff page only arms `surflix.play` when the fragment carries an explicit `&autoplay=1` (`#t=<token>&autoplay=1`), which Surflix never sends. The `web.js` code is kept so the backlog item can revive it (PLAN sso-direct-play §13, `BACKLOG.md`).

If autoplay is ever revived, re-test Play after every Jellyfin upgrade: `web.js` relies on `window.ApiClient`, the `#/video` route and the `Play` remote command. If one changes it stops quietly and the viewer lands on the details page. If the File Transformation plugin is installed too, both can run: the `data-surflix-sso` marker prevents a double insert.

## Target
Jellyfin 12.x: `net10.0`, `targetAbi 12.0.0.0`, packages `Jellyfin.Controller` and `Jellyfin.Model` 12.0.0.
Plugins built for 10.11 do not load on 12.

## Install (Unraid)
1. Get the build: the GitHub Actions run "Build Jellyfin plugin (Surflix SSO)" has an artifact `surflix-sso-plugin` with a folder `Surflix SSO_1.1.1.0`.
2. Copy that whole folder into the Jellyfin config share, under `plugins/` (next to the other plugin folders).
3. Add these variables to the Jellyfin container:
   - `SURFLIX_SSO_SECRET` = a random string of at least 16 characters (`openssl rand -base64 32`)
   - `SURFLIX_SSO_DOMAIN` = `.surflix.my.id` (must equal `VIEWER_COOKIE_DOMAIN` in the Surflix stack)
   - `SURFLIX_SSO_RETURN_HOSTS` = `surflix.my.id,request.surflix.my.id,reference.surflix.my.id` (without it every `*.surflix.my.id` host is an allowed return target)
   - `SURFLIX_SSO_PUBLIC_ORIGIN` = `https://streaming.surflix.my.id` (the Origin check then ignores `X-Forwarded-Host`)
   - (optional) `SURFLIX_SSO_SECURE` = `false` only for plain-http testing; default is secure
4. Add `SSO_SHARED_SECRET` = the same string, and `VIEWER_COOKIE_DOMAIN` = `.surflix.my.id`, to the Surflix stack. Redeploy it.
5. Restart Jellyfin. The log shows `Loaded plugin: Surflix SSO 1.1.1.0`.

Jellyfin must be reached over https on a host under the cookie domain (for example `streaming.surflix.my.id`).

## Remove
Delete the plugin folder and restart Jellyfin. Surflix keeps working with its own sign-in form.

## Notes for developers
- Code: `Surflix.Sso/` (`SsoCookieFilter` is an MVC result filter registered in `PluginServiceRegistrator`).
- Build: `dotnet build -c Release` in `Surflix.Sso/` (needs the .NET 10 SDK).
- Selftest: `dotnet run -c Release --project Surflix.Sso.SelfTest -- test-vectors.json` (vectors, returnTo allow-list, index.html injection).
- The claim names (`Jellyfin-UserId`, `Jellyfin-IsApiKey`) come from `Jellyfin.Api` `InternalClaimTypes` (checked against v12.0).
