using System.Security.Claims;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Identity.Web;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using paneo_management_backend.DB;
using paneo_management_backend.Helpers;
using paneo_management_backend.Model;
using Amazon.Runtime;
using Amazon.S3;
using Microsoft.AspNetCore.DataProtection;
using paneo_management_backend.Services;
using paneo_management_backend.Grpc;
using System.Net;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.AspNetCore.Server.Kestrel.Https;
using VaultSharp;
using VaultSharp.V1.AuthMethods.AppRole;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddOpenApi();

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");

builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseNpgsql(connectionString));

builder.Services.AddNpgsqlDataSource(connectionString!);
builder.Services.AddHealthChecks()
    .AddNpgSql(name: "postgres", tags: new[] { "db", "ready" });

builder.Services.AddSingleton<IAmazonS3>(sp =>
{
    var config = sp.GetRequiredService<IConfiguration>();

    var credentials = new BasicAWSCredentials(
        config["S3:AccessKeyId"],
        config["S3:SecretAccessKey"]);

    var s3Config = new AmazonS3Config
    {
        ServiceURL = config["S3:ServiceUrl"],
        ForcePathStyle = true,
        AuthenticationRegion = config["AWS:Region"],
        RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
        ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED
    };

    return new AmazonS3Client(credentials, s3Config);
});

builder.Services.AddIdentity<ApplicationUser, IdentityRole>(options =>
{
    options.Password.RequireDigit = true;
    options.Password.RequiredLength = 12;
    options.Password.RequireUppercase = true;
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
    options.Lockout.MaxFailedAccessAttempts = 5;
    options.User.RequireUniqueEmail = true;
}).AddEntityFrameworkStores<ApplicationDbContext>()
  .AddDefaultTokenProviders();

builder.Services.AddScoped<IClaimsTransformation, DbRolesClaimsTransformation>();
builder.Services.AddScoped<CaService>();

// --- Worker gRPC (mTLS) ---------------------------------------------------------------
// Separate HTTPS port that requires a client certificate issued by the Paneo CA.
// The normal API/BFF ports stay without client certificates (browsers would prompt otherwise).
builder.Services.AddGrpc();
builder.Services.AddSingleton<WorkerTlsCertificates>();
// Terminal, updates and services of devices: WebSocket (browser) <-> gRPC (worker).
builder.Services.AddSingleton<DeviceSessions>();
builder.Services.AddHostedService<MasterTlsRenewalBackground>();

var grpcPort = builder.Configuration.GetValue<int?>("Grpc:Port")
               ?? throw new InvalidOperationException("Grpc:Port fehlt");

// As soon as one endpoint is configured in code, Kestrel ignores ASPNETCORE_URLS / launchSettings.
// So re-create those REST endpoints here and add the gRPC port next to them.
var restUrls = (builder.Configuration["urls"] ?? string.Empty)
    .Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
restUrls.AddRange((builder.Configuration["http_ports"] ?? string.Empty)
    .Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(p => $"http://*:{p}"));
restUrls.AddRange((builder.Configuration["https_ports"] ?? string.Empty)
    .Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(p => $"https://*:{p}"));
if (restUrls.Count == 0) restUrls.Add("http://localhost:5000");

