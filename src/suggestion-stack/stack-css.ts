import { adoptStyleSheet } from '../styles/adopt-style-sheet';

const css = `
.bl-suggestion-deck {
  flex:0 0 auto; position:relative; width:100%; min-width:0;
  --deck-opening:160px; --deck-cover:72px; --deck-gap:16px; --deck-clearance:16px;
  overflow-anchor:none; overflow-wrap:anywhere;
}
.bl-suggestion-deck[data-scroll-owner="embedded"] {
  flex:1 1 0; min-height:0; overflow:auto; overscroll-behavior-y:contain; container-type:size;
}
[data-bloom-suggestion-scroll] { scroll-snap-type:y mandatory; }
.bl-suggestion-home { position:absolute; inset:0 auto auto 0; height:1px; width:1px; pointer-events:none; scroll-snap-align:start; scroll-margin-block-start:var(--deck-home); }
.bl-suggestion-column {
  box-sizing:border-box; width:min(100%,620px); margin-inline:auto;
  --deck-room:calc(100cqh - var(--deck-header) - var(--deck-foot));
  --deck-top:max(6px,calc((var(--deck-room) - var(--deck-size,168px)) / 2));
  padding:calc(var(--deck-top) + var(--deck-header) - var(--deck-home)) 16px 24px;
}
.bl-suggestion-heading { margin:0 0 24px; text-align:center; display:grid; gap:4px; }
.bl-suggestion-heading > * { margin:0; font-size:22px; line-height:28px; font-weight:400; }
.bl-suggestion-heading > p,.bl-suggestion-preview { color:var(--deck-muted); }
.bl-suggestion-deck[data-compact] { --deck-cover:60px; --deck-clearance:8px; }
.bl-suggestion-deck[data-compact] .bl-suggestion-heading { margin-bottom:8px; }
.bl-suggestion-deck[data-compact] .bl-suggestion-heading > * { font-size:18px; line-height:20px; }
/* A stage at least one viewport tall can rest anywhere below the opening snap. */
.bl-suggestion-deck[data-has-items] .bl-suggestion-stage {
  position:relative;
  scroll-snap-align:start; scroll-margin-block:calc(var(--deck-header) + var(--deck-clearance)) calc(24px + var(--deck-foot));
  min-height:calc(var(--deck-room) - var(--deck-clearance) - 24px);
}
/* End must land at the footer even if the last line ends on a fractional pixel. */
.bl-suggestion-deck[data-has-items] .bl-suggestion-stage::after {
  content:""; position:absolute; bottom:0; width:1px; height:1px; pointer-events:none;
  scroll-snap-align:end; scroll-margin-block-end:calc(24px + var(--deck-foot));
}
.bl-suggestion-list { isolation:isolate; display:grid; grid-template-columns:minmax(0,1fr); row-gap:var(--deck-gap); }
.bl-suggestion-item { position:relative; min-width:0; }
.bl-suggestion-item > [data-bloom-surface] { min-height:var(--deck-cover); }
.bl-suggestion-detail { padding:20px; }
.bl-suggestion-title { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.bl-suggestion-title h2 { margin:0; min-width:0; font-size:21px; line-height:1.22; font-weight:600; }
.bl-suggestion-title > span,.bl-suggestion-symbol { white-space:nowrap; flex:none; font-size:12px; }
.bl-suggestion-body { margin:14px 0; font-size:18px; line-height:1.51; }
.bl-suggestion-action { display:grid; }
.bl-suggestion-footer { margin-block-start:var(--deck-gap); }
.bl-suggestion-footer[inert] { visibility:hidden; }
.bl-suggestion-summary {
  display:flex; align-items:center; gap:14px; position:absolute; inset:0 0 auto;
  box-sizing:border-box; width:100%; height:var(--deck-cover); padding:0 16px; border:0;
  border-radius:inherit; background:transparent; color:inherit; font:inherit; text-align:start;
  cursor:pointer;
}
.bl-suggestion-summary:focus-visible { outline:2px solid currentColor; outline-offset:-3px; }
.bl-suggestion-lines { display:grid; gap:3px; min-width:0; font-size:17px; line-height:1.23; }
.bl-suggestion-lines > * { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.bl-suggestion-lines strong { font-weight:600; }
/* Retain the same natural scroll extent when a browser has no scroll-driven animations. */
.bl-suggestion-detail[inert], .bl-suggestion-summary[inert], .bl-suggestion-heading[inert] { visibility:hidden; }
.bl-suggestion-deck:not([data-open]) .bl-suggestion-item:not(:first-child) { visibility:hidden; }
.bl-suggestion-deck:not([data-open]) .bl-suggestion-item > [data-bloom-surface] {
  clip-path:inset(0 0 calc(100% - var(--deck-cover)) 0 round 24px);
}
@supports (animation-timeline:scroll()) and (animation-range:0px 100px) and (grid-template-rows:subgrid) {
  [data-bloom-suggestion-scroll] { scroll-timeline:--bloom-deck block; }
  /* Every item spans through its own row. The opposite translations cancel that
     row's own height, leaving the distance to the front edge of the stack. */
  .bl-suggestion-list > .bl-suggestion-item {
    grid-column:1; grid-row:1 / var(--deck-row-end); display:grid; grid-template-rows:subgrid;
    pointer-events:none; animation-name:bl-deck-track;
    transform:translateY(calc(-100% + var(--deck-depth) * 6px));
  }
  .bl-suggestion-list > .bl-suggestion-item:nth-child(n+4) {
    animation-name:bl-deck-track,bl-deck-tail;
  }
  .bl-suggestion-item > [data-bloom-surface] {
    grid-row:-2 / -1; pointer-events:auto; animation-name:bl-deck-surface;
    transform:translateY(100%) scaleX(calc(1 - var(--deck-depth)*.035));
  }
  .bl-suggestion-item:not(:first-child) > [data-bloom-surface] { --deck-mask:calc(var(--deck-cover) - 6px); }
  .bl-suggestion-item:nth-child(n+4) > [data-bloom-surface] { --deck-mask:var(--deck-cover); }
  .bl-suggestion-deck[data-has-items] .bl-suggestion-heading { animation-name:bl-deck-heading; }
  .bl-suggestion-detail { animation-name:bl-deck-detail; }
  /* Keep both of Surface's own paint layers aligned with the moving bottom edge. */
  .bl-suggestion-item > [data-bloom-surface]::before,
  .bl-suggestion-item > [data-bloom-surface]::after { animation-name:bl-deck-edge; }
  .bl-suggestion-item:not(:first-child) .bl-suggestion-detail { animation-name:bl-deck-detail,bl-deck-mask; }
  .bl-suggestion-summary { animation-name:bl-deck-summary; }
  .bl-suggestion-deck[data-has-items] .bl-suggestion-heading, .bl-suggestion-item,
  .bl-suggestion-item > [data-bloom-surface]::before, .bl-suggestion-item > [data-bloom-surface]::after,
  .bl-suggestion-item > [data-bloom-surface], .bl-suggestion-detail, .bl-suggestion-summary {
    animation-duration:auto; animation-fill-mode:both; animation-timing-function:linear;
    animation-timeline:--bloom-deck; animation-range:0px var(--deck-opening);
  }
  @keyframes bl-deck-track {
    from { visibility:visible; transform:translateY(calc(-100% + var(--deck-depth) * 6px)); }
    to { visibility:visible; transform:translateY(0); }
  }
  @keyframes bl-deck-edge { from {bottom:calc(100% - var(--deck-cover));} to {bottom:0;} }
  @keyframes bl-deck-mask { from {clip-path:inset(var(--deck-mask) 0 0);} to {clip-path:inset(-16px 0 0);} }
  @keyframes bl-deck-tail { from {visibility:hidden;} 15%,100% {visibility:visible;} }
  @keyframes bl-deck-surface {
    from { transform:translateY(100%) scaleX(calc(1 - var(--deck-depth)*.035));
      clip-path:inset(0 0 calc(100% - var(--deck-cover)) 0 round 24px); }
    to { transform:translateY(0) scaleX(1); clip-path:inset(0 0 0 0 round 24px); }
  }
  @keyframes bl-deck-heading { 0%,60% {visibility:visible;opacity:1;} to {visibility:hidden;opacity:0;} }
  @keyframes bl-deck-summary { 0%,22% {visibility:visible;opacity:1;} 48%,100% {visibility:hidden;opacity:0;} }
  @keyframes bl-deck-detail { 0%,22% {visibility:hidden;opacity:0;} 48%,100% {visibility:visible;opacity:1;} }
  @media (prefers-reduced-motion:reduce) {
    .bl-suggestion-deck[data-has-items] .bl-suggestion-heading, .bl-suggestion-item,
    .bl-suggestion-item > [data-bloom-surface]::before, .bl-suggestion-item > [data-bloom-surface]::after,
    .bl-suggestion-item > [data-bloom-surface], .bl-suggestion-detail, .bl-suggestion-summary {
      animation-timing-function:steps(1,end);
      animation-range:calc(var(--deck-opening) / 2) calc(var(--deck-opening) / 2 + 1px);
    }
  }
}
`;

export function installStackCSS() {
  adoptStyleSheet('bloom-suggestion-stack', css);
}
