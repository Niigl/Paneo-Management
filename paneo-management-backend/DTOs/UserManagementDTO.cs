namespace paneo_management_backend.DTOs
{
    public class collectUserDto
    {
        public string Id { get; set; } = string.Empty;
        public string Source { get; set; } = string.Empty;
        public string FullName { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
    }

    public class updateUserRoleDTO
    {
        public string Role { get; set; } = string.Empty;
    }
}