builder.WebHost.ConfigureKestrel(kestrel =>
{
    foreach (var url in restUrls.Distinct(StringComparer.OrdinalIgnoreCase))
    {
        var address = BindingAddress.Parse(url);
        var https = string.Equals(address.Scheme, "https", StringComparison.OrdinalIgnoreCase);
        Action<ListenOptions> configure = lo => { if (https) lo.UseHttps(); };

        if (address.Host is "*" or "+" or "0.0.0.0" or "[::]")
            kestrel.ListenAnyIP(address.Port, configure);
        else if (string.Equals(address.Host, "localhost", StringComparison.OrdinalIgnoreCase))
            kestrel.ListenLocalhost(address.Port, configure);
        else
            kestrel.Listen(IPAddress.Parse(address.Host.Trim('[', ']')), address.Port, configure);
    }

    kestrel.ListenAnyIP(grpcPort, lo =>
    {
        lo.Protocols = HttpProtocols.Http2;
        lo.UseHttps(tls =>
        {
            // Resolved lazily: the certificates are issued from the DB CA after the app is built.
            tls.ServerCertificateSelector = (_, _) =>
                kestrel.ApplicationServices.GetRequiredService<WorkerTlsCertificates>().ServerCertificate;
            tls.ClientCertificateMode = ClientCertificateMode.RequireCertificate;
            tls.CheckCertificateRevocation = false;
            tls.ClientCertificateValidation = (cert, _, _) =>
                kestrel.ApplicationServices.GetRequiredService<WorkerTlsCertificates>().ValidateClientCertificate(cert);
        });
    });
});

builder.Services.AddCors(options =>
{
    options.AddPolicy("ReactDev", policy =>
        policy.WithOrigins("http://localhost:59862")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials());
});

var jwtSettings = builder.Configuration.GetSection("Jwt");
var key = Encoding.UTF8.GetBytes(jwtSettings["Key"]!);
var keyCloakSettings = builder.Configuration.GetSection("KeyCloak");
var azureAdSettings = builder.Configuration.GetSection("AzureAd");

const string smart = "smart";
const string cookieScheme = BffDefaults.CookieScheme;
const string cookieName = BffDefaults.CookieName;

