using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.Extensions.Options;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using paneo_management_backend.DTOs;
using paneo_management_backend.Helpers;
using paneo_management_backend.Model;

namespace paneo_management_backend.Controllers
{
    // BFF for the SPA: every login ends in the same HttpOnly session cookie, no token ever reaches JS.
    // The bearer-token API auth (Local JWT, Keycloak, Entra) in Program.cs is independent of this.
    [ApiController]
    [Route("/auth/")]
    public class AuthBFFController : ControllerBase
    {
        private static readonly Dictionary<string, string> OidcSchemes = new(StringComparer.OrdinalIgnoreCase)
        {
            [BffDefaults.KeyCloak] = BffDefaults.KeyCloakScheme,
            [BffDefaults.Entra] = BffDefaults.EntraScheme,
        };

        private readonly UserManager<ApplicationUser> _userManager;
        private readonly SignInManager<ApplicationUser> _signInManager;
        private readonly ILogger<AuthBFFController> _logger;

        public AuthBFFController(UserManager<ApplicationUser> userManager, SignInManager<ApplicationUser> signInManager,
            ILogger<AuthBFFController> logger)
        {
            _userManager = userManager;
            _signInManager = signInManager;
            _logger = logger;
        }

        // The providers the login page offers: set up and their discovery document can be loaded.
        [HttpGet("providers")]
        [AllowAnonymous]
        public async Task<IActionResult> GetProviders(
            [FromServices] IAuthenticationSchemeProvider schemes,
            [FromServices] IOptionsMonitor<OpenIdConnectOptions> options)
        {
            var available = new List<string>();
            foreach (var (provider, scheme) in OidcSchemes)
            {
                if (await schemes.GetSchemeAsync(scheme) is null) continue;

                try
                {
                    // Cached by the configuration manager after the first successful load.
                    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
                    await options.Get(scheme).ConfigurationManager!.GetConfigurationAsync(timeout.Token);
                    available.Add(provider);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "The {Provider} login is configured but not reachable", provider);
                }
            }

            return Ok(available);
        }

        // Keycloak / Entra: full page navigation, the OIDC handler redirects to the identity provider.
        [HttpGet("login/{provider}")]
        [AllowAnonymous]
        public async Task Login(string provider, [FromQuery] string? returnUrl)
        {
            if (!OidcSchemes.TryGetValue(provider, out var scheme))
            {
                Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }

            // Url.IsLocalUrl rejects absolute URLs, "//host" and "/\host" -> no open redirect.
            var target = Url.IsLocalUrl(returnUrl) ? returnUrl! : "/";

            try
            {
                await HttpContext.ChallengeAsync(scheme, new AuthenticationProperties { RedirectUri = target });
            }
            catch (Exception ex) when (!Response.HasStarted)
            {
                // e.g. the identity provider rejects the pushed authorization request (wrong client id/secret):
                // back to the login page instead of an exception page.
                _logger.LogError(ex, "Starting the {Provider} login failed", provider);
                Response.Redirect("/login?error=config");
            }
        }

        // Local users (ASP.NET Identity): credentials are checked here and the same session cookie is issued.
        [HttpPost("login/local")]
        [AllowAnonymous]
        public async Task<IActionResult> LoginLocal(LoginDto dto)
        {
            var user = await _userManager.FindByEmailAsync(dto.Email);
            if (user == null)
                return Unauthorized(new { message = "Invalid email or password." });

            var result = await _signInManager.CheckPasswordSignInAsync(user, dto.Password, lockoutOnFailure: true);
            if (result.IsLockedOut)
                return Unauthorized(new { message = "User account is locked. Try again later." });
            if (!result.Succeeded)
                return Unauthorized(new { message = "Invalid email or password." });

            // Same claim names as the Keycloak/Entra sessions, so ClaimsExtensions and the role policies work unchanged.
            var claims = new List<Claim>
            {
                new("sub", user.Id),
                new("email", user.Email ?? string.Empty),
                new("name", user.FullName ?? string.Empty),
                new("FullName", user.FullName ?? string.Empty),
                new(BffDefaults.ProviderClaim, BffDefaults.Local)
            };
            foreach (var role in await _userManager.GetRolesAsync(user))
                claims.Add(new Claim("roles", role));

            var identity = new ClaimsIdentity(claims, "Local", "name", "roles");
            await HttpContext.SignInAsync(BffDefaults.CookieScheme, new ClaimsPrincipal(identity));

            return NoContent();
        }

        [HttpGet("user")]
        [Authorize]
        public IActionResult GetUser()
        {
            return Ok(new
            {
                id = User.GetUserId(),
                name = User.Identity?.Name,
                roles = User.GetRoles(),
                provider = User.FindFirstValue(BffDefaults.ProviderClaim)
            });
        }

        [HttpPost("logout")]
        [Authorize]
        public async Task<IActionResult> Logout()
        {
            var provider = User.FindFirstValue(BffDefaults.ProviderClaim) ?? string.Empty;

            // OIDC session: drop the cookie and end the session at the identity provider (redirects there).
            // (A provider removed from the configuration only drops the cookie.)
            var schemes = HttpContext.RequestServices.GetRequiredService<IAuthenticationSchemeProvider>();
            if (OidcSchemes.TryGetValue(provider, out var scheme) && await schemes.GetSchemeAsync(scheme) is not null)
                return SignOut(new AuthenticationProperties { RedirectUri = "/" }, BffDefaults.CookieScheme, scheme);

            await HttpContext.SignOutAsync(BffDefaults.CookieScheme);
            return Redirect("/login");
        }
    }
}
