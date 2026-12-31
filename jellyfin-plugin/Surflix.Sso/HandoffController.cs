using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using Jellyfin.Data;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Common.Net;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Net;
using MediaBrowser.Controller.Session;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace Surflix.Sso;

/// <summary>
/// The Surflix "Play" handoff (PLAN sso-direct-play §3). Anonymous on purpose: the signed, single-use, browser-bound token is the credential.
///   GET  /SurflixSso/Handoff   the page that redeems the token and seeds Jellyfin web's sign-in
///   POST /SurflixSso/Redeem    token + nonce cookie -> a Jellyfin session (AuthenticateDirect)
///   GET  /SurflixSso/SignOut   signs Jellyfin web out in this browser, then returns to Surflix
///   GET  /SurflixSso/web.js    the script that starts playback and sends the viewer back
/// </summary>
[ApiController]
[AllowAnonymous]
[Route("SurflixSso")]
public sealed class HandoffController : ControllerBase
{
    public const string NonceCookie = "surflix_handoff";
    private const string PageCsp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
    private static readonly ConcurrentDictionary<string, long> SeenJti = new();
    private static readonly SsoSettings Settings = new();

    private readonly ISessionManager _sessions;
    private readonly IUserManager _users;
    private readonly INetworkManager _network;
    private readonly ILogger<HandoffController> _logger;

    public HandoffController(ISessionManager sessions, IUserManager users, INetworkManager network, ILogger<HandoffController> logger)
    {
        _sessions = sessions;
        _users = users;
        _network = network;
        _logger = logger;
    }

    public sealed class RedeemRequest
    {
        public string? T { get; set; }

        public string? DeviceId { get; set; }

        public string? DeviceName { get; set; }

        public string? AppVersion { get; set; }
    }

    [HttpGet("Handoff")]
    public IActionResult Handoff() => Page("handoff.html");

    [HttpGet("SignOut")]
    public IActionResult SignOutPage() => Page("signout.html");

    [HttpGet("web.js")]
    public IActionResult WebJs()
    {
        if (!Settings.HandoffEnabled) return NotFound();
        Response.Headers.CacheControl = "public, max-age=300";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return Content(Render("web.js"), "application/javascript; charset=utf-8");
    }

    [HttpPost("Redeem")]
    [Consumes("application/json")]
    public async Task<IActionResult> Redeem([FromBody] RedeemRequest body)
    {
        Response.Headers.CacheControl = "no-store";
        if (!Settings.HandoffEnabled) return Fail(404, "disabled");
        try
        {
            if (!OriginOk()) return Fail(403, "origin");
            var nonce = Request.Cookies[NonceCookie];
            var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var error = HandoffToken.Verify(body.T, nonce, Settings.Secret!, now, out var p);
            if (error is not null || p is null) return Fail(403, error ?? "format");

            // Single use. The set is in memory: a restart empties it, but a token only lives 60 s and still needs the cookie.
            Prune(now);
            if (!SeenJti.TryAdd(p.Jti, p.Expires)) return Fail(403, "replay");

            if (!HandoffToken.ReturnAllowed(p.ReturnTo, Settings.ReturnHosts, RequestHost())) return Fail(403, "return");
            if (!Guid.TryParseExact(p.User, "N", out var userId)) return Fail(403, "user");
            if (p.Item.Length != 0 && !Guid.TryParseExact(p.Item, "N", out _)) return Fail(403, "item");

            var user = _users.GetUserById(userId);
            if (user is null || user.HasPermission(PermissionKind.IsDisabled)) return Fail(403, "user");

            // AuthenticateDirect skips the rules UserManager.AuthenticateUser applies to a password login. Mirrored here (Jellyfin 12.2):
            //   IsDisabled                                  (above)
            //   !EnableRemoteAccess && !IsInLocalNetwork    (below)
            //   !IsParentalScheduleAllowed()                (below)
            // Re-check UserManager.AuthenticateUser after every Jellyfin upgrade: a new rule there must be copied here.
            var remote = HttpContext.Connection.RemoteIpAddress;
            if (!user.HasPermission(PermissionKind.EnableRemoteAccess) && (remote is null || !_network.IsInLocalNetwork(remote))) return Fail(403, "user");
            if (!user.IsParentalScheduleAllowed()) return Fail(403, "user");
            if (!Settings.HandoffAdmins && user.HasPermission(PermissionKind.IsAdministrator)) return Fail(403, "admin");

            // Jellyfin web's own id is btoa(userAgent|time), 176 to 200+ characters. Truncating would split one browser into two identities, so reject.
            var deviceId = HandoffToken.CleanField(body.DeviceId, 256, reject: true);
            if (deviceId.Length == 0) return Fail(400, "device");
            var deviceName = HandoffToken.CleanField(body.DeviceName, 64);
            var appVersion = HandoffToken.CleanField(body.AppVersion, 32);

            var result = await _sessions.AuthenticateDirect(new AuthenticationRequest
            {
                UserId = user.Id,
                Username = user.Username,
                App = "Jellyfin Web",
                AppVersion = appVersion.Length == 0 ? "12.0.0" : appVersion,
                DeviceId = deviceId,
                DeviceName = deviceName.Length == 0 ? "Browser" : deviceName,
                RemoteEndPoint = HttpContext.Connection.RemoteIpAddress?.ToString(),
            }).ConfigureAwait(false);

            // The nonce is spent either way. Same Domain and Path as Surflix set it with, or the browser keeps the old one.
            var del = new CookieOptions { Path = "/SurflixSso", Secure = Settings.Secure, HttpOnly = true, SameSite = SameSiteMode.Lax, MaxAge = TimeSpan.Zero };
            if (!string.IsNullOrWhiteSpace(Settings.Domain)) del.Domain = Settings.Domain;
            Response.Cookies.Append(NonceCookie, string.Empty, del);

            _logger.LogInformation("Surflix SSO handoff ok user={User} device={Device} ip={Ip}", user.Username, deviceName, HttpContext.Connection.RemoteIpAddress);
            return new JsonResult(new
            {
                accessToken = result.AccessToken,
                serverId = result.ServerId,
                user = result.User,
                item = p.Item,
                returnTo = p.ReturnTo,
            });
        }
        catch (Exception ex)
        {
            // Includes MaxActiveSessions and device access refusals from the core. Never echo details or the token.
            _logger.LogWarning("Surflix SSO handoff failed: {Type}", ex.GetType().Name);
            return Fail(403, "refused");
        }
    }

