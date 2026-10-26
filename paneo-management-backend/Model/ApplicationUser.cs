using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Identity;

namespace paneo_management_backend.Model
{
    public class ApplicationUser : IdentityUser
    {
        [Key]
        public string FullName { get; set; } = string.Empty;
        public string? ProfilePictureUrl { get; set; }
        public string Role { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
