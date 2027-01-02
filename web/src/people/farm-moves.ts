import { type Bone as ThreeBone, Matrix4, type Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';
import type { Job } from '../play/jobs';
import { smoothstep } from '../world/layout';

/**
 * Farm work, posed bone by bone because the character library has no such movements.
 * All positions are in the person's own space: +z ahead, +x to their left, y up, in metres.
 */
type Pose = {
  /** Forward bend of the back in radians, and how far the hips sink. */
  bend: number; sink: number;
  right?: Vector3; left?: Vector3;
  tool?: { at: Vector3; /** Tilt around the left-right axis: 0 points ahead, positive points up. */ pitch: number; turn?: number; /** Where it points, when pitch and turn are not enough. */ along?: Vector3; /** Stays where the pose says even when the hands let go. */ free?: boolean };
  /** Something held against the left hip: the basket seeds, fertiliser and fruit go in and out of. */
  basket?: Vector3;
};
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const between = (a: number, b: number, t: number) => a + (b - a) * t;

/** Reads a value from [time, value] keys, easing between them. */
function track(t: number, ...keys: [number, number][]): number {
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) return between(keys[i - 1][1], keys[i][1], smoothstep(keys[i - 1][0], keys[i][0], t));
  }
  return keys[keys.length - 1][1];
}

const HIP = V(0.25, 0.86, 0.2);
const overBasket = HIP.clone().add(V(-0.04, 0.16, 0.05));
/** Twice from the basket to where it is wanted: `to` is the place at the end of each of the two reaches. */
const fromBasket = (t: number, ...to: [Vector3, Vector3]): Vector3 => {
  const first = track(t, [0, 0], [0.18, 0], [0.34, 1], [0.44, 1], [0.54, 0], [1, 0]);
  const second = track(t, [0, 0], [0.54, 0], [0.68, 1], [0.78, 1], [0.94, 0]);
  return overBasket.clone().lerp(to[0], first).lerp(to[1], second);
};
/** Seed is cast at arm's length in a wide half circle. */
const sow = (t: number): Pose => ({
  bend: track(t, [0, 0], [0.2, 0.22], [0.85, 0.22], [1, 0]), sink: 0.02, right: fromBasket(t, V(-0.34, 0.98, 0.56), V(-0.05, 0.96, 0.66)), left: HIP, basket: HIP,
});
/** Fertiliser is laid by hand close to the stem, on both sides. */
const strew = (t: number): Pose => ({
  bend: track(t, [0, 0], [0.2, 0.72], [0.85, 0.72], [1, 0]), sink: track(t, [0, 0], [0.2, 0.16], [0.85, 0.16], [1, 0]),
  right: fromBasket(t, V(-0.26, 0.4, 0.6), V(0.06, 0.4, 0.66)).add(V(0, -0.1 * track(t, [0, 0], [0.2, 1], [0.85, 1], [1, 0]), 0)), left: V(0.25, 0.72, 0.24), basket: V(0.25, 0.72, 0.24),
});
/** Slips and crowns are pushed into the soil with both hands, twice. */
const press = (t: number): Pose => {
  const down = track(t, [0, 0], [0.25, 1], [0.8, 1], [1, 0]);
  const push = 0.1 * Math.max(0, Math.sin(t * Math.PI * 5));
  return { bend: 0.95 * down, sink: 0.28 * down, right: V(-0.08, 0.9 - 0.62 * down - push, 0.34 + 0.24 * down), left: V(0.08, 0.9 - 0.6 * down - push, 0.34 + 0.24 * down) };
};
/** Fruit comes off the plant one by one and goes into the basket. */
const gather = (t: number): Pose => ({
  bend: track(t, [0, 0], [0.2, 0.34], [0.85, 0.34], [1, 0]), sink: 0.06, right: fromBasket(t, V(-0.2, 0.72, 0.62), V(0.08, 0.6, 0.64)), left: HIP, basket: HIP,
});
/** The trap is carried down in both hands, set on the ground, and left there. */
const setTrap = (t: number): Pose => {
  const down = track(t, [0, 0], [0.22, 0], [0.5, 1], [0.78, 1], [1, 0]);
  const at = V(0, between(0.92, 0.1, down), between(0.34, 0.66, down));
  const away = track(t, [0, 0], [0.66, 0], [0.8, 1]);
  return {
    bend: 1.0 * down, sink: 0.3 * down, right: V(-0.13 - 0.1 * away, at.y + 0.12 + 0.2 * away, at.z - 0.04), left: V(0.13 + 0.1 * away, at.y + 0.12 + 0.2 * away, at.z - 0.04),
    tool: { at, pitch: 0, free: true },
  };
};
/** Crouching to pick something up with both hands. */
const pick = (t: number): Pose => {
  const down = track(t, [0, 0], [0.3, 1], [0.65, 1], [1, 0]);
  return { bend: 0.95 * down, sink: 0.26 * down, right: V(-0.14, 0.85 - 0.6 * down, 0.35 + 0.22 * down), left: V(0.14, 0.85 - 0.58 * down, 0.35 + 0.2 * down) };
};
/** The sprayer in the right hand moves from side to side; the left works its pump. */
const spray = (t: number): Pose => {
  const at = V(-0.08 + 0.2 * Math.sin(t * Math.PI * 4), 0.98, 0.46);
  return {
    bend: track(t, [0, 0], [0.2, 0.22], [0.85, 0.22], [1, 0]), sink: 0.03, right: at, left: at.clone().add(V(0.05, 0.13 + 0.035 * Math.sin(t * Math.PI * 22), 0.06)),
    tool: { at, pitch: -0.5, turn: 0.35 * Math.sin(t * Math.PI * 4) },
  };
};

