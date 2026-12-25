// The light on a bike and a pickup: the same physical light as three's own (a sun, a lamp, the sky's glow
// and its reflection, lacquer over the lot), written out once for just that. Three's version
// can do far more and works most of it out twice over; bikes close to the camera cover a big
// part of the picture, so this is where a leaner one pays.
import * as THREE from 'three';

const LIGHT = `
  vec3 geometryViewDir = normalize(vViewPosition);
  vec3 bend = max(abs(dFdx(nonPerturbedNormal)), abs(dFdy(nonPerturbedNormal)));
  float curve = max(max(bend.x, bend.y), bend.z);
  float rough = min(max(roughnessFactor, 0.045) + curve, 1.0), a2 = rough * rough * rough * rough;
  float nv = clamp(dot(normal, geometryViewDir), 0.0, 1.0);
  #ifdef USE_CLEARCOAT
    float coatRough = min(max(clearcoatRoughness, 0.045) + curve, 1.0), c2 = coatRough * coatRough * coatRough * coatRough;
    float coat = LACQUER, cv = clamp(dot(nonPerturbedNormal, geometryViewDir), 0.0, 1.0);
    vec3 gloss = vec3(0.0);
  #endif
  vec3 matt = diffuseColor.rgb * (1.0 - metalnessFactor), shine = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
  vec3 lit = vec3(0.0), glint = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      {
        vec3 l = directionalLights[i].direction, h = normalize(l + geometryViewDir);
        float nl = clamp(dot(normal, l), 0.0, 1.0), nh = clamp(dot(normal, h), 0.0, 1.0), f = 1.0 - clamp(dot(geometryViewDir, h), 0.0, 1.0), f2 = f * f;
        f = f2 * f2 * f;
        vec3 power = directionalLights[i].color * nl;
        // How wide the highlight is spread, and what the roughness hides of it.
        float d = nh * nh * (a2 - 1.0) + 1.0, spread = a2 / (d * d), hidden = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-4);
        lit += power * (0.96 - 0.96 * f);
        glint += power * (shine + (1.0 - shine) * f) * (spread * hidden);
        #ifdef USE_CLEARCOAT
        if (coat > 0.0) {
          nl = clamp(dot(nonPerturbedNormal, l), 0.0, 1.0); nh = clamp(dot(nonPerturbedNormal, h), 0.0, 1.0);
          d = nh * nh * (c2 - 1.0) + 1.0;
          gloss += directionalLights[i].color * (nl * (0.04 + 0.96 * f) * c2 / (d * d) * 0.5 / max(nl * sqrt(c2 + (1.0 - c2) * cv * cv) + cv * sqrt(c2 + (1.0 - c2) * nl * nl), 1e-4));
        }
        #endif
      }
    }
    #pragma unroll_loop_end
  #endif
  // The sky's glow from all round, and its reflection, blurred by the roughness.
  vec2 fab = texture2D(dfgLUT, vec2(rough, nv)).rg;
  vec3 back = shine * fab.x + fab.y;
  float shown = fab.x + fab.y;
  vec3 more = 1.0 + shine * (1.0 / shown - 1.0); // light that bounces about in the roughness first
  vec3 seen = vec3(0.0);
  #ifdef USE_ENVMAP
    // The blur goes by the surface and leaves out its pattern: a lookup whose blur jumps
    // from pixel to pixel costs twice as much.
    seen = getIBLRadiance(geometryViewDir, normal, min(1.0, HOW_ROUGH + curve));
  #endif
  vec3 outward = matt * (lit + vAround * (1.0 - 0.04 * fab.x - fab.y)) * RECIPROCAL_PI + glint * more * RECIPROCAL_PI + seen * back * more;
  #ifdef USE_CLEARCOAT
  if (coat > 0.0) {
    float f = 1.0 - cv, f2 = f * f;
    f = f2 * f2 * f;
    gloss *= RECIPROCAL_PI;
    #ifdef USE_ENVMAP
      vec2 thin = texture2D(dfgLUT, vec2(coatRough, cv)).rg;
      gloss += getIBLRadiance(geometryViewDir, nonPerturbedNormal, coatRough) * (0.04 * thin.x + thin.y);
    #endif
    outward = outward * (1.0 - coat * (0.04 + 0.96 * f)) + gloss * coat;
  }
  #endif
  vec3 outgoingLight = outward + totalEmissiveRadiance;
`;

// The sky's glow from all round changes so slowly over a shape that its corners will do.
const AROUND = `
  vAround = vec3(0.0);
  vec3 facing = normalize(transformedNormal);
  #if NUM_HEMI_LIGHTS > 0
    vAround += getHemisphereLightIrradiance(hemisphereLights[0], facing);
  #endif
  #ifdef USE_ENVMAP
    vAround += textureLod(envMap, envMapRotation * (facing * mat3(viewMatrix)), 99.0).rgb * envMapIntensity * PI;
  #endif
`;

// Puts it in the shader of a MeshPhysicalMaterial, or a MeshStandardMaterial, in place of
// three's. `coat` says how much lacquer there is and `blur` how rough the surface is, both
// in the shader's own words.
export function leanLight(shader, { coat = 'clearcoat', blur = 'roughnessFactor' } = {}) {
  const { fragmentShader: f, vertexShader: v } = shader;
  const from = f.indexOf('#include <lights_physical_fragment>'), to = f.indexOf('#include <opaque_fragment>');
  if (from < 0 || to < from || !v.includes('#include <fog_vertex>')) throw new Error('three has changed its physical material');
  shader.fragmentShader = `varying vec3 vAround;\n${f.slice(0, from)}${LIGHT.replace('LACQUER', coat).replace('HOW_ROUGH', blur)}${f.slice(to)}`;
  shader.vertexShader = v
    .replace('#include <common>', `#include <common>
      varying vec3 vAround;
      #ifdef USE_ENVMAP
        uniform samplerCube envMap;
        uniform mat3 envMapRotation;
        uniform float envMapIntensity;
      #endif
      #include <lights_pars_begin>`)
    .replace('#include <fog_vertex>', `#include <fog_vertex>\n${AROUND}`);
}