builder.Services.AddAuthentication(options =>
{
    options.DefaultScheme = smart;
    options.DefaultAuthenticateScheme = smart;
    options.DefaultChallengeScheme = smart;
})
    // 1) Selector: Bearer header -> by issuer, otherwise BFF cookie, otherwise local (-> 401).
    .AddPolicyScheme(smart, "Local, KeyCloak, Entra or Cookie", options =>
    {
        options.ForwardDefaultSelector = context =>
        {
            var header = context.Request.Headers.Authorization.ToString();
            if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                return context.Request.Cookies.ContainsKey(cookieName) ? cookieScheme : "LocalAuth";

            var token = header["Bearer ".Length..].Trim();
            var handler = new JsonWebTokenHandler();
            if (!handler.CanReadToken(token))
                return "LocalAuth";

            var issuer = handler.ReadJsonWebToken(token).Issuer;

            if (issuer == keyCloakSettings["Authority"])
                return "KeyCloakAuth";

            if (issuer.StartsWith("https://login.microsoftonline.com/") || issuer.StartsWith("https://sts.windows.net/"))
                return "AzureAuth";

            return "LocalAuth";
        };
    })
    // 2) BFF session cookie (holds the principal + tokens, HttpOnly, never readable from JS).
    .AddCookie(cookieScheme, o =>
    {
        o.Cookie.Name = cookieName;
        o.Cookie.HttpOnly = true;
        o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        o.Cookie.SameSite = SameSiteMode.Lax;
        o.ExpireTimeSpan = TimeSpan.FromHours(8);
        o.SlidingExpiration = true;
        o.Events.OnRedirectToLogin = ctx => { ctx.Response.StatusCode = 401; return Task.CompletedTask; };
        o.Events.OnRedirectToAccessDenied = ctx => { ctx.Response.StatusCode = 403; return Task.CompletedTask; };
    })
    // 3) Local JWT.
    .AddJwtBearer("LocalAuth", options =>
    {
        options.RequireHttpsMetadata = true;
        options.SaveToken = true;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtSettings["Issuer"],
            ValidAudience = jwtSettings["Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(key),
            ClockSkew = TimeSpan.Zero
        };
    })
    // 4) Keycloak bearer tokens (e.g. other clients calling the API directly).
    .AddJwtBearer("KeyCloakAuth", options =>
    {
        options.Authority = keyCloakSettings["Authority"];
        options.Audience = keyCloakSettings["Audience"];
        options.RequireHttpsMetadata = true;
        options.SaveToken = false;
        options.MapInboundClaims = false;

        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = keyCloakSettings["Authority"],
            ValidateAudience = true,
            ValidAudience = keyCloakSettings["Audience"],
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            RequireSignedTokens = true,
            RequireExpirationTime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            ValidAlgorithms = new[] { SecurityAlgorithms.RsaSha256 },
            NameClaimType = "name",
            RoleClaimType = "roles"
        };

        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = ctx =>
            {
                AddRealmRoles((ClaimsIdentity)ctx.Principal!.Identity!,
                    ctx.Principal.FindFirst("realm_access")?.Value);
                return Task.CompletedTask;
            }
        };

    })
    // 5) BFF login: OIDC code flow + PKCE against Keycloak, result is stored in the cookie above.
    .When(OidcProviders.IsKeyCloakConfigured(builder.Configuration), auth => auth.AddOpenIdConnect(BffDefaults.KeyCloakScheme, o =>
    {
        o.SignInScheme = cookieScheme;
        o.Authority = keyCloakSettings["Authority"];
        o.ClientId = keyCloakSettings["BffClientId"];
        o.ClientSecret = keyCloakSettings["BffClientSecret"];   // user-secrets / env var
        o.ResponseType = "code";
        o.UsePkce = true;
        o.SaveTokens = true;
        o.MapInboundClaims = false;
        o.GetClaimsFromUserInfoEndpoint = true;
        o.Scope.Clear();
        o.Scope.Add("openid");
        o.Scope.Add("profile");
        o.Scope.Add("email");
        o.Scope.Add("offline_access");
        o.TokenValidationParameters.NameClaimType = "name";
        o.TokenValidationParameters.RoleClaimType = "roles";

        o.Events.OnTokenValidated = ctx =>
        {
            var identity = (ClaimsIdentity)ctx.Principal!.Identity!;
            identity.AddClaim(new Claim(BffDefaults.ProviderClaim, BffDefaults.KeyCloak));

            // Keycloak puts realm_access into the ACCESS token (not the ID token) by default,
            // so read the roles from the access token that was just received over the back channel.
            var accessToken = ctx.TokenEndpointResponse?.AccessToken;
            if (!string.IsNullOrEmpty(accessToken))
            {
                var jwt = new JsonWebTokenHandler().ReadJsonWebToken(accessToken);
                var realmAccess = jwt.Claims.FirstOrDefault(c => c.Type == "realm_access")?.Value;
                AddRealmRoles(identity, realmAccess);
            }
            return Task.CompletedTask;
        };
        o.Events.OnRemoteFailure = RedirectToLoginWithError;
        o.Events.OnTicketReceived = ctx => ProviderUserHelper.SaveProviderUserAsync(ctx, BffDefaults.KeyCloak);
    }))
    // 6) BFF login: OIDC code flow + PKCE against Entra ID, result is stored in the cookie above.
    //    Own callback paths, so it does not collide with the Keycloak handler on /signin-oidc.
    .When(OidcProviders.IsEntraConfigured(builder.Configuration), auth => auth.AddOpenIdConnect(BffDefaults.EntraScheme, o =>
    {
        o.SignInScheme = cookieScheme;
        o.Authority = $"{azureAdSettings["Instance"]!.TrimEnd('/')}/{azureAdSettings["TenantId"]}/v2.0";
        // Own app registration for the BFF is optional: falls back to the API registration (ClientId/ClientSecret).
        o.ClientId = azureAdSettings["BffClientId"] ?? azureAdSettings["ClientId"];
        o.ClientSecret = azureAdSettings["BffClientSecret"] ?? azureAdSettings["ClientSecret"];   // user-secrets / env var
        o.CallbackPath = "/signin-oidc-entra";
        o.SignedOutCallbackPath = "/signout-callback-oidc-entra";
        o.RemoteSignOutPath = "/signout-oidc-entra";
        o.ResponseType = "code";
        o.UsePkce = true;
        o.SaveTokens = true;
        o.MapInboundClaims = false;
        o.Scope.Clear();
        o.Scope.Add("openid");
        o.Scope.Add("profile");
        o.Scope.Add("email");
        o.Scope.Add("offline_access");
        // App roles assigned in Entra arrive in the ID token as "roles".
        o.TokenValidationParameters.NameClaimType = "name";
        o.TokenValidationParameters.RoleClaimType = "roles";

        o.Events.OnTokenValidated = ctx =>
        {
            ((ClaimsIdentity)ctx.Principal!.Identity!).AddClaim(new Claim(BffDefaults.ProviderClaim, BffDefaults.Entra));
            return Task.CompletedTask;
        };
        o.Events.OnRemoteFailure = RedirectToLoginWithError;
        o.Events.OnTicketReceived = ctx => ProviderUserHelper.SaveProviderUserAsync(ctx, BffDefaults.Entra);

    }))
    // 7) Entra bearer tokens.
    .AddMicrosoftIdentityWebApi(builder.Configuration.GetSection("AzureAd"), jwtBearerScheme: "AzureAuth");

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("AdminOnly", policy => policy.RequireRole("Admin"));
    options.AddPolicy("UserOnly", policy => policy.RequireRole("User", "Admin"));
    options.AddPolicy("User", policy => policy.RequireRole("User", "Admin", "Scheduler"));
    options.AddPolicy("SchedulerOnly", policy => policy.RequireRole("Scheduler", "Admin"));
});

