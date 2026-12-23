import { type ComponentProps, useSyncExternalStore } from 'react';
import { RecipeGrid } from './RecipeGrid';
import { CubeGrid } from './CubeGrid';
import './WorkbenchGrid.css';

const query = '(hover: none), (pointer: coarse), (max-width: 1024px)';
function subscribe(listener: () => void) {
  const media = window.matchMedia?.(query);
  media?.addEventListener?.('change', listener);
  return () => media?.removeEventListener?.('change', listener);
}
function compact() { return window.matchMedia?.(query)?.matches ?? false; }

type Props = ComponentProps<typeof RecipeGrid> & {
  /** Compact, read-only 3D cube preview regardless of viewport. */
  cubePreview?: boolean;
  parameter?: number;
  changeParameter?: (n: number) => void;
  rotatable?: boolean;
  changeRotatable?: (value: boolean) => void;
};

export function WorkbenchGrid({cubePreview = false, parameter, changeParameter, rotatable, changeRotatable, ...props}: Props) {
  const mobile = useSyncExternalStore(subscribe, compact, () => false);
  if (props.matrix.length !== 18) return <RecipeGrid {...props} />;
  return <div className="cube-host">
    <CubeGrid {...props} mobile={mobile} compactPreview={cubePreview} cubeParameter={parameter ?? 0}
      onParameter={changeParameter ?? (() => {})} cubeRotatable={rotatable ?? false}
      onRotatable={changeRotatable ?? (() => {})} />
  </div>;
}
