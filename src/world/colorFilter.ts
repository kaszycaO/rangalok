import Phaser from 'phaser';
import { visibleCircles, type Circle, type Stain, type View } from '../core/zones';

const NODE = 'FilterWorldColor';
const MAX_ZONES = 12;
const MAX_STAINS = 12;

// Runs on the small logical image, so even a big screen costs little. Dithered edges fit the pixel art.
const SHADER = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uMainSampler;
uniform vec2 uSize;
uniform vec2 uScroll;
uniform int uZoneCount;
uniform int uStainCount;
uniform float uZones[${MAX_ZONES * 3}];
uniform float uStains[${MAX_STAINS * 6}];
varying vec2 outTexCoord;

float dither(vec2 p) {
  vec2 q = mod(p, 4.0);
  float a = mod(q.x + q.y * 2.0, 4.0);
  float b = mod(floor(q.x / 2.0) + floor(q.y / 2.0) * 2.0, 4.0);
  return (a * 4.0 + b) / 16.0;
}

void main() {
  vec4 color = texture2D(uMainSampler, outTexCoord);
  vec2 world = floor(vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uSize) + uScroll;
  float edge = dither(world);
  float grey = 0.0;
  for (int i = 0; i < ${MAX_ZONES}; i++) {
    if (i >= uZoneCount) break;
    vec3 zone = vec3(uZones[i * 3], uZones[i * 3 + 1], uZones[i * 3 + 2]);
    if (distance(world, zone.xy) < zone.z * (0.78 + 0.22 * edge)) grey = 1.0;
  }
  vec3 paint = vec3(0.0);
  float painted = 0.0;
  for (int i = 0; i < ${MAX_STAINS}; i++) {
    if (i >= uStainCount) break;
    vec3 stain = vec3(uStains[i * 6], uStains[i * 6 + 1], uStains[i * 6 + 2]);
    vec2 offset = world - stain.xy;
    float angle = atan(offset.y, offset.x + 0.001);
    float wave = 0.82 + 0.1 * sin(angle * 5.0 + stain.x) + 0.08 * sin(angle * 9.0 + stain.y);
    float reach = length(offset) / max(stain.z * wave, 1.0);
    if (reach < 0.8 + 0.2 * edge) {
      grey = 0.0;
      painted = 1.0;
      paint = vec3(uStains[i * 6 + 3], uStains[i * 6 + 4], uStains[i * 6 + 5]);
    }
  }
  float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  color.rgb = mix(color.rgb, vec3(luma), grey);
  // Wet paint: stronger colour with a hint of the pigment.
  color.rgb = mix(color.rgb, mix(vec3(luma), color.rgb, 1.2) * 0.72 + paint * 0.28, painted);
  gl_FragColor = clamp(color, 0.0, 1.0);
}
`;

class WorldColorNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
    super(NODE, manager, undefined, SHADER);
  }

  override setupUniforms(controller: WorldColorFilter): void {
    const { programManager } = this;
    const { view, zones, stains } = controller;
    programManager.setUniform('uSize', [view.width, view.height]);
    programManager.setUniform('uScroll', [view.x, view.y]);
    programManager.setUniform('uZoneCount', zones.length);
    programManager.setUniform('uStainCount', stains.length);
    const zoneData = new Float32Array(MAX_ZONES * 3);
    zones.forEach(({ x, y, radius }, index) => zoneData.set([x, y, radius], index * 3));
    const stainData = new Float32Array(MAX_STAINS * 6);
    stains.forEach(({ x, y, radius, color }, index) => {
      stainData.set([x, y, radius, (color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255], index * 6);
    });
    programManager.setUniform('uZones[0]', zoneData);
    programManager.setUniform('uStains[0]', stainData);
  }
}

/** Greys the world around vampires and paints it where their pigment has burst. */
export class WorldColorFilter extends Phaser.Filters.Controller {
  view: View = { x: 0, y: 0, width: 1, height: 1 };
  zones: Circle[] = [];
  stains: Stain[] = [];

  /** Without WebGL there is nothing to add the filter to. */
  static add(camera: Phaser.Cameras.Scene2D.Camera): WorldColorFilter | null {
    const { renderer } = camera.scene.sys;
    if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return null;
    const { renderNodes } = renderer;
    if (!renderNodes.hasNode(NODE)) renderNodes.addNodeConstructor(NODE, WorldColorNode);
    const filter = new WorldColorFilter(camera, NODE);
    camera.filters.internal.add(filter);
    return filter;
  }

  update(view: View, zones: readonly Circle[], stains: readonly Stain[]): void {
    this.view = view;
    this.zones = visibleCircles(zones, view, MAX_ZONES);
    this.stains = visibleCircles(stains, view, MAX_STAINS);
    // Nothing to change means no extra pass.
    this.setActive(this.zones.length + this.stains.length > 0);
  }
}
