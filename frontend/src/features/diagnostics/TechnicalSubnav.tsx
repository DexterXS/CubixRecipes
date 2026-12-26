import { useRef } from 'react';

/** Compact local navigation; desktop panels remain in their original layout.
 * The active panel is retained in the DOM to preserve form and import state. */
export function TechnicalSubnav<T extends string>({items,active,onSelect,label,alwaysVisible=false}:{items:readonly {id:T;label:string}[];active:T;onSelect:(id:T)=>void;label:string;alwaysVisible?:boolean}) {
  const ref=useRef<HTMLElement>(null);
  function select(id:T) {
    onSelect(id);
    const scroll=ref.current?.closest<HTMLElement>('.debug-content');
    if(scroll) scroll.scrollTop=0;
  }
  return <nav ref={ref} className={`technical-subnav${alwaysVisible?" technical-subnav-always":""}`} aria-label={label}>{items.map(item=><button type="button" key={item.id} aria-pressed={item.id===active} onClick={()=>select(item.id)}>{item.label}</button>)}</nav>;
}
