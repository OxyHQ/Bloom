import { rotateVectorInPlace } from './vector-projection';
import type { VectorPose } from './vector-pose';
import type { VectorMotionPose } from './vector-motion';
import {
  prepareReferenceFaceProjection,
  prepareReferenceHeadProjection,
  type VectorLook,
} from './vector-face';
import { projectedContour } from './vector-contour';
import { projectedVisibilityPaths, type OcclusionPart } from './vector-visibility';
import type { VectorAction, VectorChannel, VectorData, VectorFrame } from './vector-types';

const at = (values: number[], index: number) => values[index] ?? 0;
const DEFAULT_CAMERA: VectorChannel = { value: [1, 1, 0, 1] };
const DEFAULT_COVERAGE: VectorChannel = { value: [1, 0, 0, 0] };
export function sampleVectorChannel(
  channel: VectorChannel,
  width: number,
  frame: number,
  quaternion = false,
): number[] {
  if (channel.value) return channel.value;
  const values = channel.samples;
  if (!values?.length || values.length % width !== 0)
    throw new Error('Invalid vector animation channel.');
  const last = values.length / width - 1;
  const position = Math.max(0, Math.min(last, frame));
  const first = Math.floor(position),
    next = Math.min(last, first + 1),
    fraction = position - first;
  let sign = 1;
  if (quaternion) {
    let dot = 0;
    for (let k = 0; k < width; k++)
      dot += at(values, first * width + k) * at(values, next * width + k);
    if (dot < 0) sign = -1;
  }
  const result = Array.from(
    { length: width },
    (_, k) =>
      at(values, first * width + k) * (1 - fraction) +
      at(values, next * width + k) * fraction * sign,
  );
  if (!quaternion) return result;
  const length = Math.hypot(...result);
  return length > 0 ? result.map((value) => value / length) : [0, 0, 0, 1];
}
function rotateReferenceVector(point: number[], quaternion: number[]): number[] {
  const [x = 0, y = 0, z = 0] = point,
    [qx = 0, qy = 0, qz = 0, qw = 1] = quaternion;
  const tx = 2 * (qy * z - qz * y),
    ty = 2 * (qz * x - qx * z),
    tz = 2 * (qx * y - qy * x);
  return [
    x + qw * tx + qy * tz - qz * ty,
    y + qw * ty + qz * tx - qx * tz,
    z + qw * tz + qx * ty - qy * tx,
  ];
}
export type VectorFrameOptions = {
  action: VectorAction;
  time: number;
  yaw?: number;
  pitch?: number;
  eyesOnly?: boolean;
  look?: VectorLook;
  pose?: VectorPose;
  motion?: VectorMotionPose;
  /** Called with each drawn part's projected points (the asset's part index, then x, y, depth). */
  onPartProjected?: (index: number, points: number[][]) => void;
};
/** Pure frame projection shared by browser and native SVG. No renderer or DOM dependency. */
export function renderVectorFrame(
  asset: VectorData,
  {
    action,
    time: requestedTime,
    yaw: requestedYaw = 0,
    pitch: requestedPitch = 0,
    eyesOnly = false,
    look,
    pose,
    motion,
    onPartProjected,
  }: VectorFrameOptions,
): VectorFrame {
  const clip = asset.clips[action];
  // Every frame is drawn from these three numbers. One that is not finite is the rest pose (zero)
  // rather than a `NaN` carried through every projected point into the path data.
  const finite = (value: number) => (Number.isFinite(value) ? value : 0);
  const time = finite(requestedTime),
    yaw = finite(requestedYaw),
    pitch = finite(requestedPitch);
  const elapsed = Math.max(
    0,
    action === 'idle' && clip.duration > 0 ? time % clip.duration : Math.min(time, clip.duration),
  );
  const frame = elapsed * clip.fps;
  const turn = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
    tilt = [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)];
  const face = asset.referenceFace;
  const projectFace = face && look ? prepareReferenceFaceProjection(face, look) : undefined;
  const projectHead = face && look ? prepareReferenceHeadProjection(face, look) : undefined;
  const faceTurn = face
    ? [0, Math.sin((yaw * face.gazeScale) / 2), 0, Math.cos((yaw * face.gazeScale) / 2)]
    : undefined;
  const faceTilt = face
    ? [Math.sin((pitch * face.gazeScale) / 2), 0, 0, Math.cos((pitch * face.gazeScale) / 2)]
    : undefined;
  const motionRotation = motion
    ? [0, 0, Math.sin(motion.roll / 2), Math.cos(motion.roll / 2)]
    : undefined;
  const projected: OcclusionPart[] = [],
    paths: VectorFrame['paths'] = [];
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  // Call-local scratch cannot alias source meshes or a retained projected frame.
  const scratch = [0, 0, 0];
  const visibility = (track: (typeof clip.parts)[number] | undefined, sampledCamera?: number[]) => {
    if (!track) return 0;
    const coverage = sampleVectorChannel(track.coverage ?? DEFAULT_COVERAGE, 4, frame);
    const camera = sampledCamera ?? sampleVectorChannel(track.camera ?? DEFAULT_CAMERA, 4, frame);
    return Math.max(0, Math.min(1, at(coverage, 0))) * Math.max(0, Math.min(1, at(camera, 3)));
  };
  // Screen glyphs and hands belong to the panel assembly. Their authored tracks
  // can remain visible after the panel's coverage has reached zero.
  const panelIndex = asset.parts.findIndex((part) => part.role === 'panel');
  const workVisibility =
    panelIndex < 0 ? 1 : visibility(pose ? pose[panelIndex] : clip.parts[panelIndex]);
  for (let i = 0; i < asset.parts.length; i++) {
    const part = asset.parts[i]!,
      track = pose ? pose[i] : clip.parts[i];
    if (!track || (eyesOnly && part.role !== 'eye')) continue;
    // Fully unpainted parts cannot contribute depth. Keep eyes-only framing semantics.
    if (!eyesOnly && part.opacity === 0 && !part.stroke && part.role !== 'panel') continue;
    const camera = sampleVectorChannel(track.camera ?? DEFAULT_CAMERA, 4, frame);
    const partVisibility = Math.min(
      visibility(track, camera),
      ['panel', 'screen', 'hand'].includes(part.role ?? '') ? workVisibility : 1,
    );
    if (partVisibility < 0.001) continue;
    const matrix = track.matrix ? sampleVectorChannel(track.matrix, 16, frame) : undefined;
    const translation = matrix ? undefined : sampleVectorChannel(track.translation, 3, frame),
      rotation = matrix ? undefined : sampleVectorChannel(track.rotation, 4, frame, true),
      scale = matrix ? undefined : sampleVectorChannel(track.scale, 3, frame);
    const parameters = track.parameters
      ? sampleVectorChannel(track.parameters, 4, frame).slice()
      : [0, 0, 0, 0];
    if (motion && part.role === 'eye') {
      const closure = 1 - (1 - at(parameters, 2)) * motion.lid;
      parameters[2] = closure;
      parameters[3] = closure * closure;
    }
    const projectPartHead =
      face && look && part.headPivot
        ? prepareReferenceHeadProjection(face, look, part.headPivot)
        : projectHead;
    const morph0 = at(parameters, 2),
      morph1 = at(parameters, 3);
    const points = part.points.map((point, index) => {
      const delta0 = part.delta0?.[index],
        delta1 = part.delta1?.[index];
      // Lightweight analytic faces keep their faster allocating path.
      let local = face ? [0, 0, 0] : scratch;
      local[0] = point[0]! + (delta0?.[0] ?? 0) * morph0 + (delta1?.[0] ?? 0) * morph1;
      local[1] = point[1]! + (delta0?.[1] ?? 0) * morph0 + (delta1?.[1] ?? 0) * morph1;
      local[2] = point[2]! + (delta0?.[2] ?? 0) * morph0 + (delta1?.[2] ?? 0) * morph1;
      if (face && (part.face || part.role === 'eye') && look && face.restBasis) {
        local = projectFace!(local);
      } else if (face && (part.face || part.role === 'eye')) {
        local[0] = at(local, 0) - face.center[0];
        local[1] = at(local, 1) - face.center[1];
        rotateVectorInPlace(local, faceTurn!);
        rotateVectorInPlace(local, faceTilt!);
        local[0] = at(local, 0) + face.center[0];
        local[1] = at(local, 1) + face.center[1];
      }
      if (face && part.head && look) local = projectPartHead!(local);
      let world = local;
      if (matrix && face) {
        world = [0, 1, 2].map(
          (k) =>
            at(matrix, k) * at(local, 0) +
            at(matrix, 4 + k) * at(local, 1) +
            at(matrix, 8 + k) * at(local, 2) +
            at(matrix, 12 + k),
        );
      } else if (matrix) {
        const x = at(local, 0),
          y = at(local, 1),
          z = at(local, 2);
        for (let k = 0; k < 3; k++)
          world[k] =
            at(matrix, k) * x + at(matrix, 4 + k) * y + at(matrix, 8 + k) * z + at(matrix, 12 + k);
      } else {
        for (let k = 0; k < 3; k++) local[k] = at(local, k) * at(scale!, k);
        if (face) world = rotateReferenceVector(local, rotation!);
        else rotateVectorInPlace(local, rotation!);
        for (let k = 0; k < 3; k++) world[k] = at(world, k) + at(translation!, k);
      }
      if (!face) {
        rotateVectorInPlace(world, turn);
        rotateVectorInPlace(world, tilt);
      }
      if (face && ['hand', 'panel', 'screen'].includes(part.role ?? ''))
        world[1] = at(world, 1) - 0.75;
      if (motion) {
        for (let k = 0; k < 3; k++) world[k] = at(world, k) * motion.scale;
        if (face) world = rotateReferenceVector(world, motionRotation!);
        else rotateVectorInPlace(world, motionRotation!);
        world[1] = at(world, 1) + motion.bob;
      }
      const result = [
        160 + at(world, 0) * at(camera, 0) * 87,
        187 - (at(world, 1) * at(camera, 1) + at(camera, 2)) * 87,
        at(world, 2),
      ];
      if (eyesOnly) {
        bounds[0] = Math.min(bounds[0]!, result[0]!);
        bounds[1] = Math.min(bounds[1]!, result[1]!);
        bounds[2] = Math.max(bounds[2]!, result[0]!);
        bounds[3] = Math.max(bounds[3]!, result[1]!);
      }
      return result;
    });
    // A part whose projection is not finite has no outline to draw: it is left out of the frame,
    // not written as path data the renderer rejects.
    if (!points.every((point) => point.every(Number.isFinite))) continue;
    onPartProjected?.(i, points);
    const fill = part.color ?? '#171717',
      opacity = partVisibility,
      fillOpacity = part.opacity ?? (part.role === 'panel' ? 0.22 : 1);
    const opaque = part.role !== 'panel' && opacity * fillOpacity >= 0.999;
    projected.push({ i, points, faces: part.faces, opaque, group: opaque ? fill : undefined });
    paths.push({
      id: String(i),
      role: part.role,
      d: projectedContour(points, part),
      fill,
      opacity,
      fillOpacity,
      ...(part.stroke
        ? { stroke: part.stroke, strokeWidth: part.strokeWidth ?? 2 }
        : part.role === 'panel'
          ? { stroke: fill }
          : {}),
    });
  }
  const masks = projectedVisibilityPaths(projected);
  for (const path of paths) {
    const mask = masks.get(Number(path.id));
    if (mask !== null && mask !== undefined) path.clip = mask;
  }
  paths.sort((a, b) => {
    const layer = (role?: string) => (role === 'screen' ? 2 : role === 'panel' ? 1 : 0);
    return layer(a.role) - layer(b.role) || Number(a.id) - Number(b.id);
  });
  const width = bounds[2]! - bounds[0]!,
    height = bounds[3]! - bounds[1]!;
  const padding = Math.max(width, height) * 0.15;
  const viewBox =
    eyesOnly && Number.isFinite(width) && width > 0 && height > 0
      ? `${bounds[0]! - padding} ${bounds[1]! - padding} ${width + 2 * padding} ${height + 2 * padding}`
      : '0 0 320 320';
  return { paths, viewBox };
}
