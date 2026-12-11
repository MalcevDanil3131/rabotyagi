using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Npgsql;
using rabotyagi.DataAccess;

namespace rabotyagi.Core.Extensions;

internal static class CloudPreviewExtensions
{
    private const string ProxyHeader = "X-Rabotyagi-Proxy-Key";

    public static string? AddCloudPreview(this WebApplicationBuilder builder, string? connection, bool demo)
    {
        if (!builder.Configuration.GetValue<bool>("CloudPreview:Enabled")) return null;

        var db = new NpgsqlConnectionStringBuilder(connection);
        if (demo || !builder.Environment.IsProduction() || db.Database != "rabotyagi_cloud_preview"
            || db.Host is null || !db.Host.EndsWith(".neon.tech", StringComparison.OrdinalIgnoreCase)
            || db.Host.IndexOfAny([',', ' ', ':']) >= 0 || db.SslMode != SslMode.VerifyFull)
            throw new InvalidOperationException("Cloud preview requires a dedicated Neon database and verified TLS.");

        var proxyKey = builder.Configuration["CloudPreview:ProxyKey"];
        if (proxyKey is null || proxyKey.Length < 32 || proxyKey.Any(char.IsWhiteSpace))
            throw new InvalidOperationException("Configure CloudPreview:ProxyKey before starting the cloud preview.");

        builder.Configuration["Uploads:StoreInDatabase"] = "true";
        builder.Services.AddDataProtection().SetApplicationName("Rabotyagi.CloudPreview");
        builder.Services.AddSingleton<PostgresKeyRepository>();
        builder.Services.AddOptions<KeyManagementOptions>().Configure<PostgresKeyRepository>(
            (options, repository) => options.XmlRepository = repository);
        return proxyKey;
    }

    public static void UseCloudPreviewProxy(this WebApplication app, string key)
    {
        var expected = SHA256.HashData(Encoding.UTF8.GetBytes(key));
        app.Use(async (context, next) =>
        {
            if (context.Request.Path.StartsWithSegments("/api"))
            {
                var header = context.Request.Headers[ProxyHeader];
                var received = SHA256.HashData(Encoding.UTF8.GetBytes(header.ToString()));
                if (header.Count != 1 || !CryptographicOperations.FixedTimeEquals(expected, received))
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    return;
                }

                // Only the authenticated Appwrite proxy can assert that the browser used HTTPS.
                context.Request.Headers.Remove(ProxyHeader);
                context.Request.Scheme = Uri.UriSchemeHttps;
                // A shared budget is preferable to accepting an unverified visitor IP from a header.
                context.Connection.RemoteIpAddress = IPAddress.Loopback;
            }
            await next(context);
        });
    }
}
