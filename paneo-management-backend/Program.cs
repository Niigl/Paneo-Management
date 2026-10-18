using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Identity.Web;
using Microsoft.Identity.Web.UI;
using Microsoft.IdentityModel.Tokens;
using paneo_management_backend.DB;
using paneo_management_backend.Model;
using System.Text;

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

// Collection JWT settings from appsettings.json and configure JWT Token validation parameters.
var jwtSettings = builder.Configuration.GetSection("Jwt");
var key = Encoding.UTF8.GetBytes(jwtSettings["Key"]!);
var keyCloakSettings = builder.Configuration.GetSection("KeyCloak");

builder.Services.AddAuthentication()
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

// Enable the authentication with the JWT Bearer and Entra token.
app.UseAuthentication();

app.UseAuthorization();

app.MapControllers();

app.Run();