const paths:Record<string,string>={
 crafts:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 machines:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM10 2h4l.7 3 2 .9 2.8-1.6 2 3.4-2.2 2.1v2.4l2.2 2.1-2 3.4-2.8-1.6-2 .9-.7 3h-4l-.7-3-2-.9-2.8 1.6-2-3.4 2.2-2.1v-2.4L2.5 9.7l2-3.4 2.8 1.6 2-.9z',
 itemdb:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
 entities:'M4 13c0-6 4-9 8-9s8 3 8 9v5h-4l-2 2-2-2-2 2-2-2H4zM8 11h.1M16 11h.1',
 bestiary:'M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3zM12 6v16',
 commands:'M3 5h18v14H3zM6 9l4 3-4 3M13 15h5',
 staff:'M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20v-3a7 7 0 0 1 14 0v3M16 5a3 3 0 0 1 0 6M22 20v-3a5 5 0 0 0-4-5',
 nicks:'M3 5h18v14H3zM8 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 16c1-3 5-3 6 0M14 10h4M14 14h4',
 auctions:'M5 5l4-3 7 7-4 4zM11 12l8 8M3 20h12M6 17h6',
 drafts:'M5 2h10l4 4v16H5zM14 2v5h5M8 11h8M8 15h8M8 19h5',
 tasks:'M6 3h12v18H6zM9 8l1 1 2-2M9 13l1 1 2-2M14 8h2M14 13h2M9 18h7',
 folder:'M2 6h7l2 3h11v12H2z',
 technical:'M12 3l2 3 4-1 1 4 3 3-3 2-1 4-4-1-2 3-2-3-4 1-1-4-3-2 3-3 1-4 4 1zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
 catalog:'M3 4h7v16H3zM10 4h7v16h-7zM17 5l4-1 2 15-4 1z',
 server:'M3 3h18v7H3zM3 14h18v7H3zM6 6h.1M6 17h.1M10 6h8M10 17h8',
 prices:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM15 8c-5-3-8 3-3 4s2 7-3 4M12 6v12',
 mcp:'M9 3h6v5h-6zM12 8v5M5 13h14M3 13h4v7H3zM17 13h4v7h-4z',
 image:'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M16 7h.1',
 statistics:'M3 3v18h18M7 17v-6h3v6zM12 17V7h3v10zM17 17V4h3v13z',
 diagnostics:'M2 12h5l3-7 4 14 3-7h5',
 search:'M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM16 16l5 5',
 chevron:'M6 9l6 6 6-6', close:'M6 6l12 12M6 18L18 6', arrow:'M9 6l6 6-6 6',
};
export function NavIcon({name,className=''}:{name:string;className?:string}){
 return <svg className={'workspace-icon '+className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]||paths.folder}/></svg>;
}
