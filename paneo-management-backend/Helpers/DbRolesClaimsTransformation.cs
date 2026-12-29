using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using paneo_management_backend.DB;

namespace paneo_management_backend.Helpers
{
    public class DbRolesClaimsTransformation : IClaimsTransformation
    {
        private const string Marker = "db_roles_loaded";
        private readonly ApplicationDbContext _db;

        public DbRolesClaimsTransformation(ApplicationDbContext db) => _db = db;

        public async Task<ClaimsPrincipal> TransformAsync(ClaimsPrincipal principal)
        {
            if (principal.Identity?.IsAuthenticated != true) return principal;

            // wird pro Request ggf. mehrfach aufgerufen, nur einmal laden
            if (principal.HasClaim(c => c.Type == Marker)) return principal;

            var userId = principal.GetUserId();   // deine bestehende Extension
            if (string.IsNullOrEmpty(userId)) return principal;

            var user = await _db.Users
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new { u.Role })
                .FirstOrDefaultAsync();

            // Keycloak/Entra: not in the Users table, their roles come from the identity provider.
            if (user is null) return principal;

            // Local users: the Users table wins. The roles stored in the cookie / token at login are
            // dropped, so a changed role (also a removed one) applies with the very next request.
            principal = principal.Clone();
            foreach (var existing in principal.Identities)
            {
                foreach (var claim in existing.FindAll(c => c.Type is "roles" or ClaimTypes.Role).ToList())
                    existing.RemoveClaim(claim);
            }

            var identity = new ClaimsIdentity();   // Role-Claim-Typ = ClaimTypes.Role
            identity.AddClaim(new Claim(Marker, "1"));

            foreach (var role in (user.Role ?? "")
                         .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                identity.AddClaim(new Claim(ClaimTypes.Role, role));
            }

            principal.AddIdentity(identity);
            return principal;
        }
    }
}