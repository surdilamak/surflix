using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Surflix.Sso;

// dotnet run --project jellyfin-plugin/Surflix.Sso.SelfTest -- jellyfin-plugin/test-vectors.json
// Checks HandoffToken.cs against the golden vectors written by scripts/check-handoff-token.ts, plus the returnTo allow-list.
var path = args.Length > 0 ? args[0] : Path.Combine(AppContext.BaseDirectory, "../../../../test-vectors.json");
var failed = 0;
void Check(bool ok, string msg)
{
    if (!ok) failed++;
    Console.WriteLine($"  {(ok ? "ok  " : "FAIL")} {msg}");
}

using var doc = JsonDocument.Parse(File.ReadAllText(path));
var root = doc.RootElement;
var secret = root.GetProperty("secret").GetString()!;

Console.WriteLine("golden vectors");
var keyHex = Convert.ToHexString(HandoffToken.DeriveKey(secret)).ToLowerInvariant();
Check(keyHex == root.GetProperty("keyHex").GetString(), "derived key matches");
foreach (var v in root.GetProperty("vectors").EnumerateArray())
{
    var name = v.GetProperty("name").GetString()!;
    var expect = v.GetProperty("expect").GetString()!;
    var error = HandoffToken.Verify(v.GetProperty("token").GetString(), v.GetProperty("nonce").GetString(), secret, v.GetProperty("now").GetInt64(), out var p);
    var got = error ?? "ok";
    Check(got == expect, $"{name}: {got} (expected {expect})");
    if (expect == "ok" && p is not null)
    {
        Check(p.User == v.GetProperty("user").GetString() && p.Item == v.GetProperty("item").GetString()
            && p.ReturnTo == v.GetProperty("returnTo").GetString() && p.Jti == v.GetProperty("jti").GetString(), $"{name}: payload fields");
    }
}

Console.WriteLine("returnTo allow-list");
var hosts = new[] { "surflix.my.id", "*.surflix.my.id" };
const string jf = "streaming.surflix.my.id";
Check(HandoffToken.ReturnAllowed("https://surflix.my.id/title/movie/603", hosts, jf), "apex allowed");
Check(HandoffToken.ReturnAllowed("https://request.surflix.my.id/", hosts, jf), "subdomain allowed");
Check(!HandoffToken.ReturnAllowed("https://streaming.surflix.my.id/web/", hosts, jf), "the Jellyfin host itself refused");
Check(!HandoffToken.ReturnAllowed("http://surflix.my.id/", hosts, jf), "http refused");
Check(!HandoffToken.ReturnAllowed("https://evil.com/", hosts, jf), "other host refused");
Check(!HandoffToken.ReturnAllowed("https://surflix.my.id.evil.com/", hosts, jf), "suffix trick refused");
Check(!HandoffToken.ReturnAllowed("https://evilsurflix.my.id/", hosts, jf), "no dot before the domain refused");
Check(!HandoffToken.ReturnAllowed("https://surflix.my.id@evil.com/", hosts, jf), "userinfo refused");
Check(!HandoffToken.ReturnAllowed("https://user:pw@surflix.my.id/", hosts, jf), "userinfo on an allowed host refused");
Check(!HandoffToken.ReturnAllowed("https://surflix.my.id:8443/", hosts, jf), "non-default port refused");
Check(!HandoffToken.ReturnAllowed("//evil.com", hosts, jf), "protocol-relative refused");
Check(!HandoffToken.ReturnAllowed("/title/movie/603", hosts, jf), "relative refused");
Check(!HandoffToken.ReturnAllowed("javascript:alert(1)", hosts, jf), "javascript: refused");
Check(!HandoffToken.ReturnAllowed("https://surflix.my.id/", Array.Empty<string>(), jf), "empty allow-list refuses everything");

