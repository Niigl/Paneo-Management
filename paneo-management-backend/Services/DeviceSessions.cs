using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Threading.Channels;
using Grpc.Core;
using Paneo.Session.V1;

namespace paneo_management_backend.Services
{
    /// <summary>The gRPC stream of the worker that carries one management session.</summary>
    public sealed record SessionRelay(
        IAsyncStreamReader<SessionFrame> FromDevice,
        IServerStreamWriter<SessionFrame> ToDevice,
        string CertThumbprint)
    {
        /// <summary>Completed by the browser side; the gRPC call stays open until then.</summary>
        public TaskCompletionSource Done { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    /// <summary>One terminal / updates / services session between a browser and a device.</summary>
    public sealed class DeviceSession : IDisposable
    {
        private readonly Action _remove;

        public DeviceSession(string id, int workerId, int deviceId, Action remove)
        {
            Id = id;
            WorkerId = workerId;
            DeviceId = deviceId;
            _remove = remove;
        }

        public string Id { get; }
        public int WorkerId { get; }
        public int DeviceId { get; }
        public TaskCompletionSource<SessionRelay> Relay { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        /// <summary>Cancelled when the device is revoked or deleted.</summary>
        public CancellationTokenSource Revoked { get; } = new();

        public void Dispose()
        {
            _remove();
            if (Relay.Task.IsCompletedSuccessfully)
                Relay.Task.Result.Done.TrySetResult();
            else
                Relay.TrySetCanceled();
        }
    }

    /// <summary>
    /// Connects browser sessions with the workers. The master cannot call a worker, so every worker
    /// keeps a stream open (ListenSessions) and answers a request with a new one (RelaySession).
    /// In memory: the management runs as a single instance.
    /// </summary>
    public sealed class DeviceSessions
    {
        private readonly ConcurrentDictionary<int, Channel<SessionRequest>> _workers = new();
        private readonly ConcurrentDictionary<string, DeviceSession> _sessions = new();

        /// <summary>A worker started to listen. An older stream of the same worker ends.</summary>
        public Channel<SessionRequest> Listen(int workerId)
        {
            var channel = Channel.CreateBounded<SessionRequest>(64);
            _workers.AddOrUpdate(workerId, channel, (_, old) =>
            {
                old.Writer.TryComplete();
                return channel;
            });
            return channel;
        }

        public void Remove(int workerId, Channel<SessionRequest> channel) =>
            _workers.TryRemove(new KeyValuePair<int, Channel<SessionRequest>>(workerId, channel));

        /// <summary>Asks the worker to open a session; null if the worker is not connected.</summary>
        public DeviceSession? Open(int workerId, int deviceId, string kind, int cols, int rows,
            string service, string action)
        {
            if (!_workers.TryGetValue(workerId, out var channel))
                return null;

            var id = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
            var session = new DeviceSession(id, workerId, deviceId, () => _sessions.TryRemove(id, out _));
            _sessions[id] = session;

            if (channel.Writer.TryWrite(new SessionRequest
                {
                    SessionId = id, DeviceId = deviceId, Kind = kind, Cols = (uint)cols, Rows = (uint)rows,
                    Service = service, Action = action
                }))
                return session;

            session.Dispose();
            return null;
        }

        /// <summary>The session a worker answers, only for the worker that was asked and only once.</summary>
        public DeviceSession? Find(string sessionId, int workerId) =>
            _sessions.TryGetValue(sessionId, out var s) && s.WorkerId == workerId && !s.Relay.Task.IsCompleted ? s : null;

        public void CloseDevice(int deviceId)
        {
            foreach (var session in _sessions.Values.Where(s => s.DeviceId == deviceId))
                session.Revoked.Cancel();
        }
    }
}
