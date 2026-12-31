import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef } from 'react';
import {useNei3DSource} from '../services/atlas/Nei3DSourceProvider';
import {request} from '../services/api/client';
import {nei3dEndpoint} from '../services/atlas/nei3dLookup';
import {appEntryPath} from '../config/runtime';

type MiniEntry={face:string;row:number;col:number;key:number};
type MiniOverlay={update:(entries:MiniEntry[])=>void;refresh:()=>void;dispose:()=>void};

export interface CubePreviewFace { id: string; label: string; color: string }
interface Rotation { x: number; y: number }
export interface Cube3DPreviewProps {
  faces: readonly CubePreviewFace[];
  matrices: readonly ({ raw: string | null }[][])[];
  activeFace: number;
  readOnly?: boolean;
  onSelectFace: (index: number) => void;
  renderFaceGrid: (index: number) => ReactNode;
}

export const FACE_ROTATIONS: readonly Rotation[] = [
  { x: -18, y: -24 }, { x: -18, y: 180 }, { x: -18, y: 90 },
  { x: -18, y: -90 }, { x: -90, y: 0 }, { x: 90, y: 0 },
];
const clampTilt = (x: number) => Math.max(-90, Math.min(90, x));
export function closestCubeFace(rotation: Rotation): number {
  const a = rotation.x * Math.PI / 180, b = rotation.y * Math.PI / 180;
  const z = Math.cos(a) * Math.cos(b), side = Math.cos(a) * Math.sin(b), vertical = Math.sin(a);
  const scores = [z, -z, side, -side, -vertical, vertical];
  return scores.indexOf(Math.max(...scores));
}
const filledCount = (matrix: { raw: string | null }[][]) => matrix.reduce((sum, row) => sum + row.filter(cell => Boolean(cell?.raw?.trim() && cell.raw.trim() !== 'null')).length, 0);
// The mobile workspace itself is a dialog. Only controls/popovers inside
// this scene should opt out of rotation; ancestor dialogs must not disable it.
function interactiveControl(target: EventTarget | null, scene: HTMLElement): boolean {
  if (!(target instanceof Element) || !scene.contains(target)) return true;
  const control = target.closest('button,input,select,textarea,[role="dialog"]');
  return control !== null && scene.contains(control);
}

/** Actual recipe grids are placed on the six CSS faces. Rotation touches only
 * the compositor transform; React and item resolution are off the pointer path. */