export const POSES: Record<Job, (t: number) => Pose> = {
  /** `t` is how high the rod is lifted, kept between 0.2 and 0.84 so the pose never fades. */
  angle(t) {
    const pitch = between(-0.35, 1.5, t);
    const low = V(-0.13, 0.86, 0.24);
    return { bend: 0.06, sink: 0.01, right: low, left: V(0.02, 0.86 + Math.sin(pitch) * 0.3, 0.24 + Math.cos(pitch) * 0.3), tool: { at: low, pitch } };
  },
  sow, strew, press, catch: pick, pick: gather, spray, trap: setTrap,
  dig: (t) => POSES.till(t),
  /** `t` runs from 0.25 to 0.7 over one stroke: forward through the air, in, and back through the water. */
  row(t) {
    const p = (t - 0.25) / 0.45;
    const reach = track(p, [0, -0.5], [0.34, 0.6], [0.46, 0.6], [0.92, -0.5], [1, -0.5]);
    const lift = track(p, [0, 0.02], [0.16, 0.24], [0.34, 0.16], [0.46, 0], [0.9, 0], [1, 0.02]);
    // Held out over the side, so that the shaft clears the rail and only the blade goes in.
    const top = V(-0.25, 0.87 + lift, 0.3 + 0.1 * reach);
    const along = V(-0.78, -0.86, 0.8 * reach).normalize();
    return { bend: 0.16 + 0.16 * reach, sink: 0, left: top, right: top.clone().addScaledVector(along, 0.36), tool: { at: top, pitch: 0, along, free: true } };
  },
  till(t) {
    const pitch = track(t, [0, 0.2], [0.36, 1.12], [0.52, -0.82], [0.72, -0.72], [1, -0.3]);
    const back = track(t, [0, 0.24], [0.36, 0.24], [0.52, 0.3], [0.74, 0.16], [1, 0.18]);
    const low = V(0.06, track(t, [0, 1], [0.36, 1.1], [0.52, 0.94], [1, 0.98]), back);
    const along = V(Math.sin(-0.1) * Math.cos(pitch), Math.sin(pitch), Math.cos(-0.1) * Math.cos(pitch));
    return {
      bend: track(t, [0, 0.1], [0.36, -0.1], [0.52, 0.66], [0.74, 0.5], [1, 0.1]), sink: track(t, [0, 0], [0.36, 0], [0.52, 0.12], [1, 0]),
      left: low, right: low.clone().addScaledVector(along, 0.36), tool: { at: low, pitch, turn: -0.1 },
    };
  },
  water(t) {
    const hand = V(-0.1, track(t, [0, 0.82], [0.25, 1.06], [0.85, 1.04], [1, 0.9]), track(t, [0, 0.25], [0.25, 0.5], [0.85, 0.5], [1, 0.3])).add(V(0.14 * Math.sin(t * Math.PI * 3), 0, 0));
    return {
      bend: track(t, [0, 0], [0.25, 0.3], [0.85, 0.3], [1, 0]), sink: 0.03, right: hand,
      tool: { at: hand, pitch: track(t, [0, 0], [0.28, -0.75], [0.8, -0.75], [1, 0]) },
    };
  },
  reap(t) {
    const pull = track(t, [0, 0], [0.3, 0], [0.55, 1], [1, 1]);
    const hand = V(between(-0.42, 0.04, pull), 0.42, between(0.5, 0.56, Math.sin(pull * Math.PI)));
    return {
      bend: track(t, [0, 0], [0.25, 0.95], [0.65, 0.95], [1, 0]), sink: track(t, [0, 0], [0.25, 0.24], [0.65, 0.24], [1, 0]),
      right: hand, left: V(0.12, track(t, [0, 0.5], [0.6, 0.55], [1, 0.95]), 0.6), tool: { at: hand, pitch: 0.05, turn: between(-0.3, 0.9, pull) },
    };
  },
};

