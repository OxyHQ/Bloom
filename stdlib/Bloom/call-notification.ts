// Browsers have no equivalent for an ongoing, local call with system controls.
// In particular, never ask for web push access to represent a call.
export function callNotificationSupported(): boolean {
  return false;
}

export function callNotificationShow(
  _title: string,
  _channel: string,
  _startedAt: number,
  _returnToCall: string,
  _endCall: string,
  _onReturn: () => void,
  _onEnd: () => void,
): undefined {
  return undefined;
}

export function callNotificationHide(_id: string): void {}
