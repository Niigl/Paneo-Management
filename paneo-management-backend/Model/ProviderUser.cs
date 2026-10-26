namespace paneo_management_backend.Model
{
    public class ProviderUser
    {
        public int Id { get; set; }
        public string Provider { get; set; } = string.Empty;
        public string FullName { get; set; } = string.Empty;
        public string ProviderUserId { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
    }
}
