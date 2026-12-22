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
  parameter?: number;
  changeParameter?: (n: number) => void;
};

export function WorkbenchGrid({parameter, changeParameter, ...props}: Props) {
  const mobile = useSyncExternalStore(subscribe, compact, () => false);
  if (props.matrix.length !== 18) return <RecipeGrid {...props} />;
  return <div className="cube-host">
    <CubeGrid {...props} mobile={mobile} cubeParameter={parameter ?? 20}
      onParameter={changeParameter ?? (() => {})} />
  </div>;
}
