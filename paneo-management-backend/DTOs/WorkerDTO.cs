using System.ComponentModel.DataAnnotations;

namespace paneo_management_backend.DTOs
{
    public record HelloRequest(
        [Required, StringLength(100, MinimumLength = 1)]
        string WorkerName,

        [Required, StringLength(4096)]
        string CsrPem
    );

    public record HelloResponse(Guid RequestId, string PollSecret);

    public record WorkerListItem(
        int Id,
        Guid RequestId,
        string WorkerName,
        string WorkerIp,
        string Fingerprint,
        string Status,
        DateTime CreatedAt,
        DateTime? RegisteredAt,
        DateTime? LastConnection,
        DateTime? CertNotAfter);

    public class RejectWorker
    {
        public string RejectReason { get; set; } = string.Empty;
    }

    public class RemoveWorker
    {
        public int Id { get; set; }
        public string WorkerName { get; set; } = string.Empty;
    }
}
