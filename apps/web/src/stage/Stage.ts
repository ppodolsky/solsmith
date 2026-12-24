import * as THREE from 'three';
import './materials.css';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/** A point in the drawing: millimetres, Z up. */
export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Triangles of one drawn thing. */
export interface ShapeGeometry {
  /** x, y, z per point. */
  readonly positions: ArrayLike<number>;
  readonly triangles: ArrayLike<number>;
  /** Lines drawn on it, as pairs of points. */
  readonly lines?: ArrayLike<number>;
}

export interface Shape {
  readonly id: string;
  /** The geometry is rebuilt when this object changes. */
  readonly source: object;
  readonly geometry: () => ShapeGeometry;
  /** Any CSS colour, or a theme variable such as `--primary`. */
  readonly color: string;
  readonly opacity?: number;
  /** Outline sharp edges (meshes with many triangles look better without). */
  readonly edges?: boolean;
  readonly selected?: boolean;
  /** What the shapes stand on: it is not fitted into the view when there are any, nor picked by a tap. */
  readonly backdrop?: boolean;
  /** Reaches so far out that fitting it into the view would leave the rest too small to see. */
  readonly isFar?: boolean;
}

export interface Grid {
  readonly min: { readonly x: number; readonly y: number };
  readonly max: { readonly x: number; readonly y: number };
  readonly level: number;
  readonly step: number;
}

export interface GuideLine {
  readonly from: Point3;
  readonly to: Point3;
  readonly color: string;
}

export interface TapEvent {
  readonly clientX: number;
  readonly clientY: number;
  readonly additive: boolean;
  readonly touch: boolean;
}

/** Things shown on their way somewhere: themselves, or with `copy` a second one of each. */
export interface Carry {
  readonly ids: readonly string[];
  readonly by: Point3;
  readonly copy: boolean;
}

export type ViewName = 'iso' | 'top' | 'front' | 'side';

const VIEWS: Readonly<Record<ViewName, THREE.Vector3>> = {
  iso: new THREE.Vector3(-0.75, -1, 0.7),
  // not straight down: the camera needs an "up" on screen
  top: new THREE.Vector3(0, -0.001, 1),
  front: new THREE.Vector3(0, -1, 0),
  side: new THREE.Vector3(1, 0, 0),
};

const TAP_PIXELS = 8;
const HOLD_MS = 500;
/** Where Ctrl with a click is the right button. */
const IS_MAC = navigator.userAgent.includes('Mac');

interface Drawn {
  source: object;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  outline: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> | null;
  backdrop: boolean;
  isFar: boolean;
}

/**
 * A 3D view on a canvas: orbit, pan, zoom, picking, and shapes kept in step with what it is given.
 * Draws only when something changes. Knows nothing about what the shapes mean.
 */
