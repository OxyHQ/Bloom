// Only imported while joining a room with end-to-end media encryption.
// The worker and the main thread use the same release of the LiveKit SDK.
import source from './livekit-group-worker.min.js';

export function makeGroupWorker(): Worker {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    return new Worker(url, { name: 'livekit-e2ee' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
