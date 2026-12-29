namespace paneo_management_backend.Model
{
    /// <summary>Settings an admin can change at runtime (key/value).</summary>
    public class AppSetting
    {
        public string Key { get; set; } = string.Empty;
        public string Value { get; set; } = string.Empty;
    }
}
