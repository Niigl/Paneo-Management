namespace paneo_management_backend.DTOs
{
    public sealed record PollResponse(string Status, string? CaCert, string? Certificate);
}
