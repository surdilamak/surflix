using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Surflix.Sso;

/// <summary>
/// Adds one script tag to Jellyfin web's index.html, in memory (no file on disk changes), so /SurflixSso/web.js can start playback
/// after a handoff and send the viewer back to Surflix. Fails open: any problem passes the original response through.
/// </summary>
public sealed class WebInjectStartupFilter : IStartupFilter
{
    private readonly ILogger<WebInjectStartupFilter> _logger;

    public WebInjectStartupFilter(ILogger<WebInjectStartupFilter> logger)
    {
        _logger = logger;
    }

    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            if (new SsoSettings().HandoffEnabled)
            {
                _logger.LogInformation("Surflix SSO: web client script injection on");
                app.UseMiddleware<WebInjectMiddleware>();
            }

            next(app);
        };
    }
}

public sealed class WebInjectMiddleware
{
    public const string Marker = "data-surflix-sso";
    private const string Tag = "<script src=\"../SurflixSso/web.js\" defer " + Marker + "></script>";
    private readonly RequestDelegate _next;
    private readonly ILogger<WebInjectMiddleware> _logger;

    public WebInjectMiddleware(RequestDelegate next, ILogger<WebInjectMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public static bool IsIndexPath(PathString path)
    {
        var p = path.Value ?? string.Empty;
        return p.Equals("/web", StringComparison.OrdinalIgnoreCase)
            || p.Equals("/web/", StringComparison.OrdinalIgnoreCase)
            || p.Equals("/web/index.html", StringComparison.OrdinalIgnoreCase);
    }

    public async Task Invoke(HttpContext context)
    {
        if (!HttpMethods.IsGet(context.Request.Method) || !IsIndexPath(context.Request.Path))
        {
            await _next(context);
            return;
        }

        var original = context.Response.Body;
        using var buffer = new MemoryStream();
        var buffering = false;
        try
        {
            // Ask for an uncompressed, unconditional response so we can read and change the HTML.
            context.Request.Headers.Remove("Accept-Encoding");
            context.Request.Headers.Remove("If-None-Match");
            context.Request.Headers.Remove("If-Modified-Since");
            context.Response.Body = buffer;
            buffering = true;
            await _next(context);
        }
        catch
        {
            if (buffering)
            {
                context.Response.Body = original;
            }

            throw;
        }

        context.Response.Body = original;
        var bytes = buffer.ToArray();
        try
        {
            var contentType = context.Response.ContentType ?? string.Empty;
            if (context.Response.StatusCode == StatusCodes.Status200OK
                && contentType.StartsWith("text/html", StringComparison.OrdinalIgnoreCase)
                && !context.Response.Headers.ContainsKey("Content-Encoding"))
            {
                var html = Encoding.UTF8.GetString(bytes);
                var at = html.IndexOf("</head>", StringComparison.OrdinalIgnoreCase);
                if (at >= 0 && !html.Contains(Marker, StringComparison.Ordinal))
                {
                    bytes = Encoding.UTF8.GetBytes(html.Insert(at, Tag));
                    context.Response.Headers.Remove("Content-Length");
                    context.Response.Headers.Remove("ETag");
                    context.Response.Headers.Remove("Last-Modified");
                    context.Response.Headers.CacheControl = "no-cache";
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Surflix SSO could not rewrite index.html; sending it unchanged");
        }

        if (!context.Response.HasStarted)
        {
            if (context.Response.Headers.ContainsKey("Content-Length") || bytes.Length > 0)
            {
                context.Response.ContentLength = bytes.Length;
            }
        }

        await original.WriteAsync(bytes);
    }
}
