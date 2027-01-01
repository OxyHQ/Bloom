export class Track {
  enabled = true;
  stop = jest.fn();
  constructor(readonly kind: string) {}
}
export class Stream {
  constructor(public tracks: Track[] = []) {}
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((track) => track.kind === 'audio');
  }
  getVideoTracks() {
    return this.tracks.filter((track) => track.kind === 'video');
  }
  addTrack(track: Track) {
    this.tracks.push(track);
  }
  removeTrack(track: Track) {
    this.tracks = this.tracks.filter((value) => value !== track);
  }
}

export const media = jest.fn(
  async ({ audio, video }: MediaStreamConstraints) =>
    new Stream([...(audio ? [new Track('audio')] : []), ...(video ? [new Track('video')] : [])]),
);
