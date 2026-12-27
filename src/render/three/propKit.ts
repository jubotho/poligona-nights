import * as THREE from 'three';
import { makeCanvas } from './util';

/** What the furniture builders of rooms (roomProps.ts, diningProps.ts) share. */

export type { InteriorProp } from '../../data/interiors';
export type PropBuilder = (p: import('../../data/interiors').InteriorProp, rnd: () => number) => THREE.Object3D;

export const GOODS = ['#e63946', '#f1c40f', '#2a9d8f', '#e76f51', '#457b9d', '#8ecae6', '#ffb703', '#6a4c93', '#f4f1de', '#43aa8b', '#d62828', '#fcbf49'];
/** A round thing of radius 1: a fruit, a loaf, scaled to its size. */
export const FRUIT = new THREE.IcosahedronGeometry(1, 1);
export const BOTTLE = new THREE.CylinderGeometry(0.035, 0.035, 1, 10).translate(0, 0.5, 0);
export const glass = new THREE.MeshLambertMaterial({ color: '#dff1ff', transparent: true, opacity: 0.25, depthWrite: false });

export function texture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = makeCanvas(w, h);
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A flat picture facing +Z, `w` × `h` metres, its bottom on y = 0. */
export function picture(t: THREE.Texture, w: number, h: number, lit = false): THREE.Mesh {
  const m = lit ? new THREE.MeshBasicMaterial({ map: t }) : new THREE.MeshLambertMaterial({ map: t });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.position.y = h / 2;
  return mesh;
}