    private IActionResult Fail(int status, string code)
    {
        Response.Headers.CacheControl = "no-store";
        return new JsonResult(new { error = code }) { StatusCode = status };
    }

    private IActionResult Page(string name)
    {
        if (!Settings.HandoffEnabled) return NotFound();
        Response.Headers.CacheControl = "no-store";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        Response.Headers["X-Frame-Options"] = "DENY";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers["Content-Security-Policy"] = PageCsp;
        return Content(Render(name), "text/html; charset=utf-8");
    }

    /// <summary>The embedded file with the return-host allow-list written in between the /*HOSTS*/ and /*END*/ markers.</summary>
    private static string Render(string name)
    {
        var asm = Assembly.GetExecutingAssembly();
        using var s = asm.GetManifestResourceStream("Surflix.Sso.Web." + name) ?? throw new FileNotFoundException(name);
        using var r = new StreamReader(s);
        var text = r.ReadToEnd();
        return text.Replace("/*HOSTS*/[]/*END*/", "/*HOSTS*/" + JsonSerializer.Serialize(Settings.ReturnHosts) + "/*END*/", StringComparison.Ordinal);
    }

    private string RequestHost()
    {
        var host = Request.Headers["X-Forwarded-Host"].FirstOrDefault() ?? Request.Host.Value ?? string.Empty;
        host = host.Split(',')[0].Trim().ToLowerInvariant();
        var colon = host.LastIndexOf(':');
        return colon > 0 && !host.EndsWith(']') ? host[..colon] : host;
    }

    private bool OriginOk()
    {
        var origin = Request.Headers.Origin.FirstOrDefault();
        if (string.IsNullOrEmpty(origin)) return false;
        if (!string.IsNullOrEmpty(Settings.PublicOrigin))
        {
            return string.Equals(origin.TrimEnd('/'), Settings.PublicOrigin, StringComparison.OrdinalIgnoreCase);
        }

        if (!Uri.TryCreate(origin, UriKind.Absolute, out var u)) return false;
        if (Settings.Secure && u.Scheme != Uri.UriSchemeHttps) return false;
        var hostHeader = (Request.Headers["X-Forwarded-Host"].FirstOrDefault() ?? Request.Host.Value ?? string.Empty).Split(',')[0].Trim();
        var wanted = u.IsDefaultPort ? u.IdnHost : $"{u.IdnHost}:{u.Port}";
        return string.Equals(wanted, hostHeader, StringComparison.OrdinalIgnoreCase);
    }

    private static void Prune(long now)
    {
        foreach (var kv in SeenJti)
        {
            if (kv.Value < now - 5) SeenJti.TryRemove(kv.Key, out _);
        }
    }
}