var keysFolder = builder.Configuration["DataProtection:KeysFolder"]
                 ?? throw new InvalidOperationException("DataProtection:KeysFolder fehlt");
Directory.CreateDirectory(keysFolder);

var dp = builder.Services.AddDataProtection()
    .SetApplicationName("paneo-management")
    .PersistKeysToFileSystem(new DirectoryInfo(keysFolder));

if (builder.Environment.IsDevelopment() && OperatingSystem.IsWindows())
{
    dp.ProtectKeysWithDpapi();
}
else
{
    var certPath = builder.Configuration["DataProtection:CertPath"]
                   ?? throw new InvalidOperationException("DataProtection:CertPath fehlt");
    var passwordFile = builder.Configuration["DataProtection:CertPasswordFile"]
                       ?? throw new InvalidOperationException("DataProtection:CertPasswordFile fehlt");

    var pfxPassword = File.ReadAllText(passwordFile).Trim();
    var dpCert = X509CertificateLoader.LoadPkcs12FromFile(certPath, pfxPassword);
    dp.ProtectKeysWithCertificate(dpCert);
}

// Vault Connection
var bao = builder.Configuration.GetSection("Vault");
var auth = new AppRoleAuthMethodInfo(bao["Role"], bao["Secret"]);
var settings = new VaultClientSettings(bao["Address"], auth)
{
    Namespace = bao["Namespace"]
};

builder.Services.AddSingleton<IVaultClient>(new VaultClient(settings));

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

    // Auto-migration: must run before anything touches the DB (roles, CA). Disable with Database__AutoMigrate=false.
    if (app.Configuration.GetValue("Database:AutoMigrate", true))
    {
        var pending = (await db.Database.GetPendingMigrationsAsync()).ToList();
        if (pending.Count > 0)
        {
            app.Logger.LogInformation("Wende {Count} Migration(en) an: {Names}", pending.Count, string.Join(", ", pending));
            await db.Database.MigrateAsync();
        }
    }

    var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();
    foreach (var role in UserRoles.All)
    {
        if (!await roleManager.RoleExistsAsync(role))
            await roleManager.CreateAsync(new IdentityRole(role));
    }

    // Repair users whose Role column and AspNetUserRoles drifted apart, then create the first
    // local admin from Bootstrap:* (only while no admin exists; afterwards the values can be removed).
    var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
    await UserRoles.SyncAllAsync(userManager, app.Logger);
    await AdminBootstrap.EnsureAdminAsync(userManager, app.Configuration, app.Logger);

    var ca = scope.ServiceProvider.GetRequiredService<CaService>();

    if (!await db.CaCertificates.AnyAsync(x => x.IsActive))
    {
        var folder = app.Configuration["CA:CertFolder"];
        if (!string.IsNullOrEmpty(folder) && Directory.Exists(folder))
            await ca.ImportCaAsync(folder);
        else
        {
            throw new Exception("Bitte starte die Anwendung nochmals neu, oder pruefe den Cert Seeder");
        }
    }

    var grpcHostNames = app.Configuration.GetSection("Grpc:HostNames").Get<string[]>()
                        ?? new[] { "localhost", Environment.MachineName };
    await ca.InitializeWorkerTlsAsync(
        app.Services.GetRequiredService<WorkerTlsCertificates>(), grpcHostNames);
}

