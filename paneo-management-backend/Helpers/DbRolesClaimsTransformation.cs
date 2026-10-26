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

            var rolesString = await _db.Users
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => u.Role)
                .FirstOrDefaultAsync();

            var identity = new ClaimsIdentity();   // Role-Claim-Typ = ClaimTypes.Role
            identity.AddClaim(new Claim(Marker, "1"));

            foreach (var role in (rolesString ?? "")
                         .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                identity.AddClaim(new Claim(ClaimTypes.Role, role));
            }

            principal.AddIdentity(identity);
            return principal;
        }
    }
}