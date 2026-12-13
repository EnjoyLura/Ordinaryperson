// All ground rings use the same anti-diagonal split. A new ring begins
// 64 cells from the camera. Finish the height morph before the rim is
// stitched to the next coarser level at 128 cells.
export const groundLOD=/*glsl*/`
float terrainSample(vec2 p) {
  return textureLod(relief,(p+4610.)/9216.,0.).r;
}
float gridDistance(vec2 p,vec2 eye){
  vec2 d=abs(p-eye);
  return max(d.x,d.y);
}
float ringWeight(float cell){
  return smoothstep(93.,119.,cell);
}
// Each fine vertex is either a coarse vertex or a midpoint on one of
// three coarse edges. Interpolate height in place, so camera motion never
// moves the actual peaks and valleys sideways.
float terrainNode(vec2 p,float spacing,vec2 eye){
  float fine=terrainSample(p);
  float r=gridDistance(p,eye)/spacing;
  if(r<=93.)return fine;
  vec2 edge=mod(round(p/spacing),2.)*vec2(spacing,-spacing);
  float outer=.5*(terrainSample(p-edge)+terrainSample(p+edge));
  return mix(fine,outer,ringWeight(r));
}
float terrainFace(vec2 p,float spacing){
  vec2 f=fract(p/spacing);
  float flip=step(1.,f.x+f.y);
  vec2 o=(floor(p/spacing)+flip)*spacing;
  vec2 e=vec2(spacing*(1.-2.*flip),0.);
  vec2 w=abs(f-flip);
  return terrainSample(o)*(1.-w.x-w.y)+terrainSample(o+e)*w.x+terrainSample(o+e.yx)*w.y;
}
float terrainAnchor(vec2 p,vec2 eye){
  float r=gridDistance(p,eye);
  if(r<=155.)return 0.;
  // The finest dynamically selected centre grid is at most four metres.
  // Shorter spacings all lie inside a single source height texel.
  float g=r<476.?4.:r<952.?8.:r<1904.?16.:r<3808.?32.:64.;
  float t=ringWeight(r/g);
  float surface=terrainFace(p,g);
  if(t>0.)surface=mix(surface,terrainFace(p,2.*g),t);
  return (surface-terrainSample(p))*smoothstep(155.,249.,r);
}
`
