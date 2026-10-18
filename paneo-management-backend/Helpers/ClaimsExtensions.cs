using System.Security.Claims;

namespace paneo_management_backend.Helpers
{
    public static class ClaimsExtensions
    {
        public static string? GetUserId(this ClaimsPrincipal u) => 
            u.FindFirstValue("sub") ?? u.FindFirstValue(ClaimTypes.NameIdentifier) ?? u.FindFirstValue("oid");

        public static string? GetEmail(this ClaimsPrincipal u) =>
            u.FindFirstValue("email") ?? u.FindFirstValue(ClaimTypes.Email) ?? u.FindFirstValue("preferred_username");

        public static string? GetFullName(this ClaimsPrincipal u) =>
            u.FindFirstValue("FullName") ??  u.FindFirstValue("name");

        public static IEnumerable<string> GetRoles(this ClaimsPrincipal u) =>
            u.Claims
                .Where(c => c.Type is "roles" or ClaimTypes.Role)
                .Select(c => c.Value)
                .Distinct();
    }
}
