using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Identity.Web;
using Microsoft.Identity.Web.UI;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using paneo_management_backend.DB;
using paneo_management_backend.Model;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.JwtBearer;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddOpenApi();

builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

// Generate a new IdentityTemplate and store it in the postgre database.
builder.Services.AddIdentity<ApplicationUser, IdentityRole>(options =>
{
    options.Password.RequireDigit = true;
    options.Password.RequiredLength = 12;
    options.Password.RequireUppercase = true;
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
    options.Lockout.MaxFailedAccessAttempts = 5;
    options.User.RequireUniqueEmail = true;

}) .AddEntityFrameworkStores<ApplicationDbContext>()
   .AddDefaultTokenProviders();

builder.Services.AddCors(options =>
{
    options.AddPolicy("ReactDev", policy =>
        policy.WithOrigins("http://localhost:59862")
            .AllowAnyHeader()
            .AllowAnyMethod());
});

// Collection JWT settings from appsettings.json and configure JWT Token validation parameters.
var jwtSettings = builder.Configuration.GetSection("Jwt");
var key = Encoding.UTF8.GetBytes(jwtSettings["Key"]!);
var keyCloakSettings = builder.Configuration.GetSection("KeyCloak");

const string smart = "smart";

builder.Services.AddAuthentication(options =>
    {
        options.DefaultScheme = smart;
        options.DefaultAuthenticateScheme = smart;
        options.DefaultChallengeScheme = smart;
    })
    .AddPolicyScheme(smart, "Local, KeyCloak oder Entra", options =>
    {
        options.ForwardDefaultSelector = context =>
        {
            var header = context.Request.Headers.Authorization.ToString();
            if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                return "LocalAuth";

            var token = header["Bearer ".Length..].Trim();
            var handler = new JsonWebTokenHandler();
            if (!handler.CanReadToken(token))
                return "LocalAuth";

            var issuer = handler.ReadJsonWebToken(token).Issuer;

            if (issuer == keyCloakSettings["Authority"])
                return "KeyCloakAuth";

            if(issuer.StartsWith("https://login.microsoftonline.com/") || issuer.StartsWith("https://sts.windows.net/"))
                return "AzureAuth";

            return "LocalAuth";
        };
    })
    // Add local JWT Bearer Authentication.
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
    // Add Keycloak JWT Bearer Authentication.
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
                var identity = (ClaimsIdentity)ctx.Principal!.Identity!;

                var realmAccess = ctx.Principal.FindFirst("realm_access")?.Value;
                if (!string.IsNullOrEmpty(realmAccess))
                {
                    using var doc = JsonDocument.Parse(realmAccess);
                    if (doc.RootElement.TryGetProperty("roles", out var roles))
                    {
                        foreach (var r in roles.EnumerateArray())
                        {
                            var name = r.GetString();
                            if (!string.IsNullOrEmpty(name) && !name.StartsWith("default-roles-"))
                                identity.AddClaim(new Claim("roles", name));
                        }
                    }
                }
                return Task.CompletedTask;
            }
        };
    })
    // Add Microsoft Entra SSO Authentication using Microsoft.Identity.Web.
    .AddMicrosoftIdentityWebApi(builder.Configuration.GetSection("AzureAd"), jwtBearerScheme: "AzureAuth");

builder.Services.AddControllersWithViews()
    .AddMicrosoftIdentityUI();

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("AdminOnly", policy => policy.RequireRole("Admin"));
    options.AddPolicy("UserOnly", policy => policy.RequireRole("User", "Admin"));
    options.AddPolicy("User", policy => policy.RequireRole("User", "Admin", "Scheduler"));
    options.AddPolicy("SchedulerOnly", policy => policy.RequireRole("Scheduler", "Admin"));
});

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

using (var scope = app.Services.CreateScope())
{
    var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();
    foreach (var role in new[] { "Admin", "User", "Scheduler" })
    {
        if (!await roleManager.RoleExistsAsync(role))
            await roleManager.CreateAsync(new IdentityRole(role));
    }
}

app.UseHttpsRedirection();

app.UseCors("ReactDev");

// Enable the authentication with the JWT Bearer and Entra token.
app.UseAuthentication();

app.UseAuthorization();

app.MapControllers();

app.Run();