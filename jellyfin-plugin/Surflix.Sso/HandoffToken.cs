using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Surflix.Sso;

/// <summary>The decoded payload of a handoff token (PLAN sso-direct-play §3.2).</summary>
public sealed record HandoffPayload(int V, string User, string Item, string ReturnTo, string Jti, string NonceHash, long Expires);

/// <summary>
/// Verifies the handoff token minted by Surflix (lib/handoff-token.ts). No Jellyfin types here, so the selftest can run it.
///   kH    = HMAC-SHA256(key = shared secret, msg = "surflix-handoff-v1")
///   token = base64url(JSON payload) + "." + base64url(HMAC-SHA256(kH, payloadB64))
/// Checks done here: signature (fixed-time), version, expiry window, nonce binding. The controller adds jti, Origin, user and returnTo.
/// </summary>
public static class HandoffToken
{
    public const int MaxAheadSeconds = 120;

    public static byte[] DeriveKey(string secret)
    {
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secret));
        return hmac.ComputeHash(Encoding.UTF8.GetBytes("surflix-handoff-v1"));
    }

    /// <summary>Returns null on success, else a short error code: format, signature, version, expired, ahead, nonce.</summary>
    public static string? Verify(string? token, string? nonce, string secret, long nowSeconds, out HandoffPayload? payload)
    {
        payload = null;
        if (string.IsNullOrEmpty(token) || token.Length > 4096) return "format";
        var dot = token.IndexOf('.');
        if (dot < 1) return "format";
        var p64 = token[..dot];

        byte[] given;
        try
        {
            given = FromBase64Url(token[(dot + 1)..]);
        }
        catch (FormatException)
        {
            return "format";
        }

        using var hmac = new HMACSHA256(DeriveKey(secret));
        var expected = hmac.ComputeHash(Encoding.UTF8.GetBytes(p64));
        if (!CryptographicOperations.FixedTimeEquals(given, expected)) return "signature";

        HandoffPayload p;
        try
        {
            using var doc = JsonDocument.Parse(FromBase64Url(p64));
            var r = doc.RootElement;
            p = new HandoffPayload(
                r.GetProperty("v").GetInt32(),
                r.GetProperty("u").GetString() ?? string.Empty,
                r.GetProperty("i").GetString() ?? string.Empty,
                r.GetProperty("r").GetString() ?? string.Empty,
                r.GetProperty("j").GetString() ?? string.Empty,
                r.GetProperty("b").GetString() ?? string.Empty,
                r.GetProperty("e").GetInt64());
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or FormatException)
        {
            return "format";
        }

        if (p.V != 1) return "version";
        if (p.Expires < nowSeconds) return "expired";
        if (p.Expires > nowSeconds + MaxAheadSeconds) return "ahead";
        if (string.IsNullOrEmpty(nonce)) return "nonce";
        var hash = Base64Url(SHA256.HashData(Encoding.UTF8.GetBytes(nonce)));
        if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(hash), Encoding.ASCII.GetBytes(p.NonceHash))) return "nonce";

        payload = p;
        return null;
    }

    /// <summary>
    /// The returnTo allow-list: https only, no userinfo, default port, a host that matches one pattern
    /// ("example.com" exact, "*.example.com" any subdomain), and never the Jellyfin host itself.
    /// </summary>
    public static bool ReturnAllowed(string? returnTo, IReadOnlyCollection<string> patterns, string jellyfinHost)
    {
        if (string.IsNullOrEmpty(returnTo) || returnTo.Length > 2000) return false;
        if (!Uri.TryCreate(returnTo, UriKind.Absolute, out var u)) return false;
        if (u.Scheme != Uri.UriSchemeHttps || !string.IsNullOrEmpty(u.UserInfo) || !u.IsDefaultPort) return false;
        var host = u.IdnHost.ToLowerInvariant();
        if (string.Equals(host, jellyfinHost, StringComparison.OrdinalIgnoreCase)) return false;
        foreach (var raw in patterns)
        {
            var p = raw.Trim().ToLowerInvariant();
            if (p.Length == 0) continue;
            if (p.StartsWith("*.", StringComparison.Ordinal))
            {
                if (host.EndsWith(p[1..], StringComparison.Ordinal)) return true;
            }
            else if (host == p)
            {
                return true;
            }
        }

        return false;
    }

    public static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static byte[] FromBase64Url(string s)
    {
        s = s.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(s.PadRight(s.Length + (4 - s.Length % 4) % 4, '='));
    }

    /// <summary>
    /// Strips control characters and trims. Over the limit it either cuts (reject=false) or returns empty (reject=true),
    /// so a caller can refuse instead of storing a changed value.
    /// </summary>
    public static string CleanField(string? v, int max, bool reject = false)
    {
        if (string.IsNullOrWhiteSpace(v)) return string.Empty;
        var t = new string(v.Where(c => !char.IsControl(c)).ToArray()).Trim();
        if (t.Length <= max) return t;
        return reject ? string.Empty : t[..max];
    }
}
