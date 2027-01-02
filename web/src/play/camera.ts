import { PerspectiveCamera, Vector3 } from 'three';
import { clock } from '../core/clock';
import { view } from '../core/device';
import { nature } from '../gfx/look';
import { hidden, type Point, START, underRoof } from '../world/layout';

/** The camera behind the player's shoulder: turned and zoomed by hand, and kept out of houses by itself. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(46, 1, 0.1, 160);
  readonly orbit = { yaw: 0.12, pitch: 0.34, distance: 6.4 };
  /** What the camera looks at: the player's chest. */
  readonly focus = new Vector3(START.x, 1.2, START.z);
  private eye = new Vector3();
  /** How far the view has swung round by itself since the player set off. */
  private swung = 0;
  /** The way the stick pointed at that moment. */
  private course = { x: 0, y: 0 };

  /** What "forward" means for somebody walking: the view as it was when they set off, so that its own swinging never bends their way. */
  get heading(): number { return this.orbit.yaw - this.swung; }

  look(dx: number, dy: number): void {
    this.orbit.yaw -= dx * 0.0055;
    this.orbit.pitch = Math.min(Math.max(this.orbit.pitch + dy * 0.004, 0.08), 1.15);
  }

  zoom(amount: number): void { this.orbit.distance = Math.min(Math.max(this.orbit.distance * (1 + amount * 0.001), 3.2), 11); }

  resize(): void {
    this.camera.aspect = view.width / view.height;
    this.camera.updateProjectionMatrix();
  }

  /** How far back the camera can go in this direction before a house is in the way. */
  private free(yaw: number, wish: number): number {
    const { pitch } = this.orbit;
    for (let d = 0.8; d < wish; d += 0.25) {
      const p = { x: this.focus.x + Math.sin(yaw) * Math.cos(pitch) * d, z: this.focus.z + Math.cos(yaw) * Math.cos(pitch) * d };
      if (hidden(p, this.focus.y + Math.sin(pitch) * d, this.focus)) return Math.max(d - 0.3, 0.9);
    }
    return wish;
  }

  /** With a wall right behind, the view swings round by itself to the nearest side with room. `move` is the stick. */
  swing(delta: number, move: { x: number; y: number }): void {
    const moving = Math.hypot(move.x, move.y) > 0.1;
    // Letting go, or steering another way, starts afresh from the view as it is now.
    const same = move.x * this.course.x + move.y * this.course.y > 0.8 * Math.hypot(move.x, move.y) * Math.hypot(this.course.x, this.course.y);
    if (!moving || !same) { this.swung = 0; this.course = { ...move }; }
    const { yaw, distance } = this.orbit;
    const enough = Math.min(distance, 3);
    if (this.free(yaw, distance) >= enough) return;
    const turn = [0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.8, -0.8, 1.1, -1.1, 1.4, -1.4, 1.8, -1.8].find((a) => this.free(yaw + a, distance) >= enough);
    if (!turn) return;
    const step = Math.sign(turn) * Math.min(Math.abs(turn), 2.2 * delta);
    this.orbit.yaw += step;
    if (moving) this.swung += step;
  }

  /** Comes round slowly behind somebody who runs towards `facing`. */
  follow(facing: number, delta: number): void {
    const gap = facing + Math.PI - this.orbit.yaw;
    this.orbit.yaw += Math.atan2(Math.sin(gap), Math.cos(gap)) * (1 - Math.exp(-1.6 * delta));
  }

  /** Puts the camera behind the player, closer when the house would be in the way. */
  aim(amount: number, { at, high, playing }: { at: Point; high: number; playing: boolean }): void {
    const { yaw, pitch, distance } = this.orbit;
    const title = !playing;
    const target = title ? new Vector3(1.2, 1.9, 5) : new Vector3(at.x, high + 1.25, at.z);
    this.focus.lerp(target, amount);
    const way = title ? new Vector3(-0.2 + 0.03 * Math.sin(clock.value * 0.15), 0.1, 1).normalize()
      : new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const tall = this.camera.aspect < 0.8 ? 1.2 : 1;
    const reach = title ? 12.5 * tall : this.free(yaw, distance * tall);
    this.eye.copy(this.focus).addScaledVector(way, reach);
    this.eye.y = Math.max(this.eye.y, 0.35);
    if (!title && underRoof(this.eye) && this.eye.y < 5.2) this.eye.y = Math.min(this.eye.y, 2.05);
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.focus);
    nature.sight.value.set(this.focus.x, this.focus.y, this.focus.z, title ? 0 : 0.95);
  }

  /** People cost as much as a house each, so nobody is moved or drawn behind the camera's back. */
  sees(p: Vector3): boolean {
    const { position: eye } = this.camera;
    const [dx, dz] = [p.x - eye.x, p.z - eye.z];
    const far = Math.hypot(dx, dz);
    // Somebody this near may still throw a shadow into the picture.
    if (far < 12) return true;
    const [ax, az] = [this.focus.x - eye.x, this.focus.z - eye.z];
    return (dx * ax + dz * az) / (far * Math.hypot(ax, az) + 1e-6) > Math.cos(Math.min(Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect) + 0.12, 1.5));
  }
}
