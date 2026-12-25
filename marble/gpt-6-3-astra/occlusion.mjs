import * as T from 'three'
// Use the resolved scene depth to shade nearby contacts. Neighborhoods are
// sampled in view space so a close-up and the wide view use the same scale.
export function occlusion(renderer,scene,camera) {
  if(!renderer.extensions.has('EXT_color_buffer_float'))return null
  const target=new T.WebGLRenderTarget(16,16,{
    type:T.HalfFloatType,samples:Math.min(4,renderer.capabilities.maxSamples),
    depthTexture:new T.DepthTexture(16,16,T.UnsignedIntType)
  })
  const size=new T.Vector2()
  const uniforms={
    image:{value:target.texture},depth:{value:target.depthTexture},
    invP:{value:camera.projectionMatrixInverse},px:{value:new T.Vector2()},
    scale:{value:0}
  }
  const fs=new T.Scene(), ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const material=new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 coord;
    void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
    uniform sampler2D image, depth;
    uniform vec2 px;
    uniform float scale;
    uniform mat4 invP;
    varying vec2 coord;
    vec3 viewPoint(vec2 uv){
      vec4 p=invP*vec4(vec3(uv,textureLod(depth,uv,0.).r)*2.-1.,1.);
      return p.xyz/p.w;
    }
    float shadow(vec3 p) {
      vec3 l=p-viewPoint(coord-vec2(px.x,0.));
      vec3 r=viewPoint(coord+vec2(px.x,0.))-p;
      vec3 b=p-viewPoint(coord-vec2(0.,px.y));
      vec3 t=viewPoint(coord+vec2(0.,px.y))-p;
      vec3 normal=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
      float rad=min(160.,scale/-p.z);
      float phase=6.2831853*fract(52.982*fract(.06711056*gl_FragCoord.x+.00583715*gl_FragCoord.y));
      vec2 dir=vec2(cos(phase),sin(phase));
      float sum=0.;
      for(int i=0;i<24;i++){
        float dist=(float(i)+.75)/24.;
        vec2 uv=coord+floor(dir*(1.6+rad*dist*dist)+.5)*px;
        vec3 delta=viewPoint(uv)-p;
        float d=length(delta);
        float c=max(0.,(dot(normal,delta)-.008)/max(.001,d)-.055);
        sum+=c*max(0.,1.-d*d*.93);
        dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
      }
      return min(.69,sum*.098);
    }
    void main(){
      vec4 col=texture2D(image,coord);
      if(col.a<.0001){gl_FragColor=vec4(0.);return;}
      float ao=0.;
      if(texture2D(depth,coord).r<.99998)ao=shadow(viewPoint(coord));
      gl_FragColor=vec4(max(vec3(0.),col.rgb/col.a),col.a);
      #include <tonemapping_fragment>
      gl_FragColor.rgb*=1.-ao*vec3(1.,.93,.81);
      #include <colorspace_fragment>
      gl_FragColor.rgb*=gl_FragColor.a;
    }`
  })
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material)
  quad.frustumCulled=false;fs.add(quad)
  return ()=>{
    renderer.getDrawingBufferSize(size)
    target.setSize(size.x,size.y)
    uniforms.px.value.set(1/size.x,1/size.y)
    uniforms.scale.value=size.y*camera.projectionMatrix.elements[5]*.365
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    renderer.render(fs,ortho)
  }
}
