// 해 질 무렵의 색을 한곳에 모아 둔다. 하늘, 설산, 안개가 같은 식을 써서 경계 없이 이어진다.
import * as THREE from 'three';

// 해는 진행 방향(-z)의 왼쪽 앞에 낮게 걸려 있다
export const SUN_AZIMUTH = THREE.MathUtils.degToRad(50);
// 빛은 조금 더 옆에서, 더 높게: 그림자가 트랙을 가로지르고 뒷모습도 너무 어둡지 않게
const LIGHT_AZ = THREE.MathUtils.degToRad(82), LIGHT_EL = THREE.MathUtils.degToRad(25);
export const LIGHT_DIR = new THREE.Vector3(
  -Math.sin(LIGHT_AZ) * Math.cos(LIGHT_EL), Math.sin(LIGHT_EL), -Math.cos(LIGHT_AZ) * Math.cos(LIGHT_EL),
);

const vec3 = (hex) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`;
};

export const DUSK_GLSL = /* glsl */ `
const vec2 SUN_XZ = vec2(${(-Math.sin(SUN_AZIMUTH)).toFixed(4)}, ${(-Math.cos(SUN_AZIMUTH)).toFixed(4)});
float sunSide(vec3 d){ return dot(normalize(d.xz + 1e-5), SUN_XZ) * .5 + .5; }
vec3 horizonColor(vec3 d){ return mix(${vec3('#f39a9c')}, ${vec3('#ffb070')}, pow(sunSide(d), 3.)); }
vec3 hazeColor(vec3 d){ return mix(${vec3('#c9aee0')}, ${vec3('#f3bfc2')}, pow(sunSide(d), 3.)); }
`;

// three.js 기본 안개는 한 가지 색이라, 보는 방향에 따라 색이 변하도록 바꾼다
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogView;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogView = mvPosition.xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec3 vFogView;
${DUSK_GLSL}
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
float fogT = clamp((length(vFogView) - fogNear) / (fogFar - fogNear), 0., 1.);
vec3 fogDir = (vec4(vFogView, 0.) * viewMatrix).xyz;
gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(hazeColor(fogDir), 1.)).rgb, 1. - (1. - fogT) * (1. - fogT * fogT));
#endif`;

export function createSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      ${DUSK_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        float e = d.y, sun = sunSide(d);
        vec3 c = hazeColor(d);
        c = mix(c, horizonColor(d), smoothstep(-.10, .05, e));
        c = mix(c, ${vec3('#e58fb4')}, smoothstep(.05, .16, e) * .9);
        c = mix(c, ${vec3('#8b77c8')}, smoothstep(.12, .25, e));
        c = mix(c, ${vec3('#3f51a8')}, smoothstep(.20, .36, e));
        c = mix(c, ${vec3('#1b2a6b')}, smoothstep(.32, .62, e));
        vec3 sd = normalize(vec3(SUN_XZ.x, .13, SUN_XZ.y));
        float m = max(dot(d, sd), 0.);
        c += ${vec3('#ff9a4a')} * (.38 * pow(m, 14.) + .5 * pow(m, 90.));
        c = mix(c, ${vec3('#fff0c4')}, smoothstep(.99885, .9992, m));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
        // 그라데이션 줄무늬 방지
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}