const AHEAD = V(0, 0, 1);
const BONES = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftUpLeg', 'LeftLeg', 'LeftFoot',
] as const;
type Bone = (typeof BONES)[number];

export type Habit = 'tend' | 'fan' | 'behind' | 'hip' | 'clasp';
type Reach = { /** From the shoulder: outwards, up, ahead. */ at: [number, number, number]; /** Where the elbow points: outwards, up, ahead. */ elbow: [number, number, number] };
const HABITS: Record<Habit, (t: number) => { Right?: Reach; Left?: Reach; /** How far the head is bent over it. */ bow?: number }> = {
  // Sorting goods on a counter, one hand after the other, with a pause now and then.
  tend: (t) => {
    const busy = smoothstep(-0.5, 0.1, Math.sin(t * 0.45));
    const hand = (phase: number): Reach => ({ at: [-0.05 + 0.1 * busy * Math.sin(t * 1.7 + phase), -0.34 + 0.06 * busy * Math.max(0, Math.sin(t * 3.4 + phase)), 0.3 + 0.07 * busy * Math.cos(t * 1.7 + phase)], elbow: [0.7, -0.6, -0.4] });
    return { Right: hand(0), Left: hand(2.4), bow: 0.1 + 0.16 * busy };
  },
  fan: (t) => ({ Right: { at: [0.05 + 0.05 * Math.sin(t * 4.6), -0.32 + 0.015 * Math.sin(t * 9.2), 0.24], elbow: [0.7, -0.8, 0] } }),
  behind: () => ({ Right: { at: [-0.15, -0.44, -0.16], elbow: [0.8, 0, -0.7] }, Left: { at: [-0.13, -0.41, -0.18], elbow: [0.8, 0, -0.7] } }),
  hip: () => ({ Left: { at: [0.1, -0.37, 0.06], elbow: [1, 0.1, -0.45] } }),
  clasp: (t) => { const y = -0.35 + 0.01 * Math.sin(t * 1.1); return { Right: { at: [-0.14, y, 0.2], elbow: [0.8, -0.5, -0.3] }, Left: { at: [-0.13, y - 0.02, 0.22], elbow: [0.8, -0.5, -0.3] } }; },
};

/** The neck of somebody who stands straight is a little behind the hips, in radians. */
const UPRIGHT = 0.05;
/** How far something upright leans backwards, in radians. */
const lean = (up: Vector3) => Math.atan2(-up.z, up.y);

