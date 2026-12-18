import * as T from "three";

export const radius = 1;

// Evaluate the same radial waves for the surface and its project anchors.
const waves = [
  new T.Vector4(3, 2, -2, 0.046),
  new T.Vector4(-2, 5, 3, 0.033),
  new T.Vector4(4, -3, 6, 0.018),
  new T.Vector4(7, 6, 3, 0.009),
];

export function surface(p: T.Vector3, t: number) {
  return waves.reduce(
    (r, v, i) =>
      r +
      v.w * Math.sin(p.x * v.x + p.y * v.y + p.z * v.z + t * (0.6 + i * 0.23)),
    radius,
  );
}

export function liquid() {
  return new T.ShaderMaterial({
    uniforms: { waves: { value: waves }, clock: { value: 0 } },
    vertexShader: `
      uniform vec4 waves[4];
      uniform float clock;
      varying vec3 viewNormal, eye, local;
      void main(){
        vec3 p = normalize(position);
        float r = 1.;
        vec3 slope = vec3(0.);
        for(int i=0;i<4;i++){
          vec4 wave = waves[i];
          float phase = dot(p,wave.xyz)+clock*(.6+float(i)*.23);
          r += wave.w*sin(phase);
          slope += wave.xyz*wave.w*cos(phase);
        }
        local = p;
        viewNormal = normalMatrix * (p-(slope-p*dot(p,slope))/r);
        vec4 pos = modelViewMatrix*vec4(p*r,1.);
        eye = -pos.xyz;
        gl_Position = projectionMatrix*pos;
      }`,
    fragmentShader: `
      uniform float clock;
      varying vec3 viewNormal, eye, local;
      float band(float x,float width){
        return exp(-pow(abs(x)/width,2.));
      }
      void main(){
        vec3 p=normalize(local), v=normalize(eye), n=normalize(viewNormal);
        vec3 r=reflect(-v,n);
        float rim=pow(1.-clamp(dot(n,v),0.,1.),2.);
        float flow=dot(p,vec3(2.,3.,1.))+sin(p.z*5.+clock*.44)+.5*sin(p.x*6.-clock*.5+p.y*3.);
        float a=r.y+.38*r.x+.23*sin(3.*r.z+clock*.31);
        float b=r.x+.32*r.y-.3*r.z;
        vec3 ice=vec3(.24,.95,1.);
        vec3 blue=vec3(.055,.34,1.);
        vec3 violet=vec3(.49,.32,1.);
        vec3 color=vec3(.008,.035,.103);
        color+=mix(blue,ice,.5+.5*sin(flow))*(.11+.22*(n.y+.5)+.24*band(sin(flow),.49));
        color+=mix(violet,blue,.5+.5*r.x)*band(a+.44,.27)*.74;
        color+=ice*band(a-.48,.25)*.68+vec3(.75,1.,1.)*band(a-.65,.045)*.56;
        color+=mix(ice,violet,.5+.5*r.y)*band(b+.72,.14)*.66;
        color+=ice*band(b-.84,.057)*.56;
        color+=vec3(.75,.91,1.)*pow(max(dot(r,normalize(vec3(-.48,.6,.7))),0.),64.);
        float stripe=flow*3.5;
        color+=ice*band(sin(stripe),.065)*.22*(1.-smoothstep(.05,.3,fwidth(stripe)));
        color+=mix(ice,violet,.5+.5*n.x)*rim*1.24;
        gl_FragColor=vec4(color,1.);
      }`,
  });
}
