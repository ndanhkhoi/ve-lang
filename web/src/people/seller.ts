import { BoxGeometry, Group, type LoadingManager, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader, TorusGeometry } from 'three';
import { thinNear } from '../gfx/materials';
import { Actor } from './actor';
import { floorHeight, type Point } from '../world/layout';
import { ticketsSoldOn } from '../rules/river';

/** Her round: along the lane, through the yard, down to the market and back. */
const ROUND: Point[] = [{ x: 27, z: 17.7 }, { x: 8, z: 17.6 }, { x: -1.5, z: 16.9 }, { x: -2.2, z: 12.2 }, { x: -1.5, z: 16.9 }, { x: -16, z: 17.8 }, { x: -30, z: 17.7 }, { x: -44, z: 18.6 }, { x: -55, z: 17.9 }];
const [FROM, TO] = [7, 17.5];

/** Cô Sáu, who sells lottery tickets on foot. She is only here on some days and stops for anybody near. */
export class Seller {
  private leg = 1;
  private way = 1;
  private rest = 0;
  /** True while the player can talk to her. */
  here = false;

  constructor(readonly actor: Actor) {
    actor.root.visible = false;
    actor.root.position.set(ROUND[0].x, 0, ROUND[0].z);
  }

  get at(): Point { return { x: this.actor.root.position.x, z: this.actor.root.position.z }; }

  update(delta: number, day: number, hour: number, player: Point): void {
    this.here = ticketsSoldOn(day) && hour > FROM && hour < TO;
    const { actor } = this;
    actor.root.visible = this.here;
    if (!this.here) return;
    const { position } = actor.root;
    const near = Math.hypot(player.x - position.x, player.z - position.z);
    if (near < 2.6) {
      actor.walk('standing_idle');
      actor.turnTo(Math.atan2(player.x - position.x, player.z - position.z), 1 - Math.exp(-6 * delta));
    } else if (this.rest > 0) {
      this.rest -= delta;
      actor.walk('standing_idle');
    } else {
      const goal = ROUND[this.leg];
      const [dx, dz] = [goal.x - position.x, goal.z - position.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.3) {
        if (this.leg === 0 || this.leg === ROUND.length - 1) this.way = this.leg ? -1 : 1;
        this.leg += this.way;
        this.rest = 2 + Math.random() * 5;
        return;
      }
      actor.walk('standard_walk', 0.86);
      actor.turnTo(Math.atan2(dx, dz), 1 - Math.exp(-5 * delta));
      position.x += (dx / far) * Math.min(far, delta * 1.05);
      position.z += (dz / far) * Math.min(far, delta * 1.05);
    }
    position.y = floorHeight(position);
    actor.update(delta);
  }
}

/** The flat wooden tray she carries in front of her on a strap, with fans of lottery tickets laid out on it. */
export function ticketTray(manager: LoadingManager): Group {
  const tray = new Group();
  const wood = new MeshStandardMaterial({ color: '#8a5a30', roughness: 0.8 });
  const put = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const board = new Mesh(new BoxGeometry(w, h, d), wood);
    board.position.set(x, y, z);
    board.castShadow = true;
    tray.add(board);
  };
  put(0.38, 0.012, 0.25, 0, 0, 0);
  for (const z of [-0.12, 0.12]) put(0.38, 0.035, 0.012, 0, 0.015, z);
  for (const x of [-0.185, 0.185]) put(0.012, 0.035, 0.25, x, 0.015, 0);
  const print = new TextureLoader(manager).load('items/ve_so.webp');
  print.colorSpace = SRGBColorSpace;
  const paper = new MeshStandardMaterial({ map: print, alphaTest: 0.5, roughness: 0.7 });
  for (const [x, turn] of [[-0.09, 0.15], [0.09, -0.12]]) {
    const fan = new Mesh(new PlaneGeometry(0.19, 0.19).rotateX(-Math.PI / 2), paper);
    fan.position.set(x, 0.012 + Math.abs(turn) * 0.02, 0);
    fan.rotation.y = turn;
    tray.add(fan);
  }
  const strap = new Mesh(new TorusGeometry(0.21, 0.008, 5, 24, Math.PI), new MeshStandardMaterial({ color: '#4a3a2c', roughness: 1 }));
  strap.position.set(0, 0.02, -0.07);
  strap.rotation.x = -0.35;
  strap.scale.y = 1.9;
  tray.add(strap);
  // It thins out together with her when the camera comes close.
  tray.traverse((node) => { if (node instanceof Mesh) { thinNear(node.material); node.material.defines = { ...node.material.defines, PERSON: '' }; } });
  tray.position.set(0, 0.98, 0.24);
  tray.rotation.x = 0.12;
  return tray;
}
