namespace paneo_management_backend.DTOs
{
    public class VaultDTORequest
    {
        public string Path { get; set; } = "";
        public Dictionary<string, object> Data { get; set; } = new();
    }

    public class VaultUpdateDTORequest
    {
        public Dictionary<string, object> Data { get; set; } = new();
    }
}
