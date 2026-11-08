using System.ComponentModel.DataAnnotations;

namespace paneo_management_backend.DTOs
{
    public record HelloRequest(
        [property: Required, StringLength(100, MinimumLength = 1)]
        string WorkerName,

        [property: Required, StringLength(4096)]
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
}