export class Stage {
  onTap: ((e: TapEvent) => void) | null = null;
  onHover: ((e: TapEvent | null) => void) | null = null;
  /** The right button, or a finger held still. */
  onMenu: ((e: TapEvent) => void) | null = null;
  /** Says whether a drag from here takes hold of something instead of turning the view. */
  onGrab: ((e: TapEvent) => boolean) | null = null;
  onDrag: ((e: TapEvent) => void) | null = null;
  /** The end of such a drag; null when it was called off. */
  onDrop: ((e: TapEvent | null) => void) | null = null;
  /** After everything was drawn, from wherever it is looked at now. */
  onDrawn: (() => void) | null = null;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 1e6);
  private readonly controls: OrbitControls;
  private readonly drawn = new Map<string, Drawn>();
  private shapes: readonly Shape[] = [];
  private guides: readonly GuideLine[] = [];
  private marker: Point3 | null = null;
  private grid: Grid | null = null;
  private readonly guideLayer = new THREE.Group();
  private readonly gridLayer = new THREE.Group();
  private readonly copyLayer = new THREE.Group();
  private carried: ReadonlySet<string> = new Set();
  private readonly raycaster = new THREE.Raycaster();
  private readonly observers: { disconnect: () => void }[] = [];
  private readonly colours = new Map<string, THREE.Color>();
  private frame = 0;
  private readonly pointers = new Set<number>();
  private press: { x: number; y: number; moved: boolean; grabbed: boolean; menu: boolean } | null = null;
  private holding = 0;

  constructor(
    private readonly host: HTMLElement,
    label: string,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = this.renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    host.append(canvas);

    this.camera.up.set(0, 0, 1);
    this.camera.position.set(-9000, -12_000, 9000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', () => this.invalidate());

    const sky = new THREE.HemisphereLight(0xffffff, 0x8a8478, 2.1);
    sky.position.set(0, 0, 1);
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-0.4, 0.6, 1); // over the viewer's shoulder
    this.camera.add(sun);
    this.scene.add(this.camera, sky, this.gridLayer, this.guideLayer, this.copyLayer);

    // before the controls hear of it: what is grabbed must not turn the view
    canvas.addEventListener('pointerdown', this.down, { capture: true });
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.cancel);
    canvas.addEventListener('pointerleave', this.leave);

    const size = new ResizeObserver(() => this.resize());
    size.observe(host);
    // the theme is a class on <html>; colours are read from it
    const theme = new MutationObserver(() => {
      this.colours.clear();
      this.redraw();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    this.observers.push(size, theme);
    this.resize();
  }

  setShapes(shapes: readonly Shape[]): void {
    this.shapes = shapes;
    const seen = new Set<string>();
    for (const s of shapes) {
      seen.add(s.id);
      let d = this.drawn.get(s.id);
      if (d && d.source !== s.source) {
        this.drop(s.id, d);
        d = undefined;
      }
      if (!d) {
        d = this.build(s);
        this.drawn.set(s.id, d);
      }
      this.paint(d, s);
    }
    for (const [id, d] of this.drawn) if (!seen.has(id)) this.drop(id, d);
    this.invalidate();
  }

  setCarry(carry: Carry | null): void {
    this.copyLayer.clear(); // geometry and materials belong to the originals
    for (const id of this.carried) for (const o of this.objects(id)) o.position.set(0, 0, 0);
    this.carried = new Set(carry && !carry.copy ? carry.ids : []);
    for (const id of carry?.ids ?? [])
      for (const o of this.objects(id)) {
        const shown = carry!.copy ? o.clone() : o;
        shown.position.set(carry!.by.x, carry!.by.y, carry!.by.z);
        if (carry!.copy) this.copyLayer.add(shown);
      }
    this.invalidate();
  }

  setGuides(lines: readonly GuideLine[], marker: Point3 | null): void {
    this.guides = lines;
    this.marker = marker;
    this.drawGuides();
    this.invalidate();
  }

  setGrid(grid: Grid | null): void {
    this.grid = grid;
    this.drawGrid();
    this.invalidate();
  }

  /** Turns the view and fits everything (or the grid when there is nothing yet). */
  view(name: ViewName): void {
    this.fit(VIEWS[name].clone().normalize());
  }

  fit(direction = this.camera.position.clone().sub(this.controls.target).normalize()): void {
    const box = this.bounds();
    const ball = box.getBoundingSphere(new THREE.Sphere());
    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const narrow = Math.atan(Math.tan(half) * Math.min(1, this.camera.aspect));
    const distance = Math.max(10, ball.radius) / Math.sin(narrow);
    this.controls.target.copy(ball.center);
    this.camera.position.copy(ball.center).addScaledVector(direction, distance);
    this.controls.update();
    this.invalidate();
  }

  /** What is seen now, as an image. */
  picture(): string {
    this.render();
    return this.renderer.domElement.toDataURL('image/png'); // at once: the canvas is cleared after this turn
  }

  /** The line of sight through a point of the window. */
  ray(clientX: number, clientY: number): { origin: Point3; dir: Point3 } {
    this.aim(clientX, clientY);
    const { origin, direction } = this.raycaster.ray;
    return { origin: { ...plain(origin) }, dir: { ...plain(direction) } };
  }

  /** Where a point appears, in window coordinates; null behind the camera. */
  project(p: Point3): { x: number; y: number } | null {
    this.camera.updateMatrixWorld();
    const v = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(this.camera.matrixWorldInverse);
    if (v.z >= 0) return null;
    v.applyMatrix4(this.camera.projectionMatrix);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /**
   * The nearest shape under a point of the window, and where on it; when there is none, one within
   * `reach` pixels: a stick can be thinner than a fingertip.
   */
  hit(clientX: number, clientY: number, reach = 0): { id: string; point: Point3 } | null {
    const exact = this.hitAt(clientX, clientY, false);
    if (exact || !reach) return exact;
    for (const r of [reach / 2, reach])
      for (let i = 0; i < 8; i++) {
        const near = this.hitAt(clientX + r * Math.cos((i * Math.PI) / 4), clientY + r * Math.sin((i * Math.PI) / 4), false);
        if (near) return near;
      }
    return null;
  }

  /** Where the line of sight ends: on a shape, or on what they stand on. */
  surface(clientX: number, clientY: number): Point3 | null {
    return this.hitAt(clientX, clientY, true)?.point ?? null;
  }

  private hitAt(clientX: number, clientY: number, backdrop: boolean): { id: string; point: Point3 } | null {
    this.aim(clientX, clientY);
    const hits = this.raycaster.intersectObjects(
      // what is on its way is not something to put it on
      [...this.drawn].filter(([id, d]) => !this.carried.has(id) && (backdrop || !d.backdrop)).map(([, d]) => d.mesh),
      false,
    );
    const first = hits[0];
    return first ? { id: first.object.name, point: plain(first.point) } : null;
  }

  dispose(): void {
    clearTimeout(this.holding);
    cancelAnimationFrame(this.frame);
    this.frame = -1;
    for (const o of this.observers) o.disconnect();
    for (const [id, d] of this.drawn) this.drop(id, d);
    clear(this.guideLayer);
    clear(this.gridLayer);
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // ---- drawing ----

  private invalidate(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private render(): void {
    const distance = this.camera.position.distanceTo(this.controls.target);
    const reach = this.bounds(true).getBoundingSphere(new THREE.Sphere()).radius;
    this.camera.near = Math.max(0.1, distance / 200);
    this.camera.far = distance * 4 + reach * 6;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    this.onDrawn?.();
  }

  private redraw(): void {
    for (const s of this.shapes) {
      const d = this.drawn.get(s.id);
      if (d) this.paint(d, s);
    }
    this.drawGrid();
    this.drawGuides();
    this.invalidate();
  }

  private build(s: Shape): Drawn {
    const g = s.geometry();
    // corners are not shared, so faces are flat-shaded
    const flat = new Float32Array(g.triangles.length * 3);
    for (let i = 0; i < g.triangles.length; i++) for (let k = 0; k < 3; k++) flat[i * 3 + k] = g.positions[g.triangles[i]! * 3 + k]!;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(flat, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      // both sides: an open mesh must show its holes, not vanish
      new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    );
    mesh.name = s.id;
    this.scene.add(mesh);
    let outline: Drawn['outline'] = null;
    if (g.lines) {
      const lines = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from(g.lines), 3));
      outline = new THREE.LineSegments(lines, new THREE.LineBasicMaterial());
    } else if (s.edges) {
      outline = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 20), new THREE.LineBasicMaterial());
    }
    if (outline) this.scene.add(outline);
    return { source: s.source, mesh, outline, backdrop: !!s.backdrop, isFar: !!s.isFar };
  }

  private paint(d: Drawn, s: Shape): void {
    const m = d.mesh.material;
    m.color.copy(this.colour(s.selected ? '--draw-select' : s.color));
    const opacity = s.selected ? Math.max(0.75, s.opacity ?? 1) : (s.opacity ?? 1);
    m.opacity = opacity;
    if (m.transparent !== opacity < 1) {
      m.transparent = opacity < 1;
      m.needsUpdate = true;
    }
    m.depthWrite = opacity >= 1;
    // solids, their outlines, then what can be seen through: outlines must not show over the roofing
    // and of these the denser first, or insulation would show on top of the roofing over it
    d.mesh.renderOrder = opacity < 1 ? 3 - opacity : 0;
    if (d.outline) d.outline.renderOrder = opacity < 1 ? 3 : 1;
    if (d.outline) {
      d.outline.material.color.copy(m.color).lerp(this.colour('--foreground'), 0.55);
      d.outline.material.transparent = true;
      d.outline.material.opacity = opacity < 1 ? 0.5 : 0.8;
    }
  }

  private objects(id: string): (THREE.Mesh | THREE.LineSegments)[] {
    const d = this.drawn.get(id);
    return d ? [d.mesh, ...(d.outline ? [d.outline] : [])] : [];
  }

  private drop(id: string, d: Drawn): void {
    for (const o of [d.mesh, d.outline]) {
      if (!o) continue;
      this.scene.remove(o);
      o.geometry.dispose();
      o.material.dispose();
    }
    this.drawn.delete(id);
  }

  private drawGuides(): void {
    clear(this.guideLayer);
    for (const l of this.guides) this.guideLayer.add(this.line([l.from, l.to], this.colour(l.color), 1, true));
    if (this.marker) {
      const dot = new THREE.Points(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(this.marker.x, this.marker.y, this.marker.z)]),
        new THREE.PointsMaterial({
          size: 11,
          sizeAttenuation: false,
          color: this.colour('--draw-select'),
          depthTest: false,
          transparent: true,
        }),
      );
      dot.renderOrder = 11;
      this.guideLayer.add(dot);
    }
  }

  private drawGrid(): void {
    clear(this.gridLayer);
    const g = this.grid;
    if (!g) return;
    const points: Point3[] = [];
    const nx = Math.round((g.max.x - g.min.x) / g.step);
    const ny = Math.round((g.max.y - g.min.y) / g.step);
    for (let i = 0; i <= nx; i++) {
      const x = g.min.x + i * g.step;
      points.push({ x, y: g.min.y, z: g.level }, { x, y: g.max.y, z: g.level });
    }
    for (let i = 0; i <= ny; i++) {
      const y = g.min.y + i * g.step;
      points.push({ x: g.min.x, y, z: g.level }, { x: g.max.x, y, z: g.level });
    }
    this.gridLayer.add(this.line(points, this.colour('--muted-foreground'), 0.25, false));
    // which way is which: X red, Y green, Z blue
    const arm = g.step * 2;
    const o = { x: Math.max(g.min.x, Math.min(0, g.max.x)), y: Math.max(g.min.y, Math.min(0, g.max.y)), z: g.level };
    this.gridLayer.add(
      this.line([o, { ...o, x: o.x + arm }], this.colour(AXIS_COLOURS.x), 1, false),
      this.line([o, { ...o, y: o.y + arm }], this.colour(AXIS_COLOURS.y), 1, false),
      this.line([o, { ...o, z: o.z + arm }], this.colour(AXIS_COLOURS.z), 1, false),
    );
  }

  private line(points: readonly Point3[], color: THREE.Color, opacity: number, onTop: boolean): THREE.LineSegments {
    const l = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(p.x, p.y, p.z))),
      new THREE.LineBasicMaterial({ color, opacity, transparent: opacity < 1 || onTop, depthTest: !onTop }),
    );
    if (onTop) l.renderOrder = 10;
    return l;
  }

  /** A CSS colour as the browser resolves it (three.js cannot read `oklch`). */
  private colour(css: string): THREE.Color {
    let c = this.colours.get(css);
    if (!c) {
      const value = css.startsWith('--') ? getComputedStyle(document.documentElement).getPropertyValue(css) : css;
      const pixel = document.createElement('canvas');
      pixel.width = pixel.height = 1;
      const g = pixel.getContext('2d', { willReadFrequently: true });
      if (g) {
        g.fillStyle = value;
        g.fillRect(0, 0, 1, 1);
      }
      const [r, gr, b] = g ? g.getImageData(0, 0, 1, 1).data : [128, 128, 128];
      c = new THREE.Color().setRGB(r! / 255, gr! / 255, b! / 255, THREE.SRGBColorSpace);
      this.colours.set(css, c);
    }
    return c;
  }

  /** `all`: with what the shapes stand on and what reaches far out. */
  private bounds(all = false): THREE.Box3 {
    const box = new THREE.Box3();
    const drawn = [...this.drawn.values()];
    const shapes = all ? drawn : drawn.filter((d) => !d.backdrop && !d.isFar);
    for (const d of shapes.length ? shapes : drawn) {
      d.mesh.geometry.computeBoundingBox();
      box.union(d.mesh.geometry.boundingBox!);
    }
    if (box.isEmpty() && this.grid)
      box.set(
        new THREE.Vector3(this.grid.min.x, this.grid.min.y, this.grid.level),
        new THREE.Vector3(this.grid.max.x, this.grid.max.y, this.grid.level),
      );
    if (box.isEmpty()) box.set(new THREE.Vector3(-1000, -1000, 0), new THREE.Vector3(1000, 1000, 0));
    return box;
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // setSize clears the canvas: draw now, not a frame later, or it flashes
    this.render();
  }

  // ---- pointer: a tap picks, a drag moves what was grabbed or else the view ----

  private aim(clientX: number, clientY: number): void {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(
      new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2),
      this.camera,
    );
  }

  private readonly down = (e: PointerEvent) => {
    this.pointers.add(e.pointerId);
    // a second finger means the view is being moved
    this.letGo();
    if (this.pointers.size !== 1 || (e.button !== 0 && e.button !== 2)) return;
    const menu = e.button === 2 || (IS_MAC && e.ctrlKey);
    const at = tap(e);
    const grabbed = !menu && (this.onGrab?.(at) ?? false);
    this.press = { x: e.clientX, y: e.clientY, moved: false, grabbed, menu };
    if (at.touch)
      this.holding = window.setTimeout(() => {
        this.letGo();
        this.onMenu?.(at);
      }, HOLD_MS);
    if (!grabbed) return;
    this.controls.enableRotate = false;
    this.controls.enablePan = e.pointerType !== 'mouse'; // Shift would pan; two fingers still may
  };

  private readonly move = (e: PointerEvent) => {
    if (this.press && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > TAP_PIXELS) {
      this.press.moved = true;
      clearTimeout(this.holding);
    }
    if (this.press?.grabbed && this.press.moved) this.onDrag?.(tap(e));
    if (e.pointerType === 'mouse' && !e.buttons) this.onHover?.(tap(e));
  };

  private readonly up = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    const press = this.press;
    if (press?.grabbed && press.moved) this.onDrop?.(tap(e));
    this.press = null;
    this.letGo();
    if (!press || press.moved) return;
    if (press.menu) this.onMenu?.(tap(e));
    else this.onTap?.(tap(e));
  };

  private readonly cancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    this.letGo();
  };

  /** Back to turning the view; a drag still under way is called off. */
  private letGo(): void {
    clearTimeout(this.holding);
    if (this.press?.grabbed && this.press.moved) this.onDrop?.(null);
    this.press = null;
    this.controls.enableRotate = this.controls.enablePan = true;
  }

  private readonly leave = () => this.onHover?.(null);
}

/** Red, green, blue for X, Y, Z, as every 3D program has them; readable on both themes. */
export const AXIS_COLOURS = { x: 'oklch(0.63 0.2 27)', y: 'oklch(0.62 0.16 145)', z: 'oklch(0.6 0.17 255)' } as const;

const tap = (e: PointerEvent): TapEvent => ({
  clientX: e.clientX,
  clientY: e.clientY,
  additive: e.shiftKey || e.ctrlKey || e.metaKey,
  touch: e.pointerType !== 'mouse',
});

const plain = (v: THREE.Vector3): Point3 => ({ x: v.x, y: v.y, z: v.z });

function clear(group: THREE.Group): void {
  for (const o of [...group.children]) {
    group.remove(o);
    const drawn = o as THREE.LineSegments;
    drawn.geometry.dispose();
    (drawn.material as THREE.Material).dispose();
  }
}