export function Cube3DPreview({ faces, matrices, activeFace, onSelectFace, renderFaceGrid, readOnly = false }: Cube3DPreviewProps) {
  const object = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const rotation = useRef<Rotation>(FACE_ROTATIONS[activeFace] ?? FACE_ROTATIONS[0]);
  const pointer = useRef<{ id: number; x: number; y: number; start: Rotation; moved: boolean } | null>(null);
  const frame = useRef<number | null>(null);
  const removeGestureListeners = useRef<(() => void) | null>(null);
  const suppressClick = useRef(false);
  const skipSnap = useRef<number | null>(null);
  const {lookup}=useNei3DSource();
  const overlay=useRef<MiniOverlay|null>(null);
  const entries:MiniEntry[]=lookup?faces.flatMap((face,index)=>(matrices[index]??[]).flatMap((row,r)=>row.flatMap((cell,c)=>{
    const key=cell?.raw?lookup.modelKey(cell.raw):null;
    return key==null?[]:[{face:face.id,row:r,col:c,key}];
  }))):[];
  const entrySignature=JSON.stringify(entries);
  const latestEntries=useRef(entries);latestEntries.current=entries;
  const hasModels=entries.length>0;
  useEffect(()=>{overlay.current?.update(latestEntries.current)},[entrySignature]);
  useEffect(()=>{
    const container=scene.current,cube=object.current;
    if(!container||!cube||!lookup||!hasModels||typeof IntersectionObserver==='undefined')return;
    const {serverId,version,access}=lookup;const endpoint=nei3dEndpoint(access);let generation=0,stopped=false,visible=false;
    const unmount=()=>{overlay.current?.dispose();overlay.current=null};
    const start=async()=>{
      const attempt=++generation;
      try{
        const path=appEntryPath()+'nei3d-viewer/cube-overlay.js';
        const module=await import(/* @vite-ignore */ path);
        if(stopped||!visible||attempt!==generation)return;
        const instance:MiniOverlay=module.mountCubeOverlay(container,cube,{base:endpoint+'/files/',server:serverId,version},(key:number,signal:AbortSignal)=>request(endpoint+'/items/'+key+'?version='+encodeURIComponent(version),{headers:{'X-Server-Id':serverId},signal,cache:access==='active'?'default':'no-store'}));
        if(stopped||!visible||attempt!==generation){instance.dispose();return}
        overlay.current=instance;instance.update(latestEntries.current);
      }catch{if(attempt===generation)unmount() /* legacy sprites remain visible without WebGL */}
    };
    const observer=new IntersectionObserver(records=>{const next=records.some(record=>record.isIntersecting);if(next===visible)return;visible=next;if(next)void start();else{generation++;unmount()}},{threshold:0});
    observer.observe(container);
    return()=>{stopped=true;generation++;observer.disconnect();unmount()};
  },[lookup?.serverId,lookup?.version,lookup?.access,hasModels]);


  function paint() {
    object.current?.style.setProperty('--cube-rotation-x', `${rotation.current.x}deg`);
    object.current?.style.setProperty('--cube-rotation-y', `${rotation.current.y}deg`);
    overlay.current?.refresh();
  }
  function flush() { if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; paint(); }
  function schedulePaint() {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => { frame.current = null; paint(); });
  }
  function reportFace(index: number) {
    if (index === activeFace) return;
    skipSnap.current = index;
    onSelectFace(index);
  }
  useEffect(() => {
    if (skipSnap.current === activeFace) { skipSnap.current = null; return; }
    skipSnap.current = null;
    const target = FACE_ROTATIONS[activeFace] ?? FACE_ROTATIONS[0];
    // Choose the closest equivalent turn to avoid spinning several revolutions
    // when the user explicitly selects a side after dragging freely.
    const y = target.y + Math.round((rotation.current.y - target.y) / 360) * 360;
    rotation.current = { x: target.x, y };
    flush();
  }, [activeFace]);
  useEffect(() => () => {
    removeGestureListeners.current?.();
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current) return;
    suppressClick.current = false;
    if (interactiveControl(event.target, event.currentTarget) || (event.button !== 0 && event.pointerType !== 'touch')) return;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: { ...rotation.current }, moved: false };
    // Touch starts with implicit capture on the actual item/cell. Moving that
    // capture to the scene can emit a bubbling lostpointercapture from the cell
    // (especially Android Chrome). Never treat that event as finger-up. Capture
    // window events for the whole gesture, even if a rotating face leaves the finger.
    const id = event.pointerId;
    const move = (native: globalThis.PointerEvent) => {
      const start = pointer.current;
      if (!start || start.id !== native.pointerId) return;
      const dx = native.clientX - start.x, dy = native.clientY - start.y;
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      if (!start.moved && Math.hypot(dx, dy) < 5) return;
      if (!start.moved) {
        start.moved = true;
        suppressClick.current = true;
        scene.current?.setAttribute('data-dragging', 'true');
        // Mouse has no implicit capture; it can safely capture on the scene.
        // Touch keeps its original implicit capture until actual pointerup/cancel.
        if (native.pointerType === 'mouse') {
          try { scene.current?.setPointerCapture?.(id); } catch { /* window tracking still works */ }
        }
      }
      if (native.cancelable) native.preventDefault();
      rotation.current = { x: clampTilt(start.start.x - dy * 0.95), y: start.start.y + dx * 1.15 };
      schedulePaint();
    };
    const finish = (native?: globalThis.PointerEvent) => {
      const start = pointer.current;
      if (!start || (native && native.pointerId !== id)) return;
      if (native?.type === 'pointerup' && start.moved) move(native);
      pointer.current = null;
      removeGestureListeners.current?.();
      if (start.moved) {
        flush();
        scene.current?.removeAttribute('data-dragging');
        reportFace(closestCubeFace(rotation.current));
      }
      if (scene.current?.hasPointerCapture?.(id)) {
        try { scene.current.releasePointerCapture(id); } catch { /* already released */ }
      }
    };
    const blur = () => finish();
    removeGestureListeners.current = () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      window.removeEventListener('blur', blur);
      removeGestureListeners.current = null;
    };
    window.addEventListener('pointermove', move, {capture: true, passive: false});
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
    window.addEventListener('blur', blur);
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (interactiveControl(event.target, event.currentTarget)) return;
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Home') rotation.current = { ...FACE_ROTATIONS[0] };
      else {
        const step = event.shiftKey ? 30 : 15;
        rotation.current = { x: clampTilt(rotation.current.x + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0)), y: rotation.current.y + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0) };
      }
      flush(); reportFace(closestCubeFace(rotation.current));
    }
  }
  return <section className="cube-3d-preview" aria-label="3D-просмотр граней гиперкуба">
    <div className="cube-3d-current" aria-live="polite">Текущая грань: <strong className={`cube-current-label cube-face-${faces[activeFace]?.color ?? 'yellow'}`}>{faces[activeFace]?.label ?? 'Перед'}</strong> · {filledCount(matrices[activeFace] ?? [])}/9</div>
    <div ref={scene} className="cube-3d-scene" tabIndex={0} role="group" aria-label="Поворот 3D-куба" onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onClickCapture={e => { if (suppressClick.current && e.detail !== 0) { e.preventDefault(); e.stopPropagation(); suppressClick.current = false; } }}
      onContextMenuCapture={e => { suppressClick.current = true; if (pointer.current?.moved) { e.preventDefault(); e.stopPropagation(); } }}>
      <div ref={object} className="cube-3d-object" style={{'--cube-rotation-x': `${rotation.current.x}deg`, '--cube-rotation-y': `${rotation.current.y}deg`} as CSSProperties}>
        {faces.map((face, index) => <div key={face.id} role="group" aria-label={`Грань ${face.label}, ${filledCount(matrices[index] ?? [])} из 9 заполнено`}
          className={`cube-face cube-3d-face cube-3d-face-${face.id} cube-face-${face.color} ${index === activeFace ? 'is-selected' : ''}`.trim()}
          data-face={face.id} data-face-color={face.color} data-active={index === activeFace ? 'true' : 'false'}
          onClickCapture={() => reportFace(index)}>
          {renderFaceGrid(index)}
        </div>)}
      </div>
    </div>
    <div className="cube-3d-hint">{readOnly ? 'Перетаскивание или стрелки — поворот' : 'Клик — предмет · зажми ЛКМ и потяни — поворот · удержание на телефоне — настройки'}</div>
  </section>;
}
