export const art={
 sun:'<circle cx="12" cy="12" r="4.8"/><path d="M12 1.6v2.7M12 19.7v2.7M1.6 12h2.7m15.4 0h2.7M4.65 4.65l1.9 1.9m10.9 10.9 1.9 1.9M4.65 19.35l1.9-1.9m10.9-10.9 1.9-1.9"/>',
 moon:'<path d="M11 2.6A9.47 9.47 0 1 0 21.4 14.1 8.2 8.2 0 0 1 11 2.6zM17.3 3.1v5m-2.5-2.5h5M21 9.8v.2"/>',
 dawn:'<path d="M2 16h20M5 19h8m2 0h4M6 16a6 6 0 0 1 12 0M12 3v3M4 7l1.9 1.9M20 7l-1.9 1.9"/>',
 cloudy:'<path d="M6 19a4.8 4.8 0 0 1-.7-9.54 6.9 6.9 0 0 1 13.17 1.79A3.91 3.91 0 0 1 18 19zM5.4 9.6q1.9-.36 3.04.63"/>',
 rain:'<path d="M6 14a4.12 4.12 0 0 1-.48-8.2 6.72 6.72 0 0 1 12.56 1.43A3.42 3.42 0 0 1 18 14zM8 16.6l-1.9 4M13 16.6l-2.42 5.1M18 16.6l-1.6 3.3"/>',
 snow:'<path d="M12 1.8v20.4M3.16 6.9l17.68 10.2M3.16 17.1 20.84 6.9M9 3.7l3 2.9 3-2.9m-6 16.6 3-2.9 3 2.9M3.6 10.4l3.75-1.1-1-3.8m14.05 8.1-3.75 1.1 1 3.8m-14.05-4.9 3.75 1.1-1 3.8M20.4 10.4l-3.75-1.1 1-3.8"/>',
 video:'<rect x="2.3" y="5.2" width="13.2" height="13.6" rx="2.7"/><path d="M15.5 9.9l6-3.5v11.2l-6-3.5z"/><circle cx="6.6" cy="9.5" r="1.3" stroke="none" fill="currentColor"/>',
 stop:'<rect x="5.7" y="5.7" width="12.6" height="12.6" rx="2" stroke="none" fill="currentColor"/>',
 map:'<path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16"/>',
 camera:'<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/><path d="M18 10h.1"/>',
 sound:'<path d="M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14"/>',
 mute:'<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6"/>',
 gear:'<circle cx="12" cy="12" r="3.1"/><path d="M10 2h4l.75 2.8 2.5 1.45 2.8-.75 2 3.5-2 2v2l2 2-2 3.5-2.8-.75-2.5 1.45L14 22h-4l-.75-2.8-2.5-1.45-2.8.75-2-3.5 2-2v-2l-2-2 2-3.5 2.8.75 2.5-1.45z"/>',
 alt:'<path d="M2 19L12 4l10 15H2zm6-9 4 3 4-3"/>',
 mouse:'<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
 play:'<path d="M5 3v18l15-9z" fill="currentColor" stroke-width=".7"/>',
 blade:'<g stroke-width=".65"><path fill="currentColor" d="M21.7 2.3 19 8 9.1 16.9l-2-2L16 5z"/><path stroke="#23768a" d="m8.4 15.6 11.5-11.5"/><path d="M3 21 8 16M5 12q2 5 7 7M3 11q-.2 3 3 5l2 2q2 3 5 3M4 19l1 1m2-2-1-1" stroke-width=".94"/><path d="M2 15Q5 3 15 3M9 23q10 .4 13-13"/></g>',
 light:'<path fill="currentColor" stroke-width=".5" d="M2 18Q9 4 19 5L11 13l9-5Q10 18 2 18M3 22l16-10Q12 20 3 22M2 14Q6 4 16 2Q9 5 2 14"/><path d="m18 4h5m-2.5-2.5v5" stroke-width=".8"/>'
}
export const icon=key=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+art[key]+'</svg>'
