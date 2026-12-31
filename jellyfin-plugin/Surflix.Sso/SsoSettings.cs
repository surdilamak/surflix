namespace Surflix.Sso;

/// <summary>Settings come from environment variables of the Jellyfin container, so no secret lives in a config file.</summary>
public sealed class SsoSettings
{
    /// <summary>Shared with Surflix (SSO_SHARED_SECRET there). At least 16 characters.</summary>
    public string? Secret { get; } = Environment.GetEnvironmentVariable("SURFLIX_SSO_SECRET");

    /// <summary>Cookie domain, e.g. ".surflix.my.id", so the cookie reaches the Surflix hosts. Empty = this host only.</summary>
    public string? Domain { get; } = Environment.GetEnvironmentVariable("SURFLIX_SSO_DOMAIN");

    /// <summary>Set to "false" only for plain-http testing. Default true.</summary>
    public bool Secure { get; } = !string.Equals(Environment.GetEnvironmentVariable("SURFLIX_SSO_SECURE"), "false", StringComparison.OrdinalIgnoreCase);

    public TimeSpan Lifetime { get; } = TimeSpan.FromDays(30);

    public bool Enabled => !string.IsNullOrEmpty(Secret) && Secret.Length >= 16;

    /// <summary>Play handoff (sign in + start a title from Surflix). On whenever the secret is valid.</summary>
    public bool HandoffEnabled => Enabled;

    /// <summary>Opt-in: SURFLIX_SSO_HANDOFF_ADMINS=true lets Jellyfin administrators use the handoff. Default false (they sign in with their password).</summary>
    public bool HandoffAdmins { get; } = string.Equals(Environment.GetEnvironmentVariable("SURFLIX_SSO_HANDOFF_ADMINS"), "true", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// Hosts the handoff may send the viewer back to (SURFLIX_SSO_RETURN_HOSTS, comma list: "example.com" or "*.example.com").
    /// Default: the bare SURFLIX_SSO_DOMAIN and every subdomain of it. The Jellyfin host itself is always refused.
    /// </summary>
    public IReadOnlyList<string> ReturnHosts { get; } = BuildReturnHosts();

    /// <summary>Optional override of the public Jellyfin origin (SURFLIX_SSO_PUBLIC_ORIGIN), if a proxy hides the real Host/Origin.</summary>
    public string? PublicOrigin { get; } = Environment.GetEnvironmentVariable("SURFLIX_SSO_PUBLIC_ORIGIN")?.Trim().TrimEnd('/');

    private static IReadOnlyList<string> BuildReturnHosts()
    {
        var explicitList = Environment.GetEnvironmentVariable("SURFLIX_SSO_RETURN_HOSTS");
        if (!string.IsNullOrWhiteSpace(explicitList))
        {
            return explicitList.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        }

        var domain = Environment.GetEnvironmentVariable("SURFLIX_SSO_DOMAIN")?.Trim().TrimStart('.');
        return string.IsNullOrEmpty(domain) ? Array.Empty<string>() : new[] { domain, "*." + domain };
    }
}
