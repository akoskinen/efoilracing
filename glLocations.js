////////////////////////////////////////////////////////////
// glLocations.js — look a shader variable up once, not every frame.
// Safari runs WebGL in another process, and each getUniformLocation or
// getAttribLocation makes the page wait for an answer from it. The ground
// asked about 55 times a frame.
////////////////////////////////////////////////////////////

const uniforms = new WeakMap();
const attributes = new WeakMap();

function remembered(store, program, name, ask) {
  let known = store.get(program);
  if (!known) store.set(program, known = new Map());
  if (!known.has(name)) known.set(name, ask());
  return known.get(name);
}

export function uniformLoc(gl, program, name) {
  return remembered(uniforms, program, name, () => gl.getUniformLocation(program, name));
}

export function attribLoc(gl, program, name) {
  return remembered(attributes, program, name, () => gl.getAttribLocation(program, name));
}
