export type VectorMotionPose = {
  /** Absolute gaze in radians; positive pitch looks down. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Body displacement in avatar world units. Apply to props with the body. */
  bob: number;
  /** Uniform body scale, preserving circular silhouettes. */
  scale: number;
  /** Eye openness only: 1 open, 0 closed. Never deform eyewear. */
  lid: number;
};