export class FarmPoser {
  private bones = {} as Record<Bone, Object3D>;
  /** How this person's back leans when they stand well: as drawn, but never further back than `UPRIGHT`. */
  private drawn = 0;
  /** Straight ahead for the face, in the head's own space. */
  private ahead = V(0, 0, 1);

  constructor(private root: Object3D) {
    for (const name of BONES) this.bones[name] = root.getObjectByName(`mixamorig${name}`)!;
    root.traverse((node) => {
      if (!(node instanceof SkinnedMesh)) return;
      // The pose the skin was fitted in, whatever the bones are doing by now.
      const fitted = (bone: Bone) => node.skeleton.boneInverses[node.skeleton.bones.indexOf(this.bones[bone] as ThreeBone)].clone().invert();
      const at = (bone: Bone) => new Vector3().setFromMatrixPosition(fitted(bone));
      this.drawn = Math.min(lean(at('Neck').sub(at('Hips'))), UPRIGHT);
      this.ahead = V(0, 0, 1).applyQuaternion(new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(fitted('Head'))).invert());
    });
  }

  private where = (bone: Object3D) => bone.getWorldPosition(new Vector3());

  /** Turns a bone by a rotation given in world space. */
  private turn(bone: Object3D, by: Quaternion): void {
    const parent = bone.parent!.getWorldQuaternion(new Quaternion());
    bone.quaternion.premultiply(parent.clone().invert().multiply(by).multiply(parent));
    bone.updateWorldMatrix(false, true);
  }

  private aim(bone: Object3D, end: Object3D, target: Vector3): void {
    const at = this.where(bone);
    const from = this.where(end).sub(at).normalize();
    this.turn(bone, new Quaternion().setFromUnitVectors(from, target.clone().sub(at).normalize()));
  }

  /** Bends an arm or leg so that its end reaches `target`, with the joint pushed towards `pole`. */
  private reach(upper: Object3D, lower: Object3D, end: Object3D, target: Vector3, pole: Vector3): void {
    const a = this.where(upper);
    const b = this.where(lower);
    const l1 = a.distanceTo(b);
    const l2 = b.distanceTo(this.where(end));
    const line = target.clone().sub(a);
    const far = Math.min(Math.max(line.length(), Math.abs(l1 - l2) + 0.01), (l1 + l2) * 0.998);
    line.normalize();
    const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far);
    const out = pole.clone().addScaledVector(line, -pole.dot(line)).normalize();
    const joint = a.clone().addScaledVector(line, along).addScaledVector(out, Math.sqrt(Math.max(l1 * l1 - along * along, 0)));
    this.aim(upper, lower, joint);
    this.aim(lower, end, a.addScaledVector(line, far));
  }

  /** The standing movements push the belly out and one throws the head back. This takes back whatever they lean beyond the way this person was drawn. */
  straighten(): void {
    const { bones, root } = this;
    root.updateWorldMatrix(true, true);
    const facing = root.getWorldQuaternion(new Quaternion());
    const across = V(1, 0, 0).applyQuaternion(facing);
    const over = Math.min(lean(this.where(bones.Neck).sub(this.where(bones.Hips)).applyQuaternion(facing.clone().invert())) - this.drawn, 0.2);
    if (over > 0) {
      this.turn(bones.Spine, new Quaternion().setFromAxisAngle(across, over * 1.1));
      this.turn(bones.Neck, new Quaternion().setFromAxisAngle(across, -over * 0.8));
    }
    // One stretch in the breathing movement lays the head right over on the shoulder; a little of that is plenty.
    const ahead = V(0, 0, 1).applyQuaternion(facing);
    const crown = V(0, 1, 0).applyQuaternion(facing.clone().invert().multiply(bones.Head.getWorldQuaternion(new Quaternion())));
    const [aside, nod] = [Math.atan2(crown.x, crown.y), Math.atan2(crown.z, crown.y)];
    /** What goes beyond `most`, which is only ever neared. */
    const beyond = (angle: number, most: number) => angle - most * Math.tanh(angle / most);
    for (const [name, share] of [['Neck', 0.6], ['Head', 0.4]] as const) {
      this.turn(bones[name], new Quaternion().setFromAxisAngle(ahead, beyond(aside, 0.09) * share).multiply(new Quaternion().setFromAxisAngle(across, -beyond(nod, 0.17) * share)));
    }
    const raised = Math.asin(this.ahead.clone().applyQuaternion(bones.Head.getWorldQuaternion(new Quaternion())).y) - 0.05;
    if (raised > 0) this.turn(bones.Head, new Quaternion().setFromAxisAngle(across, raised));
  }

  /**
   * How somebody at ease stands: most of the weight on one leg, that hip a little higher and the shoulders tilted the other way,
   * the free knee soft and its foot set out, the arms hanging bent. Every now and then the weight goes over to the other leg.
   * `t` runs in seconds, `amount` from 0 to 1; `arms` is false for hands that have something else to do.
   */
  stance(t: number, amount: number, arms: boolean): void {
    const { bones, root } = this;
    root.updateWorldMatrix(true, true);
    const facing = root.getWorldQuaternion(new Quaternion());
    const direction = (x: number, y: number, z: number) => V(x, y, z).applyQuaternion(facing);
    const size = this.where(bones.RightArm).distanceTo(this.where(bones.RightHand)) / 0.5;
    const [up, ahead] = [direction(0, 1, 0), direction(0, 0, 1)];
    /** 1 with all the weight on the left leg, -1 on the right one. */
    const side = Math.tanh(3.2 * Math.sin(t * 0.27)) * amount;
    const legs = (['Left', 'Right'] as const).map((name) => {
      const foot = bones[`${name}Foot`];
      return { name, x: name === 'Left' ? 1 : -1, foot, at: this.where(foot), sole: foot.getWorldQuaternion(new Quaternion()) };
    });
    // The movements leave one foot well in front of the other, which bends both knees: brought nearly level.
    const gap = legs[0].at.clone().sub(legs[1].at).dot(ahead);
    // And some push the hips out in front: the feet go under them.
    const behind = this.where(bones.Hips).sub(legs[0].at.clone().lerp(legs[1].at, 0.5)).dot(ahead) - 0.02 * size;
    legs.forEach(({ x, at }) => at.addScaledVector(ahead, (Math.max(behind, 0) * 0.8 - x * gap * 0.3) * amount));
    bones.Hips.position.copy(bones.Hips.parent!.worldToLocal(this.where(bones.Hips).add(direction(side * 0.034, 0, 0).multiplyScalar(size))));
    bones.Hips.updateWorldMatrix(false, true);
    for (const [name, roll, yaw] of [['Hips', 0.06, -0.06], ['Spine', -0.04, 0.03], ['Spine1', -0.035, 0.03], ['Spine2', -0.02, 0.03], ['Neck', 0.01, 0], ['Head', 0.015, 0.04]] as const) {
      this.turn(bones[name], new Quaternion().setFromAxisAngle(ahead, roll * side).multiply(new Quaternion().setFromAxisAngle(up, yaw * side)));
    }
    // The leg that carries the weight is straight: the hips ride as high as it lets them.
    const rise = Math.min(...legs.map(({ name, x, foot, at }) => {
      const [hip, knee] = [this.where(bones[`${name}UpLeg`]), this.where(bones[`${name}Leg`])];
      const long = (hip.distanceTo(knee) + knee.distanceTo(this.where(foot))) * (0.997 - 0.012 * (amount - side * x));
      return at.y + Math.sqrt(Math.max(long * long - (hip.x - at.x) ** 2 - (hip.z - at.z) ** 2, 0)) - hip.y;
    }));
    bones.Hips.position.copy(bones.Hips.parent!.worldToLocal(this.where(bones.Hips).add(V(0, Math.min(Math.max(rise, -0.03), 0.11) * amount, 0))));
    bones.Hips.updateWorldMatrix(false, true);
    for (const { name, x, foot, at, sole } of legs) {
      const free = (amount - side * x) / 2;
      // Lifted a little on the way from one place to the other.
      const step = 4 * free * (1 - Math.min(free, 1)) * 0.018;
      this.reach(bones[`${name}UpLeg`], bones[`${name}Leg`], foot, at.add(direction(x * (0.022 * free - 0.03) * amount, step, 0.06 * free - 0.012).multiplyScalar(size)), direction(x * (0.12 + 0.2 * free), 0, 1));
      const now = foot.getWorldQuaternion(new Quaternion());
      this.turn(foot, new Quaternion().setFromAxisAngle(up, x * (0.14 * free - 0.1) * amount).multiply(sole).multiply(now.invert()));
      if (!arms) continue;
      const arm = [bones[`${name}Arm`], bones[`${name}ForeArm`]];
      const before = arm.map((bone) => bone.quaternion.clone());
      const hang = this.where(arm[0]).add(direction(x * (0.075 + 0.03 * free), -0.462 + 0.012 * free, 0.05 + 0.055 * free).multiplyScalar(size));
      this.reach(arm[0], arm[1], bones[`${name}Hand`], hang, direction(x * 0.55, 0, -1));
      arm.forEach((bone, i) => bone.quaternion.copy(before[i].slerp(bone.quaternion.clone(), amount * 0.85)));
    }
  }

  /** Turns neck and head towards a place, as far as a neck goes; `amount` from 0 to 1. */
  glance(to: Vector3, amount: number): void {
    const { bones, root } = this;
    root.updateWorldMatrix(true, true);
    const head = this.where(bones.Head);
    const way = root.worldToLocal(to.clone()).sub(root.worldToLocal(head.clone()));
    const side = Math.atan2(way.x, way.z);
    if (Math.abs(side) > 1.9) return;
    const yaw = Math.min(Math.max(side, -1.15), 1.15) * amount;
    const pitch = Math.min(Math.max(-Math.atan2(way.y, Math.hypot(way.x, way.z)), -0.5), 0.5) * amount;
    const across = V(1, 0, 0).applyQuaternion(root.getWorldQuaternion(new Quaternion()));
    for (const [name, share] of [['Spine2', 0.15], ['Neck', 0.35], ['Head', 0.5]] as const) {
      this.turn(bones[name], new Quaternion().setFromAxisAngle(V(0, 1, 0), yaw * share).multiply(new Quaternion().setFromAxisAngle(across, pitch * share)));
    }
  }

  /** What the hands do while somebody stands or sits about. `t` runs in seconds, `amount` from 0 to 1. */
  habit(kind: Habit, t: number, amount: number): void {
    const { bones, root } = this;
    root.updateWorldMatrix(true, true);
    const facing = root.getWorldQuaternion(new Quaternion());
    // Children have shorter arms.
    const size = this.where(bones.RightArm).distanceTo(this.where(bones.RightHand)) / 0.5;
    const pose = HABITS[kind](t);
    for (const [name, x] of [['Right', -1], ['Left', 1]] as const) {
      const spot = pose[name];
      if (!spot) continue;
      const arm = [bones[`${name}Arm`], bones[`${name}ForeArm`]];
      const before = arm.map((bone) => bone.quaternion.clone());
      const to = this.where(arm[0]).add(V(x * spot.at[0], spot.at[1], spot.at[2]).multiplyScalar(size).applyQuaternion(facing));
      this.reach(arm[0], arm[1], bones[`${name}Hand`], to, V(x * spot.elbow[0], spot.elbow[1], spot.elbow[2]).applyQuaternion(facing));
      arm.forEach((bone, i) => bone.quaternion.copy(before[i].slerp(bone.quaternion.clone(), amount)));
    }
    if (pose.bow) this.turn(bones.Neck, new Quaternion().setFromAxisAngle(V(1, 0, 0).applyQuaternion(facing), pose.bow * amount));
  }

  /** The right hand in front of the chest, holding what lies across the shoulder; `amount` from 0 to 1. */
  shoulder(amount: number): void { this.hold(V(-0.06, -0.24, 0.27), amount); }

  /** The right hand on something that stands upright beside the foot. */
  lean(amount: number): void { this.hold(V(-0.17, -0.36, 0.2), amount); }

  /** Brings the right hand to a place measured from its shoulder. */
  private hold(from: Vector3, amount: number): void {
    const { bones, root } = this;
    root.updateWorldMatrix(true, true);
    const facing = root.getWorldQuaternion(new Quaternion());
    const arm = [bones.RightArm, bones.RightForeArm];
    const before = arm.map((bone) => bone.quaternion.clone());
    // The hand rides with the chest, so that it does not stay behind when the body rises.
    const hold = this.where(bones.RightArm).add(from.applyQuaternion(facing));
    this.reach(bones.RightArm, bones.RightForeArm, bones.RightHand, hold, V(-0.6, -0.8, -0.2).applyQuaternion(facing));
    arm.forEach((bone, i) => bone.quaternion.copy(before[i].slerp(bone.quaternion.clone(), amount)));
  }

  /** One hand on a rail at `grip` (in the world), the other arm held out, knees soft and back a little bent. */
  balance(grip: Vector3, right: boolean, amount: number): void {
    const { bones, root } = this;
    root.updateWorldMatrix(true, true);
    const facing = root.getWorldQuaternion(new Quaternion());
    const direction = (v: Vector3) => v.clone().applyQuaternion(facing);
    const before = BONES.map((name) => bones[name].quaternion.clone());
    const side = direction(V(1, 0, 0));
    for (const [name, lean] of [['Spine', 0.1], ['Spine1', 0.1], ['Neck', 0.12], ['Head', 0.1]] as const) this.turn(bones[name], new Quaternion().setFromAxisAngle(side, lean));
    const [near, far, x] = right ? (['Right', 'Left', 1] as const) : (['Left', 'Right', -1] as const);
    this.reach(bones[`${near}Arm`], bones[`${near}ForeArm`], bones[`${near}Hand`], grip, direction(V(-0.7 * x, -0.5, -0.5)));
    const sway = 0.06 * Math.sin(this.where(bones.Hips).x * 5);
    this.reach(bones[`${far}Arm`], bones[`${far}ForeArm`], bones[`${far}Hand`], root.localToWorld(V(0.56 * x, 1.02 + sway, 0.12)), direction(V(0.3 * x, -0.9, -0.3)));
    BONES.forEach((name, i) => bones[name].quaternion.copy(before[i].slerp(bones[name].quaternion.clone(), amount)));
  }

  /** Sits on something `seat` metres above the ground under the root, feet flat; `hands` rests them on the knees. */
  sit(seat: number, hands: boolean): void {
    const { bones, root } = this;
    root.updateWorldMatrix(true, true);
    const facing = root.getWorldQuaternion(new Quaternion());
    const world = (x: number, y: number, z: number) => root.localToWorld(V(x, y, z));
    const direction = (v: Vector3) => v.clone().applyQuaternion(facing);
    const soles = [bones.RightFoot, bones.LeftFoot].map((foot) => foot.getWorldQuaternion(new Quaternion()));
    bones.Hips.position.copy(bones.Hips.parent!.worldToLocal(world(0, seat + 0.11, -0.06)));
    bones.Hips.updateWorldMatrix(false, true);
    const side = direction(V(1, 0, 0));
    for (const [name, lean] of [['Spine', 0.1], ['Spine1', 0.08], ['Neck', -0.3]] as const) this.turn(bones[name], new Quaternion().setFromAxisAngle(side, lean));
    for (const [i, name] of (['Right', 'Left'] as const).entries()) {
      const x = i ? 1 : -1;
      const foot = bones[`${name}Foot`];
      this.reach(bones[`${name}UpLeg`], bones[`${name}Leg`], foot, world(x * 0.13, 0.085, 0.36), direction(V(x * 0.12, 0.7, 1)));
      const now = foot.getWorldQuaternion(new Quaternion());
      this.turn(foot, soles[i].clone().multiply(now.invert()));
      if (hands) this.reach(bones[`${name}Arm`], bones[`${name}ForeArm`], bones[`${name}Hand`], world(x * 0.12, seat + 0.2, 0.3), direction(V(x * 0.7, -0.3, -0.5)));
    }
  }

  /** Call after the ordinary animation has moved the bones; `tool` must be a child of the root. */
  apply(job: Job, t: number, tool: Object3D | null, basket: Object3D | null): void {
    const { bones, root } = this;
    const pose = POSES[job](t);
    const weight = smoothstep(0, 0.2, t) * (1 - smoothstep(0.72, 1, t));
    const before = BONES.map((name) => bones[name].quaternion.clone());
    const hips = bones.Hips.position.clone();
    root.updateWorldMatrix(true, true);
    const facing = root.getWorldQuaternion(new Quaternion());
    const world = (v: Vector3) => root.localToWorld(v.clone());
    const direction = (v: Vector3) => v.clone().applyQuaternion(facing);

    const feet = (['RightFoot', 'LeftFoot'] as const).map((name) => this.where(bones[name]));
    const sunk = this.where(bones.Hips).add(V(0, -pose.sink, 0)).add(direction(V(0, 0, -pose.bend * 0.16)));
    bones.Hips.position.copy(bones.Hips.parent!.worldToLocal(sunk));
    bones.Hips.updateWorldMatrix(false, true);
    const side = direction(V(1, 0, 0));
    for (const [name, share] of [['Hips', 0.25], ['Spine', 0.25], ['Spine1', 0.25], ['Spine2', 0.25], ['Neck', -0.3]] as const) {
      this.turn(bones[name], new Quaternion().setFromAxisAngle(side, pose.bend * share));
    }
    this.reach(bones.RightUpLeg, bones.RightLeg, bones.RightFoot, feet[0], direction(V(-0.15, 0, 1)));
    this.reach(bones.LeftUpLeg, bones.LeftLeg, bones.LeftFoot, feet[1], direction(V(0.15, 0, 1)));
    // A tool lies across the palm, not on the wrist.
    const palm = (at: Vector3, arm: Object3D) => { const to = world(at); return tool ? to.addScaledVector(to.clone().sub(this.where(arm)).normalize(), -0.05) : to; };
    if (pose.right) this.reach(bones.RightArm, bones.RightForeArm, bones.RightHand, palm(pose.right, bones.RightArm), direction(V(-0.8, -0.6, -0.3)));
    if (pose.left) this.reach(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, palm(pose.left, bones.LeftArm), direction(V(0.8, -0.6, -0.3)));

    BONES.forEach((name, i) => bones[name].quaternion.copy(before[i].slerp(bones[name].quaternion.clone(), weight)));
    bones.Hips.position.lerp(hips, 1 - weight);
    if (basket && pose.basket) {
      basket.visible = weight > 0.12;
      basket.scale.setScalar(smoothstep(0.1, 0.55, weight));
      // Between the forearm and the hip.
      basket.position.copy(root.worldToLocal(this.where(bones.LeftHand))).add(V(0.03, -0.1, 0.02));
    }
    if (!tool) return;
    // Taken up and put away with the movement, not switched on and off.
    tool.visible = weight > 0.12;
    tool.scale.setScalar(smoothstep(0.1, 0.55, weight));
    if (!pose.tool) return;
    if (pose.tool.along) tool.quaternion.setFromUnitVectors(AHEAD, pose.tool.along);
    else tool.rotation.set(-pose.tool.pitch, pose.tool.turn ?? 0, 0, 'YXZ');
    if (pose.tool.free) return void tool.position.copy(pose.tool.at);
    // It stays in the hand that carries it, also where the arm is too short for the plan.
    const main = job === 'till' || job === 'dig' ? 'Left' : 'Right';
    const wrist = this.where(bones[`${main}Hand`]);
    tool.position.copy(root.worldToLocal(wrist.addScaledVector(wrist.clone().sub(this.where(bones[`${main}ForeArm`])).normalize(), 0.06)));
  }
}
