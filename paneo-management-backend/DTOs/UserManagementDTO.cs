namespace paneo_management_backend.DTOs
{
    public class collectUserDto
    {
        public string Id { get; set; } = string.Empty;
        public string Source { get; set; } = string.Empty;
        public string FullName { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string? Role { get; set; }   // only local users
    }

    public class createUserDto
    {
        public string FullName { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
        public string Role { get; set; } = "User";
    }

    public class setPasswordDto
    {
        public string Password { get; set; } = string.Empty;
    }

    public class changePasswordDto
    {
        public string CurrentPassword { get; set; } = string.Empty;
        public string NewPassword { get; set; } = string.Empty;
    }

    public class registrationSettingDto
    {
        public bool Enabled { get; set; }
    }

    public class updateUserRoleDTO
    {
        public string Role { get; set; } = string.Empty;
    }
}
