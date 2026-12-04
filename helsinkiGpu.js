////////////////////////////////////////////////////////////
// helsinkiGpu.js — shared upkeep for the two Helsinki mesh loaders.
//
// Photos are decoded off the main thread and sized for how far away the
// patch is. Meshes leave the GPU only after the chase scene has taken
// them out, so a dropped patch is never drawn from freed buffers. Mesh
// building shares a per-frame time budget, so a burst of arrivals is
// spread over a few frames instead of freezing one.
////////////////////////////////////////////////////////////

import * as THREE from './lib/three/three.module.min.js';

// Mipmaps keep distant roofs and water from sparkling, and the GPU reads
// far less memory per pixel when the photo is shrunk on screen.
const MIPMAPS = true;

/** Decode a JPEG (URL or blob URL) and fit it inside max×max pixels. */
export async function loadPhoto(src, max) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  try {
    await img.decode();
  } catch (err) {
    // Safari now and then refuses decode() for a photo that loads fine.
    if (!img.complete) {
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });
    }
    if (!img.naturalWidth) throw err;
  }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w <= max && h <= max) return img;
  const scale = max / Math.max(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * OBJ photos want flipY = true, glTF (3D tiles) photos want false.
 * Once the photo is on the GPU the page's own copy is let go: Safari
 * counts decoded images and canvases against the tab, and holding both
 * copies is what got the page reloaded for using too much memory.
 * After a lost context the loaders start over (see resetHelsinki*).
 */
export function photoTexture(image, flipY) {
  const tex = new THREE.Texture(image);
  tex.flipY = flipY;
  tex.generateMipmaps = MIPMAPS;
  tex.minFilter = MIPMAPS ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.onUpdate = releasePhoto;
  tex.needsUpdate = true;
  return tex;
}

function releasePhoto(tex) {
  const img = tex.image;
  if (!img || !img.width) return;
  tex.image = { width: img.width, height: img.height };
}

/** Let the page drop an attribute's array once the GPU has it. Only for arrays no one rebuilds from. */
export function releaseAfterUpload(attribute) {
  attribute.onUpload(dropArray);
  return attribute;
}

function dropArray() {
  this.array = null;
}

/** GPU bytes a photo texture takes. */
export function textureBytes(tex) {
  const img = tex && tex.image;
  if (!img) return 0;
  return img.width * img.height * 4 * (MIPMAPS ? 1.34 : 1);
}

/**
 * Free a mesh now, or, if it is still in the scene, as soon as the chase
 * view removes it. `extra` frees whatever else belongs to it (its photo).
 */
export function retireMesh(mesh, extra) {
  const release = () => {
    mesh.geometry.dispose();
    mesh.material.dispose();
    if (extra) extra();
  };
  if (mesh.parent) {
    mesh.userData.dead = true;
    mesh.userData.release = release;
  } else {
    release();
  }
}

/** Milliseconds of mesh building allowed in one frame. */
export function frameBudget(ms) {
  return { until: performance.now() + ms, more: false };
}

/** True while there is time left. Marks the budget so the caller asks for another frame. */
export function budgetLeft(budget) {
  if (!budget) return true;
  if (performance.now() < budget.until) return true;
  budget.more = true;
  return false;
}