Console.WriteLine("index.html injection");
async Task<(string Body, HttpContext Ctx)> Run(string method, string path, string contentType, string html, int status = 200)
{
    var ctx = new DefaultHttpContext();
    ctx.Request.Method = method;
    ctx.Request.Path = path;
    ctx.Request.Headers["Accept-Encoding"] = "gzip";
    ctx.Request.Headers["If-None-Match"] = "\"abc\"";
    var outStream = new MemoryStream();
    ctx.Response.Body = outStream;
    var mw = new WebInjectMiddleware(async c =>
    {
        c.Response.StatusCode = status;
        c.Response.ContentType = contentType;
        c.Response.Headers["ETag"] = "\"abc\"";
        await c.Response.WriteAsync(html);
    }, NullLogger<WebInjectMiddleware>.Instance);
    await mw.Invoke(ctx);
    return (Encoding.UTF8.GetString(outStream.ToArray()), ctx);
}
const string page = "<html><head><title>x</title></head><body>hi</body></html>";
foreach (var path2 in new[] { "/web", "/web/", "/web/index.html" })
{
    var (body, ctx) = await Run("GET", path2, "text/html", page);
    Check(body.Contains("src=\"../SurflixSso/web.js\"") && body.IndexOf("web.js", StringComparison.Ordinal) < body.IndexOf("</head>", StringComparison.Ordinal), $"{path2}: script inserted before </head>");
    Check(ctx.Response.ContentLength == Encoding.UTF8.GetByteCount(body) && !ctx.Response.Headers.ContainsKey("ETag"), $"{path2}: length fixed, ETag dropped");
    Check(!ctx.Request.Headers.ContainsKey("Accept-Encoding"), $"{path2}: Accept-Encoding stripped for the inner pipeline");
}
{
    var (body, _) = await Run("GET", "/web/", "text/html", page.Replace("</head>", "<script data-surflix-sso></script></head>"));
    Check(body.Split("data-surflix-sso").Length == 2, "marker present: not inserted twice");
}
Check((await Run("GET", "/web/main.js", "application/javascript", "var a;")).Body == "var a;", "other /web files untouched");
Check((await Run("POST", "/web/", "text/html", page)).Body == page, "POST untouched");
Check((await Run("GET", "/web/", "application/json", page)).Body == page, "non-html untouched");
Check((await Run("GET", "/web/", "text/html", page, 404)).Body == page, "404 untouched");
Check((await Run("GET", "/web/", "text/html", "<html>no head</html>")).Body == "<html>no head</html>", "html without </head> untouched");

Console.WriteLine("device id / field cleaning");
var realId = new string('A', 200);
Check(HandoffToken.CleanField(realId, 256, reject: true) == realId, "200-char device id kept whole");
Check(HandoffToken.CleanField(new string('A', 176), 256, reject: true).Length == 176, "176-char device id kept whole");
Check(HandoffToken.CleanField(new string('A', 257), 256, reject: true).Length == 0, "257-char device id rejected, not truncated");
Check(HandoffToken.CleanField(new string('A', 80), 64).Length == 64, "device name still truncated");
Check(HandoffToken.CleanField("a\u0001b ", 64) == "ab", "control characters stripped");
Check(HandoffToken.CleanField("  ", 64).Length == 0, "blank is empty");

Console.WriteLine("injection through UseStaticFiles (TestServer, SendFileAsync)");
{
    var dir = Path.Combine(Path.GetTempPath(), "surflix-selftest-" + Guid.NewGuid().ToString("N"));
    Directory.CreateDirectory(dir);
    File.WriteAllText(Path.Combine(dir, "index.html"), page);
    File.WriteAllText(Path.Combine(dir, "main.js"), "var a;");
    try
    {
        using var host = await new HostBuilder().ConfigureWebHost(w => w.UseTestServer().ConfigureServices(_ => { }).Configure(app =>
        {
            app.UseMiddleware<WebInjectMiddleware>();
            var fp = new PhysicalFileProvider(dir);
            app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = fp, RequestPath = "/web" });
            app.UseStaticFiles(new StaticFileOptions { FileProvider = fp, RequestPath = "/web" });
        })).StartAsync();
        var http = host.GetTestClient();
        foreach (var u in new[] { "/web/", "/web/index.html" })
        {
            var body = await http.GetStringAsync(u);
            Check(body.Contains("data-surflix-sso") && body.Contains("</head>") && body.Split("data-surflix-sso").Length == 2, $"{u}: injected exactly once via static files");
        }
        Check(await http.GetStringAsync("/web/main.js") == "var a;", "other static file untouched");
    }
    finally { Directory.Delete(dir, true); }
}

Console.WriteLine(failed == 0 ? "\nall passed" : $"\n{failed} FAILED");
return failed == 0 ? 0 : 1;
