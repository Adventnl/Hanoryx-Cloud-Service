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

export function liquid(accent: T.Color, shade: T.Color) {
  return new T.ShaderMaterial({
    uniforms: {
      waves: { value: waves },
      clock: { value: 0 },
      accent: { value: accent.clone().convertLinearToSRGB() },
      shade: { value: shade.clone().convertLinearToSRGB() },
    },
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
      uniform vec3 accent, shade;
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
        vec3 cream=vec3(1.,.984,.96);
        float light=.48+.33*n.y+.16*sin(flow)+.22*band(sin(flow),.49);
        vec3 color=mix(shade,accent,clamp(light,0.,1.));
        // Blend the reflections into the glass without clipping the warm channels.
        float reflection=.42*band(a+.44,.27)+.35*band(a-.48,.25)
          +.53*band(a-.65,.045)+.32*band(b+.72,.14)+.48*band(b-.84,.057);
        float glint=pow(max(dot(r,normalize(vec3(-.48,.6,.7))),0.),64.);
        float stripe=flow*3.5;
        reflection+=.12*band(sin(stripe),.065)*(1.-smoothstep(.05,.3,fwidth(stripe)));
        color=mix(color,cream,min(1.,reflection+glint+rim*.78));
        gl_FragColor=vec4(color,1.);
      }`,
  });
}