app.UseHttpsRedirection();

// BFF behind the Vite dev proxy (or a reverse proxy): take scheme/host from X-Forwarded-*
// so the OIDC redirect_uri points at the frontend origin. Must come AFTER UseHttpsRedirection,
// otherwise the forwarded "http" would trigger a redirect. Only loopback proxies are trusted.
app.UseForwardedHeaders(new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost
});

app.UseCors("ReactDev");

// CSRF: cookie-authenticated, state-changing requests must carry a custom header.
// Requests without the session cookie (API clients like /api/v1/Auth/login) or with an Authorization
// header (bearer clients) are not CSRF-prone and are skipped. /auth/login/local is always guarded
// (login CSRF, there is no cookie yet). /auth/logout is a plain form POST (redirects to the
// identity provider) and relies on the SameSite=Lax cookie.
app.Use(async (ctx, next) =>
{
    var guarded = (ctx.Request.Path.StartsWithSegments("/api") && ctx.Request.Cookies.ContainsKey(cookieName))
        || ctx.Request.Path.StartsWithSegments("/auth/login");
    if (guarded
        && !HttpMethods.IsGet(ctx.Request.Method)
        && !HttpMethods.IsHead(ctx.Request.Method)
        && !HttpMethods.IsOptions(ctx.Request.Method)
        && !ctx.Request.Headers.ContainsKey("Authorization")
        && ctx.Request.Headers["X-CSRF"] != "1")
    {
        ctx.Response.StatusCode = StatusCodes.Status400BadRequest;
        return;
    }
    await next();
});

app.UseAuthentication();
app.UseAuthorization();
app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(30) });

// BFF endpoints (/auth/login/{provider}, /auth/login/local, /auth/user, /auth/logout) live in Controllers/AuthBFFController.cs.
app.MapControllers();

// Only reachable on the mTLS port; on the REST ports there is no client certificate anyway.
app.MapGrpcService<WorkerGatewayService>().RequireHost($"*:{grpcPort}");
app.MapGrpcService<DeviceGatewayService>().RequireHost($"*:{grpcPort}");

app.MapHealthChecks("/health/postgresql", new HealthCheckOptions
{
    Predicate = r => r.Tags.Contains("db"),
    ResponseWriter = jsonWriter.WriteAsync
});

app.Run();

// Cancelled or failed login at the identity provider: back to the SPA login page instead of an exception page.
static Task RedirectToLoginWithError(RemoteFailureContext ctx)
{
    ctx.Response.Redirect("/login?error=remote");
    ctx.HandleResponse();
    return Task.CompletedTask;
}

static void AddRealmRoles(ClaimsIdentity identity, string? realmAccessJson)
{
    if (string.IsNullOrEmpty(realmAccessJson)) return;

    using var doc = JsonDocument.Parse(realmAccessJson);
    if (!doc.RootElement.TryGetProperty("roles", out var roles)) return;

    foreach (var r in roles.EnumerateArray())
    {
        var name = r.GetString();
        if (!string.IsNullOrEmpty(name) && !name.StartsWith("default-roles-"))
            identity.AddClaim(new Claim("roles", name));
    }
}